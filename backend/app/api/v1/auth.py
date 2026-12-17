from typing import Annotated

from fastapi import APIRouter, Body, Depends
from fastapi.security import HTTPAuthorizationCredentials

from app.api.deps import ClientIP, CurrentUser, DBSession, bearer_scheme
from app.core.rate_limit import rate_limit
from app.schemas.auth import (
    AccessTokenResponse,
    ChangePasswordRequest,
    ForgotPasswordRequest,
    LoginRequest,
    LogoutRequest,
    RefreshTokenRequest,
    ResetPasswordRequest,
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
    dependencies=[Depends(rate_limit("login", max_requests=20, window_seconds=60))],
    summary="Đăng nhập hệ thống và nhận cặp Access / Refresh Token",
)
def login(payload: LoginRequest, db: DBSession, ip_address: ClientIP) -> ApiResponse[TokenResponse]:
    result = auth_service.authenticate_and_login(db, payload, ip_address=ip_address)
    return ok(result, message="Đăng nhập thành công")


@router.post(
    "/logout",
    response_model=ApiResponse[dict[str, bool]],
    summary="Đăng xuất và thu hồi Access / Refresh Token hiện tại",
)
def logout(
    current_user: CurrentUser,
    db: DBSession,
    ip_address: ClientIP,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
    payload: LogoutRequest = Body(default_factory=LogoutRequest),
) -> ApiResponse[dict[str, bool]]:
    auth_service.logout_session(
        db,
        current_user,
        access_token=credentials.credentials if credentials else None,
        payload=payload,
        ip_address=ip_address,
    )
    return ok({"logged_out": True}, message="Đăng xuất và thu hồi phiên thành công")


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


@router.post(
    "/forgot-password",
    response_model=ApiResponse[dict[str, bool]],
    dependencies=[Depends(rate_limit("forgot_password", max_requests=5, window_seconds=60))],
    summary="Yêu cầu đặt lại mật khẩu qua email (không tiết lộ trạng thái tồn tại email)",
)
def forgot_password(
    payload: ForgotPasswordRequest,
    db: DBSession,
    ip_address: ClientIP,
) -> ApiResponse[dict[str, bool]]:
    auth_service.request_password_reset(db, payload, ip_address=ip_address)
    return ok(
        {"sent": True},
        message="Nếu email tồn tại trên hệ thống, hướng dẫn đặt lại mật khẩu đã được gửi.",
    )


@router.post(
    "/reset-password",
    response_model=ApiResponse[dict[str, bool]],
    dependencies=[Depends(rate_limit("reset_password", max_requests=10, window_seconds=60))],
    summary="Đặt lại mật khẩu mới bằng token hợp lệ (single-use)",
)
def reset_password(
    payload: ResetPasswordRequest,
    db: DBSession,
    ip_address: ClientIP,
) -> ApiResponse[dict[str, bool]]:
    auth_service.reset_password_with_token(db, payload, ip_address=ip_address)
    return ok(
        {"reset": True},
        message="Đặt lại mật khẩu thành công, bạn có thể đăng nhập bằng mật khẩu mới.",
    )
