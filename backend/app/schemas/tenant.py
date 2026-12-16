from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import TemporaryResidenceStatus, UserRole
from app.schemas.auth import NormalizedEmail


class TenantCreateRequest(BaseModel):
    full_name: str = Field(min_length=2, max_length=150, examples=["Trần Minh Khôi"])
    email: NormalizedEmail = Field(examples=["khachthue6@smartrent.vn"])
    phone: str | None = Field(default=None, max_length=20, examples=["0915666777"])
    password: str | None = Field(
        default=None,
        min_length=6,
        max_length=128,
        description="Bỏ trống để hệ thống cấp mật khẩu mặc định (123456)",
    )
    id_card_number: str = Field(min_length=9, max_length=20, examples=["036099008899"])
    id_card_front_url: str | None = Field(default=None, max_length=500)
    id_card_back_url: str | None = Field(default=None, max_length=500)
    hometown: str | None = Field(default=None, max_length=200)
    occupation: str | None = Field(default=None, max_length=150)
    emergency_contact: str | None = Field(default=None, max_length=200)
    vehicle_plate: str | None = Field(default=None, max_length=30)
    temporary_residence_status: TemporaryResidenceStatus = TemporaryResidenceStatus.PENDING


class TenantUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    phone: str | None = Field(default=None, max_length=20)
    avatar_url: str | None = Field(default=None, max_length=500)
    id_card_number: str | None = Field(default=None, min_length=9, max_length=20)
    id_card_front_url: str | None = Field(default=None, max_length=500)
    id_card_back_url: str | None = Field(default=None, max_length=500)
    hometown: str | None = Field(default=None, max_length=200)
    occupation: str | None = Field(default=None, max_length=150)
    emergency_contact: str | None = Field(default=None, max_length=200)
    vehicle_plate: str | None = Field(default=None, max_length=30)
    temporary_residence_status: TemporaryResidenceStatus | None = None


class TenantCredentialsOut(BaseModel):
    email: str
    password: str
    role: UserRole = UserRole.TENANT


class TenantOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    full_name: str
    email: str
    phone: str | None
    avatar_url: str | None
    is_active: bool
    id_card_number: str
    id_card_front_url: str | None
    id_card_back_url: str | None
    hometown: str | None
    occupation: str | None
    emergency_contact: str | None
    vehicle_plate: str | None
    temporary_residence_status: TemporaryResidenceStatus
    active_contract_code: str | None = None
    active_room_number: str | None = None
    created_at: datetime
    updated_at: datetime


class TenantCreateOut(TenantOut):
    initial_credentials: TenantCredentialsOut
