from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.enums import TicketCategory, TicketPriority, TicketStatus


class TicketCreateRequest(BaseModel):
    category: TicketCategory
    priority: TicketPriority = TicketPriority.MEDIUM
    title: str = Field(min_length=3, max_length=200, examples=["Điều hòa phòng bị chảy nước"])
    description: str = Field(min_length=5, max_length=3000)
    images_json: list[str] = Field(
        default_factory=list,
        max_length=3,
        description="Tối đa 3 đường dẫn ảnh đính kèm",
    )
    room_id: int | None = Field(default=None, ge=1)


class TicketAdminUpdateRequest(BaseModel):
    assigned_to: int | None = Field(default=None, ge=1)
    status: TicketStatus | None = None
    resolution_note: str | None = Field(default=None, max_length=3000)
    create_expense: bool = False
    expense_amount: Decimal | None = Field(default=None, gt=0)
    expense_description: str | None = Field(default=None, max_length=2000)
    expense_date: date | None = None

    @model_validator(mode="after")
    def validate_expense_fields(self) -> "TicketAdminUpdateRequest":
        if self.create_expense and self.expense_amount is None:
            raise ValueError("Phải cung cấp expense_amount (> 0) khi create_expense là True")
        return self


class TicketRateRequest(BaseModel):
    rating: int = Field(ge=1, le=5, examples=[5])
    comment: str | None = Field(default=None, max_length=2000)


class TicketOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    ticket_code: str
    property_id: int
    property_name: str | None = None
    room_id: int
    room_number: str | None = None
    tenant_id: int
    tenant_name: str | None = None
    tenant_phone: str | None = None
    category: TicketCategory
    priority: TicketPriority
    title: str
    description: str
    images_json: list[str]
    status: TicketStatus
    assigned_to: int | None
    assignee_name: str | None = None
    resolution_note: str | None
    tenant_rating: int | None
    tenant_feedback: str | None
    created_at: datetime
    updated_at: datetime


class TicketAdminUpdateOut(TicketOut):
    created_expense_id: int | None = None
