import os

import pytest
from fastapi.testclient import TestClient

INTERNAL_KEY = "test-internal-key-that-is-long-enough-123"

os.environ.update(
    {
        "ENVIRONMENT": "test",
        "INTERNAL_API_KEY": INTERNAL_KEY,
        "GEMINI_API_KEY": "test-gemini-key",
        "MONGODB_URI": "mongodb://127.0.0.1:1",
    }
)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def client() -> TestClient:
    from app.main import create_app

    with TestClient(create_app()) as test_client:
        yield test_client


@pytest.fixture
def auth_headers() -> dict[str, str]:
    return {"X-Internal-Key": INTERNAL_KEY}
