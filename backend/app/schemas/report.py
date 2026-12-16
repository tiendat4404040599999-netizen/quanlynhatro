from datetime import date, datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field

from app.models.enums import ContractStatus, ExpenseCategory, InvoiceStatus, TicketPriority, TicketStatus


class ExpenseCreateRequest(BaseModel):
    property_id: int = Field(ge=1)
    room_id: int | None = Field(default=None, ge=1)
    category: ExpenseCategory
    amount: Decimal = Field(gt=0, examples=[Decimal("1500000.00")])
    expense_date: date
    description: str = Field(min_length=2, max_length=2000)


class ExpenseUpdateRequest(BaseModel):
    room_id: int | None = Field(default=None, ge=1)
    clear_room: bool = False
    category: ExpenseCategory | None = None
    amount: Decimal | None = Field(default=None, gt=0)
    expense_date: date | None = None
    description: str | None = Field(default=None, min_length=2, max_length=2000)


class ExpenseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    property_id: int
    property_name: str | None = None
    room_id: int | None
    room_number: str | None = None
    category: ExpenseCategory
    amount: Decimal
    expense_date: date
    description: str
    created_by: int | None
    creator_name: str | None = None
    created_at: datetime
    updated_at: datetime


class OccupancySummaryOut(BaseModel):
    total_rooms: int
    occupied_rooms: int
    available_rooms: int
    reserved_rooms: int
    maintenance_rooms: int
    occupancy_rate: float


class MonthlyFinancialSummaryOut(BaseModel):
    total_billed: Decimal
    actual_revenue: Decimal
    outstanding_debt: Decimal
    total_all_time_debt: Decimal
    total_expenses: Decimal
    net_profit: Decimal


class MonthlyFinancialPoint(BaseModel):
    month: str
    revenue: Decimal
    expense: Decimal
    profit: Decimal


class ExpiringContractAlert(BaseModel):
    contract_id: int
    contract_code: str
    property_name: str
    room_number: str
    tenant_name: str
    end_date: date
    days_remaining: int
    status: ContractStatus


class OverdueInvoiceAlert(BaseModel):
    invoice_id: int
    invoice_code: str
    property_name: str
    room_number: str
    tenant_name: str
    month: str
    due_date: date
    remaining_amount: Decimal
    status: InvoiceStatus


class UrgentTicketAlert(BaseModel):
    ticket_id: int
    ticket_code: str
    property_name: str
    room_number: str
    title: str
    priority: TicketPriority
    status: TicketStatus
    created_at: datetime


class DashboardAlertsOut(BaseModel):
    expiring_contracts: list[ExpiringContractAlert] = Field(default_factory=list)
    overdue_invoices: list[OverdueInvoiceAlert] = Field(default_factory=list)
    urgent_tickets: list[UrgentTicketAlert] = Field(default_factory=list)


class DashboardReportOut(BaseModel):
    month: str
    property_id: int | None = None
    occupancy: OccupancySummaryOut
    financials: MonthlyFinancialSummaryOut
    chart_6_months: list[MonthlyFinancialPoint]
    alerts: DashboardAlertsOut
