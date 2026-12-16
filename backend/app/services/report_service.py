import calendar
from datetime import date, timedelta
from decimal import Decimal

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.models.billing import Expense, Invoice
from app.models.enums import (
    ContractStatus,
    InvoiceStatus,
    RoomStatus,
    TicketPriority,
    TicketStatus,
)
from app.models.property import Room
from app.models.tenant import Contract, Tenant
from app.models.ticket import SupportTicket
from app.models.user import User
from app.schemas.report import (
    DashboardAlertsOut,
    DashboardReportOut,
    ExpiringContractAlert,
    MonthlyFinancialPoint,
    MonthlyFinancialSummaryOut,
    OccupancySummaryOut,
    OverdueInvoiceAlert,
    UrgentTicketAlert,
)
from app.services.access_control import get_accessible_property_ids, verify_property_access


def _shift_month_str(year: int, month: int, offset: int) -> tuple[str, date, date]:
    total = year * 12 + (month - 1) + offset
    target_year = total // 12
    target_month = (total % 12) + 1
    last_day = calendar.monthrange(target_year, target_month)[1]
    return (
        f"{target_year:04d}-{target_month:02d}",
        date(target_year, target_month, 1),
        date(target_year, target_month, last_day),
    )


def get_dashboard_report(
    db: Session,
    current_user: User,
    *,
    property_id: int | None = None,
    month: str | None = None,
) -> DashboardReportOut:
    today = date.today()
    target_month = month or f"{today.year:04d}-{today.month:02d}"
    yr, mo = map(int, target_month.split("-"))

    if property_id is not None:
        verify_property_access(db, current_user, property_id)
        accessible_ids: list[int] | None = [property_id]
    else:
        accessible_ids = get_accessible_property_ids(db, current_user)

    if accessible_ids is not None and not accessible_ids:
        empty_chart = [
            MonthlyFinancialPoint(
                month=_shift_month_str(yr, mo, offset)[0],
                revenue=Decimal("0.00"),
                expense=Decimal("0.00"),
                profit=Decimal("0.00"),
            )
            for offset in range(-5, 1)
        ]
        return DashboardReportOut(
            month=target_month,
            property_id=property_id,
            occupancy=OccupancySummaryOut(
                total_rooms=0,
                occupied_rooms=0,
                available_rooms=0,
                reserved_rooms=0,
                maintenance_rooms=0,
                occupancy_rate=0.0,
            ),
            financials=MonthlyFinancialSummaryOut(
                total_billed=Decimal("0.00"),
                actual_revenue=Decimal("0.00"),
                outstanding_debt=Decimal("0.00"),
                total_all_time_debt=Decimal("0.00"),
                total_expenses=Decimal("0.00"),
                net_profit=Decimal("0.00"),
            ),
            chart_6_months=empty_chart,
            alerts=DashboardAlertsOut(),
        )

    # 1. Room occupancy summary
    room_stmt = select(Room.status, func.count(Room.id))
    if accessible_ids is not None:
        room_stmt = room_stmt.where(Room.property_id.in_(accessible_ids))
    room_rows = db.execute(room_stmt.group_by(Room.status)).all()

    status_counts = {s: 0 for s in RoomStatus}
    for r_status, cnt in room_rows:
        status_counts[r_status] = int(cnt)
    total_rooms = sum(status_counts.values())
    occupied_rooms = status_counts[RoomStatus.OCCUPIED]
    occupancy_rate = round((occupied_rooms / total_rooms) * 100, 2) if total_rooms > 0 else 0.0

    occupancy = OccupancySummaryOut(
        total_rooms=total_rooms,
        occupied_rooms=occupied_rooms,
        available_rooms=status_counts[RoomStatus.AVAILABLE],
        reserved_rooms=status_counts[RoomStatus.RESERVED],
        maintenance_rooms=status_counts[RoomStatus.MAINTENANCE],
        occupancy_rate=occupancy_rate,
    )

    # 2. 6-month revenue vs expense series ending at target_month
    months_window = [_shift_month_str(yr, mo, offset) for offset in range(-5, 1)]
    month_strs = [m[0] for m in months_window]
    chart_start_date = months_window[0][1]
    chart_end_date = months_window[-1][2]

    inv_window_stmt = (
        select(
            Invoice.month,
            func.coalesce(func.sum(Invoice.total_amount), 0),
            func.coalesce(func.sum(Invoice.paid_amount), 0),
        )
        .join(Room, Room.id == Invoice.room_id)
        .where(Invoice.month.in_(month_strs))
    )
    if accessible_ids is not None:
        inv_window_stmt = inv_window_stmt.where(Room.property_id.in_(accessible_ids))
    inv_rows = db.execute(inv_window_stmt.group_by(Invoice.month)).all()

    billed_by_month: dict[str, Decimal] = {}
    revenue_by_month: dict[str, Decimal] = {}
    for m_str, billed_sum, paid_sum in inv_rows:
        billed_by_month[m_str] = Decimal(str(billed_sum))
        revenue_by_month[m_str] = Decimal(str(paid_sum))

    exp_window_stmt = select(Expense.expense_date, Expense.amount).where(
        Expense.expense_date >= chart_start_date,
        Expense.expense_date <= chart_end_date,
    )
    if accessible_ids is not None:
        exp_window_stmt = exp_window_stmt.where(Expense.property_id.in_(accessible_ids))
    exp_rows = db.execute(exp_window_stmt).all()

    expense_by_month: dict[str, Decimal] = {m: Decimal("0.00") for m in month_strs}
    for exp_dt, exp_amt in exp_rows:
        m_key = f"{exp_dt.year:04d}-{exp_dt.month:02d}"
        if m_key in expense_by_month:
            expense_by_month[m_key] += Decimal(str(exp_amt))

    chart_6_months: list[MonthlyFinancialPoint] = []
    for m_str in month_strs:
        rev = revenue_by_month.get(m_str, Decimal("0.00")).quantize(Decimal("0.01"))
        exp = expense_by_month.get(m_str, Decimal("0.00")).quantize(Decimal("0.01"))
        chart_6_months.append(
            MonthlyFinancialPoint(
                month=m_str,
                revenue=rev,
                expense=exp,
                profit=(rev - exp).quantize(Decimal("0.01")),
            )
        )

    # 3. Target-month financial KPIs + total all-time outstanding debt
    total_billed = billed_by_month.get(target_month, Decimal("0.00")).quantize(Decimal("0.01"))
    actual_revenue = revenue_by_month.get(target_month, Decimal("0.00")).quantize(Decimal("0.01"))
    month_debt = max(Decimal("0.00"), total_billed - actual_revenue).quantize(Decimal("0.01"))
    total_expenses = expense_by_month.get(target_month, Decimal("0.00")).quantize(Decimal("0.01"))
    net_profit = (actual_revenue - total_expenses).quantize(Decimal("0.01"))

    debt_stmt = (
        select(func.coalesce(func.sum(Invoice.total_amount - Invoice.paid_amount), 0))
        .join(Room, Room.id == Invoice.room_id)
        .where(Invoice.status != InvoiceStatus.PAID)
    )
    if accessible_ids is not None:
        debt_stmt = debt_stmt.where(Room.property_id.in_(accessible_ids))
    total_all_time_debt = max(
        Decimal("0.00"),
        Decimal(str(db.scalar(debt_stmt) or 0)),
    ).quantize(Decimal("0.01"))

    financials = MonthlyFinancialSummaryOut(
        total_billed=total_billed,
        actual_revenue=actual_revenue,
        outstanding_debt=month_debt,
        total_all_time_debt=total_all_time_debt,
        total_expenses=total_expenses,
        net_profit=net_profit,
    )

    # 4. Operational Alerts
    expiry_cutoff = today + timedelta(days=30)
    exp_contracts_stmt = (
        select(Contract)
        .join(Room, Room.id == Contract.room_id)
        .options(
            joinedload(Contract.room).joinedload(Room.property),
            joinedload(Contract.tenant).joinedload(Tenant.user),
        )
        .where(
            Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
            Contract.end_date <= expiry_cutoff,
        )
        .order_by(Contract.end_date.asc())
    )
    if accessible_ids is not None:
        exp_contracts_stmt = exp_contracts_stmt.where(Room.property_id.in_(accessible_ids))
    expiring_contracts = [
        ExpiringContractAlert(
            contract_id=c.id,
            contract_code=c.contract_code,
            property_name=c.room.property.name,
            room_number=c.room.room_number,
            tenant_name=c.tenant.user.full_name,
            end_date=c.end_date,
            days_remaining=(c.end_date - today).days,
            status=c.status,
        )
        for c in db.scalars(exp_contracts_stmt).all()
    ]

    overdue_stmt = (
        select(Invoice)
        .join(Room, Room.id == Invoice.room_id)
        .options(
            joinedload(Invoice.room).joinedload(Room.property),
            joinedload(Invoice.tenant).joinedload(Tenant.user),
        )
        .where(
            or_(
                Invoice.status == InvoiceStatus.OVERDUE,
                (
                    Invoice.status.in_([InvoiceStatus.UNPAID, InvoiceStatus.PARTIAL])
                    & (Invoice.due_date < today)
                ),
            )
        )
        .order_by(Invoice.due_date.asc())
    )
    if accessible_ids is not None:
        overdue_stmt = overdue_stmt.where(Room.property_id.in_(accessible_ids))
    overdue_invoices = [
        OverdueInvoiceAlert(
            invoice_id=inv.id,
            invoice_code=inv.invoice_code,
            property_name=inv.room.property.name,
            room_number=inv.room.room_number,
            tenant_name=inv.tenant.user.full_name,
            month=inv.month,
            due_date=inv.due_date,
            remaining_amount=max(
                Decimal("0.00"), Decimal(inv.total_amount) - Decimal(inv.paid_amount)
            ),
            status=inv.status,
        )
        for inv in db.scalars(overdue_stmt).all()
    ]

    tickets_stmt = (
        select(SupportTicket)
        .options(
            joinedload(SupportTicket.property),
            joinedload(SupportTicket.room),
        )
        .where(
            SupportTicket.status.in_([TicketStatus.OPEN, TicketStatus.IN_PROGRESS]),
            SupportTicket.priority.in_([TicketPriority.URGENT, TicketPriority.HIGH]),
        )
        .order_by(SupportTicket.created_at.desc())
    )
    if accessible_ids is not None:
        tickets_stmt = tickets_stmt.where(SupportTicket.property_id.in_(accessible_ids))
    urgent_tickets = [
        UrgentTicketAlert(
            ticket_id=tk.id,
            ticket_code=tk.ticket_code,
            property_name=tk.property.name,
            room_number=tk.room.room_number,
            title=tk.title,
            priority=tk.priority,
            status=tk.status,
            created_at=tk.created_at,
        )
        for tk in db.scalars(tickets_stmt).all()
    ]
    urgent_tickets.sort(
        key=lambda t: (0 if t.priority == TicketPriority.URGENT else 1, t.created_at),
    )

    return DashboardReportOut(
        month=target_month,
        property_id=property_id,
        occupancy=occupancy,
        financials=financials,
        chart_6_months=chart_6_months,
        alerts=DashboardAlertsOut(
            expiring_contracts=expiring_contracts,
            overdue_invoices=overdue_invoices,
            urgent_tickets=urgent_tickets,
        ),
    )
