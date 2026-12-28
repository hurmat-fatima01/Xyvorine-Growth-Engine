import httpx
import pytest

from app.core.deps import get_http, get_llm, get_store
from app.documents import fetcher
from app.services.opportunity_ai import (
    AnalysisOutput,
    ChatOutput,
    CitedText,
    Eligibility,
    FitOutput,
    KeyDate,
    PlanOutput,
    PlanTask,
    RequiredDocument,
)
from tests.helpers import FakeLlm, FakeStore, make_docx

OPPORTUNITY_ID = "6b259ea93b569a51d8f31483"


def opportunity(**overrides) -> dict:
    return {
        "id": OPPORTUNITY_ID,
        "source": "sam_gov",
        "type": "contract",
        "title": "Network Security Services",
        "agency": "DEPT OF DEFENSE",
        "closeDate": "2027-01-15T22:00:00.000Z",
        "setAside": "Total Small Business Set-Aside",
        "description": "The Army needs managed network security services for three bases.",
        "sourceUrl": "https://sam.gov/opp/abc/view",
        "documents": [
            {"name": "Attachment 1", "url": "https://files.example.gov/sow"},
            {"name": "Site photo", "url": "https://files.example.gov/photo"},
        ],
        **overrides,
    }


def document_host(request: httpx.Request) -> httpx.Response:
    if request.url.path == "/sow":
        return httpx.Response(
            200,
            content=make_docx(["Offerors must be registered in SAM.gov.", "Quotes due Jan 15."]),
            headers={"content-disposition": 'attachment; filename="Statement of Work.docx"'},
        )
    return httpx.Response(200, content=b"\x89PNG\r\n\x1a\n", headers={"content-type": "image/png"})


@pytest.fixture
def fakes(client, monkeypatch):
    async def resolve(host, port):
        return ["93.184.216.34"]

    monkeypatch.setattr(fetcher, "resolve_host", resolve)
    store, llm = FakeStore(), FakeLlm()
    http = httpx.AsyncClient(transport=httpx.MockTransport(document_host))
    overrides = client.app.dependency_overrides
    overrides[get_store] = lambda: store
    overrides[get_llm] = lambda: llm
    overrides[get_http] = lambda: http
    yield store, llm
    overrides.clear()


def test_endpoints_require_the_internal_key(client):
    response = client.post(f"/v1/opportunities/{OPPORTUNITY_ID}/index", json={})
    assert response.status_code == 401


def test_rejects_a_body_for_a_different_opportunity(client, auth_headers, fakes):
    response = client.post(
        f"/v1/opportunities/{'a' * 24}/index",
        json={"opportunity": opportunity()},
        headers=auth_headers,
    )
    assert response.status_code == 400


def test_indexes_listing_and_supported_documents(client, auth_headers, fakes):
    store, llm = fakes
    response = client.post(
        f"/v1/opportunities/{OPPORTUNITY_ID}/index",
        json={"opportunity": opportunity()},
        headers=auth_headers,
    )
    assert response.status_code == 200
    index = response.json()["data"]["index"]
    statuses = {doc["name"]: doc["status"] for doc in index["documents"]}
    assert statuses == {
        "Opportunity listing": "indexed",
        # Generic SAM.gov names are replaced with the downloaded file name.
        "Statement of Work.docx": "indexed",
        "Site photo": "skipped",
    }
    skipped = next(doc for doc in index["documents"] if doc["status"] == "skipped")
    assert "not supported" in skipped["reason"]
    assert index["chunkCount"] == 2
    assert all("embedding" in chunk for chunk in store.chunks[OPPORTUNITY_ID])
    assert llm.embedded[0].startswith("Network Security Services\nOpportunity listing")


def test_skips_a_document_repeated_in_another_format(client, auth_headers, fakes):
    store, _ = fakes
    docs = [
        {"name": "Notice.docx", "url": "https://files.example.gov/sow"},
        {"name": "Notice copy.docx", "url": "https://files.example.gov/sow?copy=1"},
    ]
    response = client.post(
        f"/v1/opportunities/{OPPORTUNITY_ID}/index",
        json={"opportunity": opportunity(documents=docs)},
        headers=auth_headers,
    )
    documents = response.json()["data"]["index"]["documents"]
    assert [d["status"] for d in documents] == ["indexed", "indexed", "skipped"]
    assert documents[2]["reason"] == "Same content as Notice.docx"
    assert {c["url"] for c in store.chunks[OPPORTUNITY_ID]} == {
        "https://sam.gov/opp/abc/view",
        "https://files.example.gov/sow",
    }


