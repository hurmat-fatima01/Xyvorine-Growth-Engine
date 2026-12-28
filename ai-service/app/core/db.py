import contextlib
import logging

from pymongo import AsyncMongoClient
from pymongo.asynchronous.database import AsyncDatabase
from pymongo.errors import CollectionInvalid, OperationFailure
from pymongo.operations import SearchIndexModel

from app.core.config import Settings

logger = logging.getLogger(__name__)

CHUNKS = "document_chunks"
INDEXES = "document_indexes"
VECTOR_INDEX = "chunk_embeddings"


def create_client(settings: Settings) -> AsyncMongoClient:
    # The client connects lazily, so creating it never blocks startup.
    return AsyncMongoClient(
        settings.mongodb_uri.get_secret_value(),
        serverSelectionTimeoutMS=10_000,
        appname="xyvorine-ai",
        tz_aware=True,
    )


def vector_index_definition(dimensions: int) -> dict:
    return {
        "fields": [
            {
                "type": "vector",
                "path": "embedding",
                "numDimensions": dimensions,
                "similarity": "cosine",
            },
            {"type": "filter", "path": "opportunityId"},
        ]
    }


async def ensure_indexes(db: AsyncDatabase, dimensions: int) -> None:
    with contextlib.suppress(CollectionInvalid):
        await db.create_collection(CHUNKS)

    chunks = db[CHUNKS]
    await chunks.create_index([("opportunityId", 1), ("documentIndex", 1), ("chunkIndex", 1)])

    try:
        existing = [index async for index in await chunks.list_search_indexes(VECTOR_INDEX)]
        if not existing:
            await chunks.create_search_index(
                SearchIndexModel(
                    name=VECTOR_INDEX,
                    type="vectorSearch",
                    definition=vector_index_definition(dimensions),
                )
            )
            logger.info("Created vector search index %s", VECTOR_INDEX)
            return

        fields = existing[0].get("latestDefinition", {}).get("fields", [])
        current = next((f.get("numDimensions") for f in fields if f.get("type") == "vector"), None)
        if current != dimensions:
            logger.error(
                "Vector index %s has %s dimensions but EMBEDDING_DIMENSIONS is %s",
                VECTOR_INDEX,
                current,
                dimensions,
            )
    except OperationFailure:
        logger.exception("Could not verify the vector search index; vector search may fail")
