"""Opportunity analysis, fit checks, action plans and question answering over indexed sources."""

import re
from datetime import UTC, datetime
from typing import Literal

from pydantic import BaseModel

from app.llm.gemini import GeminiClient, Message, Usage
from app.rag import prompts
from app.rag.context import Source, build_sources, cited, format_profile, format_sources
from app.rag.store import ChunkStore, StoredChunk
from app.schemas import BusinessProfile, ChatRequest, Opportunity

# Below these sizes the whole index fits comfortably in one prompt, which beats retrieval.
ANALYSIS_FULL_CONTEXT = 150_000
CHAT_FULL_CONTEXT = 30_000
ANALYSIS_CONTEXT_BUDGET = 90_000
CHAT_RESULTS = 8
_INLINE_CITATION = re.compile(r"\[(\d+(?:\s*,\s*\d+)*)\]")

ANALYSIS_QUERIES = [
    "eligibility: who may apply, applicant restrictions and exclusions",
    "deadlines, due dates, submission dates, questions due and period of performance",
    "required documents, forms, registrations, certifications and submission instructions",
    "scope of work, project requirements and deliverables",
    "evaluation criteria and how applications or offers are scored",
    "award amount, funding, budget, cost sharing and number of awards",
]

FIT_QUERIES = [
    "eligibility: who may apply, applicant types, restrictions and exclusions",
    "set-aside, small business size standard, certifications and socioeconomic programs",
    "scope of work, statement of objectives, tasks and deliverables",
    "required experience, past performance, qualifications, licenses and capabilities",
]

PLAN_QUERIES = [
    "deadlines, due dates, questions due, pre-proposal conference and submission dates",
    "required registrations such as SAM.gov, UEI, Grants.gov and Login.gov",
    "required documents, forms, attachments and certifications",
    "submission instructions, format, page limits and how to submit",
    "eligibility: who may apply, applicant restrictions and exclusions",
]


class CitedText(BaseModel):
    text: str
    sources: list[int]


class KeyDate(BaseModel):
    label: str
    date: str | None
    details: str
    sources: list[int]


class RequiredDocument(BaseModel):
    name: str
    details: str
    sources: list[int]


class Eligibility(BaseModel):
    summary: str
    who_can_apply: list[CitedText]
    restrictions: list[CitedText]


class AnalysisOutput(BaseModel):
    summary: str
    summary_sources: list[int]
    key_dates: list[KeyDate]
    requirements: list[CitedText]
    required_documents: list[RequiredDocument]
    eligibility: Eligibility
    next_steps: list[str]
    missing_information: list[str]


class ChatOutput(BaseModel):
    answer: str
    sources: list[int]


class FitOutput(BaseModel):
    level: Literal["strong", "possible", "weak"]
    summary: str
    strengths: list[CitedText]
    gaps: list[CitedText]
    verify: list[str]


TaskCategory = Literal["eligibility", "registration", "documents", "preparation", "submission"]


class PlanTask(BaseModel):
    title: str
    details: str
    category: TaskCategory
    days_before_deadline: int | None
    sources: list[int]


class PlanOutput(BaseModel):
    tasks: list[PlanTask]


def _within_budget(chunks: list[StoredChunk], budget: int) -> list[StoredChunk]:
    selected, used = [], 0
    for chunk in chunks:
        if used + len(chunk.text) > budget:
            break
        selected.append(chunk)
        used += len(chunk.text)
    return selected


def _ordered(chunks: list[StoredChunk]) -> list[StoredChunk]:
    unique = {(c.document_index, c.chunk_index): c for c in chunks}
    return [unique[key] for key in sorted(unique)]


async def _select_chunks(
    store: ChunkStore,
    llm: GeminiClient,
    opportunity_id: str,
    index: dict,
    queries: list[str],
    usage: list[Usage],
    *,
    full_context: int = ANALYSIS_FULL_CONTEXT,
    budget: int = ANALYSIS_CONTEXT_BUDGET,
) -> list[StoredChunk]:
    """All chunks when they fit, otherwise the best matches for each query within the budget."""
    if index.get("characters", 0) <= full_context:
        return await store.all_chunks(opportunity_id)

    embedded = await llm.embed(queries, task_type="RETRIEVAL_QUERY")
    usage.append(embedded.usage)
    found: list[StoredChunk] = []
    for vector in embedded.vectors:
        found.extend(await store.search(opportunity_id, vector, limit=12))
    ranked = sorted(_ordered(found), key=lambda c: -(c.score or 0))
    return _ordered(_within_budget(ranked, budget))


