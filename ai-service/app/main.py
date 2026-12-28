import asyncio
import logging
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI

from app.core.config import get_settings
from app.core.db import create_client, ensure_indexes
from app.core.errors import register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import RequestContextMiddleware
from app.llm.gemini import GeminiClient
from app.routers import embeddings, health, opportunities

logger = logging.getLogger(__name__)

USER_AGENT = "XyvorineDocumentFetcher/0.1"


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    client = create_client(settings)
    app.state.db = client[settings.mongodb_db_name]
    app.state.llm = GeminiClient(settings)
    app.state.http = httpx.AsyncClient(
        follow_redirects=False,  # redirects are followed by the fetcher, which checks each host
        headers={"User-Agent": USER_AGENT},
    )

    setup = None
    if not settings.is_test:
        setup = asyncio.create_task(
            ensure_indexes(app.state.db, settings.embedding_dimensions), name="ensure-indexes"
        )
        setup.add_done_callback(_log_setup_failure)

    logger.info("AI service started")
    yield

    if setup and not setup.done():
        setup.cancel()
    await app.state.http.aclose()
    await client.close()
    logger.info("AI service stopped")


def _log_setup_failure(task: asyncio.Task) -> None:
    if not task.cancelled() and (exc := task.exception()):
        logger.error("Database setup failed: %s", exc)


def create_app() -> FastAPI:
    settings = get_settings()
    configure_logging(settings.log_level, json_output=settings.is_production)

    app = FastAPI(
        title="Xyvorine AI Service",
        version="0.1.0",
        lifespan=lifespan,
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
        openapi_url=None if settings.is_production else "/openapi.json",
    )

    app.add_middleware(RequestContextMiddleware)
    register_exception_handlers(app)

    app.include_router(health.router)
    app.include_router(opportunities.router)
    app.include_router(embeddings.router)

    return app


app = create_app()
