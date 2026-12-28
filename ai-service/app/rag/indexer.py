"""Builds the searchable index for one opportunity: listing text plus attached documents."""

import asyncio
import hashlib
import json
import logging
import re
import time
from dataclasses import dataclass
from datetime import UTC, datetime

import httpx

from app.core.config import Settings
from app.documents.chunking import chunk_pages
from app.documents.extractors import UnsupportedDocument, extract_text, normalize_text
from app.documents.fetcher import FetchError, fetch_document
from app.llm.gemini import GeminiClient, Usage
from app.rag.context import LISTING_NAME
from app.rag.store import ChunkStore
from app.schemas import DocumentRef, Opportunity

logger = logging.getLogger(__name__)

# Increase when extraction or chunking changes, so existing indexes are rebuilt on next use.
INDEX_VERSION = 1
DOWNLOAD_CONCURRENCY = 3
# Listings often attach the same notice as both .docx and .pdf.
DUPLICATE_SIMILARITY = 0.8
SHINGLE_WORDS = 5
_GENERIC_NAME = re.compile(r"^attachment \d+$", re.IGNORECASE)

# One build at a time per opportunity within this process. Locks are tiny, so they are kept.
_locks: dict[str, asyncio.Lock] = {}


@dataclass
class ProcessedDocument:
    position: int
    info: dict
    chunks: list
    fingerprint: set[int]


@dataclass
class IndexResult:
    record: dict
    usage: Usage | None  # None when an existing index was reused


def content_hash(opportunity: Opportunity, settings: Settings) -> str:
    material = {
        "version": INDEX_VERSION,
        "model": settings.gemini_embedding_model,
        "dimensions": settings.embedding_dimensions,
        "title": opportunity.title,
        "description": opportunity.description,
        "eligibility": opportunity.eligibility,
        "documents": [[doc.name, doc.url] for doc in opportunity.documents],
    }
    return hashlib.sha256(json.dumps(material, sort_keys=True).encode()).hexdigest()


def fingerprint(pages: list[str]) -> set[int]:
    words = " ".join(pages).lower().split()
    return {
        hash(" ".join(words[i : i + SHINGLE_WORDS]))
        for i in range(max(1, len(words) - SHINGLE_WORDS + 1))
    }


