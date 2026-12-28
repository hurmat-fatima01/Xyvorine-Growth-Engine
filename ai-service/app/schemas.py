from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class ApiModel(BaseModel):
    """Accepts and returns camelCase JSON, matching the Node API."""

    model_config = ConfigDict(
        alias_generator=to_camel, populate_by_name=True, serialize_by_alias=True, extra="ignore"
    )


class Award(ApiModel):
    floor: float | None = None
    ceiling: float | None = None
    estimated_total: float | None = None
    number_of_awards: int | None = None


class Location(ApiModel):
    city: str | None = None
    state: str | None = None
    country: str | None = None


class Contact(ApiModel):
    name: str | None = None
    title: str | None = None
    email: str | None = None
    phone: str | None = None


class DocumentRef(ApiModel):
    name: str = Field(max_length=500)
    url: str = Field(max_length=2000)
    description: str | None = Field(default=None, max_length=2000)
    mime_type: str | None = None
    size_bytes: int | None = None


class Opportunity(ApiModel):
    id: str = Field(pattern=r"^[a-f0-9]{24}$")
    source: str
    type: str
    title: str = Field(max_length=1000)
    number: str | None = None
    agency: str | None = None
    office: str | None = None
    notice_type: str | None = None
    status: str | None = None
    posted_date: str | None = None
    close_date: str | None = None
    archive_date: str | None = None
    description: str | None = Field(default=None, max_length=300_000)
    eligibility: str | None = Field(default=None, max_length=100_000)
    applicant_types: list[str] = Field(default_factory=list)
    categories: list[str] = Field(default_factory=list)
    funding_instruments: list[str] = Field(default_factory=list)
    naics_codes: list[str] = Field(default_factory=list)
    set_aside: str | None = None
    award: Award | None = None
    location: Location | None = None
    contacts: list[Contact] = Field(default_factory=list, max_length=20)
    documents: list[DocumentRef] = Field(default_factory=list, max_length=100)
    source_url: str | None = None


class BusinessProfile(ApiModel):
    business_name: str | None = None
    industry: str | None = None
    description: str | None = Field(default=None, max_length=5000)
    products_and_services: list[str] = Field(default_factory=list)
    capabilities: list[str] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    areas_of_interest: list[str] = Field(default_factory=list)
    naics_codes: list[str] = Field(default_factory=list)
    size: str | None = None
    location: Location | None = None


class IndexRequest(ApiModel):
    opportunity: Opportunity
    force: bool = False


class AnalysisRequest(ApiModel):
    opportunity: Opportunity


class FitRequest(ApiModel):
    opportunity: Opportunity
    profile: BusinessProfile


class PlanRequest(ApiModel):
    opportunity: Opportunity
    profile: BusinessProfile | None = None
    # Tasks kept when a plan is regenerated: completed ones and those the user wrote.
    existing_tasks: list[str] = Field(default_factory=list, max_length=100)


class EmbeddingRequest(ApiModel):
    texts: list[str] = Field(min_length=1, max_length=100)
    task_type: Literal["RETRIEVAL_DOCUMENT", "RETRIEVAL_QUERY"]


class ChatTurn(ApiModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class ChatRequest(ApiModel):
    opportunity: Opportunity
    question: str = Field(min_length=1, max_length=2000)
    history: list[ChatTurn] = Field(default_factory=list, max_length=20)
    profile: BusinessProfile | None = None
