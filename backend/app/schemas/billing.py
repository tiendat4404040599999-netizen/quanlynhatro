import re
from datetime import date, datetime
from decimal import Decimal
from typing import Annotated

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, model_validator

from app.models.enums import InvoiceStatus

_MONTH_REGEX = re.compile(r"^\d{4}-(0[1-9]|1[0-2])$")


def _validate_month(value: object) -> str:
    if not isinstance(value, str) or not _MONTH_REGEX.match(value.strip()):
        raise ValueError("Tháng phải đúng định dạng YYYY-MM (ví dụ: 2026-12)")
    return value.strip()


BillingMonth = Annotated[str, BeforeValidator(_validate_month)]


class UtilityReadingCreateRequest(BaseModel):
    room_id: int = Field(ge=1)
    month: BillingMonth = Field(examples=["2026-12"])
    elec_old: float | None = Field(
        default=None,
        ge=0,
        description="Bỏ trống để tự động lấy chỉ số mới của tháng trước",
    )
    elec_new: float = Field(ge=0)
    water_old: float | None = Field(
        default=None,
        ge=0,
        description="Bỏ trống để tự động lấy chỉ số mới của tháng trước",
    )
    water_new: float = Field(ge=0)
    meter_image_url: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_indices(self) -> "UtilityReadingCreateRequest":
        if self.elec_old is not None and self.elec_new < self.elec_old:
            raise ValueError("Chỉ số điện mới (elec_new) phải lớn hơn hoặc bằng chỉ số cũ (elec_old)")
        if self.water_old is not None and self.water_new < self.water_old:
            raise ValueError("Chỉ số nước mới (water_new) phải lớn hơn hoặc bằng chỉ số cũ (water_old)")
        return self


class UtilityReadingBulkItem(BaseModel):
    room_id: int = Field(ge=1)
    elec_old: float | None = Field(default=None, ge=0)
    elec_new: float = Field(ge=0)
    water_old: float | None = Field(default=None, ge=0)
    water_new: float = Field(ge=0)
    meter_image_url: str | None = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_indices(self) -> "UtilityReadingBulkItem":
        if self.elec_old is not None and self.elec_new < self.elec_old:
            raise ValueError("elec_new phải lớn hơn hoặc bằng elec_old")
        if self.water_old is not None and self.water_new < self.water_old:
            raise ValueError("water_new phải lớn hơn hoặc bằng water_old")
        return self


class UtilityReadingBulkRequest(BaseModel):
    property_id: int = Field(ge=1)
    month: BillingMonth = Field(examples=["2026-12"])
    readings: list[UtilityReadingBulkItem] = Field(min_length=1, max_length=200)


class UtilityReadingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    property_id: int
    room_id: int
    room_number: str | None = None
    month: str
    elec_old: float
    elec_new: float
    elec_used: float
    water_old: float
    water_new: float
    water_used: float
    meter_image_url: str | None
    recorded_by: int | None
    recorded_at: datetime
    created_at: datetime
    updated_at: datetime


class UtilityPreviousSuggestionOut(BaseModel):
    room_id: int
    room_number: str
    suggested_elec_old: float
    suggested_water_old: float
    previous_month: str | None = None


class InvoiceGenerateRequest(BaseModel):
    month: BillingMonth = Field(examples=["2026-12"])
    property_id: int | None = Field(
        default=None,
        ge=1,
        description="Lọc sinh hóa đơn cho 1 khu trọ cụ thể hoặc để null cho toàn bộ khu trọ được phép",
    )
    other_fees: Decimal = Field(default=Decimal("0.00"), ge=0)
    discount: Decimal = Field(default=Decimal("0.00"), ge=0)
    skip_existing: bool = Field(
        default=True,
        description="True: bỏ qua hợp đồng đã có hóa đơn tháng này; False: báo lỗi 409 nếu trùng",
    )


class InvoiceConfirmPaymentRequest(BaseModel):
    amount: Decimal = Field(gt=0, examples=[Decimal("4500000.00")])
    payment_note: str | None = Field(default=None, max_length=1000)
    paid_at: datetime | None = None


class InvoiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    invoice_code: str
    property_id: int
    property_name: str | None = None
    contract_id: int
    contract_code: str | None = None
    room_id: int
    room_number: str | None = None
    tenant_id: int
    tenant_name: str | None = None
    month: str
    rent_amount: Decimal
    elec_amount: Decimal
    water_amount: Decimal
    service_amount: Decimal
    other_fees: Decimal
    discount: Decimal
    total_amount: Decimal
    paid_amount: Decimal
    remaining_amount: Decimal
    status: InvoiceStatus
    due_date: date
    qr_url: str | None
    payment_proof_url: str | None
    paid_at: datetime | None
    created_at: datetime
    updated_at: datetime


class InvoiceGenerateResult(BaseModel):
    month: str
    generated_count: int
    skipped_count: int
    warnings: list[str] = Field(default_factory=list)
    invoices: list[InvoiceOut]
