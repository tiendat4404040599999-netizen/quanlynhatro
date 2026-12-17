from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.database import get_db
from app.main import create_application
from app.models import Base
from app.utils.seed import seed_all

# Minimal valid 1x1 PNG binary payload (67 bytes)
VALID_1X1_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
    b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.fixture()
def api_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[TestClient, None, None]:
    upload_dir = tmp_path / "test_uploads"
    upload_dir.mkdir(parents=True, exist_ok=True)
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(upload_dir))

    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def _enable_fk(dbapi_connection, _record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    testing_session_local = sessionmaker(
        bind=engine,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    with testing_session_local() as seed_db:
        seed_all(seed_db)

    test_app = create_application()

    def _override_get_db() -> Generator[Session, None, None]:
        db = testing_session_local()
        try:
            yield db
        finally:
            db.close()

    test_app.dependency_overrides[get_db] = _override_get_db

    with TestClient(test_app) as client:
        yield client


def _login_and_get_tokens(client: TestClient, email: str, password: str = "123456") -> dict:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["success"] is True
    return body["data"]


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_openapi_docs_exposes_all_core_endpoints(api_client: TestClient) -> None:
    resp = api_client.get("/api/v1/openapi.json")
    assert resp.status_code == 200
    paths = resp.json()["paths"]

    expected_paths = [
        "/api/v1/health",
        "/api/v1/auth/login",
        "/api/v1/auth/refresh",
        "/api/v1/auth/me",
        "/api/v1/auth/me/profile",
        "/api/v1/auth/me/password",
        "/api/v1/properties",
        "/api/v1/properties/{property_id}",
        "/api/v1/rooms",
        "/api/v1/rooms/bulk",
        "/api/v1/rooms/{room_id}",
        "/api/v1/staff",
        "/api/v1/staff/{staff_id}",
        "/api/v1/staff/{staff_id}/assignments",
        "/api/v1/staff/{staff_id}/status",
        "/api/v1/audit-logs",
        "/api/v1/assets",
        "/api/v1/assets/{asset_id}",
        "/api/v1/assets/{asset_id}/transfer",
        "/api/v1/assets/{asset_id}/condition",
        "/api/v1/uploads",
    ]
    for path in expected_paths:
        assert path in paths, f"Missing OpenAPI path: {path}"


def test_login_all_three_roles_and_profile_lifecycle(api_client: TestClient) -> None:
    landlord_auth = _login_and_get_tokens(api_client, "chutro@smartrent.vn")
    assert landlord_auth["user"]["role"] == "LANDLORD"

    staff_auth = _login_and_get_tokens(api_client, "nhanvien1@smartrent.vn")
    assert staff_auth["user"]["role"] == "STAFF"
    assert staff_auth["user"]["assigned_property_ids"] == [1]

    tenant_auth = _login_and_get_tokens(api_client, "khachthue1@smartrent.vn")
    assert tenant_auth["user"]["role"] == "TENANT"

    # Refresh access token
    refresh_resp = api_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": tenant_auth["refresh_token"]},
    )
    assert refresh_resp.status_code == 200
    new_access_token = refresh_resp.json()["data"]["access_token"]

    # Using access token as refresh token must be rejected
    bad_refresh = api_client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": new_access_token},
    )
    assert bad_refresh.status_code == 401

    # View and update profile
    me_resp = api_client.get("/api/v1/auth/me", headers=_auth_header(new_access_token))
    assert me_resp.status_code == 200
    assert me_resp.json()["data"]["email"] == "khachthue1@smartrent.vn"

    upd_resp = api_client.put(
        "/api/v1/auth/me/profile",
        headers=_auth_header(new_access_token),
        json={"full_name": "Phạm Anh Tuấn (Cập nhật)", "phone": "0904999888"},
    )
    assert upd_resp.status_code == 200
    assert upd_resp.json()["data"]["full_name"] == "Phạm Anh Tuấn (Cập nhật)"

    # Change password and re-login
    pw_resp = api_client.put(
        "/api/v1/auth/me/password",
        headers=_auth_header(new_access_token),
        json={"current_password": "123456", "new_password": "NewPass@2026"},
    )
    assert pw_resp.status_code == 200
    relogin = _login_and_get_tokens(api_client, "khachthue1@smartrent.vn", "NewPass@2026")
    assert relogin["user"]["phone"] == "0904999888"


