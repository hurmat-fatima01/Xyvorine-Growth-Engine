from typing import Annotated

import httpx
from fastapi import Depends, Request

from app.llm.gemini import GeminiClient
from app.rag.store import ChunkStore


def get_store(request: Request) -> ChunkStore:
    return ChunkStore(request.app.state.db)


def get_llm(request: Request) -> GeminiClient:
    return request.app.state.llm


def get_http(request: Request) -> httpx.AsyncClient:
    return request.app.state.http


Store = Annotated[ChunkStore, Depends(get_store)]
Llm = Annotated[GeminiClient, Depends(get_llm)]
Http = Annotated[httpx.AsyncClient, Depends(get_http)]
