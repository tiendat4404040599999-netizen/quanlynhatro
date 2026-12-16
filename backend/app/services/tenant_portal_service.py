import math
from datetime import date
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import ConflictException, ForbiddenException, NotFoundException
from app.models.billing import Invoice, UtilityReading
from app.models.enums import (
    ContractStatus,
    InvoiceStatus,
    NotificationType,
    TicketStatus,
)
from app.models.property import Property, Room, StaffAssignment
from app.models.tenant import Contract, Tenant
from app.models.ticket import SupportTicket
from app.models.user import Notification, User
from app.schemas.common import PaginationMeta
from app.schemas.contract import ContractOut
from app.schemas.tenant_portal import (
    ContactPersonOut,
    TenantCurrentRoomOut,
    TenantInvoiceOut,
    TenantInvoicesResponseOut,
    TenantInvoiceUtilityOut,
    TenantOverviewOut,
    TenantPropertySummaryOut,
    TenantSubmitPaymentRequest,
    TenantUnpaidSummaryOut,
    TenantUtilityHistoryPoint,
)
from app.services.contract_service import _to_contract_out
from app.services.invoice_service import _to_invoice_out
from app.services.notification_service import notify_property_managers
from app.utils.audit import log_audit


def get_current_tenant_profile(db: Session, current_user: User) -> Tenant:
    """Resolve Tenant profile strictly from current authenticated user_id (anti-IDOR)."""
    tenant = db.scalar(
        select(Tenant)
        .options(joinedload(Tenant.user))
        .where(Tenant.user_id == current_user.id)
    )
    if tenant is None:
        raise NotFoundException("Không tìm thấy hồ sơ khách thuê gắn với tài khoản hiện tại")
    return tenant


def _get_primary_contract_for_tenant(db: Session, tenant_id: int) -> Contract | None:
    active = db.scalar(
        select(Contract)
        .options(
            joinedload(Contract.room).joinedload(Room.property).joinedload(Property.owner),
            joinedload(Contract.tenant).joinedload(Tenant.user),
        )
        .where(
            Contract.tenant_id == tenant_id,
            Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
        )
        .order_by(Contract.start_date.desc(), Contract.id.desc())
        .limit(1)
    )
    if active is not None:
        return active

    return db.scalar(
        select(Contract)
        .options(
            joinedload(Contract.room).joinedload(Room.property).joinedload(Property.owner),
            joinedload(Contract.tenant).joinedload(Tenant.user),
        )
        .where(Contract.tenant_id == tenant_id)
        .order_by(Contract.start_date.desc(), Contract.id.desc())
        .limit(1)
    )


def _shift_month_label(year: int, month: int, offset: int) -> str:
    total = year * 12 + (month - 1) + offset
    target_year = total // 12
    target_month = (total % 12) + 1
    return f"{target_year:04d}-{target_month:02d}"


