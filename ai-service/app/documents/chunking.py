"""Splits extracted text into overlapping chunks sized for embedding and retrieval."""

import re
from dataclasses import dataclass

CHUNK_CHARACTERS = 1800
OVERLAP_CHARACTERS = 200

_SENTENCE_END = re.compile(r"(?<=[.!?;:])\s+")


@dataclass
class Chunk:
    text: str
    page: int | None  # 1-based page where the chunk starts, when the format has pages


def _pieces(text: str, limit: int) -> list[str]:
    """Paragraphs, with any paragraph longer than the limit broken at sentences, then words."""
    pieces: list[str] = []
    for paragraph in (p.strip() for p in text.split("\n\n")):
        if not paragraph:
            continue
        if len(paragraph) <= limit:
            pieces.append(paragraph)
            continue
        for sentence in _SENTENCE_END.split(paragraph):
            while len(sentence) > limit:
                cut = sentence.rfind(" ", 0, limit)
                cut = cut if cut > limit // 2 else limit
                pieces.append(sentence[:cut].strip())
                sentence = sentence[cut:].strip()
            if sentence:
                pieces.append(sentence)
    return pieces


def _tail(text: str, size: int) -> str:
    if len(text) <= size:
        return text
    tail = text[-size:]
    space = tail.find(" ")
    return tail[space + 1 :] if 0 <= space < size // 2 else tail


def chunk_pages(
    pages: list[str],
    *,
    paged: bool,
    size: int = CHUNK_CHARACTERS,
    overlap: int = OVERLAP_CHARACTERS,
) -> list[Chunk]:
    chunks: list[Chunk] = []
    current = ""
    current_page: int | None = None

    def flush() -> None:
        nonlocal current
        if current.strip():
            chunks.append(Chunk(text=current.strip(), page=current_page))

    for number, page_text in enumerate(pages, start=1):
        for piece in _pieces(page_text, size - overlap):
            if current and len(current) + len(piece) + 2 > size:
                flush()
                carried = _tail(current, overlap)
                current = f"{carried}\n\n{piece}" if carried else piece
                current_page = number if paged else None
            else:
                if not current:
                    current_page = number if paged else None
                current = f"{current}\n\n{piece}" if current else piece
    flush()
    return chunks
