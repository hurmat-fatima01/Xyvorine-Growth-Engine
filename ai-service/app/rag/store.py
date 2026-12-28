import heapq
import logging
import math
from dataclasses import dataclass

from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import OperationFailure

from app.core.db import CHUNKS, INDEXES, VECTOR_INDEX

logger = logging.getLogger(__name__)


@dataclass
class StoredChunk:
    document_index: int
    document_name: str
    url: str | None
    page: int | None
    chunk_index: int
    text: str
    score: float | None = None


def _to_chunk(doc: dict) -> StoredChunk:
    return StoredChunk(
        document_index=doc["documentIndex"],
        document_name=doc["documentName"],
        url=doc.get("url"),
        page=doc.get("page"),
        chunk_index=doc["chunkIndex"],
        text=doc["text"],
        score=doc.get("score"),
    )


_PROJECTION = {
    "_id": 0,
    "documentIndex": 1,
    "documentName": 1,
    "url": 1,
    "page": 1,
    "chunkIndex": 1,
    "text": 1,
}


class ChunkStore:
    def __init__(self, db: AsyncDatabase) -> None:
        self._chunks = db[CHUNKS]
        self._indexes = db[INDEXES]

    async def get_index(self, opportunity_id: str) -> dict | None:
        return await self._indexes.find_one({"_id": opportunity_id})

    async def replace(self, opportunity_id: str, chunks: list[dict], record: dict) -> None:
        await self._chunks.delete_many({"opportunityId": opportunity_id})
        if chunks:
            await self._chunks.insert_many(
                [{**chunk, "opportunityId": opportunity_id} for chunk in chunks], ordered=False
            )
        await self._indexes.replace_one(
            {"_id": opportunity_id},
            {**record, "_id": opportunity_id},
            upsert=True,
        )

    async def all_chunks(self, opportunity_id: str) -> list[StoredChunk]:
        cursor = self._chunks.find({"opportunityId": opportunity_id}, _PROJECTION).sort(
            [("documentIndex", 1), ("chunkIndex", 1)]
        )
        return [_to_chunk(doc) async for doc in cursor]

    async def search(
        self, opportunity_id: str, vector: list[float], *, limit: int
    ) -> list[StoredChunk]:
        """Nearest chunks for one opportunity.

        Atlas Vector Search indexes new documents asynchronously, so chunks written moments ago
        may not be searchable yet. When it returns nothing (or fails), the opportunity's own
        embeddings, at most a few hundred, are ranked here instead.
        """
        results = await self._vector_search(opportunity_id, vector, limit=limit)
        if results:
            return results
        return await self._exact_search(opportunity_id, vector, limit=limit)

    async def _vector_search(
        self, opportunity_id: str, vector: list[float], *, limit: int
    ) -> list[StoredChunk]:
        pipeline = [
            {
                "$vectorSearch": {
                    "index": VECTOR_INDEX,
                    "path": "embedding",
                    "queryVector": vector,
                    "numCandidates": max(100, limit * 15),
                    "limit": limit,
                    "filter": {"opportunityId": opportunity_id},
                }
            },
            {"$project": {**_PROJECTION, "score": {"$meta": "vectorSearchScore"}}},
        ]
        try:
            cursor = await self._chunks.aggregate(pipeline)
            return [_to_chunk(doc) async for doc in cursor]
        except OperationFailure:
            logger.exception("Vector search failed")
            return []

    async def _exact_search(
        self, opportunity_id: str, vector: list[float], *, limit: int
    ) -> list[StoredChunk]:
        cursor = self._chunks.find(
            {"opportunityId": opportunity_id}, {**_PROJECTION, "embedding": 1}
        )
        query_norm = math.sqrt(sum(x * x for x in vector)) or 1.0
        scored = []
        async for doc in cursor:
            embedding = doc.pop("embedding", None) or []
            norm = math.sqrt(sum(x * x for x in embedding)) or 1.0
            score = sum(a * b for a, b in zip(vector, embedding, strict=False)) / (
                norm * query_norm
            )
            scored.append((score, doc))
        best = heapq.nlargest(limit, scored, key=lambda item: item[0])
        return [_to_chunk({**doc, "score": score}) for score, doc in best]
