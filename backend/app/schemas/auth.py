import re
from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field

from app.models.enums import UserRole

_EMAIL_REGEX = re.compile(r"^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$")


def _validate_and_normalize_email(value: object) -> str:
    if not isinstance(value, str):
        raise ValueError("Email phải là chuỗi ký tự")
    normalized = value.strip().lower()
    if not normalized or len(normalized) > 255 or not _EMAIL_REGEX.match(normalized):
        raise ValueError("Email không đúng định dạng")
    return normalized


NormalizedEmail = Annotated[str, BeforeValidator(_validate_and_normalize_email)]


class LoginRequest(BaseModel):
    email: NormalizedEmail = Field(examples=["chutro@smartrent.vn"])
    password: str = Field(min_length=1, max_length=128, examples=["123456"])


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(min_length=10)


class LogoutRequest(BaseModel):
    refresh_token: str | None = Field(default=None, min_length=10)


class UpdateProfileRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    phone: str | None = Field(default=None, max_length=20)
    avatar_url: str | None = Field(default=None, max_length=500)


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=6, max_length=128)


class ForgotPasswordRequest(BaseModel):
    email: NormalizedEmail = Field(examples=["chutro@smartrent.vn"])


class ResetPasswordRequest(BaseModel):
    token: str = Field(min_length=20, max_length=256)
    new_password: str = Field(min_length=6, max_length=128)


class UserProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    phone: str | None
    full_name: str
    avatar_url: str | None
    role: UserRole
    is_active: bool
    assigned_property_ids: list[int] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserProfileOut


class AccessTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
