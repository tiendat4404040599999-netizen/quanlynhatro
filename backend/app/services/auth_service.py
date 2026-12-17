from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import BadRequestException, ForbiddenException, UnauthorizedException
from app.core.security import (
    UserRole,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.models.user import RevokedToken, User
from app.schemas.auth import (
    AccessTokenResponse,
    ChangePasswordRequest,
    LoginRequest,
    LogoutRequest,
    RefreshTokenRequest,
    TokenResponse,
    UpdateProfileRequest,
    UserProfileOut,
)
from app.services.access_control import get_staff_assigned_property_ids
from app.utils.audit import log_audit


def build_user_profile(db: Session, user: User) -> UserProfileOut:
    assigned_ids = (
        get_staff_assigned_property_ids(db, user.id) if user.role == UserRole.STAFF else []
    )
    return UserProfileOut(
        id=user.id,
        email=user.email,
        phone=user.phone,
        full_name=user.full_name,
        avatar_url=user.avatar_url,
        role=user.role,
        is_active=user.is_active,
        assigned_property_ids=assigned_ids,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


def authenticate_and_login(
    db: Session,
    payload: LoginRequest,
    ip_address: str | None = None,
) -> TokenResponse:
    user = db.scalar(select(User).where(User.email == payload.email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise UnauthorizedException("Email hoặc mật khẩu không chính xác")

    if not user.is_active:
        raise ForbiddenException("Tài khoản đã bị khóa, vui lòng liên hệ quản trị viên")

    profile = build_user_profile(db, user)
    access_token = create_access_token(
        subject=str(user.id),
        role=user.role,
        extra_claims={"assigned_property_ids": profile.assigned_property_ids},
    )
    refresh_token = create_refresh_token(subject=str(user.id), role=user.role)

    log_audit(
        db,
        user=user,
        action="LOGIN",
        entity_type="users",
        entity_id=user.id,
        details={"role": user.role.value},
        ip_address=ip_address,
    )
    db.commit()

    return TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=profile,
    )


def refresh_access_token(db: Session, payload: RefreshTokenRequest) -> AccessTokenResponse:
    try:
        claims = decode_token(payload.refresh_token)
    except ValueError as exc:
        raise UnauthorizedException("Refresh token không hợp lệ hoặc đã hết hạn") from exc

    if claims.get("type") != "refresh":
        raise UnauthorizedException("Loại token không hợp lệ, yêu cầu refresh token")

    jti = claims.get("jti")
    if not isinstance(jti, str) or not jti:
        raise UnauthorizedException("Refresh token thiếu mã định danh jti")

    if db.scalar(select(RevokedToken.id).where(RevokedToken.jti == jti)) is not None:
        raise UnauthorizedException("Refresh token đã bị thu hồi, vui lòng đăng nhập lại")

    try:
        user_id = int(claims["sub"])
    except (KeyError, TypeError, ValueError) as exc:
        raise UnauthorizedException("Định danh người dùng trong token không hợp lệ") from exc

    user = db.get(User, user_id)
    if user is None:
        raise UnauthorizedException("Tài khoản không tồn tại")

    if not user.is_active:
        raise ForbiddenException("Tài khoản đã bị khóa hoặc ngừng hoạt động")

    assigned_ids = (
        get_staff_assigned_property_ids(db, user.id) if user.role == UserRole.STAFF else []
    )
    access_token = create_access_token(
        subject=str(user.id),
        role=user.role,
        extra_claims={"assigned_property_ids": assigned_ids},
    )
    return AccessTokenResponse(
        access_token=access_token,
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )


def update_my_profile(
    db: Session,
    current_user: User,
    payload: UpdateProfileRequest,
    ip_address: str | None = None,
) -> UserProfileOut:
    changes: dict[str, object] = {}
    update_data = payload.model_dump(exclude_unset=True)

    for field, new_val in update_data.items():
        if field == "full_name" and new_val is None:
            raise BadRequestException("Họ và tên không được để trống")
        old_val = getattr(current_user, field)
        if old_val != new_val:
            setattr(current_user, field, new_val)
            changes[field] = {"old": old_val, "new": new_val}

    if changes:
        log_audit(
            db,
            user=current_user,
            action="UPDATE_PROFILE",
            entity_type="users",
            entity_id=current_user.id,
            details=changes,
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(current_user)

    return build_user_profile(db, current_user)


def change_my_password(
    db: Session,
    current_user: User,
    payload: ChangePasswordRequest,
    ip_address: str | None = None,
) -> None:
    if not verify_password(payload.current_password, current_user.password_hash):
        raise BadRequestException("Mật khẩu hiện tại không chính xác")

    if payload.current_password == payload.new_password:
        raise BadRequestException("Mật khẩu mới phải khác mật khẩu hiện tại")

    current_user.password_hash = hash_password(payload.new_password)
    log_audit(
        db,
        user=current_user,
        action="CHANGE_PASSWORD",
        entity_type="users",
        entity_id=current_user.id,
        details={"changed": True},
        ip_address=ip_address,
    )
    db.commit()


def _revoke_token_claims(db: Session, claims: dict, expected_user_id: int) -> None:
    jti = claims.get("jti")
    token_type = str(claims.get("type") or "unknown")
    exp_ts = claims.get("exp")
    if not isinstance(jti, str) or not jti:
        return
    if db.scalar(select(RevokedToken.id).where(RevokedToken.jti == jti)) is not None:
        return
    expires_at = (
        datetime.fromtimestamp(int(exp_ts), tz=timezone.utc)
        if isinstance(exp_ts, (int, float))
        else datetime.now(timezone.utc)
    )
    db.add(
        RevokedToken(
            jti=jti,
            token_type=token_type,
            user_id=expected_user_id,
            expires_at=expires_at,
        )
    )


def logout_session(
    db: Session,
    current_user: User,
    *,
    access_token: str | None,
    payload: LogoutRequest,
    ip_address: str | None = None,
) -> None:
    if access_token:
        try:
            access_claims = decode_token(access_token)
            if str(access_claims.get("sub")) == str(current_user.id):
                _revoke_token_claims(db, access_claims, current_user.id)
        except ValueError:
            pass

    if payload.refresh_token:
        try:
            refresh_claims = decode_token(payload.refresh_token)
        except ValueError as exc:
            raise UnauthorizedException("Refresh token không hợp lệ hoặc đã hết hạn") from exc
        if refresh_claims.get("type") != "refresh":
            raise UnauthorizedException("Loại token không hợp lệ, yêu cầu refresh token")
        if str(refresh_claims.get("sub")) != str(current_user.id):
            raise ForbiddenException("Refresh token không thuộc tài khoản hiện tại")
        _revoke_token_claims(db, refresh_claims, current_user.id)

    log_audit(
        db,
        user=current_user,
        action="LOGOUT",
        entity_type="users",
        entity_id=current_user.id,
        details={"revoked_refresh": bool(payload.refresh_token)},
        ip_address=ip_address,
    )
    db.commit()
