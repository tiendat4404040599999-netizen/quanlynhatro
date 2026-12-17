import calendar
from datetime import date, datetime, timezone
from decimal import Decimal
import uuid

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import BadRequestException, ConflictException, NotFoundException
from app.models.billing import Invoice, UtilityReading
from app.models.enums import ContractStatus, InvoiceStatus, NotificationType
from app.models.property import Property, Room
from app.models.tenant import Contract, Tenant
from app.models.user import Notification, User
from app.schemas.billing import (
    InvoiceConfirmPaymentRequest,
    InvoiceGenerateRequest,
    InvoiceGenerateResult,
    InvoiceOut,
)
from app.services.access_control import get_accessible_property_ids, verify_property_access
from app.utils.audit import log_audit
from app.utils.vietqr import build_vietqr_url


def _to_invoice_out(inv: Invoice) -> InvoiceOut:
    room = inv.room
    prop = room.property if room else None
    contract = inv.contract
    tenant = inv.tenant
    tenant_user = tenant.user if tenant else None
    remaining = max(Decimal("0.00"), Decimal(inv.total_amount) - Decimal(inv.paid_amount))

    return InvoiceOut(
        id=inv.id,
        invoice_code=inv.invoice_code,
        property_id=room.property_id if room else 0,
        property_name=prop.name if prop else None,
        contract_id=inv.contract_id,
        contract_code=contract.contract_code if contract else None,
        room_id=inv.room_id,
        room_number=room.room_number if room else None,
        tenant_id=inv.tenant_id,
        tenant_name=tenant_user.full_name if tenant_user else None,
        month=inv.month,
        rent_amount=inv.rent_amount,
        elec_amount=inv.elec_amount,
        water_amount=inv.water_amount,
        service_amount=inv.service_amount,
        other_fees=inv.other_fees,
        discount=inv.discount,
        total_amount=inv.total_amount,
        paid_amount=inv.paid_amount,
        remaining_amount=remaining,
        status=inv.status,
        due_date=inv.due_date,
        qr_url=inv.qr_url,
        payment_proof_url=inv.payment_proof_url,
        paid_at=inv.paid_at,
        created_at=inv.created_at,
        updated_at=inv.updated_at,
    )


def _load_invoice_or_404(db: Session, invoice_id: int) -> Invoice:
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
    return inv


