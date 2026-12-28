import asyncio
import logging

from fastapi import APIRouter, Depends, Request

from app.core.security import require_internal_key

logger = logging.getLogger(__name__)

router = APIRouter(tags=["health"])


@router.get("/health")
async def health() -> dict:
    return {"data": {"status": "ok"}}


@router.get("/v1/status", dependencies=[Depends(require_internal_key)])
async def status(request: Request) -> dict:
    try:
        await asyncio.wait_for(request.app.state.db.command("ping"), timeout=2)
        database = "up"
    except Exception:  # noqa: BLE001 - any failure means the dependency is unavailable
        logger.warning("Database ping failed", exc_info=True)
        database = "down"
    return {"data": {"status": "ok", "authenticated": True, "database": database}}