def test_reuses_an_unchanged_index(client, auth_headers, fakes):
    _, llm = fakes
    url = f"/v1/opportunities/{OPPORTUNITY_ID}/index"
    body = {"opportunity": opportunity()}
    first = client.post(url, json=body, headers=auth_headers).json()["data"]
    second = client.post(url, json=body, headers=auth_headers).json()["data"]
    assert first["usage"] and second["usage"] == []
    assert len(llm.embedded) == 2

    changed = {"opportunity": opportunity(description="Updated scope of work.")}
    third = client.post(url, json=changed, headers=auth_headers).json()["data"]
    assert third["usage"]


def test_index_status_is_404_before_indexing(client, auth_headers, fakes):
    response = client.get(f"/v1/opportunities/{OPPORTUNITY_ID}/index", headers=auth_headers)
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_INDEXED"


def test_analysis_returns_cited_structured_output(client, auth_headers, fakes):
    _, llm = fakes
    llm.outputs[AnalysisOutput] = AnalysisOutput(
        summary="The Army is buying network security services.",
        summary_sources=[1, 2],
        key_dates=[
            KeyDate(label="Quotes due", date="2027-01-15", details="Jan 15", sources=[3, 99])
        ],
        requirements=[CitedText(text="Register in SAM.gov.", sources=[3])],
        required_documents=[RequiredDocument(name="Quote", details="", sources=[])],
        eligibility=Eligibility(
            summary="Small businesses only.",
            who_can_apply=[CitedText(text="Small businesses", sources=[1])],
            restrictions=[],
        ),
        next_steps=["Confirm SAM.gov registration."],
        missing_information=["Evaluation criteria are not stated."],
    )
    response = client.post(
        f"/v1/opportunities/{OPPORTUNITY_ID}/analysis",
        json={"opportunity": opportunity()},
        headers=auth_headers,
    )
    assert response.status_code == 200
    data = response.json()["data"]

    # Source numbers the model invented are dropped.
    assert data["analysis"]["keyDates"][0]["sources"] == [3]
    assert [s["id"] for s in data["sources"]] == [1, 2, 3]
    assert data["sources"][0]["documentName"] == "Opportunity listing"
    assert data["sources"][2]["documentName"] == "Statement of Work.docx"
    assert [u["model"] for u in data["usage"]] == ["fake-embedding", "fake-chat"]

    prompt = llm.prompts[0]
    assert '<source id="1" document="Opportunity listing">' in prompt
    assert "Set-aside: Total Small Business Set-Aside" in prompt
    assert "Offerors must be registered in SAM.gov." in prompt


