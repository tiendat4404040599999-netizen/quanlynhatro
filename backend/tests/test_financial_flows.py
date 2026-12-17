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
from app.models import Base, Notification, Room
from app.models.enums import NotificationType, RoomStatus
from app.utils.seed import seed_all


@pytest.fixture()
def financial_ctx(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Generator[tuple[TestClient, sessionmaker], None, None]:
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


def test_tenant_crud_search_filter_and_auto_account_login(
    financial_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, _ = financial_ctx
    headers = _login(client, "chutro@smartrent.vn")

    # Create tenant with client-provided initial password -> response NEVER echoes plaintext password
    create_resp = client.post(
        "/api/v1/tenants",
        headers=headers,
        json={
            "full_name": "Ngô Gia Bảo",
            "email": "khachthue6@smartrent.vn",
            "phone": "0915666777",
            "password": "ClientGenPass#2026",
            "id_card_number": "036099008899",
            "hometown": "Tỉnh Ninh Bình",
            "occupation": "Chuyên viên phân tích dữ liệu",
            "temporary_residence_status": "REGISTERED",
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    created = create_resp.json()["data"]
    assert created["initial_credentials"]["email"] == "khachthue6@smartrent.vn"
    assert created["initial_credentials"]["role"] == "TENANT"
    assert "password" not in created["initial_credentials"]

    # Newly created tenant can log in immediately using the client-provided password
    tenant_login = client.post(
        "/api/v1/auth/login",
        json={"email": "khachthue6@smartrent.vn", "password": "ClientGenPass#2026"},
    )
    assert tenant_login.status_code == 200
    assert tenant_login.json()["data"]["user"]["role"] == "TENANT"

    # Search by CCCD and filter by temporary_residence_status
    search_resp = client.get(
        "/api/v1/tenants",
        params={"search": "036099008899", "temporary_residence_status": "REGISTERED"},
        headers=headers,
    )
    assert search_resp.status_code == 200
    items = search_resp.json()["data"]["items"]
    assert len(items) == 1
    assert items[0]["full_name"] == "Ngô Gia Bảo"


def test_full_end_to_end_contract_utilities_vietqr_payment_and_dashboard_flow(
    financial_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, session_factory = financial_ctx
    headers = _login(client, "chutro@smartrent.vn")

    target_month = "2027-01"
    with session_factory() as db:
        room_p301 = db.scalar(select(Room).where(Room.room_number == "P301"))
        assert room_p301 is not None
        assert room_p301.status == RoomStatus.AVAILABLE
        p301_id = room_p301.id

    # 1. Baseline dashboard report for property 1 in 2027-01
    baseline_resp = client.get(
        "/api/v1/reports/dashboard",
        params={"property_id": 1, "month": target_month},
        headers=headers,
    )
    assert baseline_resp.status_code == 200, baseline_resp.text
    baseline = baseline_resp.json()["data"]
    base_occupied = baseline["occupancy"]["occupied_rooms"]
    base_revenue = Decimal(str(baseline["financials"]["actual_revenue"]))
    base_expense = Decimal(str(baseline["financials"]["total_expenses"]))

    # 2. Create a new tenant and sign contract on AVAILABLE room P301
    tenant_resp = client.post(
        "/api/v1/tenants",
        headers=headers,
        json={
            "full_name": "Hoàng Thanh Tùng",
            "email": "tunght@smartrent.vn",
            "phone": "0919777666",
            "password": "ClientGenPass#2026",
            "id_card_number": "001095004433",
            "temporary_residence_status": "PENDING",
        },
    )
    assert tenant_resp.status_code == 201
    tenant_id = tenant_resp.json()["data"]["id"]
    tenant_user_id = tenant_resp.json()["data"]["user_id"]

    contract_resp = client.post(
        "/api/v1/contracts",
        headers=headers,
        json={
            "room_id": p301_id,
            "tenant_id": tenant_id,
            "start_date": "2026-12-15",
            "end_date": "2027-12-15",
            "deposit_amount": "4300000",
            "payment_day": 5,
            "service_fees_json": {"wifi": 100000, "trash": 30000, "parking": 100000},
            "notes": "Hợp đồng kiểm thử luồng trọn vẹn",
        },
    )
    assert contract_resp.status_code == 201, contract_resp.text
    contract_data = contract_resp.json()["data"]
    contract_id = contract_data["id"]
    assert contract_data["room_number"] == "P301"
    assert len(contract_data["handover_assets_json"]) == 4  # AC, WH, BED, WARD snapshot

    # Room P301 must now be OCCUPIED -> second contract on P301 is blocked with 409
    dup_contract = client.post(
        "/api/v1/contracts",
        headers=headers,
        json={
            "room_id": p301_id,
            "tenant_id": tenant_id,
            "start_date": "2026-12-16",
            "end_date": "2027-12-16",
        },
    )
    assert dup_contract.status_code == 409

    # 3. Record utility reading for P301 in 2027-01
    bad_util = client.post(
        "/api/v1/utilities",
        headers=headers,
        json={
            "room_id": p301_id,
            "month": target_month,
            "elec_old": 100,
            "elec_new": 90,
            "water_old": 10,
            "water_new": 15,
        },
    )
    assert bad_util.status_code == 422

    util_resp = client.post(
        "/api/v1/utilities",
        headers=headers,
        json={
            "room_id": p301_id,
            "month": target_month,
            "elec_old": 100,
            "elec_new": 200,  # 100 kWh * 3,800 = 380,000
            "water_old": 10,
            "water_new": 15,   # 5 m3 * 28,000 = 140,000
        },
    )
    assert util_resp.status_code == 201, util_resp.text
    assert util_resp.json()["data"]["elec_used"] == 100.0
    assert util_resp.json()["data"]["water_used"] == 5.0

    # 4. Auto-generate monthly invoices for property 1 in 2027-01
    gen_resp = client.post(
        "/api/v1/invoices/generate",
        headers=headers,
        json={"month": target_month, "property_id": 1},
    )
    assert gen_resp.status_code == 201, gen_resp.text
    gen_data = gen_resp.json()["data"]
    assert gen_data["generated_count"] >= 1

    p301_inv = next(
        (inv for inv in gen_data["invoices"] if inv["room_id"] == p301_id),
        None,
    )
    assert p301_inv is not None
    # Expected: rent 4,300,000 + elec 380,000 + water 140,000 + services 230,000 = 5,050,000
    assert Decimal(str(p301_inv["rent_amount"])) == Decimal("4300000.00")
    assert Decimal(str(p301_inv["elec_amount"])) == Decimal("380000.00")
    assert Decimal(str(p301_inv["water_amount"])) == Decimal("140000.00")
    assert Decimal(str(p301_inv["service_amount"])) == Decimal("230000.00")
    expected_total = Decimal("5050000.00")
    assert Decimal(str(p301_inv["total_amount"])) == expected_total
    assert p301_inv["status"] == "UNPAID"

    expected_qr_prefix = "https://img.vietqr.io/image/970422-4404040599999-compact2.png?amount=5050000"
    assert p301_inv["qr_url"].startswith(expected_qr_prefix)
    assert f"addInfo={p301_inv['invoice_code']}" in p301_inv["qr_url"]

    # Check INVOICE notification sent to tenant
    with session_factory() as db:
        inv_notifs = list(
            db.scalars(
                select(Notification).where(
                    Notification.user_id == tenant_user_id,
                    Notification.type == NotificationType.INVOICE,
                )
            ).all()
        )
        assert len(inv_notifs) >= 1

    # 5. Confirm partial payment, then remaining balance
    inv_id = p301_inv["id"]
    partial_resp = client.post(
        f"/api/v1/invoices/{inv_id}/confirm-payment",
        headers=headers,
        json={"amount": "1050000", "payment_note": "Đặt cọc tiền tháng"},
    )
    assert partial_resp.status_code == 200, partial_resp.text
    assert partial_resp.json()["data"]["status"] == "PARTIAL"
    assert Decimal(str(partial_resp.json()["data"]["remaining_amount"])) == Decimal("4000000.00")

    full_resp = client.post(
        f"/api/v1/invoices/{inv_id}/confirm-payment",
        headers=headers,
        json={"amount": "4000000", "payment_note": "Chuyển khoản VietQR phần còn lại"},
    )
    assert full_resp.status_code == 200, full_resp.text
    assert full_resp.json()["data"]["status"] == "PAID"
    assert Decimal(str(full_resp.json()["data"]["remaining_amount"])) == Decimal("0.00")

    # 6. Record an operating expense in 2027-01
    exp_resp = client.post(
        "/api/v1/expenses",
        headers=headers,
        json={
            "property_id": 1,
            "room_id": p301_id,
            "category": "Sửa chữa",
            "amount": "500000",
            "expense_date": "2027-01-10",
            "description": "Thay bóng đèn hành lang và vòi xịt phòng P301",
        },
    )
    assert exp_resp.status_code == 201, exp_resp.text

    # 7. Verify Dashboard metrics increased accurately
    after_resp = client.get(
        "/api/v1/reports/dashboard",
        params={"property_id": 1, "month": target_month},
        headers=headers,
    )
    assert after_resp.status_code == 200, after_resp.text
    after = after_resp.json()["data"]

    assert after["occupancy"]["occupied_rooms"] == base_occupied + 1
    assert Decimal(str(after["financials"]["actual_revenue"])) == base_revenue + expected_total
    assert Decimal(str(after["financials"]["total_expenses"])) == base_expense + Decimal("500000.00")
    assert Decimal(str(after["financials"]["net_profit"])) == (
        Decimal(str(after["financials"]["actual_revenue"]))
        - Decimal(str(after["financials"]["total_expenses"]))
    )
    assert len(after["chart_6_months"]) == 6
    assert after["chart_6_months"][-1]["month"] == target_month
    assert len(after["alerts"]["expiring_contracts"]) >= 1
    assert len(after["alerts"]["overdue_invoices"]) >= 1
    assert len(after["alerts"]["urgent_tickets"]) >= 1

    # 8. Renew contract
    renew_resp = client.post(
        f"/api/v1/contracts/{contract_id}/renew",
        headers=headers,
        json={
            "new_end_date": "2028-06-15",
            "new_monthly_rent": "4500000",
            "notes": "Gia hạn thêm 6 tháng",
        },
    )
    assert renew_resp.status_code == 200
    assert renew_resp.json()["data"]["end_date"] == "2028-06-15"
    assert Decimal(str(renew_resp.json()["data"]["monthly_rent"])) == Decimal("4500000.00")

    # 9. Generate an unpaid invoice for 2027-02 and terminate contract to verify deposit settlement
    util_feb = client.post(
        "/api/v1/utilities",
        headers=headers,
        json={
            "room_id": p301_id,
            "month": "2027-02",
            "elec_new": 250,  # auto-suggests elec_old=200 -> 50 kWh * 3,800 = 190,000
            "water_new": 18,  # auto-suggests water_old=15 -> 3 m3 * 28,000 = 84,000
        },
    )
    assert util_feb.status_code == 201
    assert util_feb.json()["data"]["elec_old"] == 200.0
    assert util_feb.json()["data"]["water_old"] == 15.0

    gen_feb = client.post(
        "/api/v1/invoices/generate",
        headers=headers,
        json={"month": "2027-02", "property_id": 1},
    )
    assert gen_feb.status_code == 201

    term_resp = client.post(
        f"/api/v1/contracts/{contract_id}/terminate",
        headers=headers,
        json={
            "damage_deduction": "300000",
            "other_deduction": "0",
            "notes": "Khách chuyển công tác sớm",
        },
    )
    assert term_resp.status_code == 200, term_resp.text
    settlement = term_resp.json()["data"]
    # Deposit 4,300,000 - unpaid Feb invoice (4,500,000 + 190,000 + 84,000 + 230,000 = 5,004,000) - damage 300,000 = -1,004,000
    assert Decimal(str(settlement["deposit_amount"])) == Decimal("4300000.00")
    assert Decimal(str(settlement["unpaid_invoices_total"])) == Decimal("5004000.00")
    assert Decimal(str(settlement["damage_deduction"])) == Decimal("300000.00")
    assert Decimal(str(settlement["net_settlement"])) == Decimal("-1004000.00")
    assert Decimal(str(settlement["refund_amount"])) == Decimal("0.00")
    assert Decimal(str(settlement["tenant_owes_amount"])) == Decimal("1004000.00")
    assert settlement["contract"]["status"] == "TERMINATED"

    # Room P301 is returned to AVAILABLE after termination
    room_check = client.get(f"/api/v1/rooms/{p301_id}", headers=headers)
    assert room_check.status_code == 200
    assert room_check.json()["data"]["status"] == "AVAILABLE"


def test_expiring_soon_flag_for_contracts_under_30_days(
    financial_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, _ = financial_ctx
    headers = _login(client, "chutro@smartrent.vn")

    expiring_resp = client.get(
        "/api/v1/contracts",
        params={"expiring_within_days": 30},
        headers=headers,
    )
    assert expiring_resp.status_code == 200
    items = expiring_resp.json()["data"]["items"]
    codes = {c["contract_code"] for c in items}
    assert {"HD-CG-102", "HD-MD-201"}.issubset(codes)
    for item in items:
        assert item["is_expiring_soon"] is True
        assert item["status"] == "EXPIRING_SOON"
        assert 0 <= item["days_until_expiry"] < 30

    # Verify creating a contract ending in 10 days auto-marks EXPIRING_SOON
    today = date.today()
    short_contract = client.post(
        "/api/v1/contracts",
        headers=headers,
        json={
            "room_id": 5,  # P301 AVAILABLE
            "tenant_id": 1,
            "start_date": str(today),
            "end_date": str(today + timedelta(days=10)),
            "deposit_amount": "3000000",
        },
    )
    assert short_contract.status_code == 201
    assert short_contract.json()["data"]["status"] == "EXPIRING_SOON"
    assert short_contract.json()["data"]["is_expiring_soon"] is True
