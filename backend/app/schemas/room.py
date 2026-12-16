from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import ContractStatus, RoomStatus, TemporaryResidenceStatus


class RoomCreate(BaseModel):
    property_id: int = Field(ge=1)
    room_number: str = Field(min_length=1, max_length=50, examples=["P203"])
    floor: int = Field(default=1, ge=1, le=100)
    area_sqm: float = Field(gt=0, le=1000, examples=[25.0])
    base_rent: Decimal = Field(ge=0, examples=[Decimal("4200000.00")])
    max_occupants: int = Field(default=2, ge=1, le=20)
    status: RoomStatus = RoomStatus.AVAILABLE
    description: str | None = Field(default=None, max_length=2000)


class RoomUpdate(BaseModel):
    room_number: str | None = Field(default=None, min_length=1, max_length=50)
    floor: int | None = Field(default=None, ge=1, le=100)
    area_sqm: float | None = Field(default=None, gt=0, le=1000)
    base_rent: Decimal | None = Field(default=None, ge=0)
    max_occupants: int | None = Field(default=None, ge=1, le=20)
    status: RoomStatus | None = None
    description: str | None = Field(default=None, max_length=2000)


class RoomBulkCreateRequest(BaseModel):
    property_id: int = Field(ge=1)
    floor: int = Field(ge=1, le=100, examples=[2])
    from_number: int = Field(ge=1, le=9999, examples=[201])
    to_number: int = Field(ge=1, le=9999, examples=[206])
    prefix: str = Field(default="", max_length=10, examples=["P"])
    area_sqm: float = Field(gt=0, le=1000, examples=[24.0])
    base_rent: Decimal = Field(ge=0, examples=[Decimal("4000000.00")])
    max_occupants: int = Field(default=2, ge=1, le=20)
    status: RoomStatus = RoomStatus.AVAILABLE
    description: str | None = Field(default=None, max_length=2000)
    skip_existing: bool = Field(
        default=False,
        description="Nếu True sẽ bỏ qua các số phòng đã tồn tại thay vì báo lỗi 409",
    )

    @model_validator(mode="after")
    def validate_range(self) -> "RoomBulkCreateRequest":
        if self.to_number < self.from_number:
            raise ValueError("to_number phải lớn hơn hoặc bằng from_number")
        if (self.to_number - self.from_number + 1) > 100:
            raise ValueError("Chỉ cho phép tạo tối đa 100 phòng trong một lần thao tác hàng loạt")
        return self


class CurrentRoomTenantSummary(BaseModel):
    id: int
    user_id: int
    full_name: str
    email: str
    phone: str | None
    id_card_number: str
    temporary_residence_status: TemporaryResidenceStatus


class CurrentRoomContractSummary(BaseModel):
    id: int
    contract_code: str
    start_date: date
    end_date: date
    monthly_rent: Decimal
    deposit_amount: Decimal
    status: ContractStatus


class RoomOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    property_id: int
    property_name: str | None = None
    room_number: str
    floor: int
    area_sqm: float
    base_rent: Decimal
    max_occupants: int
    status: RoomStatus
    description: str | None
    current_contract: CurrentRoomContractSummary | None = None
    current_tenant: CurrentRoomTenantSummary | None = None
    created_at: datetime
    updated_at: datetime


class RoomBulkCreateResult(BaseModel):
    created_count: int
    skipped_room_numbers: list[str] = Field(default_factory=list)
    rooms: list[RoomOut]
