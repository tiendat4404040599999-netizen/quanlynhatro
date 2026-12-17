from collections.abc import Generator
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.database import get_db
from app.main import create_application
from app.models import (
    Base,
    Contract,
    Invoice,
    Property,
    Room,
    SupportTicket,
    Tenant,
    User,
)
from app.models.enums import RoomStatus
from app.utils.seed import seed_all


@pytest.fixture()
def core_ctx(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[tuple[TestClient, sessionmaker], None, None]:
    upload_dir = tmp_path / "core_flow_uploads"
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
        yield client, testing_session_local


def _login(client: TestClient, email: str, password: str = "123456") -> dict[str, str]:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['data']['access_token']}"}


def test_rbac_and_anti_idor_protection(
    core_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, session_factory = core_ctx
    t1_headers = _login(client, "khachthue1@smartrent.vn")
    staff1_headers = _login(client, "nhanvien1@smartrent.vn")

    with session_factory() as db:
        prop2 = db.scalar(select(Property).where(Property.name == "Chung cư mini Mỹ Đình"))
        assert prop2 is not None
        room_p2 = db.scalar(select(Room).where(Room.property_id == prop2.id))
        assert room_p2 is not None

        t2_user = db.scalar(select(User).where(User.email == "khachthue2@smartrent.vn"))
        assert t2_user is not None
        t2_profile = db.scalar(select(Tenant).where(Tenant.user_id == t2_user.id))
        assert t2_profile is not None
        t2_contract = db.scalar(select(Contract).where(Contract.tenant_id == t2_profile.id))
        t2_invoice = db.scalar(select(Invoice).where(Invoice.tenant_id == t2_profile.id))
        t2_ticket = db.scalar(select(SupportTicket).where(SupportTicket.tenant_id == t2_profile.id))
        assert t2_contract is not None and t2_invoice is not None and t2_ticket is not None

    # 1. TENANT blocked from administrative endpoints
    for method, url in [
        ("GET", "/api/v1/properties"),
        ("GET", "/api/v1/staff"),
        ("GET", "/api/v1/audit-logs"),
        ("GET", "/api/v1/reports/dashboard"),
        ("POST", "/api/v1/invoices/generate"),
    ]:
        resp = client.request(method, url, headers=t1_headers)
        assert resp.status_code == 403, f"Expected 403 for TENANT on {method} {url}, got {resp.status_code}"

    # 2. STAFF (assigned to Property 1 only) blocked from Landlord-only & Property 2 data
    assert client.get("/api/v1/staff", headers=staff1_headers).status_code == 403
    assert client.get("/api/v1/audit-logs", headers=staff1_headers).status_code == 403
    assert client.get(f"/api/v1/properties/{prop2.id}", headers=staff1_headers).status_code == 403
    assert client.get(f"/api/v1/rooms/{room_p2.id}", headers=staff1_headers).status_code == 403

    # 3. Anti-IDOR between TENANT 1 and TENANT 2
    assert client.get(f"/api/v1/tenant/contracts/{t2_contract.id}", headers=t1_headers).status_code in (403, 404)
    assert client.get(f"/api/v1/tenant/invoices/{t2_invoice.id}", headers=t1_headers).status_code in (403, 404)
    assert (
        client.post(
            f"/api/v1/tenant/invoices/{t2_invoice.id}/submit-payment",
            headers=t1_headers,
            json={"payment_proof_url": "/uploads/payments/fake.png"},
        ).status_code
        in (403, 404)
    )
    assert client.get(f"/api/v1/tickets/{t2_ticket.id}", headers=t1_headers).status_code in (403, 404)
    assert (
        client.post(
            f"/api/v1/tickets/{t2_ticket.id}/rate",
            headers=t1_headers,
            json={"rating": 1},
        ).status_code
        in (403, 404)
    )


def test_utilities_batch_invoice_vietqr_and_termination_settlement(
    core_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, session_factory = core_ctx
    landlord_headers = _login(client, "chutro@smartrent.vn")

    with session_factory() as db:
        prop1 = db.scalar(select(Property).where(Property.name == "Khu trọ Cầu Giấy"))
        assert prop1 is not None
        available_room = db.scalar(
            select(Room).where(Room.property_id == prop1.id, Room.status == RoomStatus.AVAILABLE)
        )
        assert available_room is not None

    # Create a fresh tenant and active contract on the available room
    tenant_resp = client.post(
        "/api/v1/tenants",
        headers=landlord_headers,
        json={
            "full_name": "Lê Minh Khoa",
            "email": "leminhkhoa.test@smartrent.vn",
            "phone": "0988777666",
            "password": "ClientGenPass#2026",
            "id_card_number": "001099012345",
            "temporary_residence_status": "PENDING",
        },
    )
    assert tenant_resp.status_code == 201, tenant_resp.text
    tenant_id = tenant_resp.json()["data"]["id"]

    start_d = date.today().replace(day=1)
    end_d = start_d + timedelta(days=365)
    contract_resp = client.post(
        "/api/v1/contracts",
        headers=landlord_headers,
        json={
            "room_id": available_room.id,
            "tenant_id": tenant_id,
            "co_tenants_json": [],
            "start_date": start_d.isoformat(),
            "end_date": end_d.isoformat(),
            "monthly_rent": 4500000,
            "deposit_amount": 4500000,
            "payment_day": 5,
            "electricity_price": 3500,
            "water_price": 25000,
            "service_fees_json": {"wifi": 100000, "rac": 50000},
        },
    )
    assert contract_resp.status_code == 201, contract_resp.text
    contract_id = contract_resp.json()["data"]["id"]

    target_month = (start_d + timedelta(days=35)).strftime("%Y-%m")

    # Negative utility reading check must fail validation (422)
    invalid_util_resp = client.post(
        "/api/v1/utilities/bulk",
        headers=landlord_headers,
        json={
            "property_id": prop1.id,
            "month": target_month,
            "readings": [
                {
                    "room_id": available_room.id,
                    "elec_old": 200,
                    "elec_new": 180,
                    "water_old": 20,
                    "water_new": 25,
                }
            ],
        },
    )
    assert invalid_util_resp.status_code == 422, invalid_util_resp.text

    # Valid utility reading: 100 kWh elec (350,000) + 4 m3 water (100,000)
    util_resp = client.post(
        "/api/v1/utilities/bulk",
        headers=landlord_headers,
        json={
            "property_id": prop1.id,
            "month": target_month,
            "readings": [
                {
                    "room_id": available_room.id,
                    "elec_old": 100,
                    "elec_new": 200,
                    "water_old": 10,
                    "water_new": 14,
                }
            ],
        },
    )
    assert util_resp.status_code == 201, util_resp.text
    assert util_resp.json()["data"][0]["elec_used"] == 100
    assert util_resp.json()["data"][0]["water_used"] == 4

    # Batch invoice generation for target_month
    gen_resp = client.post(
        "/api/v1/invoices/generate",
        headers=landlord_headers,
        json={
            "month": target_month,
            "property_id": prop1.id,
            "other_fees": 50000,
            "discount": 100000,
            "skip_existing": True,
        },
    )
    assert gen_resp.status_code == 201, gen_resp.text
    generated = [
        inv for inv in gen_resp.json()["data"]["invoices"] if inv["contract_id"] == contract_id
    ]
    assert len(generated) == 1
    inv = generated[0]
    # Expected = 4,500,000 + 350,000 + 100,000 + 150,000 + 50,000 - 100,000 = 5,050,000
    assert Decimal(str(inv["total_amount"])) == Decimal("5050000.00")
    assert inv["qr_url"] is not None
    assert "https://img.vietqr.io/image/" in inv["qr_url"]
    assert inv["invoice_code"] in inv["qr_url"]

    # Partial payment of 1,050,000 leaves 4,000,000 unpaid debt
    pay_resp = client.post(
        f"/api/v1/invoices/{inv['id']}/confirm-payment",
        headers=landlord_headers,
        json={"amount": 1050000, "payment_note": "Thanh toán trước một phần"},
    )
    assert pay_resp.status_code == 200, pay_resp.text
    assert pay_resp.json()["data"]["status"] == "PARTIAL"
    assert Decimal(str(pay_resp.json()["data"]["remaining_amount"])) == Decimal("4000000.00")

    # Terminate contract: deposit (4,500,000) - unpaid debt (4,000,000) - damage (200,000) = 300,000 refund
    term_resp = client.post(
        f"/api/v1/contracts/{contract_id}/terminate",
        headers=landlord_headers,
        json={
            "damage_deduction": 200000,
            "other_deduction": 0,
            "notes": "Khấu trừ sửa khóa phòng",
        },
    )
    assert term_resp.status_code == 200, term_resp.text
    settlement = term_resp.json()["data"]
    assert Decimal(str(settlement["deposit_amount"])) == Decimal("4500000.00")
    assert Decimal(str(settlement["unpaid_invoices_total"])) == Decimal("4000000.00")
    assert Decimal(str(settlement["refund_amount"])) == Decimal("300000.00")
    assert settlement["contract"]["status"] == "TERMINATED"

    # Room becomes AVAILABLE again
    room_check = client.get(f"/api/v1/rooms/{available_room.id}", headers=landlord_headers)
    assert room_check.status_code == 200
    assert room_check.json()["data"]["status"] == "AVAILABLE"


def test_cross_role_ticket_and_payment_notification_workflow(
    core_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, _ = core_ctx
    t1_headers = _login(client, "khachthue1@smartrent.vn")
    landlord_headers = _login(client, "chutro@smartrent.vn")

    # 1. Tenant creates a maintenance ticket
    create_ticket = client.post(
        "/api/v1/tickets",
        headers=t1_headers,
        json={
            "category": "MAINTENANCE",
            "priority": "HIGH",
            "title": "Bình nóng lạnh không vào điện",
            "description": "Từ tối qua bật aptomat bình nóng lạnh không sáng đèn.",
            "images_json": [],
        },
    )
    assert create_ticket.status_code == 201, create_ticket.text
    ticket_id = create_ticket.json()["data"]["id"]

    # 2. Landlord receives unread notification & resolves ticket
    ll_notifs = client.get("/api/v1/notifications?page=1&page_size=20", headers=landlord_headers)
    assert ll_notifs.status_code == 200
    assert ll_notifs.json()["data"]["unread_count"] >= 1

    resolve_resp = client.patch(
        f"/api/v1/tickets/{ticket_id}",
        headers=landlord_headers,
        json={
            "status": "RESOLVED",
            "resolution_note": "Đã thay aptomat mới, kiểm tra an toàn điện.",
            "create_expense": True,
            "expense_amount": 180000,
        },
    )
    assert resolve_resp.status_code == 200, resolve_resp.text
    assert resolve_resp.json()["data"]["status"] == "RESOLVED"
    assert resolve_resp.json()["data"]["created_expense_id"] is not None

    # 3. Tenant sees RESOLVED ticket & submits 5-star rating
    rate_resp = client.post(
        f"/api/v1/tickets/{ticket_id}/rate",
        headers=t1_headers,
        json={"rating": 5, "comment": "Xử lý rất nhanh và nhiệt tình!"},
    )
    assert rate_resp.status_code == 200, rate_resp.text
    assert rate_resp.json()["data"]["tenant_rating"] == 5
    assert rate_resp.json()["data"]["tenant_feedback"] == "Xử lý rất nhanh và nhiệt tình!"