def get_tenant_overview(db: Session, current_user: User) -> TenantOverviewOut:
    tenant = get_current_tenant_profile(db, current_user)
    today = date.today()
    contract = _get_primary_contract_for_tenant(db, tenant.id)

    current_room_out: TenantCurrentRoomOut | None = None
    property_out: TenantPropertySummaryOut | None = None
    landlord_out: ContactPersonOut | None = None
    staff_contacts: list[ContactPersonOut] = []

    if contract is not None and contract.room is not None:
        room = contract.room
        prop = room.property
        current_room_out = TenantCurrentRoomOut(
            room_id=room.id,
            room_number=room.room_number,
            floor=room.floor,
            area_sqm=room.area_sqm,
            contract_id=contract.id,
            contract_code=contract.contract_code,
            contract_status=contract.status,
            start_date=contract.start_date,
            end_date=contract.end_date,
            monthly_rent=contract.monthly_rent,
            deposit_amount=contract.deposit_amount,
            days_until_expiry=(contract.end_date - today).days,
        )

        if prop is not None:
            property_out = TenantPropertySummaryOut(
                property_id=prop.id,
                name=prop.name,
                address=prop.address,
                bank_name=prop.bank_name,
                bank_account_no=prop.bank_account_no,
                bank_account_name=prop.bank_account_name,
                bank_bin=prop.bank_bin,
                default_electricity_price=prop.default_electricity_price,
                default_water_price=prop.default_water_price,
            )
            if prop.owner is not None:
                landlord_out = ContactPersonOut(
                    full_name=prop.owner.full_name,
                    phone=prop.owner.phone,
                    email=prop.owner.email,
                    position="Chủ trọ",
                )

            assignments = list(
                db.scalars(
                    select(StaffAssignment)
                    .join(User, User.id == StaffAssignment.staff_id)
                    .options(joinedload(StaffAssignment.staff))
                    .where(
                        StaffAssignment.property_id == prop.id,
                        User.is_active.is_(True),
                    )
                    .order_by(StaffAssignment.id.asc())
                ).all()
            )
            staff_contacts = [
                ContactPersonOut(
                    full_name=assign.staff.full_name,
                    phone=assign.staff.phone,
                    email=assign.staff.email,
                    position=assign.position,
                )
                for assign in assignments
            ]

    tenant_invoices = list(
        db.scalars(
            select(Invoice).where(
                Invoice.tenant_id == tenant.id,
                Invoice.status != InvoiceStatus.PAID,
            )
        ).all()
    )
    unpaid_count = 0
    pending_confirm_count = 0
    overdue_count = 0
    total_remaining = Decimal("0.00")

    for inv in tenant_invoices:
        rem = max(Decimal("0.00"), Decimal(inv.total_amount) - Decimal(inv.paid_amount))
        total_remaining += rem
        if inv.status == InvoiceStatus.PENDING_CONFIRM:
            pending_confirm_count += 1
        elif inv.status == InvoiceStatus.OVERDUE or inv.due_date < today:
            overdue_count += 1
        else:
            unpaid_count += 1

    open_tickets_count = int(
        db.scalar(
            select(func.count(SupportTicket.id)).where(
                SupportTicket.tenant_id == tenant.id,
                SupportTicket.status.in_([TicketStatus.OPEN, TicketStatus.IN_PROGRESS]),
            )
        )
        or 0
    )

    unread_notifications_count = int(
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == current_user.id,
                Notification.is_read.is_(False),
            )
        )
        or 0
    )

    return TenantOverviewOut(
        tenant_id=tenant.id,
        full_name=current_user.full_name,
        email=current_user.email,
        phone=current_user.phone,
        temporary_residence_status=tenant.temporary_residence_status,
        current_room=current_room_out,
        property=property_out,
        landlord_contact=landlord_out,
        staff_contacts=staff_contacts,
        unpaid_invoices=TenantUnpaidSummaryOut(
            unpaid_count=unpaid_count,
            pending_confirm_count=pending_confirm_count,
            overdue_count=overdue_count,
            total_remaining_amount=total_remaining.quantize(Decimal("0.01")),
        ),
        open_tickets_count=open_tickets_count,
        unread_notifications_count=unread_notifications_count,
    )


