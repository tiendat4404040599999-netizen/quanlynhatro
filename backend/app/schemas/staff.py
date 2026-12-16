from datetime import datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import UserRole
from app.schemas.auth import NormalizedEmail


class StaffPermissions(BaseModel):
    collect_payment: bool = True
    record_utilities: bool = True
    handle_tickets: bool = True
    manage_rooms: bool = True


class StaffAssignmentInput(BaseModel):
    property_id: int = Field(ge=1)
    position: str = Field(min_length=2, max_length=100, examples=["Quản lý"])
    salary: Decimal = Field(default=Decimal("0.00"), ge=0, examples=[Decimal("9000000.00")])
    permissions: StaffPermissions = Field(default_factory=StaffPermissions)


class StaffAssignmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    property_id: int
    property_name: str | None = None
    position: str
    salary: Decimal
    permissions_json: dict[str, Any]
    created_at: datetime
    updated_at: datetime


class StaffCreateRequest(BaseModel):
    email: NormalizedEmail = Field(examples=["nhanvien3@smartrent.vn"])
    password: str = Field(min_length=6, max_length=128, examples=["123456"])
    full_name: str = Field(min_length=2, max_length=150, examples=["Hoàng Minh Tuấn"])
    phone: str | None = Field(default=None, max_length=20, examples=["0988123456"])
    avatar_url: str | None = Field(default=None, max_length=500)
    assignments: list[StaffAssignmentInput] = Field(default_factory=list)


class StaffUpdateRequest(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    phone: str | None = Field(default=None, max_length=20)
    avatar_url: str | None = Field(default=None, max_length=500)
    new_password: str | None = Field(default=None, min_length=6, max_length=128)


class StaffUpdateAssignmentsRequest(BaseModel):
    assignments: list[StaffAssignmentInput]


class StaffStatusUpdateRequest(BaseModel):
    is_active: bool


class StaffOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    phone: str | None
    full_name: str
    avatar_url: str | None
    role: UserRole
    is_active: bool
    assignments: list[StaffAssignmentOut] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class AuditLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int | None
    actor_name: str | None = None
    actor_email: str | None = None
    actor_role: UserRole | None = None
    action: str
    entity_type: str
    entity_id: str
    details_json: dict[str, Any]
    ip_address: str | None
    created_at: datetime
