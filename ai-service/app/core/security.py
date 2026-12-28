import hmac
from typing import Annotated

from fastapi import Depends, Header

from app.core.config import Settings, get_settings
from app.core.errors import ServiceError


def require_internal_key(
    settings: Annotated[Settings, Depends(get_settings)],
    x_internal_key: Annotated[str | None, Header()] = None,
) -> None:
    expected = settings.internal_api_key.get_secret_value()
    if not x_internal_key or not hmac.compare_digest(x_internal_key, expected):
        raise ServiceError(401, "UNAUTHORIZED", "Invalid or missing internal API key")