def test_tenant_is_forbidden_from_all_admin_apis(api_client: TestClient) -> None:
    tenant_token = _login_and_get_tokens(api_client, "khachthue1@smartrent.vn")["access_token"]
    headers = _auth_header(tenant_token)

    admin_endpoints = [
        ("GET", "/api/v1/properties"),
        ("POST", "/api/v1/properties"),
        ("GET", "/api/v1/rooms"),
        ("GET", "/api/v1/staff"),
        ("GET", "/api/v1/audit-logs"),
        ("GET", "/api/v1/assets"),
    ]
    for method, url in admin_endpoints:
        resp = api_client.request(method, url, headers=headers, json={} if method == "POST" else None)
        assert resp.status_code == 403, f"Expected 403 for TENANT on {method} {url}, got {resp.status_code}"
        assert resp.json()["error"]["code"] == "FORBIDDEN"


def test_staff_property_scope_blocks_unassigned_building_and_landlord_endpoints(
    api_client: TestClient,
) -> None:
    # nhanvien1 is assigned ONLY to property_id=1 (Khu trọ Cầu Giấy), NOT property_id=2 (Mỹ Đình)
    staff1_token = _login_and_get_tokens(api_client, "nhanvien1@smartrent.vn")["access_token"]
    headers = _auth_header(staff1_token)

    # Listing properties only returns assigned property_id=1
    prop_list = api_client.get("/api/v1/properties", headers=headers)
    assert prop_list.status_code == 200
    items = prop_list.json()["data"]["items"]
    assert [p["id"] for p in items] == [1]

    # Accessing property 1 works
    assert api_client.get("/api/v1/properties/1", headers=headers).status_code == 200
    assert api_client.get("/api/v1/rooms?property_id=1", headers=headers).status_code == 200

    # Accessing unassigned property 2 must return 403 Forbidden
    assert api_client.get("/api/v1/properties/2", headers=headers).status_code == 403
    assert (
        api_client.put("/api/v1/properties/2", headers=headers, json={"description": "Hack"}).status_code
        == 403
    )
    assert api_client.get("/api/v1/rooms?property_id=2", headers=headers).status_code == 403
    assert api_client.get("/api/v1/assets?property_id=2", headers=headers).status_code == 403

    # Creating room in unassigned property 2 is blocked with 403 Forbidden
    create_unassigned_room = api_client.post(
        "/api/v1/rooms",
        headers=headers,
        json={
            "property_id": 2,
            "room_number": "M999",
            "floor": 2,
            "area_sqm": 25.0,
            "base_rent": "5000000",
            "max_occupants": 2,
        },
    )
    assert create_unassigned_room.status_code == 403

    # Landlord-only operations (create/delete property, staff management, audit logs) return 403 for STAFF
    assert (
        api_client.post(
            "/api/v1/properties",
            headers=headers,
            json={"name": "Khu trọ Mới", "address": "Số 1 Đống Đa, Hà Nội", "total_floors": 3},
        ).status_code
        == 403
    )
    assert api_client.delete("/api/v1/properties/1", headers=headers).status_code == 403
    assert api_client.get("/api/v1/staff", headers=headers).status_code == 403
    assert api_client.get("/api/v1/audit-logs", headers=headers).status_code == 403