def test_chat_uses_history_profile_and_inline_citations(client, auth_headers, fakes):
    _, llm = fakes
    llm.outputs[ChatOutput] = ChatOutput(
        answer="Quotes are due January 15 [3]. The set-aside favors small firms [1, 2].",
        sources=[],
    )
    response = client.post(
        f"/v1/opportunities/{OPPORTUNITY_ID}/chat",
        json={
            "opportunity": opportunity(),
            "question": "When are quotes due?",
            "history": [
                {"role": "user", "content": "What is this about?"},
                {"role": "assistant", "content": "Network security [1]."},
            ],
            "profile": {"businessName": "Acme Cyber", "certifications": ["8(a)"]},
        },
        headers=auth_headers,
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert [s["id"] for s in data["sources"]] == [1, 2, 3]
    assert [m.role for m in llm.histories[0]] == ["user", "assistant"]
    assert "<business_profile>" in llm.prompts[0]
    assert "Certifications: 8(a)" in llm.prompts[0]


def test_chat_validates_the_question(client, auth_headers, fakes):
    response = client.post(
        f"/v1/opportunities/{OPPORTUNITY_ID}/chat",
        json={"opportunity": opportunity(), "question": ""},
        headers=auth_headers,
    )
    assert response.status_code == 422


PROFILE = {
    "businessName": "Acme Cyber",
    "industry": "Cybersecurity",
    "productsAndServices": ["Managed security services"],
    "certifications": ["HUBZone"],
}


def test_fit_requires_a_profile(client, auth_headers, fakes):
    response = client.post(
        f"/v1/opportunities/{OPPORTUNITY_ID}/fit",
        json={"opportunity": opportunity()},
        headers=auth_headers,
    )
    assert response.status_code == 422


def test_fit_returns_level_and_cited_points(client, auth_headers, fakes):
    _, llm = fakes
    llm.outputs[FitOutput] = FitOutput(
        level="possible",
        summary="The scope matches, but registration must be confirmed.",
        strengths=[CitedText(text="Network security is your core service.", sources=[1, 42])],
        gaps=[CitedText(text="SAM.gov registration is required.", sources=[3])],
        verify=["Is the work limited to small businesses?"],
    )
    response = client.post(
        f"/v1/opportunities/{OPPORTUNITY_ID}/fit",
        json={"opportunity": opportunity(), "profile": PROFILE},
        headers=auth_headers,
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert data["fit"]["level"] == "possible"
    assert data["fit"]["strengths"][0]["sources"] == [1]
    assert [s["id"] for s in data["sources"]] == [1, 3]
    assert "Business name: Acme Cyber" in llm.prompts[0]


def test_action_plan_returns_ordered_tasks(client, auth_headers, fakes):
    _, llm = fakes
    llm.outputs[PlanOutput] = PlanOutput(
        tasks=[
            PlanTask(
                title="Confirm SAM.gov registration",
                details="Offerors must be registered.",
                category="registration",
                days_before_deadline=30,
                sources=[3],
            ),
            PlanTask(
                title="Submit the quote",
                details="Send it before the deadline.",
                category="submission",
                days_before_deadline=-2,
                sources=[],
            ),
            PlanTask(
                title="  ", details="", category="documents", days_before_deadline=None, sources=[]
            ),
        ]
    )
    response = client.post(
        f"/v1/opportunities/{OPPORTUNITY_ID}/action-plan",
        json={"opportunity": opportunity()},
        headers=auth_headers,
    )
    assert response.status_code == 200
    tasks = response.json()["data"]["tasks"]
    assert [t["title"] for t in tasks] == ["Confirm SAM.gov registration", "Submit the quote"]
    assert tasks[1]["daysBeforeDeadline"] == 0
    assert "application deadline is 2027-01-15" in llm.prompts[0]
    assert "No business profile was provided." in llm.prompts[0]
    assert "<existing_tasks>" not in llm.prompts[0]


def test_action_plan_lists_tasks_already_on_the_plan(client, auth_headers, fakes):
    _, llm = fakes
    llm.outputs[PlanOutput] = PlanOutput(tasks=[])
    response = client.post(
        f"/v1/opportunities/{OPPORTUNITY_ID}/action-plan",
        json={
            "opportunity": opportunity(),
            "existingTasks": ["Confirm SAM.gov registration", " ", "Call our bonding agent"],
        },
        headers=auth_headers,
    )
    assert response.status_code == 200
    assert (
        "<existing_tasks>\n- Confirm SAM.gov registration\n- Call our bonding agent\n"
        "</existing_tasks>" in llm.prompts[0]
    )


def test_embeddings_endpoint(client, auth_headers, fakes):
    _, llm = fakes
    response = client.post(
        "/v1/embeddings",
        json={"texts": ["cyber " * 3000, "grant"], "taskType": "RETRIEVAL_QUERY"},
        headers=auth_headers,
    )
    assert response.status_code == 200
    data = response.json()["data"]
    assert len(data["vectors"]) == 2
    assert len(llm.embedded[0]) == 8000


def test_embeddings_reject_too_many_texts(client, auth_headers, fakes):
    response = client.post(
        "/v1/embeddings",
        json={"texts": ["x"] * 101, "taskType": "RETRIEVAL_DOCUMENT"},
        headers=auth_headers,
    )
    assert response.status_code == 422
