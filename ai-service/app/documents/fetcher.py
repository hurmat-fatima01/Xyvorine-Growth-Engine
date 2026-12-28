"""Downloads attachments without letting a listing point the service at internal hosts."""

import asyncio
import ipaddress
import re
import socket
from dataclasses import dataclass
from urllib.parse import unquote, urljoin, urlsplit

import httpx

MAX_REDIRECTS = 5
_FILENAME = re.compile(r"filename\*?=(?:UTF-8'')?\"?([^\";]+)\"?", re.IGNORECASE)


class FetchError(Exception):
    """The document could not be downloaded; the message is safe to show to users."""


@dataclass
class FetchedDocument:
    url: str
    content: bytes
    content_type: str
    filename: str


async def resolve_host(host: str, port: int) -> list[str]:
    infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return [info[4][0] for info in infos]


async def _assert_public_host(url: str) -> None:
    parts = urlsplit(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise FetchError("Unsupported link")
    port = parts.port or (443 if parts.scheme == "https" else 80)
    try:
        addresses = await resolve_host(parts.hostname, port)
    except socket.gaierror as exc:
        raise FetchError("The document host could not be found") from exc

    # Every address must be public: a host that also resolves privately could be rebound.
    if not addresses or not all(ipaddress.ip_address(a).is_global for a in addresses):
        raise FetchError("The document host is not publicly reachable")


def _filename(response: httpx.Response, url: str) -> str:
    if match := _FILENAME.search(response.headers.get("content-disposition", "")):
        return unquote(match.group(1)).strip()
    return unquote(urlsplit(url).path.rsplit("/", 1)[-1])


async def fetch_document(
    client: httpx.AsyncClient, url: str, *, max_bytes: int, timeout_seconds: float
) -> FetchedDocument:
    current = url
    for _ in range(MAX_REDIRECTS + 1):
        await _assert_public_host(current)
        try:
            async with client.stream("GET", current, timeout=timeout_seconds) as response:
                if response.is_redirect:
                    location = response.headers.get("location")
                    if not location:
                        raise FetchError("The document link redirected nowhere")
                    current = urljoin(current, location)
                    continue
                if response.status_code >= 400:
                    raise FetchError(f"The document host responded with {response.status_code}")

                declared = int(response.headers.get("content-length") or 0)
                if declared > max_bytes:
                    raise FetchError("The document is too large to process")

                body = bytearray()
                async for piece in response.aiter_bytes():
                    body.extend(piece)
                    if len(body) > max_bytes:
                        raise FetchError("The document is too large to process")

                content_type = response.headers.get("content-type", "").split(";")[0].strip()
                return FetchedDocument(
                    url=current,
                    content=bytes(body),
                    content_type=content_type.lower(),
                    filename=_filename(response, current),
                )
        except httpx.TimeoutException as exc:
            raise FetchError("The document download timed out") from exc
        except httpx.HTTPError as exc:
            raise FetchError("The document could not be downloaded") from exc
    raise FetchError("The document link redirected too many times")
