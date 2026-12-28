"""Turns an opportunity and retrieved chunks into numbered sources for the model."""

from dataclasses import dataclass
from datetime import UTC, datetime

from app.rag.store import StoredChunk
from app.schemas import BusinessProfile, Opportunity

LISTING_NAME = "Opportunity listing"


@dataclass
class Source:
    id: int
    document_name: str
    url: str | None
    page: int | None
    text: str

    def to_dict(self) -> dict:
        excerpt = " ".join(self.text.split())
        return {
            "id": self.id,
            "documentName": self.document_name,
            "url": self.url,
            "page": self.page,
            "excerpt": excerpt[:300] + ("…" if len(excerpt) > 300 else ""),
        }


def _date(value: str | None) -> str | None:
    """Stored dates are UTC; midnight means a calendar date without a time."""
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return value
    if parsed.tzinfo:
        parsed = parsed.astimezone(UTC)
    if (parsed.hour, parsed.minute) == (0, 0):
        return parsed.strftime("%Y-%m-%d")
    return parsed.strftime("%Y-%m-%d %H:%M UTC")


def _money(value: float | None) -> str | None:
    return f"${value:,.0f}" if value is not None else None


def listing_facts(o: Opportunity) -> str:
    award = o.award or None
    location = o.location
    rows = [
        ("Title", o.title),
        ("Type", "Federal contract notice" if o.type == "contract" else "Federal grant"),
        ("Notice type", o.notice_type),
        ("Number", o.number),
        ("Agency", " / ".join(part for part in (o.agency, o.office) if part) or None),
        ("Status", o.status),
        ("Posted date", _date(o.posted_date)),
        ("Close date", _date(o.close_date)),
        ("Archive date", _date(o.archive_date)),
        ("Set-aside", o.set_aside),
        ("NAICS codes", ", ".join(o.naics_codes) or None),
        ("Eligible applicant types", "; ".join(o.applicant_types) or None),
        ("Categories", ", ".join(o.categories) or None),
        ("Funding instruments", ", ".join(o.funding_instruments) or None),
        ("Award floor", _money(award.floor) if award else None),
        ("Award ceiling", _money(award.ceiling) if award else None),
        ("Total program funding", _money(award.estimated_total) if award else None),
        ("Expected number of awards", str(award.number_of_awards) if award else None),
        (
            "Place of performance",
            ", ".join(p for p in (location.city, location.state, location.country) if p)
            if location
            else None,
        ),
        ("Attached documents", "; ".join(doc.name for doc in o.documents) or None),
        ("Official listing", o.source_url),
    ]
    contacts = [
        ", ".join(part for part in (c.name, c.title, c.email, c.phone) if part) for c in o.contacts
    ]
    if contacts:
        rows.append(("Contacts", " | ".join(contacts)))
    return "\n".join(f"{label}: {value}" for label, value in rows if value)


def build_sources(opportunity: Opportunity, chunks: list[StoredChunk]) -> list[Source]:
    sources = [
        Source(
            id=1,
            document_name=LISTING_NAME,
            url=opportunity.source_url,
            page=None,
            text=listing_facts(opportunity),
        )
    ]
    for chunk in chunks:
        sources.append(
            Source(
                id=len(sources) + 1,
                document_name=chunk.document_name,
                url=chunk.url,
                page=chunk.page,
                text=chunk.text,
            )
        )
    return sources


def _escape(text: str) -> str:
    return text.replace("</source>", "</ source>")


def format_sources(sources: list[Source]) -> str:
    blocks = []
    for source in sources:
        page = f' page="{source.page}"' if source.page else ""
        title = source.document_name.replace('"', "'")
        blocks.append(
            f'<source id="{source.id}" document="{title}"{page}>\n{_escape(source.text)}\n</source>'
        )
    return "\n\n".join(blocks)


def format_profile(profile: BusinessProfile) -> str:
    location = profile.location
    rows = [
        ("Business name", profile.business_name),
        ("Industry", profile.industry),
        ("Description", profile.description),
        ("Products and services", ", ".join(profile.products_and_services) or None),
        ("Capabilities", ", ".join(profile.capabilities) or None),
        ("Certifications", ", ".join(profile.certifications) or None),
        ("Areas of interest", ", ".join(profile.areas_of_interest) or None),
        ("NAICS codes", ", ".join(profile.naics_codes) or None),
        ("Employees", profile.size),
        (
            "Location",
            ", ".join(p for p in (location.city, location.state, location.country) if p)
            if location
            else None,
        ),
    ]
    return "\n".join(f"{label}: {value}" for label, value in rows if value)


def cited(sources: list[Source], ids: set[int]) -> list[dict]:
    return [source.to_dict() for source in sources if source.id in ids]