def list_my_contracts(
    db: Session,
    current_user: User,
    *,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[ContractOut], int]:
    tenant = get_current_tenant_profile(db, current_user)
    stmt = (
        select(Contract)
        .options(
            joinedload(Contract.room).joinedload(Room.property),
            joinedload(Contract.tenant).joinedload(Tenant.user),
        )
        .where(Contract.tenant_id == tenant.id)
    )
    total = int(
        db.scalar(
            select(func.count(Contract.id)).where(Contract.tenant_id == tenant.id)
        )
        or 0
    )
    contracts = list(
        db.scalars(
            stmt.order_by(Contract.start_date.desc(), Contract.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    today = date.today()
    return [_to_contract_out(c, today) for c in contracts], total


def get_my_contract_detail(
    db: Session, current_user: User, contract_id: int
) -> ContractOut:
    tenant = get_current_tenant_profile(db, current_user)
    contract = db.scalar(
        select(Contract)
        .options(
            joinedload(Contract.room).joinedload(Room.property),
            joinedload(Contract.tenant).joinedload(Tenant.user),
        )
        .where(Contract.id == contract_id)
    )
    if contract is None:
        raise NotFoundException("Không tìm thấy hợp đồng yêu cầu")

    if contract.tenant_id != tenant.id:
        raise ForbiddenException("Bạn không có quyền xem hợp đồng của khách thuê khác")

    return _to_contract_out(contract, date.today())


def _to_tenant_invoice_out(
    inv: Invoice, reading: UtilityReading | None
) -> TenantInvoiceOut:
    base_out = _to_invoice_out(inv)
    util_out: TenantInvoiceUtilityOut | None = None
    if reading is not None:
        util_out = TenantInvoiceUtilityOut(
            elec_old=reading.elec_old,
            elec_new=reading.elec_new,
            elec_used=round(reading.elec_new - reading.elec_old, 2),
            water_old=reading.water_old,
            water_new=reading.water_new,
            water_used=round(reading.water_new - reading.water_old, 2),
            meter_image_url=reading.meter_image_url,
        )
    return TenantInvoiceOut(**base_out.model_dump(), utility_reading=util_out)


def list_my_invoices(
    db: Session,
    current_user: User,
    *,
    month: str | None = None,
    status: InvoiceStatus | None = None,
    page: int = 1,
    page_size: int = 20,
) -> TenantInvoicesResponseOut:
    tenant = get_current_tenant_profile(db, current_user)

    stmt = (
        select(Invoice)
        .options(
            joinedload(Invoice.room).joinedload(Room.property),
            joinedload(Invoice.contract),
            joinedload(Invoice.tenant).joinedload(Tenant.user),
        )
        .where(Invoice.tenant_id == tenant.id)
    )
    count_stmt = select(Invoice.id).where(Invoice.tenant_id == tenant.id)

    if month is not None:
        stmt = stmt.where(Invoice.month == month)
        count_stmt = count_stmt.where(Invoice.month == month)

    if status is not None:
        stmt = stmt.where(Invoice.status == status)
        count_stmt = count_stmt.where(Invoice.status == status)

    total_items = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    invoices = list(
        db.scalars(
            stmt.order_by(Invoice.month.desc(), Invoice.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )

    reading_map: dict[tuple[int, str], UtilityReading] = {}
    if invoices:
        room_ids = list({inv.room_id for inv in invoices})
        months = list({inv.month for inv in invoices})
        readings = list(
            db.scalars(
                select(UtilityReading).where(
                    UtilityReading.room_id.in_(room_ids),
                    UtilityReading.month.in_(months),
                )
            ).all()
        )
        reading_map = {(r.room_id, r.month): r for r in readings}

    items = [
        _to_tenant_invoice_out(inv, reading_map.get((inv.room_id, inv.month)))
        for inv in invoices
    ]

    # Build 6-month utility history chart for tenant's primary room
    today = date.today()
    anchor_yr, anchor_mo = today.year, today.month
    primary_contract = _get_primary_contract_for_tenant(db, tenant.id)
    history_points: list[TenantUtilityHistoryPoint] = []

    if primary_contract is not None:
        latest_month = db.scalar(
            select(func.max(UtilityReading.month)).where(
                UtilityReading.room_id == primary_contract.room_id
            )
        )
        if latest_month:
            l_yr, l_mo = map(int, latest_month.split("-"))
            if (l_yr, l_mo) > (anchor_yr, anchor_mo):
                anchor_yr, anchor_mo = l_yr, l_mo

        window_months = [_shift_month_label(anchor_yr, anchor_mo, off) for off in range(-5, 1)]
        hist_readings = list(
            db.scalars(
                select(UtilityReading).where(
                    UtilityReading.room_id == primary_contract.room_id,
                    UtilityReading.month.in_(window_months),
                )
            ).all()
        )
        hist_by_month = {r.month: r for r in hist_readings}
        for m_str in window_months:
            rd = hist_by_month.get(m_str)
            history_points.append(
                TenantUtilityHistoryPoint(
                    month=m_str,
                    elec_used=round(rd.elec_new - rd.elec_old, 2) if rd else 0.0,
                    water_used=round(rd.water_new - rd.water_old, 2) if rd else 0.0,
                )
            )
    else:
        window_months = [_shift_month_label(anchor_yr, anchor_mo, off) for off in range(-5, 1)]
        history_points = [
            TenantUtilityHistoryPoint(month=m_str, elec_used=0.0, water_used=0.0)
            for m_str in window_months
        ]

    total_pages = math.ceil(total_items / page_size) if total_items > 0 else 0
    return TenantInvoicesResponseOut(
        items=items,
        meta=PaginationMeta(
            page=page,
            page_size=page_size,
            total_items=total_items,
            total_pages=total_pages,
        ),
        utility_history_6_months=history_points,
    )


def get_my_invoice_detail(
    db: Session, current_user: User, invoice_id: int
) -> TenantInvoiceOut:
    tenant = get_current_tenant_profile(db, current_user)
    inv = db.scalar(
        select(Invoice)
        .options(
            joinedload(Invoice.room).joinedload(Room.property),
            joinedload(Invoice.contract),
            joinedload(Invoice.tenant).joinedload(Tenant.user),
        )
        .where(Invoice.id == invoice_id)
    )
    if inv is None:
        raise NotFoundException("Không tìm thấy hóa đơn yêu cầu")

    if inv.tenant_id != tenant.id:
        raise ForbiddenException("Bạn không có quyền xem hóa đơn của khách thuê khác")

    reading = db.scalar(
        select(UtilityReading).where(
            UtilityReading.room_id == inv.room_id,
            UtilityReading.month == inv.month,
        )
    )
    return _to_tenant_invoice_out(inv, reading)


def submit_invoice_payment_proof(
    db: Session,
    current_user: User,
    invoice_id: int,
    payload: TenantSubmitPaymentRequest,
    ip_address: str | None = None,
) -> TenantInvoiceOut:
    tenant = get_current_tenant_profile(db, current_user)
    inv = db.scalar(
        select(Invoice)
        .options(
            joinedload(Invoice.room).joinedload(Room.property),
            joinedload(Invoice.contract),
            joinedload(Invoice.tenant).joinedload(Tenant.user),
        )
        .where(Invoice.id == invoice_id)
    )
    if inv is None:
        raise NotFoundException("Không tìm thấy hóa đơn yêu cầu")

    if inv.tenant_id != tenant.id:
        raise ForbiddenException("Bạn không có quyền gửi minh chứng cho hóa đơn của khách thuê khác")

    if inv.status == InvoiceStatus.PAID:
        raise ConflictException(f"Hóa đơn {inv.invoice_code} đã được xác nhận thanh toán đủ")

    old_status = inv.status
    inv.payment_proof_url = payload.payment_proof_url.strip()
    inv.status = InvoiceStatus.PENDING_CONFIRM

    remaining = max(Decimal("0.00"), Decimal(inv.total_amount) - Decimal(inv.paid_amount))
    note_suffix = f" Ghi chú: {payload.note.strip()}" if payload.note and payload.note.strip() else ""

    notify_property_managers(
        db,
        property_id=inv.room.property_id,
        title=f"Khách thuê gửi minh chứng thanh toán {inv.invoice_code}",
        message=(
            f"Khách thuê {current_user.full_name} (Phòng {inv.room.room_number}) "
            f"đã tải ảnh biên lai thanh toán cho hóa đơn {inv.invoice_code} "
            f"(còn lại {int(remaining):,}đ).{note_suffix}"
        ),
        notif_type=NotificationType.PAYMENT,
        link_url="/admin/invoices",
    )

    log_audit(
        db,
        user=current_user,
        action="TENANT_SUBMIT_PAYMENT",
        entity_type="invoices",
        entity_id=inv.id,
        details={
            "invoice_code": inv.invoice_code,
            "property_id": inv.room.property_id,
            "room_number": inv.room.room_number,
            "old_status": old_status.value,
            "new_status": inv.status.value,
            "payment_proof_url": inv.payment_proof_url,
            "note": payload.note,
        },
        ip_address=ip_address,
    )
    db.commit()

    return get_my_invoice_detail(db, current_user, inv.id)