def similarity(a: set[int], b: set[int]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / min(len(a), len(b))


def _drop_duplicates(processed: list[ProcessedDocument]) -> None:
    # PDFs are kept in preference to other formats because their chunks carry page numbers.
    kept: list[ProcessedDocument] = []
    for doc in sorted(processed, key=lambda d: (d.info.get("format") != "pdf", d.position)):
        if not doc.chunks:
            continue
        original = next(
            (k for k in kept if similarity(k.fingerprint, doc.fingerprint) >= DUPLICATE_SIMILARITY),
            None,
        )
        if original:
            doc.info.update(status="skipped", reason=f"Same content as {original.info['name']}")
            doc.chunks = []
        else:
            kept.append(doc)


def _listing_text(opportunity: Opportunity) -> str:
    sections = [("Description", opportunity.description), ("Eligibility", opportunity.eligibility)]
    return "\n\n".join(
        f"{label}:\n{normalize_text(text)}" for label, text in sections if text and text.strip()
    )


async def _process_document(
    http: httpx.AsyncClient, settings: Settings, position: int, doc: DocumentRef
) -> ProcessedDocument:
    info = {"name": doc.name, "url": doc.url}
    try:
        fetched = await fetch_document(
            http,
            doc.url,
            max_bytes=settings.max_document_bytes,
            timeout_seconds=settings.download_timeout_seconds,
        )
        if _GENERIC_NAME.match(doc.name) and fetched.filename:
            info["name"] = fetched.filename
        extracted = await asyncio.to_thread(
            extract_text,
            fetched.content,
            content_type=fetched.content_type,
            filename=fetched.filename or doc.name,
            max_pages=settings.max_document_pages,
        )
    except (FetchError, UnsupportedDocument) as exc:
        info.update(status="skipped", reason=str(exc))
        return ProcessedDocument(position, info, [], set())
    except Exception:
        logger.exception("Failed to process document %s", doc.url)
        info.update(status="failed", reason="The document could not be processed")
        return ProcessedDocument(position, info, [], set())

    chunks = chunk_pages(extracted.pages, paged=extracted.format == "pdf")
    info.update(
        status="indexed",
        format=extracted.format,
        pages=len(extracted.pages) if extracted.format == "pdf" else None,
        characters=extracted.characters,
    )
    return ProcessedDocument(position, info, chunks, fingerprint(extracted.pages))


async def ensure_index(
    *,
    store: ChunkStore,
    llm: GeminiClient,
    http: httpx.AsyncClient,
    settings: Settings,
    opportunity: Opportunity,
    force: bool = False,
) -> IndexResult:
    digest = content_hash(opportunity, settings)
    lock = _locks.setdefault(opportunity.id, asyncio.Lock())
    async with lock:
        existing = await store.get_index(opportunity.id)
        if existing and existing.get("contentHash") == digest and not force:
            return IndexResult(record=existing, usage=None)
        return await _build(store, llm, http, settings, opportunity, digest)


async def _build(store, llm, http, settings, opportunity: Opportunity, digest: str) -> IndexResult:
    started = time.perf_counter()
    documents: list[dict] = []
    parts: list[tuple[int, dict, list]] = []

    listing = _listing_text(opportunity)
    if listing:
        listing_chunks = chunk_pages([listing], paged=False)
        documents.append(
            {
                "name": LISTING_NAME,
                "url": opportunity.source_url,
                "status": "indexed",
                "format": "listing",
                "characters": len(listing),
            }
        )
        parts.append((0, {"name": LISTING_NAME, "url": opportunity.source_url}, listing_chunks))

    selected = opportunity.documents[: settings.max_documents]
    semaphore = asyncio.Semaphore(DOWNLOAD_CONCURRENCY)

    async def run(position: int, doc: DocumentRef) -> ProcessedDocument:
        async with semaphore:
            return await _process_document(http, settings, position, doc)

    processed = await asyncio.gather(
        *(run(position, doc) for position, doc in enumerate(selected, start=1))
    )
    _drop_duplicates(processed)
    for doc in processed:
        documents.append(doc.info)
        if doc.chunks:
            parts.append((doc.position, doc.info, doc.chunks))
    for doc in opportunity.documents[settings.max_documents :]:
        documents.append(
            {
                "name": doc.name,
                "url": doc.url,
                "status": "skipped",
                "reason": f"Only the first {settings.max_documents} documents are processed",
            }
        )

    rows: list[dict] = []
    for document_index, info, chunks in parts:
        for chunk_index, chunk in enumerate(chunks):
            rows.append(
                {
                    "documentIndex": document_index,
                    "documentName": info["name"],
                    "url": info.get("url"),
                    "page": chunk.page,
                    "chunkIndex": chunk_index,
                    "text": chunk.text,
                }
            )
    truncated = len(rows) > settings.max_chunks
    rows = rows[: settings.max_chunks]
    for info in documents:
        info["chunks"] = sum(
            1 for row in rows if row["documentName"] == info["name"] and row["url"] == info["url"]
        )

    usage = Usage(model=llm.embedding_model)
    if rows:
        # The title and document name give each chunk context it lacks on its own.
        embedded = await llm.embed(
            [f"{opportunity.title}\n{row['documentName']}\n\n{row['text']}" for row in rows],
            task_type="RETRIEVAL_DOCUMENT",
        )
        usage = embedded.usage
        for row, vector in zip(rows, embedded.vectors, strict=True):
            row["embedding"] = vector

    record = {
        "contentHash": digest,
        "version": INDEX_VERSION,
        "embeddingModel": llm.embedding_model,
        "dimensions": llm.dimensions,
        "status": "ready",
        "documents": documents,
        "chunkCount": len(rows),
        "characters": sum(len(row["text"]) for row in rows),
        "truncated": truncated,
        "durationMs": round((time.perf_counter() - started) * 1000),
        "indexedAt": datetime.now(UTC),
    }
    await store.replace(opportunity.id, rows, record)
    logger.info(
        "Indexed opportunity %s: %s chunks from %s documents",
        opportunity.id,
        len(rows),
        len(parts),
    )
    return IndexResult(record=record, usage=usage)


def index_summary(record: dict) -> dict:
    return {
        "status": record.get("status"),
        "indexedAt": record.get("indexedAt"),
        "chunkCount": record.get("chunkCount", 0),
        "truncated": record.get("truncated", False),
        "documents": [
            {
                key: info.get(key)
                for key in ("name", "url", "status", "reason", "format", "pages", "chunks")
                if info.get(key) is not None
            }
            for info in record.get("documents", [])
        ],
    }
