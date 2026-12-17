from collections.abc import Callable, Sequence
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.exceptions import ForbiddenException, UnauthorizedException
from app.core.security import UserRole, decode_token
from app.models.user import RevokedToken, User

DBSession = Annotated[Session, Depends(get_db)]

bearer_scheme = HTTPBearer(auto_error=False)


def get_client_ip(request: Request) -> str | None:
    """Extract client IP address from X-Forwarded-For header or socket peer."""
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    if request.client:
        return request.client.host
    return None


ClientIP = Annotated[str | None, Depends(get_client_ip)]


def get_current_user(
    db: DBSession,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> User:
    """Authenticate Bearer JWT access token and return the active User entity."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise UnauthorizedException("Vui lòng đăng nhập để tiếp tục")

    try:
        payload = decode_token(credentials.credentials)
    except ValueError as exc:
        raise UnauthorizedException(str(exc)) from exc

    if payload.get("type") != "access":
        raise UnauthorizedException("Loại token không hợp lệ, yêu cầu access token")

    jti = payload.get("jti")
    if isinstance(jti, str) and jti:
        is_revoked = db.scalar(select(RevokedToken.id).where(RevokedToken.jti == jti))
        if is_revoked is not None:
            raise UnauthorizedException("Phiên đăng nhập đã được đăng xuất, vui lòng đăng nhập lại")

    sub = payload.get("sub")
    if sub is None:
        raise UnauthorizedException("Thông tin định danh trong token không hợp lệ")

    try:
        user_id = int(sub)
    except (TypeError, ValueError) as exc:
        raise UnauthorizedException("Mã người dùng trong token không hợp lệ") from exc

    user = db.get(User, user_id)
    if user is None:
        raise UnauthorizedException("Tài khoản không tồn tại")

    if not user.is_active:
        raise ForbiddenException("Tài khoản đã bị khóa hoặc ngừng hoạt động")

    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_roles(allowed_roles: Sequence[UserRole]) -> Callable[[CurrentUser], User]:
    """Build a FastAPI dependency restricting endpoint execution to specific RBAC roles."""
    allowed_set = set(allowed_roles)

    def _role_checker(current_user: CurrentUser) -> User:
        if current_user.role not in allowed_set:
            raise ForbiddenException(
                f"Vai trò '{current_user.role.value}' không có quyền truy cập tài nguyên này"
            )
        return current_user

    return _role_checker