def list_invoices(
    db: Session,
    current_user: User,
    *,
    property_id: int | None = None,
    room_id: int | None = None,
    tenant_id: int | None = None,
    month: str | None = None,
    status: InvoiceStatus | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[InvoiceOut], int]:
    if property_id is not None:
        verify_property_access(db, current_user, property_id)
        accessible_ids: list[int] | None = [property_id]
    else:
        accessible_ids = get_accessible_property_ids(db, current_user)
        if accessible_ids is not None and not accessible_ids:
            return [], 0

    stmt = (
        select(Invoice)
        .join(Room, Room.id == Invoice.room_id)
        .join(Tenant, Tenant.id == Invoice.tenant_id)
        .join(User, User.id == Tenant.user_id)
        .options(
            joinedload(Invoice.room).joinedload(Room.property),
            joinedload(Invoice.contract),
            joinedload(Invoice.tenant).joinedload(Tenant.user),
        )
    )
    count_stmt = (
        select(Invoice.id)
        .join(Room, Room.id == Invoice.room_id)
        .join(Tenant, Tenant.id == Invoice.tenant_id)
        .join(User, User.id == Tenant.user_id)
    )

    if accessible_ids is not None:
        stmt = stmt.where(Room.property_id.in_(accessible_ids))
        count_stmt = count_stmt.where(Room.property_id.in_(accessible_ids))

    if room_id is not None:
        stmt = stmt.where(Invoice.room_id == room_id)
        count_stmt = count_stmt.where(Invoice.room_id == room_id)

    if tenant_id is not None:
        stmt = stmt.where(Invoice.tenant_id == tenant_id)
        count_stmt = count_stmt.where(Invoice.tenant_id == tenant_id)

    if month is not None:
        stmt = stmt.where(Invoice.month == month)
        count_stmt = count_stmt.where(Invoice.month == month)

    if status is not None:
        stmt = stmt.where(Invoice.status == status)
        count_stmt = count_stmt.where(Invoice.status == status)

    if search and search.strip():
        kw = f"%{search.strip()}%"
        cond = or_(
            Invoice.invoice_code.ilike(kw),
            Room.room_number.ilike(kw),
            User.full_name.ilike(kw),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    invoices = list(
        db.scalars(
            stmt.order_by(Invoice.month.desc(), Invoice.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return [_to_invoice_out(inv) for inv in invoices], total


def get_invoice_detail(db: Session, current_user: User, invoice_id: int) -> InvoiceOut:
    inv = _load_invoice_or_404(db, invoice_id)
    verify_property_access(db, current_user, inv.room.property_id)
    return _to_invoice_out(inv)


def generate_monthly_invoices(
    db: Session,
    current_user: User,
    payload: InvoiceGenerateRequest,
    ip_address: str | None = None,
) -> InvoiceGenerateResult:
    if payload.property_id is not None:
        verify_property_access(
            db, current_user, payload.property_id, required_permission="collect_payment"
        )
        target_property_ids: list[int] | None = [payload.property_id]
    else:
        accessible_ids = get_accessible_property_ids(db, current_user)
        if accessible_ids is not None:
            for pid in accessible_ids:
                verify_property_access(
                    db, current_user, pid, required_permission="collect_payment"
                )
        target_property_ids = accessible_ids

    if target_property_ids is not None and not target_property_ids:
        return InvoiceGenerateResult(
            month=payload.month,
            generated_count=0,
            skipped_count=0,
            warnings=[],
            invoices=[],
        )

    year_str, month_str = payload.month.split("-")
    year_num = int(year_str)
    month_num = int(month_str)
    last_day = calendar.monthrange(year_num, month_num)[1]
    month_first_day = date(year_num, month_num, 1)
    month_last_day = date(year_num, month_num, last_day)

    contracts_stmt = (
        select(Contract)
        .join(Room, Room.id == Contract.room_id)
        .options(
            joinedload(Contract.room).joinedload(Room.property),
            joinedload(Contract.tenant).joinedload(Tenant.user),
        )
        .where(
            Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
            Contract.start_date <= month_last_day,
            Contract.end_date >= month_first_day,
        )
        .order_by(Room.property_id.asc(), Room.room_number.asc())
    )
    if target_property_ids is not None:
        contracts_stmt = contracts_stmt.where(Room.property_id.in_(target_property_ids))

    contracts = list(db.scalars(contracts_stmt).all())
    if not contracts:
        return InvoiceGenerateResult(
            month=payload.month,
            generated_count=0,
            skipped_count=0,
            warnings=[],
            invoices=[],
        )

    contract_ids = [c.id for c in contracts]
    room_ids = [c.room_id for c in contracts]

    existing_contract_ids = set(
        db.scalars(
            select(Invoice.contract_id).where(
                Invoice.contract_id.in_(contract_ids),
                Invoice.month == payload.month,
            )
        ).all()
    )

    readings = list(
        db.scalars(
            select(UtilityReading).where(
                UtilityReading.room_id.in_(room_ids),
                UtilityReading.month == payload.month,
            )
        ).all()
    )
    readings_by_room = {r.room_id: r for r in readings}

    month_prefix = f"INV-{year_str}{month_str}-"
    used_codes = set(
        db.scalars(
            select(Invoice.invoice_code).where(Invoice.invoice_code.like(f"{month_prefix}%"))
        ).all()
    )

    created_invoices: list[Invoice] = []
    skipped_count = 0
    warnings: list[str] = []

    for contract in contracts:
        room = contract.room
        prop: Property = room.property
        tenant = contract.tenant

        if contract.id in existing_contract_ids:
            if not payload.skip_existing:
                raise ConflictException(
                    f"Phòng {room.room_number} (hợp đồng {contract.contract_code}) đã có hóa đơn tháng {payload.month}"
                )
            skipped_count += 1
            continue

        reading = readings_by_room.get(room.id)
        if reading is not None:
            elec_used = Decimal(str(reading.elec_new)) - Decimal(str(reading.elec_old))
            water_used = Decimal(str(reading.water_new)) - Decimal(str(reading.water_old))
            elec_amount = (elec_used * Decimal(contract.electricity_price)).quantize(Decimal("0.01"))
            water_amount = (water_used * Decimal(contract.water_price)).quantize(Decimal("0.01"))
        else:
            elec_amount = Decimal("0.00")
            water_amount = Decimal("0.00")
            warnings.append(
                f"Phòng {room.room_number} chưa chốt chỉ số điện-nước tháng {payload.month}; tạm tính 0đ."
            )

        rent_amount = Decimal(contract.monthly_rent).quantize(Decimal("0.01"))
        service_amount = sum(
            (Decimal(str(val)) for val in (contract.service_fees_json or {}).values()),
            start=Decimal("0.00"),
        ).quantize(Decimal("0.01"))

        total_amount = (
            rent_amount
            + elec_amount
            + water_amount
            + service_amount
            + payload.other_fees
            - payload.discount
        )
        if total_amount < Decimal("0.00"):
            total_amount = Decimal("0.00")
        total_amount = total_amount.quantize(Decimal("0.01"))

        base_code = f"{month_prefix}{room.room_number}"
        invoice_code = base_code
        if invoice_code in used_codes:
            invoice_code = f"{base_code}-{contract.id}"
        while invoice_code in used_codes:
            invoice_code = f"{base_code}-{contract.id}-{uuid.uuid4().hex[:4].upper()}"
        used_codes.add(invoice_code)

        qr_url = build_vietqr_url(
            bank_bin=prop.bank_bin,
            bank_account_no=prop.bank_account_no,
            bank_account_name=prop.bank_account_name,
            amount=total_amount,
            invoice_code=invoice_code,
        )

        due_day = min(contract.payment_day, last_day)
        due_date = date(year_num, month_num, due_day)

        invoice = Invoice(
            invoice_code=invoice_code,
            contract_id=contract.id,
            room_id=room.id,
            tenant_id=tenant.id,
            month=payload.month,
            rent_amount=rent_amount,
            elec_amount=elec_amount,
            water_amount=water_amount,
            service_amount=service_amount,
            other_fees=payload.other_fees.quantize(Decimal("0.01")),
            discount=payload.discount.quantize(Decimal("0.01")),
            total_amount=total_amount,
            paid_amount=Decimal("0.00"),
            status=InvoiceStatus.UNPAID,
            due_date=due_date,
            qr_url=qr_url,
        )
        db.add(invoice)
        created_invoices.append(invoice)

        db.add(
            Notification(
                user_id=tenant.user_id,
                title=f"Hóa đơn tiền phòng tháng {payload.month} - Phòng {room.room_number}",
                message=(
                    f"Hóa đơn {invoice_code} tổng cộng {int(total_amount):,}đ đã được phát hành. "
                    f"Hạn thanh toán: {due_date:%d/%m/%Y}."
                ),
                type=NotificationType.INVOICE,
                link_url="/tenant/invoices",
            )
        )

    db.flush()
    log_audit(
        db,
        user=current_user,
        action="GENERATE_INVOICES",
        entity_type="invoices",
        entity_id=payload.month,
        details={
            "month": payload.month,
            "property_id": payload.property_id,
            "generated_count": len(created_invoices),
            "skipped_count": skipped_count,
            "invoice_codes": [inv.invoice_code for inv in created_invoices],
        },
        ip_address=ip_address,
    )
    db.commit()

    generated_ids = [inv.id for inv in created_invoices]
    refreshed = (
        list(
            db.scalars(
                select(Invoice)
                .options(
                    joinedload(Invoice.room).joinedload(Room.property),
                    joinedload(Invoice.contract),
                    joinedload(Invoice.tenant).joinedload(Tenant.user),
                )
                .where(Invoice.id.in_(generated_ids))
                .order_by(Invoice.id.asc())
            ).all()
        )
        if generated_ids
        else []
    )

    return InvoiceGenerateResult(
        month=payload.month,
        generated_count=len(refreshed),
        skipped_count=skipped_count,
        warnings=warnings,
        invoices=[_to_invoice_out(inv) for inv in refreshed],
    )


def confirm_invoice_payment(
    db: Session,
    current_user: User,
    invoice_id: int,
    payload: InvoiceConfirmPaymentRequest,
    ip_address: str | None = None,
) -> InvoiceOut:
    inv = _load_invoice_or_404(db, invoice_id)
    verify_property_access(
        db, current_user, inv.room.property_id, required_permission="collect_payment"
    )

    if inv.status == InvoiceStatus.PAID:
        raise ConflictException(f"Hóa đơn {inv.invoice_code} đã được thanh toán đủ trước đó")

    total_amount = Decimal(inv.total_amount)
    old_paid = Decimal(inv.paid_amount)
    new_paid = (old_paid + payload.amount).quantize(Decimal("0.01"))

    if new_paid > total_amount:
        remaining = total_amount - old_paid
        raise BadRequestException(
            f"Số tiền xác nhận ({int(payload.amount):,}đ) vượt quá số nợ còn lại ({int(remaining):,}đ)"
        )

    old_status = inv.status
    inv.paid_amount = new_paid
    inv.paid_at = payload.paid_at or datetime.now(timezone.utc)
    if new_paid >= total_amount:
        inv.status = InvoiceStatus.PAID
    else:
        inv.status = InvoiceStatus.PARTIAL

    remaining_after = max(Decimal("0.00"), total_amount - new_paid)

    db.add(
        Notification(
            user_id=inv.tenant.user_id,
            title=f"Xác nhận thanh toán hóa đơn {inv.invoice_code}",
            message=(
                f"Đã ghi nhận khoản thanh toán {int(payload.amount):,}đ cho phòng {inv.room.room_number}. "
                + (
                    "Hóa đơn đã được thanh toán hoàn tất."
                    if inv.status == InvoiceStatus.PAID
                    else f"Số tiền còn lại: {int(remaining_after):,}đ."
                )
            ),
            type=NotificationType.PAYMENT,
            link_url="/tenant/invoices",
        )
    )

    log_audit(
        db,
        user=current_user,
        action="CONFIRM_INVOICE_PAYMENT",
        entity_type="invoices",
        entity_id=inv.id,
        details={
            "invoice_code": inv.invoice_code,
            "property_id": inv.room.property_id,
            "room_number": inv.room.room_number,
            "amount_confirmed": str(payload.amount),
            "old_paid_amount": str(old_paid),
            "new_paid_amount": str(new_paid),
            "old_status": old_status.value,
            "new_status": inv.status.value,
            "payment_note": payload.payment_note,
        },
        ip_address=ip_address,
    )
    db.commit()
    return _to_invoice_out(_load_invoice_or_404(db, inv.id))
