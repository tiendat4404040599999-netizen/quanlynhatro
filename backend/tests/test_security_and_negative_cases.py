from collections.abc import Generator
from datetime import date, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import Settings, _DEV_DEFAULT_SECRET, settings
from app.core.database import get_db
from app.main import create_application
from app.models import Base, Contract, Invoice, Property, Room, Tenant, User
from app.utils.seed import seed_all

VALID_1X1_PNG = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00"
    b"\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


@pytest.fixture()
def sec_ctx(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> Generator[tuple[TestClient, sessionmaker], None, None]:
    upload_dir = tmp_path / "sec_uploads"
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


def _login_raw(client: TestClient, email: str, password: str = "123456") -> dict:
    resp = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert resp.status_code == 200, resp.text
    return resp.json()["data"]


def test_production_config_rejects_default_secret_key() -> None:
    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(ENVIRONMENT="production", SECRET_KEY=_DEV_DEFAULT_SECRET)

    with pytest.raises(ValueError, match="SECRET_KEY"):
        Settings(ENVIRONMENT="production", SECRET_KEY="short")

    prod_ok = Settings(
        ENVIRONMENT="production",
        SECRET_KEY="a-very-strong-random-production-secret-key-min-32-chars",
    )
    assert prod_ok.ENVIRONMENT == "production"


def test_logout_revokes_access_and_refresh_tokens(
    sec_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, _ = sec_ctx
    tokens = _login_raw(client, "chutro@smartrent.vn")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}
    refresh_token = tokens["refresh_token"]

    # Before logout, refresh works
    refresh_ok = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_token})
    assert refresh_ok.status_code == 200

    # Logout revokes both access and refresh tokens
    logout_resp = client.post(
        "/api/v1/auth/logout",
        headers=headers,
        json={"refresh_token": refresh_token},
    )
    assert logout_resp.status_code == 200, logout_resp.text
    assert logout_resp.json()["data"]["logged_out"] is True

    # Subsequent calls with old access or refresh tokens must fail with 401
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401
    refresh_revoked = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_token})
    assert refresh_revoked.status_code == 401