async def _chat_chunks(
    store: ChunkStore,
    llm: GeminiClient,
    request: ChatRequest,
    index: dict,
    usage: list[Usage],
) -> list[StoredChunk]:
    opportunity_id = request.opportunity.id
    if index.get("characters", 0) <= CHAT_FULL_CONTEXT:
        return await store.all_chunks(opportunity_id)

    # Follow-up questions ("and the deadline?") retrieve better with the previous question.
    previous = next((t.content for t in reversed(request.history) if t.role == "user"), "")
    query = f"{previous}\n{request.question}".strip()
    embedded = await llm.embed([query], task_type="RETRIEVAL_QUERY")
    usage.append(embedded.usage)
    return _ordered(await store.search(opportunity_id, embedded.vectors[0], limit=CHAT_RESULTS))


def _valid(ids: list[int], sources: list[Source]) -> list[int]:
    known = {source.id for source in sources}
    return sorted({i for i in ids if i in known})


def _cited_items(items: list[CitedText], sources: list[Source]) -> list[dict]:
    return [{"text": item.text, "sources": _valid(item.sources, sources)} for item in items]


async def analyze(
    *, store: ChunkStore, llm: GeminiClient, opportunity: Opportunity, index: dict
) -> dict:
    usage: list[Usage] = []
    chunks = await _select_chunks(store, llm, opportunity.id, index, ANALYSIS_QUERIES, usage)
    sources = build_sources(opportunity, chunks)

    output, generation = await llm.generate_structured(
        system=prompts.SYSTEM,
        history=[],
        prompt=prompts.ANALYSIS.format(sources=format_sources(sources)),
        schema=AnalysisOutput,
        max_output_tokens=16_384,
    )
    usage.append(generation)

    analysis = {
        "summary": output.summary,
        "summarySources": _valid(output.summary_sources, sources),
        "keyDates": [
            {
                "label": d.label,
                "date": d.date,
                "details": d.details,
                "sources": _valid(d.sources, sources),
            }
            for d in output.key_dates
        ],
        "requirements": _cited_items(output.requirements, sources),
        "requiredDocuments": [
            {"name": d.name, "details": d.details, "sources": _valid(d.sources, sources)}
            for d in output.required_documents
        ],
        "eligibility": {
            "summary": output.eligibility.summary,
            "whoCanApply": _cited_items(output.eligibility.who_can_apply, sources),
            "restrictions": _cited_items(output.eligibility.restrictions, sources),
        },
        "nextSteps": output.next_steps,
        "missingInformation": output.missing_information,
    }

    referenced = set(analysis["summarySources"])
    for group in ("keyDates", "requirements", "requiredDocuments"):
        for item in analysis[group]:
            referenced.update(item["sources"])
    for group in ("whoCanApply", "restrictions"):
        for item in analysis["eligibility"][group]:
            referenced.update(item["sources"])

    return {
        "analysis": analysis,
        "sources": cited(sources, referenced),
        "usage": [u.to_dict() for u in usage],
    }


async def answer(
    *, store: ChunkStore, llm: GeminiClient, request: ChatRequest, index: dict
) -> dict:
    usage: list[Usage] = []
    chunks = await _chat_chunks(store, llm, request, index, usage)
    sources = build_sources(request.opportunity, chunks)

    profile = ""
    if request.profile and (text := format_profile(request.profile)):
        profile = prompts.CHAT_PROFILE.format(profile=text)

    output, generation = await llm.generate_structured(
        system=prompts.SYSTEM,
        history=[Message(role=turn.role, content=turn.content) for turn in request.history],
        prompt=prompts.CHAT.format(
            profile=profile, sources=format_sources(sources), question=request.question
        ),
        schema=ChatOutput,
    )
    usage.append(generation)

    text = output.answer.strip()
    inline = [int(n) for group in _INLINE_CITATION.findall(text) for n in group.split(",")]
    return {
        "answer": text,
        "sources": cited(sources, set(_valid(output.sources + inline, sources))),
        "usage": [u.to_dict() for u in usage],
    }


