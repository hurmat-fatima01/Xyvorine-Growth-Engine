from fastapi import APIRouter, Depends

from app.core.deps import Llm
from app.core.security import require_internal_key
from app.schemas import EmbeddingRequest

router = APIRouter(prefix="/v1", tags=["embeddings"], dependencies=[Depends(require_internal_key)])

# gemini-embedding-001 reads about 2,048 tokens; longer input is cut here rather than by the API.
MAX_INPUT_CHARACTERS = 8000


@router.post("/embeddings")
async def embeddings(body: EmbeddingRequest, llm: Llm) -> dict:
    texts = [text.strip()[:MAX_INPUT_CHARACTERS] or " " for text in body.texts]
    result = await llm.embed(texts, task_type=body.task_type)
    return {
        "data": {
            "vectors": result.vectors,
            "model": llm.embedding_model,
            "dimensions": llm.dimensions,
            "usage": [result.usage.to_dict()],
        }
    }
