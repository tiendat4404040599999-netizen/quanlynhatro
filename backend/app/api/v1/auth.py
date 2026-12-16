from fastapi import APIRouter

from app.api.deps import ClientIP, CurrentUser, DBSession
from app.schemas.auth import (
    AccessTokenResponse,
    ChangePasswordRequest,
    LoginRequest,
    RefreshTokenRequest,
    TokenResponse,
    UpdateProfileRequest,
    UserProfileOut,
)
from app.schemas.common import ApiResponse
from app.services import auth_service
from app.utils.response import ok

router = APIRouter(prefix="/auth", tags=["Authentication & Profile"])


@router.post(
    "/login",
    response_model=ApiResponse[TokenResponse],
    summary="Đăng nhập hệ thống và nhận cặp Access / Refresh Token",
)
def login(payload: LoginRequest, db: DBSession, ip_address: ClientIP) -> ApiResponse[TokenResponse]:
    result = auth_service.authenticate_and_login(db, payload, ip_address=ip_address)
    return ok(result, message="Đăng nhập thành công")


@router.post(
    "/refresh",
    response_model=ApiResponse[AccessTokenResponse],
    summary="Cấp mới Access Token từ Refresh Token hợp lệ",
)
def refresh_token(
    payload: RefreshTokenRequest,
    db: DBSession,
) -> ApiResponse[AccessTokenResponse]:
    result = auth_service.refresh_access_token(db, payload)
    return ok(result, message="Làm mới phiên đăng nhập thành công")


@router.get(
    "/me",
    response_model=ApiResponse[UserProfileOut],
    summary="Xem thông tin cá nhân và phân quyền hiện tại",
)
def get_me(current_user: CurrentUser, db: DBSession) -> ApiResponse[UserProfileOut]:
    profile = auth_service.build_user_profile(db, current_user)
    return ok(profile, message="Lấy thông tin tài khoản thành công")


@router.put(
    "/me/profile",
    response_model=ApiResponse[UserProfileOut],
    summary="Cập nhật thông tin cá nhân của tài khoản đang đăng nhập",
)
def update_profile(
    payload: UpdateProfileRequest,
    current_user: CurrentUser,
    db: DBSession,
    ip_address: ClientIP,
) -> ApiResponse[UserProfileOut]:
    profile = auth_service.update_my_profile(db, current_user, payload, ip_address=ip_address)
    return ok(profile, message="Cập nhật hồ sơ cá nhân thành công")


@router.put(
    "/me/password",
    response_model=ApiResponse[dict[str, bool]],
    summary="Đổi mật khẩu tài khoản đang đăng nhập",
)
def change_password(
    payload: ChangePasswordRequest,
    current_user: CurrentUser,
    db: DBSession,
    ip_address: ClientIP,
) -> ApiResponse[dict[str, bool]]:
    auth_service.change_my_password(db, current_user, payload, ip_address=ip_address)
    return ok({"updated": True}, message="Đổi mật khẩu thành công")