def test_properties_and_rooms_crud_with_bulk_create_and_contract_summary(
    api_client: TestClient,
) -> None:
    landlord_token = _login_and_get_tokens(api_client, "chutro@smartrent.vn")["access_token"]
    headers = _auth_header(landlord_token)

    # Filter occupied rooms on property 1 and verify active contract + tenant info attached
    occupied_resp = api_client.get(
        "/api/v1/rooms",
        params={"property_id": 1, "status": "OCCUPIED", "search": "P101"},
        headers=headers,
    )
    assert occupied_resp.status_code == 200
    room_items = occupied_resp.json()["data"]["items"]
    assert len(room_items) == 1
    p101 = room_items[0]
    assert p101["room_number"] == "P101"
    assert p101["current_contract"]["contract_code"] == "HD-CG-101"
    assert p101["current_tenant"]["full_name"] == "Phạm Anh Tuấn"

    # Bulk create rooms P401..P406 on floor 4 of property 1 (total_floors=4)
    bulk_resp = api_client.post(
        "/api/v1/rooms/bulk",
        headers=headers,
        json={
            "property_id": 1,
            "floor": 4,
            "from_number": 401,
            "to_number": 406,
            "prefix": "P",
            "area_sqm": 24.5,
            "base_rent": "4100000",
            "max_occupants": 2,
        },
    )
    assert bulk_resp.status_code == 201, bulk_resp.text
    bulk_data = bulk_resp.json()["data"]
    assert bulk_data["created_count"] == 6
    assert [r["room_number"] for r in bulk_data["rooms"]] == [
        "P401",
        "P402",
        "P403",
        "P404",
        "P405",
        "P406",
    ]

    # Create and delete an empty property as LANDLORD
    new_prop = api_client.post(
        "/api/v1/properties",
        headers=headers,
        json={
            "name": "Khu trọ Thanh Xuân",
            "address": "Số 88 Nguyễn Trãi, Quận Thanh Xuân, Hà Nội",
            "total_floors": 3,
            "default_electricity_price": "3800",
            "default_water_price": "28000",
        },
    )
    assert new_prop.status_code == 201
    new_prop_id = new_prop.json()["data"]["id"]

    del_prop = api_client.delete(f"/api/v1/properties/{new_prop_id}", headers=headers)
    assert del_prop.status_code == 200