def _referenced(*groups: list[dict]) -> set[int]:
    return {n for group in groups for item in group for n in item["sources"]}


def _profile_block(profile: BusinessProfile | None) -> str:
    text = format_profile(profile) if profile else ""
    return text or "No business profile was provided."


async def assess_fit(
    *,
    store: ChunkStore,
    llm: GeminiClient,
    opportunity: Opportunity,
    profile: BusinessProfile,
    index: dict,
) -> dict:
    usage: list[Usage] = []
    profile_text = format_profile(profile)
    # The business's own description retrieves the scope passages it would be judged on.
    queries = [*FIT_QUERIES, profile_text[:2000]] if profile_text else FIT_QUERIES
    chunks = await _select_chunks(
        store, llm, opportunity.id, index, queries, usage, full_context=60_000, budget=60_000
    )
    sources = build_sources(opportunity, chunks)

    output, generation = await llm.generate_structured(
        system=prompts.SYSTEM,
        history=[],
        prompt=prompts.FIT.format(profile=_profile_block(profile), sources=format_sources(sources)),
        schema=FitOutput,
    )
    usage.append(generation)

    fit = {
        "level": output.level,
        "summary": output.summary,
        "strengths": _cited_items(output.strengths, sources),
        "gaps": _cited_items(output.gaps, sources),
        "verify": output.verify,
    }
    return {
        "fit": fit,
        "sources": cited(sources, _referenced(fit["strengths"], fit["gaps"])),
        "usage": [u.to_dict() for u in usage],
    }


def _deadline_sentence(opportunity: Opportunity) -> str:
    if not opportunity.close_date:
        return " The listing has no application deadline, so use null for days_before_deadline."
    date = opportunity.close_date[:10]
    return f" The listing's application deadline is {date}."


def _existing_tasks_block(titles: list[str]) -> str:
    titles = [title.strip()[:200] for title in titles if title.strip()]
    if not titles:
        return ""
    listed = "\n".join(f"- {title}" for title in titles)
    return (
        "\n\nThe plan already has these tasks, which the business completed or wrote itself. "
        "Do not repeat them or suggest the same step in other words:\n"
        f"<existing_tasks>\n{listed}\n</existing_tasks>"
    )


async def create_plan(
    *,
    store: ChunkStore,
    llm: GeminiClient,
    opportunity: Opportunity,
    profile: BusinessProfile | None,
    index: dict,
    existing_tasks: list[str] | None = None,
) -> dict:
    usage: list[Usage] = []
    chunks = await _select_chunks(
        store, llm, opportunity.id, index, PLAN_QUERIES, usage, full_context=60_000, budget=60_000
    )
    sources = build_sources(opportunity, chunks)

    output, generation = await llm.generate_structured(
        system=prompts.SYSTEM,
        history=[],
        prompt=prompts.PLAN.format(
            today=datetime.now(UTC).date().isoformat(),
            deadline=_deadline_sentence(opportunity),
            profile=_profile_block(profile),
            existing=_existing_tasks_block(existing_tasks or []),
            sources=format_sources(sources),
        ),
        schema=PlanOutput,
    )
    usage.append(generation)

    tasks = [
        {
            "title": task.title.strip(),
            "details": task.details.strip(),
            "category": task.category,
            # Negative offsets would put a task after the deadline.
            "daysBeforeDeadline": (
                max(task.days_before_deadline, 0) if task.days_before_deadline is not None else None
            ),
            "sources": _valid(task.sources, sources),
        }
        for task in output.tasks[:15]
        if task.title.strip()
    ]
    return {
        "tasks": tasks,
        "sources": cited(sources, _referenced(tasks)),
        "usage": [u.to_dict() for u in usage],
    }
