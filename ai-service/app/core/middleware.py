import logging
import re
import time
import uuid

from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

from app.core.logging import request_id_ctx

logger = logging.getLogger("app.request")

_REQUEST_ID_PATTERN = re.compile(r"^[\w-]{8,64}$")


class RequestContextMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next: RequestResponseEndpoint) -> Response:
        incoming = request.headers.get("x-request-id", "")
        request_id = incoming if _REQUEST_ID_PATTERN.match(incoming) else str(uuid.uuid4())
        # Not reset on exit: the outer error handler runs after this returns and still needs the id.
        request_id_ctx.set(request_id)
        started = time.perf_counter()

        response = await call_next(request)

        response.headers["X-Request-Id"] = request_id
        if request.url.path != "/health":
            logger.info(
                "%s %s %s",
                request.method,
                request.url.path,
                response.status_code,
                extra={"context": {"durationMs": round((time.perf_counter() - started) * 1000, 1)}},
            )
        return response
