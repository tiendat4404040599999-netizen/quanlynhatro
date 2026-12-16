from fastapi.testclient import TestClient

from app.core.security import UserRole, create_access_token, decode_token, hash_password, verify_password
from app.main import app

client = TestClient(app)


def test_health_endpoint_returns_connected_status() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200

    body = response.json()
    assert body["success"] is True
    assert body["message"] == "Hệ thống hoạt động bình thường"
    assert body["data"]["status"] == "healthy"
    assert body["data"]["database"] == "connected"
    assert body["data"]["database_dialect"] == "sqlite"
    assert body["data"]["service"] == "SmartRent API"


def test_swagger_docs_accessible() -> None:
    response = client.get("/docs")
    assert response.status_code == 200
    assert "Swagger UI" in response.text


def test_not_found_uses_unified_error_envelope() -> None:
    response = client.get("/api/v1/non-existent-route")
    assert response.status_code == 404

    body = response.json()
    assert body["success"] is False
    assert body["error"]["code"] == "NOT_FOUND"
    assert isinstance(body["error"]["message"], str)
    assert body["error"]["details"] == []


def test_password_hashing_and_jwt_roundtrip() -> None:
    hashed = hash_password("SmartRent@2026")
    assert hashed != "SmartRent@2026"
    assert verify_password("SmartRent@2026", hashed) is True
    assert verify_password("WrongPassword", hashed) is False

    token = create_access_token(
        subject="user-1",
        role=UserRole.LANDLORD,
        extra_claims={"assigned_property_ids": []},
    )
    claims = decode_token(token)
    assert claims["sub"] == "user-1"
    assert claims["role"] == "LANDLORD"
    assert claims["type"] == "access"