def test_rate_limiting_blocks_brute_force_login_and_upload_spam(
    sec_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, _ = sec_ctx

    # Trigger >20 login attempts within window -> 429 TOO_MANY_REQUESTS
    statuses = []
    for _ in range(22):
        resp = client.post(
            "/api/v1/auth/login",
            json={"email": "chutro@smartrent.vn", "password": "wrong-password"},
        )
        statuses.append(resp.status_code)
    assert 429 in statuses

    # Also verify upload endpoint rate limiting (after resetting or testing fresh window)
    from app.core.rate_limit import rate_limiter

    rate_limiter.reset()
    tokens = _login_raw(client, "chutro@smartrent.vn")
    headers = {"Authorization": f"Bearer {tokens['access_token']}"}

    upload_statuses = []
    for idx in range(22):
        resp = client.post(
            "/api/v1/uploads",
            headers=headers,
            data={"folder": "general"},
            files={"file": (f"img_{idx}.png", VALID_1X1_PNG, "image/png")},
        )
        upload_statuses.append(resp.status_code)
    assert 429 in upload_statuses


def test_staff_tenant_idor_and_required_password_validation(
    sec_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, session_factory = sec_ctx
    staff1_tokens = _login_raw(client, "nhanvien1@smartrent.vn")
    staff1_headers = {"Authorization": f"Bearer {staff1_tokens['access_token']}"}

    # Creating tenant without password must fail 422
    no_pw_resp = client.post(
        "/api/v1/tenants",
        headers=staff1_headers,
        json={
            "full_name": "Không Mật Khẩu",
            "email": "nopass@smartrent.vn",
            "id_card_number": "036099112233",
        },
    )
    assert no_pw_resp.status_code == 422

    # Find tenant assigned ONLY to Property 2 (khachthue4 -> M201 in Chung cư mini Mỹ Đình)
    with session_factory() as db:
        t4_user = db.scalar(select(User).where(User.email == "khachthue4@smartrent.vn"))
        assert t4_user is not None
        t4_profile = db.scalar(select(Tenant).where(Tenant.user_id == t4_user.id))
        assert t4_profile is not None
        t4_id = t4_profile.id

    # STAFF of Property 1 cannot view, edit, or delete tenant of Property 2 (403 IDOR prevention)
    assert client.get(f"/api/v1/tenants/{t4_id}", headers=staff1_headers).status_code == 403
    assert (
        client.put(
            f"/api/v1/tenants/{t4_id}",
            headers=staff1_headers,
            json={"hometown": "Bị sửa trái phép"},
        ).status_code
        == 403
    )
    assert client.delete(f"/api/v1/tenants/{t4_id}", headers=staff1_headers).status_code == 403


def test_protected_uploads_require_jwt_and_block_cross_tenant_idor(
    sec_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, session_factory = sec_ctx
    t1_tokens = _login_raw(client, "khachthue1@smartrent.vn")
    t2_tokens = _login_raw(client, "khachthue2@smartrent.vn")
    staff2_tokens = _login_raw(client, "nhanvien2@smartrent.vn")

    t1_headers = {"Authorization": f"Bearer {t1_tokens['access_token']}"}
    t2_headers = {"Authorization": f"Bearer {t2_tokens['access_token']}"}
    staff2_headers = {"Authorization": f"Bearer {staff2_tokens['access_token']}"}

    # Tenant 1 uploads a payment receipt and attaches it to their invoice
    up_resp = client.post(
        "/api/v1/uploads",
        headers=t1_headers,
        data={"folder": "payments"},
        files={"file": ("receipt.png", VALID_1X1_PNG, "image/png")},
    )
    assert up_resp.status_code == 201, up_resp.text
    receipt_url = up_resp.json()["data"]["url"]

    with session_factory() as db:
        from app.models.enums import InvoiceStatus

        t1_user = db.scalar(select(User).where(User.email == "khachthue1@smartrent.vn"))
        assert t1_user is not None
        t1_profile = db.scalar(select(Tenant).where(Tenant.user_id == t1_user.id))
        assert t1_profile is not None
        t1_inv = db.scalar(
            select(Invoice).where(
                Invoice.tenant_id == t1_profile.id,
                Invoice.status != InvoiceStatus.PAID,
            )
        )
        assert t1_inv is not None
        t1_inv_id = t1_inv.id

    submit_resp = client.post(
        f"/api/v1/tenant/invoices/{t1_inv_id}/submit-payment",
        headers=t1_headers,
        json={"payment_proof_url": receipt_url},
    )
    assert submit_resp.status_code == 200, submit_resp.text

    # Unauthenticated request -> 401
    assert client.get(receipt_url).status_code == 401
    assert client.get(f"/api/v1{receipt_url}").status_code == 401

    # Owner tenant 1 -> 200
    assert client.get(receipt_url, headers=t1_headers).status_code == 200
    assert client.get(f"/api/v1{receipt_url}", headers=t1_headers).status_code == 200

    # Tenant 2 -> 403 IDOR blocked
    assert client.get(receipt_url, headers=t2_headers).status_code == 403

    # Staff 2 (assigned only to Property 2, whereas t1_inv is in Property 1) -> 403 blocked
    assert client.get(receipt_url, headers=staff2_headers).status_code == 403

    # Invalid folder / path traversal attempts rejected cleanly
    assert client.get("/api/v1/uploads/invalid_folder/abc.png", headers=t1_headers).status_code == 400
    assert client.get("/api/v1/uploads/payments/..secret.png", headers=t1_headers).status_code in (400, 404)


def test_get_contracts_does_not_mutate_db_on_read(
    sec_ctx: tuple[TestClient, sessionmaker],
) -> None:
    client, session_factory = sec_ctx
    ll_tokens = _login_raw(client, "chutro@smartrent.vn")
    ll_headers = {"Authorization": f"Bearer {ll_tokens['access_token']}"}

    # Force a contract in DB to have status=ACTIVE while end_date is 10 days away
    with session_factory() as db:
        prop1 = db.scalar(select(Property).where(Property.name == "Khu trọ Cầu Giấy"))
        assert prop1 is not None
        room_p1 = db.scalar(select(Room).where(Room.property_id == prop1.id))
        assert room_p1 is not None
        contract = db.scalar(
            select(Contract).where(Contract.contract_code == "HD-CG-102")
        )
        assert contract is not None
        from app.models.enums import ContractStatus

        contract.status = ContractStatus.ACTIVE
        contract.end_date = date.today() + timedelta(days=10)
        db.commit()
        contract_id = contract.id
        original_updated_at = contract.updated_at

    # GET /contracts must compute EXPIRING_SOON in response without committing to DB
    resp = client.get(f"/api/v1/contracts/{contract_id}", headers=ll_headers)
    assert resp.status_code == 200
    assert resp.json()["data"]["status"] == "EXPIRING_SOON"

    with session_factory() as db:
        reloaded = db.get(Contract, contract_id)
        assert reloaded is not None
        assert reloaded.status.value == "ACTIVE"
        assert reloaded.updated_at == original_updated_at


def test_forgot_and_reset_password_single_use_flow(
    sec_ctx: tuple[TestClient, sessionmaker],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    client, session_factory = sec_ctx
    captured_links: list[str] = []

    from app.services import auth_service

    monkeypatch.setattr(
        auth_service,
        "_send_reset_email",
        lambda _email, link: captured_links.append(link),
    )

    # Nonexistent email returns uniform 200 without leaking existence or sending email
    ghost_resp = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "khongtontai@smartrent.vn"},
    )
    assert ghost_resp.status_code == 200
    assert ghost_resp.json()["data"]["sent"] is True
    assert len(captured_links) == 0

    # Valid email triggers reset token creation (stored hashed in DB)
    ok_resp = client.post(
        "/api/v1/auth/forgot-password",
        json={"email": "khachthue1@smartrent.vn"},
    )
    assert ok_resp.status_code == 200
    assert len(captured_links) == 1
    raw_token = captured_links[0].split("token=")[-1]

    # DB must NOT store raw token plaintext
    from app.models.user import PasswordResetToken

    with session_factory() as db:
        stored = db.scalar(select(PasswordResetToken))
        assert stored is not None
        assert stored.token_hash != raw_token

    # Reset password succeeds
    reset_resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "NewStrongPass#2026"},
    )
    assert reset_resp.status_code == 200, reset_resp.text

    # Reusing the same single-use token must fail with 400
    reuse_resp = client.post(
        "/api/v1/auth/reset-password",
        json={"token": raw_token, "new_password": "AnotherPass#2026"},
    )
    assert reuse_resp.status_code == 400

    # Old password fails, new password succeeds
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "khachthue1@smartrent.vn", "password": "123456"},
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/api/v1/auth/login",
            json={"email": "khachthue1@smartrent.vn", "password": "NewStrongPass#2026"},
        ).status_code
        == 200
    )