def test_staff_management_and_audit_logs_filtering(api_client: TestClient) -> None:
    landlord_token = _login_and_get_tokens(api_client, "chutro@smartrent.vn")["access_token"]
    headers = _auth_header(landlord_token)

    # Create new staff member assigned to property 1 & 2
    create_resp = api_client.post(
        "/api/v1/staff",
        headers=headers,
        json={
            "email": "nhanvien3@smartrent.vn",
            "password": "StaffPassword123",
            "full_name": "Lý Quốc Bảo",
            "phone": "0911222333",
            "assignments": [
                {
                    "property_id": 1,
                    "position": "Kỹ thuật",
                    "salary": "8000000",
                    "permissions": {
                        "collect_payment": False,
                        "record_utilities": True,
                        "handle_tickets": True,
                        "manage_rooms": False,
                    },
                }
            ],
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    new_staff = create_resp.json()["data"]
    staff_id = new_staff["id"]
    assert len(new_staff["assignments"]) == 1

    # Granular permission enforcement: manage_rooms=False prevents creating a room on property 1
    staff3_token = _login_and_get_tokens(
        api_client, "nhanvien3@smartrent.vn", "StaffPassword123"
    )["access_token"]
    denied_room_create = api_client.post(
        "/api/v1/rooms",
        headers=_auth_header(staff3_token),
        json={
            "property_id": 1,
            "room_number": "P409",
            "floor": 4,
            "area_sqm": 20.0,
            "base_rent": "3500000",
            "max_occupants": 2,
        },
    )
    assert denied_room_create.status_code == 403

    # Update assignments to grant manage_rooms=True on property 2
    assign_resp = api_client.put(
        f"/api/v1/staff/{staff_id}/assignments",
        headers=headers,
        json={
            "assignments": [
                {
                    "property_id": 2,
                    "position": "Quản lý cơ sở",
                    "salary": "10500000",
                    "permissions": {
                        "collect_payment": True,
                        "record_utilities": True,
                        "handle_tickets": True,
                        "manage_rooms": True,
                    },
                }
            ]
        },
    )
    assert assign_resp.status_code == 200
    assert assign_resp.json()["data"]["assignments"][0]["property_id"] == 2

    # Lock staff account and verify access is blocked
    lock_resp = api_client.patch(
        f"/api/v1/staff/{staff_id}/status",
        headers=headers,
        json={"is_active": False},
    )
    assert lock_resp.status_code == 200
    assert lock_resp.json()["data"]["is_active"] is False

    locked_me = api_client.get("/api/v1/auth/me", headers=_auth_header(staff3_token))
    assert locked_me.status_code == 403

    # Audit logs filterable by action
    logs_resp = api_client.get(
        "/api/v1/audit-logs",
        params={"action": "LOCK_STAFF"},
        headers=headers,
    )
    assert logs_resp.status_code == 200
    assert logs_resp.json()["data"]["meta"]["total_items"] >= 1


def test_assets_transfer_condition_audit_and_safe_image_upload(api_client: TestClient) -> None:
    landlord_token = _login_and_get_tokens(api_client, "chutro@smartrent.vn")["access_token"]
    headers = _auth_header(landlord_token)

    # Create asset in room 1 (P101 of property 1)
    create_asset_resp = api_client.post(
        "/api/v1/assets",
        headers=headers,
        json={
            "property_id": 1,
            "room_id": 1,
            "code": "TS-P101-FRIDGE",
            "name": "Tủ lạnh Aqua 130L",
            "category": "Điện lạnh",
            "purchase_price": "4200000",
            "condition": "NEW",
        },
    )
    assert create_asset_resp.status_code == 201, create_asset_resp.text
    asset_id = create_asset_resp.json()["data"]["id"]

    # Transfer asset to room 2 (P102), then to building warehouse (target_room_id=None) for repair
    move_to_room2 = api_client.patch(
        f"/api/v1/assets/{asset_id}/transfer",
        headers=headers,
        json={"target_room_id": 2, "notes": "Điều chuyển sang phòng P102"},
    )
    assert move_to_room2.status_code == 200
    assert move_to_room2.json()["data"]["room_id"] == 2
    assert move_to_room2.json()["data"]["room_number"] == "P102"

    move_to_warehouse = api_client.patch(
        f"/api/v1/assets/{asset_id}/transfer",
        headers=headers,
        json={
            "target_room_id": None,
            "condition": "REPAIRING",
            "notes": "Rút về kho bảo hành quạt gió",
        },
    )
    assert move_to_warehouse.status_code == 200
    assert move_to_warehouse.json()["data"]["room_id"] is None
    assert move_to_warehouse.json()["data"]["condition"] == "REPAIRING"

    # Update condition back to GOOD
    cond_resp = api_client.patch(
        f"/api/v1/assets/{asset_id}/condition",
        headers=headers,
        json={"condition": "GOOD", "notes": "Đã bảo hành xong"},
    )
    assert cond_resp.status_code == 200
    assert cond_resp.json()["data"]["condition"] == "GOOD"

    # Verify audit logs recorded TRANSFER_ASSET and UPDATE_ASSET_CONDITION
    transfer_logs = api_client.get(
        "/api/v1/audit-logs",
        params={"action": "TRANSFER_ASSET", "entity_type": "assets"},
        headers=headers,
    )
    assert transfer_logs.status_code == 200
    assert transfer_logs.json()["data"]["meta"]["total_items"] == 2

    # Valid PNG upload (<=5MB)
    upload_ok = api_client.post(
        "/api/v1/uploads",
        headers=headers,
        data={"folder": "assets"},
        files={"file": ("fridge.png", VALID_1X1_PNG, "image/png")},
    )
    assert upload_ok.status_code == 201, upload_ok.text
    uploaded_url = upload_ok.json()["data"]["url"]
    assert uploaded_url.startswith("/uploads/assets/")

    # Static file serving must require JWT (401 without token, 200 with token + nosniff)
    unauth_resp = api_client.get(uploaded_url)
    assert unauth_resp.status_code == 401

    static_resp = api_client.get(uploaded_url, headers=headers)
    assert static_resp.status_code == 200
    assert static_resp.headers.get("x-content-type-options") == "nosniff"

    # Spoofed extension with non-image content must fail with 400
    spoof_resp = api_client.post(
        "/api/v1/uploads",
        headers=headers,
        data={"folder": "assets"},
        files={"file": ("evil.png", b"<script>alert(1)</script>", "image/png")},
    )
    assert spoof_resp.status_code == 400

    # Oversized (>5MB) upload must fail with 400
    oversized_payload = VALID_1X1_PNG + (b"\x00" * (5 * 1024 * 1024 + 10))
    large_resp = api_client.post(
        "/api/v1/uploads",
        headers=headers,
        data={"folder": "assets"},
        files={"file": ("huge.png", oversized_payload, "image/png")},
    )
    assert large_resp.status_code == 400
