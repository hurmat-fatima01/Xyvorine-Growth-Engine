from typing import Annotated

from fastapi import APIRouter, Depends, Path

from app.core.config import Settings, get_settings
from app.core.deps import Http, Llm, Store
from app.core.errors import ServiceError
from app.core.security import require_internal_key
from app.rag.indexer import IndexResult, ensure_index, index_summary
from app.schemas import (
    AnalysisRequest,
    ChatRequest,
    FitRequest,
    IndexRequest,
    Opportunity,
    PlanRequest,
)
from app.services import opportunity_ai

router = APIRouter(
    prefix="/v1/opportunities",
    tags=["opportunities"],
    dependencies=[Depends(require_internal_key)],
)

OpportunityId = Annotated[str, Path(pattern=r"^[a-f0-9]{24}$")]
SettingsDep = Annotated[Settings, Depends(get_settings)]


def _check_id(opportunity_id: str, opportunity: Opportunity) -> None:
    if opportunity.id != opportunity_id:
        raise ServiceError(400, "BAD_REQUEST", "Opportunity id does not match the request path")


def _index_usage(result: IndexResult) -> list[dict]:
    return [result.usage.to_dict()] if result.usage and result.usage.calls else []


@router.get("/{opportunity_id}/index")
async def get_index(opportunity_id: OpportunityId, store: Store) -> dict:
    record = await store.get_index(opportunity_id)
    if not record:
        raise ServiceError(404, "NOT_INDEXED", "This opportunity has not been indexed yet")
    return {"data": {"index": index_summary(record)}}


@router.post("/{opportunity_id}/index")
async def build_index(
    opportunity_id: OpportunityId,
    body: IndexRequest,
    store: Store,
    llm: Llm,
    http: Http,
    settings: SettingsDep,
) -> dict:
    _check_id(opportunity_id, body.opportunity)
    result = await ensure_index(
        store=store,
        llm=llm,
        http=http,
        settings=settings,
        opportunity=body.opportunity,
        force=body.force,
    )
    return {"data": {"index": index_summary(result.record), "usage": _index_usage(result)}}


@router.post("/{opportunity_id}/analysis")
async def analyze(
    opportunity_id: OpportunityId,
    body: AnalysisRequest,
    store: Store,
    llm: Llm,
    http: Http,
    settings: SettingsDep,
) -> dict:
    _check_id(opportunity_id, body.opportunity)
    indexed = await ensure_index(
        store=store, llm=llm, http=http, settings=settings, opportunity=body.opportunity
    )
    result = await opportunity_ai.analyze(
        store=store, llm=llm, opportunity=body.opportunity, index=indexed.record
    )
    result["usage"] = _index_usage(indexed) + result["usage"]
    result["index"] = index_summary(indexed.record)
    return {"data": result}


@router.post("/{opportunity_id}/chat")
async def chat(
    opportunity_id: OpportunityId,
    body: ChatRequest,
    store: Store,
    llm: Llm,
    http: Http,
    settings: SettingsDep,
) -> dict:
    _check_id(opportunity_id, body.opportunity)
    indexed = await ensure_index(
        store=store, llm=llm, http=http, settings=settings, opportunity=body.opportunity
    )
    result = await opportunity_ai.answer(store=store, llm=llm, request=body, index=indexed.record)
    result["usage"] = _index_usage(indexed) + result["usage"]
    return {"data": result}


@router.post("/{opportunity_id}/fit")
async def fit(
    opportunity_id: OpportunityId,
    body: FitRequest,
    store: Store,
    llm: Llm,
    http: Http,
    settings: SettingsDep,
) -> dict:
    _check_id(opportunity_id, body.opportunity)
    indexed = await ensure_index(
        store=store, llm=llm, http=http, settings=settings, opportunity=body.opportunity
    )
    result = await opportunity_ai.assess_fit(
        store=store,
        llm=llm,
        opportunity=body.opportunity,
        profile=body.profile,
        index=indexed.record,
    )
    result["usage"] = _index_usage(indexed) + result["usage"]
    return {"data": result}


@router.post("/{opportunity_id}/action-plan")
async def action_plan(
    opportunity_id: OpportunityId,
    body: PlanRequest,
    store: Store,
    llm: Llm,
    http: Http,
    settings: SettingsDep,
) -> dict:
    _check_id(opportunity_id, body.opportunity)
    indexed = await ensure_index(
        store=store, llm=llm, http=http, settings=settings, opportunity=body.opportunity
    )
    result = await opportunity_ai.create_plan(
        store=store,
        llm=llm,
        opportunity=body.opportunity,
        profile=body.profile,
        index=indexed.record,
        existing_tasks=body.existing_tasks,
    )
    result["usage"] = _index_usage(indexed) + result["usage"]
    return {"data": result}
