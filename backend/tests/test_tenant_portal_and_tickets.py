from collections.abc import Generator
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
from app.models import Base, Contract, Expense, Invoice, Notification, SupportTicket, Tenant, User
from app.utils.seed import seed_all


@pytest.fixture()
def portal_ctx(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[tuple[TestClient, sessionmaker], None, None]:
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
        yield client, testing_session_local


def _login(client: TestClient, email: str, password: str = "123456") -> dict[str, str]:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return {"Authorization": f"Bearer {resp.json()['data']['access_token']}"}


def test_tenant_portal_overview_contracts_invoices_and_submit_payment(
    portal_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, _ = portal_ctx
    t1_headers = _login(client, "khachthue1@smartrent.vn")
    staff1_headers = _login(client, "nhanvien1@smartrent.vn")
    landlord_headers = _login(client, "chutro@smartrent.vn")

    # 1. Overview
    ov_resp = client.get("/api/v1/tenant/overview", headers=t1_headers)
    assert ov_resp.status_code == 200, ov_resp.text
    ov = ov_resp.json()["data"]
    assert ov["full_name"] == "Phạm Anh Tuấn"
    assert ov["current_room"]["room_number"] == "P101"
    assert ov["property"]["name"] == "Khu trọ Cầu Giấy"
    assert ov["landlord_contact"]["email"] == "chutro@smartrent.vn"
    assert any(s["email"] == "nhanvien1@smartrent.vn" for s in ov["staff_contacts"])
    assert ov["open_tickets_count"] >= 1

    # 2. Contracts (only khachthue1's contract)
    contracts_resp = client.get("/api/v1/tenant/contracts", headers=t1_headers)
    assert contracts_resp.status_code == 200
    contracts_items = contracts_resp.json()["data"]["items"]
    assert len(contracts_items) == 1
    assert contracts_items[0]["contract_code"] == "HD-CG-101"
    assert len(contracts_items[0]["handover_assets_json"]) == 4

    # 3. Invoices with utility reading, VietQR, and 6-month consumption history
    inv_resp = client.get("/api/v1/tenant/invoices", headers=t1_headers)
    assert inv_resp.status_code == 200, inv_resp.text
    inv_data = inv_resp.json()["data"]
    assert len(inv_data["items"]) == 3
    assert len(inv_data["utility_history_6_months"]) == 6
    for inv in inv_data["items"]:
        assert inv["room_number"] == "P101"
        assert inv["utility_reading"] is not None
        assert inv["qr_url"].startswith("https://img.vietqr.io/image/")

    # Pick an unpaid/pending invoice of khachthue1 and submit payment proof
    target_inv = next(i for i in inv_data["items"] if i["status"] != "PAID")
    submit_resp = client.post(
        f"/api/v1/tenant/invoices/{target_inv['id']}/submit-payment",
        headers=t1_headers,
        json={
            "payment_proof_url": "/uploads/payments/p101_transfer.jpg",
            "note": "Đã chuyển khoản qua Vietcombank lúc 21:00",
        },
    )
    assert submit_resp.status_code == 200, submit_resp.text
    submitted = submit_resp.json()["data"]
    assert submitted["status"] == "PENDING_CONFIRM"
    assert submitted["payment_proof_url"] == "/uploads/payments/p101_transfer.jpg"

    # Landlord and assigned Staff1 both receive PAYMENT notification
    landlord_notifs = client.get("/api/v1/notifications", headers=landlord_headers).json()["data"]
    assert any(
        target_inv["invoice_code"] in n["title"] and n["type"] == "PAYMENT"
        for n in landlord_notifs["items"]
    )
    staff1_notifs = client.get("/api/v1/notifications", headers=staff1_headers).json()["data"]
    assert any(
        target_inv["invoice_code"] in n["title"] and n["type"] == "PAYMENT"
        for n in staff1_notifs["items"]
    )


def test_two_way_ticket_lifecycle_linked_expense_notifications_and_rating(
    portal_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, session_factory = portal_ctx
    t1_headers = _login(client, "khachthue1@smartrent.vn")
    staff1_headers = _login(client, "nhanvien1@smartrent.vn")
    landlord_headers = _login(client, "chutro@smartrent.vn")

    # Max 3 images validation
    too_many_imgs = client.post(
        "/api/v1/tickets",
        headers=t1_headers,
        json={
            "category": "MAINTENANCE",
            "priority": "HIGH",
            "title": "Quá nhiều ảnh",
            "description": "Đính kèm 4 ảnh phải bị chặn",
            "images_json": ["1.jpg", "2.jpg", "3.jpg", "4.jpg"],
        },
    )
    assert too_many_imgs.status_code == 422

    # 1. Tenant creates AC breakdown ticket
    create_tk = client.post(
        "/api/v1/tickets",
        headers=t1_headers,
        json={
            "category": "MAINTENANCE",
            "priority": "URGENT",
            "title": "Điều hòa phòng P101 không mát và báo lỗi E4",
            "description": "Máy chạy nhưng chỉ ra gió thường, đèn timer nhấp nháy liên tục.",
            "images_json": [
                "/uploads/tickets/ac_error_1.jpg",
                "/uploads/tickets/ac_error_2.jpg",
            ],
        },
    )
    assert create_tk.status_code == 201, create_tk.text
    ticket = create_tk.json()["data"]
    ticket_id = ticket["id"]
    ticket_code = ticket["ticket_code"]
    assert ticket["status"] == "OPEN"
    assert ticket["room_number"] == "P101"

    # Cannot rate before RESOLVED
    early_rate = client.post(
        f"/api/v1/tickets/{ticket_id}/rate",
        headers=t1_headers,
        json={"rating": 5, "comment": "Quá sớm"},
    )
    assert early_rate.status_code == 400

    # 2. Staff1 & Landlord receive notification
    staff_notifs_before = client.get("/api/v1/notifications", headers=staff1_headers).json()["data"]
    assert staff_notifs_before["unread_count"] >= 1
    assert any(ticket_code in n["title"] for n in staff_notifs_before["items"])

    landlord_notifs = client.get("/api/v1/notifications", headers=landlord_headers).json()["data"]
    assert any(ticket_code in n["title"] for n in landlord_notifs["items"])

    # 3. Staff1 assigns to self & transitions OPEN -> IN_PROGRESS -> RESOLVED + creates repair expense
    with session_factory() as db:
        staff1_user = db.scalar(select(User).where(User.email == "nhanvien1@smartrent.vn"))
        assert staff1_user is not None
        staff1_id = staff1_user.id

    in_prog = client.patch(
        f"/api/v1/tickets/{ticket_id}",
        headers=staff1_headers,
        json={
            "assigned_to": staff1_id,
            "status": "IN_PROGRESS",
            "resolution_note": "Đã gọi thợ điện lạnh kiểm tra vào 14h00.",
        },
    )
    assert in_prog.status_code == 200, in_prog.text
    assert in_prog.json()["data"]["status"] == "IN_PROGRESS"
    assert in_prog.json()["data"]["assigned_to"] == staff1_id

    resolved = client.patch(
        f"/api/v1/tickets/{ticket_id}",
        headers=staff1_headers,
        json={
            "status": "RESOLVED",
            "resolution_note": "Đã thay tụ kích và vệ sinh dàn nóng, điều hòa mát sâu.",
            "create_expense": True,
            "expense_amount": "450000",
        },
    )
    assert resolved.status_code == 200, resolved.text
    resolved_data = resolved.json()["data"]
    assert resolved_data["status"] == "RESOLVED"
    assert resolved_data["created_expense_id"] is not None

    with session_factory() as db:
        exp = db.get(Expense, resolved_data["created_expense_id"])
        assert exp is not None
        assert Decimal(str(exp.amount)) == Decimal("450000.00")
        assert ticket_code in exp.description

    # 4. Tenant receives completion notification and marks notifications read
    t1_notifs = client.get("/api/v1/notifications", headers=t1_headers).json()["data"]
    assert t1_notifs["unread_count"] >= 2
    completion_notif = next(
        (n for n in t1_notifs["items"] if ticket_code in n["title"] and "Đã xử lý xong" in n["title"]),
        None,
    )
    assert completion_notif is not None

    mark_one = client.patch(
        f"/api/v1/notifications/{completion_notif['id']}/read",
        headers=t1_headers,
    )
    assert mark_one.status_code == 200
    assert mark_one.json()["data"]["is_read"] is True

    t1_after_one = client.get("/api/v1/notifications", headers=t1_headers).json()["data"]
    assert t1_after_one["unread_count"] == t1_notifs["unread_count"] - 1

    mark_all = client.patch("/api/v1/notifications/read-all", headers=t1_headers)
    assert mark_all.status_code == 200
    assert (
        client.get("/api/v1/notifications", headers=t1_headers).json()["data"]["unread_count"]
        == 0
    )

    # 5. Tenant rates 5 stars + comment
    rate_resp = client.post(
        f"/api/v1/tickets/{ticket_id}/rate",
        headers=t1_headers,
        json={"rating": 5, "comment": "Thợ xử lý rất nhanh, nhiệt tình và sạch sẽ!"},
    )
    assert rate_resp.status_code == 200, rate_resp.text
    rated_data = rate_resp.json()["data"]
    assert rated_data["tenant_rating"] == 5
    assert rated_data["tenant_feedback"] == "Thợ xử lý rất nhanh, nhiệt tình và sạch sẽ!"


def test_anti_idor_and_role_isolation(
    portal_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, session_factory = portal_ctx
    t1_headers = _login(client, "khachthue1@smartrent.vn")
    landlord_headers = _login(client, "chutro@smartrent.vn")
    staff1_headers = _login(client, "nhanvien1@smartrent.vn")

    with session_factory() as db:
        t2_user = db.scalar(select(User).where(User.email == "khachthue2@smartrent.vn"))
        assert t2_user is not None
        t2_profile = db.scalar(select(Tenant).where(Tenant.user_id == t2_user.id))
        assert t2_profile is not None

        t2_contract = db.scalar(select(Contract).where(Contract.tenant_id == t2_profile.id))
        t2_invoice = db.scalar(select(Invoice).where(Invoice.tenant_id == t2_profile.id))
        t2_ticket = db.scalar(select(SupportTicket).where(SupportTicket.tenant_id == t2_profile.id))
        t2_notif = db.scalar(select(Notification).where(Notification.user_id == t2_user.id))
        prop2_ticket = db.scalar(select(SupportTicket).where(SupportTicket.property_id == 2))

        assert t2_contract is not None
        assert t2_invoice is not None
        assert t2_ticket is not None
        assert t2_notif is not None
        assert prop2_ticket is not None

        t2_contract_id = t2_contract.id
        t2_invoice_id = t2_invoice.id
        t2_ticket_id = t2_ticket.id
        t2_notif_id = t2_notif.id
        prop2_ticket_id = prop2_ticket.id

    # khachthue1 CANNOT access khachthue2's invoice, submit payment, contract, ticket, rating, or notification
    assert client.get(f"/api/v1/tenant/invoices/{t2_invoice_id}", headers=t1_headers).status_code == 403
    assert (
        client.post(
            f"/api/v1/tenant/invoices/{t2_invoice_id}/submit-payment",
            headers=t1_headers,
            json={"payment_proof_url": "/uploads/payments/fake.jpg"},
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/tenant/contracts/{t2_contract_id}", headers=t1_headers).status_code == 403
    assert client.get(f"/api/v1/tickets/{t2_ticket_id}", headers=t1_headers).status_code == 403
    assert (
        client.post(
            f"/api/v1/tickets/{t2_ticket_id}/rate",
            headers=t1_headers,
            json={"rating": 1, "comment": "IDOR attempt"},
        ).status_code
        == 403
    )
    assert client.patch(f"/api/v1/notifications/{t2_notif_id}/read", headers=t1_headers).status_code == 403

    # khachthue1 cannot file a ticket for khachthue2's room (room_id=2)
    assert (
        client.post(
            "/api/v1/tickets",
            headers=t1_headers,
            json={
                "category": "OTHER",
                "priority": "LOW",
                "title": "Test cross-room ticket",
                "description": "Trying to submit ticket on room 2",
                "room_id": 2,
            },
        ).status_code
        == 403
    )

    # Tenant cannot update ticket as admin
    assert (
        client.patch(
            f"/api/v1/tickets/{t2_ticket_id}",
            headers=t1_headers,
            json={"status": "CLOSED"},
        ).status_code
        == 403
    )

    # Landlord cannot access /tenant/* portal routes directly (role restricted to TENANT)
    assert client.get("/api/v1/tenant/overview", headers=landlord_headers).status_code == 403

    # Staff1 (assigned only to property 1) cannot view or update property 2's ticket
    assert client.get(f"/api/v1/tickets/{prop2_ticket_id}", headers=staff1_headers).status_code == 403
    assert (
        client.patch(
            f"/api/v1/tickets/{prop2_ticket_id}",
            headers=staff1_headers,
            json={"status": "RESOLVED"},
        ).status_code
        == 403
    )
