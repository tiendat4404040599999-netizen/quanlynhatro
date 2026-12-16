from datetime import date
from decimal import Decimal

from pydantic import BaseModel, Field

from app.models.enums import ContractStatus, TemporaryResidenceStatus
from app.schemas.billing import InvoiceOut
from app.schemas.common import PaginationMeta


class ContactPersonOut(BaseModel):
    full_name: str
    phone: str | None
    email: str
    position: str | None = None


class TenantPropertySummaryOut(BaseModel):
    property_id: int
    name: str
    address: str
    bank_name: str | None
    bank_account_no: str | None
    bank_account_name: str | None
    bank_bin: str | None
    default_electricity_price: Decimal
    default_water_price: Decimal


class TenantCurrentRoomOut(BaseModel):
    room_id: int
    room_number: str
    floor: int
    area_sqm: float
    contract_id: int
    contract_code: str
    contract_status: ContractStatus
    start_date: date
    end_date: date
    monthly_rent: Decimal
    deposit_amount: Decimal
    days_until_expiry: int


class TenantUnpaidSummaryOut(BaseModel):
    unpaid_count: int
    pending_confirm_count: int
    overdue_count: int
    total_remaining_amount: Decimal


class TenantOverviewOut(BaseModel):
    tenant_id: int
    full_name: str
    email: str
    phone: str | None
    temporary_residence_status: TemporaryResidenceStatus
    current_room: TenantCurrentRoomOut | None = None
    property: TenantPropertySummaryOut | None = None
    landlord_contact: ContactPersonOut | None = None
    staff_contacts: list[ContactPersonOut] = Field(default_factory=list)
    unpaid_invoices: TenantUnpaidSummaryOut
    open_tickets_count: int
    unread_notifications_count: int


class TenantInvoiceUtilityOut(BaseModel):
    elec_old: float
    elec_new: float
    elec_used: float
    water_old: float
    water_new: float
    water_used: float
    meter_image_url: str | None = None


class TenantInvoiceOut(InvoiceOut):
    utility_reading: TenantInvoiceUtilityOut | None = None


class TenantUtilityHistoryPoint(BaseModel):
    month: str
    elec_used: float
    water_used: float


class TenantInvoicesResponseOut(BaseModel):
    items: list[TenantInvoiceOut]
    meta: PaginationMeta
    utility_history_6_months: list[TenantUtilityHistoryPoint] = Field(default_factory=list)


class TenantSubmitPaymentRequest(BaseModel):
    payment_proof_url: str = Field(min_length=1, max_length=500, examples=["/uploads/payments/receipt.jpg"])
    note: str | None = Field(default=None, max_length=1000)
