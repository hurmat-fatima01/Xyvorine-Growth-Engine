import httpx
import pytest

from app.documents import fetcher
from app.documents.fetcher import FetchError, fetch_document

pytestmark = pytest.mark.anyio

PUBLIC = {"files.example.gov": ["93.184.216.34"], "cdn.example.com": ["93.184.216.35"]}


@pytest.fixture(autouse=True)
def fake_dns(monkeypatch):
    async def resolve(host: str, port: int) -> list[str]:
        if host in PUBLIC:
            return PUBLIC[host]
        if host == "internal.example.gov":
            return ["10.0.0.5"]
        return [host]

    monkeypatch.setattr(fetcher, "resolve_host", resolve)


def client_for(handler) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.MockTransport(handler), follow_redirects=False)


async def fetch(client, url, max_bytes=1024):
    return await fetch_document(client, url, max_bytes=max_bytes, timeout_seconds=5)


@pytest.mark.parametrize(
    "url",
    [
        "http://127.0.0.1/admin",
        "http://169.254.169.254/latest/meta-data",
        "https://internal.example.gov/file.pdf",
        "file:///etc/passwd",
    ],
)
async def test_rejects_non_public_targets(url):
    async with client_for(lambda request: httpx.Response(200, content=b"secret")) as client:
        with pytest.raises(FetchError):
            await fetch(client, url)


async def test_checks_every_redirect_hop():
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(302, headers={"location": "http://127.0.0.1:8000/v1/status"})

    async with client_for(handler) as client:
        with pytest.raises(FetchError, match="not publicly reachable"):
            await fetch(client, "https://files.example.gov/doc")


async def test_follows_public_redirects_and_reads_filename():
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.host == "files.example.gov":
            return httpx.Response(303, headers={"location": "https://cdn.example.com/abc"})
        return httpx.Response(
            200,
            content=b"%PDF-1.4 body",
            headers={
                "content-type": "application/pdf",
                "content-disposition": 'attachment; filename="RFP Package.pdf"',
            },
        )

    async with client_for(handler) as client:
        document = await fetch(client, "https://files.example.gov/download/1")
    assert document.url == "https://cdn.example.com/abc"
    assert document.filename == "RFP Package.pdf"
    assert document.content_type == "application/pdf"


async def test_stops_reading_oversized_documents():
    async with client_for(lambda request: httpx.Response(200, content=b"x" * 5000)) as client:
        with pytest.raises(FetchError, match="too large"):
            await fetch(client, "https://files.example.gov/big", max_bytes=1000)


async def test_reports_http_errors():
    async with client_for(lambda request: httpx.Response(404)) as client:
        with pytest.raises(FetchError, match="404"):
            await fetch(client, "https://files.example.gov/missing")
