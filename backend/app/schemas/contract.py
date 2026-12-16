from datetime import date, datetime
from decimal import Decimal
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import ContractStatus


class ContractCreateRequest(BaseModel):
    contract_code: str | None = Field(default=None, max_length=50)
    room_id: int = Field(ge=1)
    tenant_id: int = Field(ge=1)
    co_tenants_json: list[dict[str, Any]] = Field(default_factory=list)
    start_date: date
    end_date: date
    monthly_rent: Decimal | None = Field(default=None, ge=0)
    deposit_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    payment_day: int = Field(default=5, ge=1, le=28)
    electricity_price: Decimal | None = Field(default=None, ge=0)
    water_price: Decimal | None = Field(default=None, ge=0)
    service_fees_json: dict[str, Decimal] = Field(
        default_factory=dict,
        examples=[{"wifi": 100000, "trash": 30000, "parking": 100000, "cleaning": 50000}],
    )
    notes: str | None = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def validate_dates(self) -> "ContractCreateRequest":
        if self.end_date < self.start_date:
            raise ValueError("Ngày kết thúc hợp đồng phải lớn hơn hoặc bằng ngày bắt đầu")
        for fee_name, fee_val in self.service_fees_json.items():
            if fee_val < 0:
                raise ValueError(f"Phí dịch vụ '{fee_name}' không được âm")
        return self


class ContractRenewRequest(BaseModel):
    new_end_date: date
    new_monthly_rent: Decimal | None = Field(default=None, ge=0)
    new_electricity_price: Decimal | None = Field(default=None, ge=0)
    new_water_price: Decimal | None = Field(default=None, ge=0)
    notes: str | None = Field(default=None, max_length=2000)


class ContractTerminateRequest(BaseModel):
    termination_date: date | None = None
    damage_deduction: Decimal = Field(default=Decimal("0.00"), ge=0)
    other_deduction: Decimal = Field(default=Decimal("0.00"), ge=0)
    notes: str | None = Field(default=None, max_length=2000)


class ContractOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    contract_code: str
    property_id: int
    property_name: str | None = None
    room_id: int
    room_number: str | None = None
    tenant_id: int
    tenant_name: str | None = None
    tenant_phone: str | None = None
    co_tenants_json: list[dict[str, Any]]
    start_date: date
    end_date: date
    monthly_rent: Decimal
    deposit_amount: Decimal
    payment_day: int
    electricity_price: Decimal
    water_price: Decimal
    service_fees_json: dict[str, Any]
    handover_assets_json: list[dict[str, Any]]
    status: ContractStatus
    days_until_expiry: int | None = None
    is_expiring_soon: bool = False
    notes: str | None
    created_at: datetime
    updated_at: datetime


class ContractTerminationSettlementOut(BaseModel):
    contract: ContractOut
    deposit_amount: Decimal
    unpaid_invoices_total: Decimal
    unpaid_invoice_codes: list[str] = Field(default_factory=list)
    damage_deduction: Decimal
    other_deduction: Decimal
    net_settlement: Decimal
    refund_amount: Decimal
    tenant_owes_amount: Decimal
