def test_health_is_public(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"data": {"status": "ok"}}


def test_status_requires_internal_key(client):
    response = client.get("/v1/status")
    assert response.status_code == 401
    body = response.json()["error"]
    assert body["code"] == "UNAUTHORIZED"
    assert body["requestId"]


def test_status_rejects_wrong_key(client):
    response = client.get("/v1/status", headers={"X-Internal-Key": "x" * 40})
    assert response.status_code == 401


def test_status_accepts_valid_key(client, auth_headers):
    response = client.get("/v1/status", headers=auth_headers)
    assert response.status_code == 200
    assert response.json()["data"]["authenticated"] is True


def test_request_id_is_propagated(client):
    response = client.get("/health", headers={"X-Request-Id": "node-req-123456"})
    assert response.headers["x-request-id"] == "node-req-123456"


def test_unknown_route_returns_structured_404(client):
    response = client.get("/does-not-exist")
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "NOT_FOUND"
