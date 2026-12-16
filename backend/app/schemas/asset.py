from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import AssetCategory, AssetCondition


class AssetCreate(BaseModel):
    property_id: int = Field(ge=1)
    room_id: int | None = Field(
        default=None,
        ge=1,
        description="Để null nếu là tài sản chung hoặc tài sản đang lưu kho của tòa nhà",
    )
    code: str = Field(min_length=2, max_length=50, examples=["TS-P101-TV"])
    name: str = Field(min_length=2, max_length=150, examples=["Smart TV Samsung 43 inch"])
    category: AssetCategory = AssetCategory.COOLING
    purchase_date: date | None = None
    purchase_price: Decimal = Field(default=Decimal("0.00"), ge=0)
    warranty_until: date | None = None
    condition: AssetCondition = AssetCondition.GOOD
    notes: str | None = Field(default=None, max_length=2000)


class AssetUpdate(BaseModel):
    room_id: int | None = Field(default=None, ge=1)
    clear_room: bool = Field(
        default=False,
        description="Đặt True để gỡ tài sản khỏi phòng về tài sản chung/kho khi cập nhật",
    )
    code: str | None = Field(default=None, min_length=2, max_length=50)
    name: str | None = Field(default=None, min_length=2, max_length=150)
    category: AssetCategory | None = None
    purchase_date: date | None = None
    purchase_price: Decimal | None = Field(default=None, ge=0)
    warranty_until: date | None = None
    condition: AssetCondition | None = None
    notes: str | None = Field(default=None, max_length=2000)


class AssetTransferRequest(BaseModel):
    target_room_id: int | None = Field(
        default=None,
        ge=1,
        description="ID phòng đích (cùng tòa nhà) hoặc null để chuyển tài sản về kho / khu vực chung",
    )
    condition: AssetCondition | None = Field(
        default=None,
        description="Cập nhật kèm tình trạng tài sản nếu có (ví dụ REPAIRING, DAMAGED, GOOD)",
    )
    notes: str | None = Field(default=None, max_length=2000)


class AssetConditionUpdateRequest(BaseModel):
    condition: AssetCondition
    notes: str | None = Field(default=None, max_length=2000)


class AssetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    property_id: int
    property_name: str | None = None
    room_id: int | None
    room_number: str | None = None
    code: str
    name: str
    category: AssetCategory
    purchase_date: date | None
    purchase_price: Decimal
    warranty_until: date | None
    condition: AssetCondition
    notes: str | None
    created_at: datetime
    updated_at: datetime
