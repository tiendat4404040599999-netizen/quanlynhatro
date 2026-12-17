from datetime import date
from decimal import Decimal

from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import BadRequestException, ConflictException, NotFoundException
from app.models.billing import Invoice
from app.models.enums import ContractStatus, InvoiceStatus, NotificationType, RoomStatus
from app.models.property import Asset, Room
from app.models.tenant import Contract, Tenant
from app.models.user import Notification, User
from app.schemas.contract import (
    ContractCreateRequest,
    ContractOut,
    ContractRenewRequest,
    ContractTerminateRequest,
    ContractTerminationSettlementOut,
)
from app.services.access_control import get_accessible_property_ids, verify_property_access
from app.utils.audit import log_audit

EXPIRING_WARNING_DAYS = 30


def compute_expiry_status(end_date: date, current_status: ContractStatus, today: date) -> ContractStatus:
    """Compute updated status for active/expiring contracts based on 30-day threshold."""
    if current_status == ContractStatus.TERMINATED:
        return ContractStatus.TERMINATED
    days_left = (end_date - today).days
    if days_left < 0:
        return ContractStatus.EXPIRED
    if days_left < EXPIRING_WARNING_DAYS:
        return ContractStatus.EXPIRING_SOON
    return ContractStatus.ACTIVE


def _to_contract_out(contract: Contract, today: date | None = None) -> ContractOut:
    ref_today = today or date.today()
    effective_status = compute_expiry_status(contract.end_date, contract.status, ref_today)
    days_left = (contract.end_date - ref_today).days
    is_expiring = (
        effective_status in (ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON)
        and 0 <= days_left < EXPIRING_WARNING_DAYS
    )
    room = contract.room
    prop = room.property if room else None
    tenant = contract.tenant
    tenant_user = tenant.user if tenant else None

    return ContractOut(
        id=contract.id,
        contract_code=contract.contract_code,
        property_id=room.property_id if room else 0,
        property_name=prop.name if prop else None,
        room_id=contract.room_id,
        room_number=room.room_number if room else None,
        tenant_id=contract.tenant_id,
        tenant_name=tenant_user.full_name if tenant_user else None,
        tenant_phone=tenant_user.phone if tenant_user else None,
        co_tenants_json=contract.co_tenants_json,
        start_date=contract.start_date,
        end_date=contract.end_date,
        monthly_rent=contract.monthly_rent,
        deposit_amount=contract.deposit_amount,
        payment_day=contract.payment_day,
        electricity_price=contract.electricity_price,
        water_price=contract.water_price,
        service_fees_json=contract.service_fees_json,
        handover_assets_json=contract.handover_assets_json,
        status=effective_status,
        days_until_expiry=days_left,
        is_expiring_soon=is_expiring,
        notes=contract.notes,
        created_at=contract.created_at,
        updated_at=contract.updated_at,
    )


def _load_contract_or_404(db: Session, contract_id: int) -> Contract:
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
    return contract


def list_contracts(
    db: Session,
    current_user: User,
    *,
    property_id: int | None = None,
    room_id: int | None = None,
    tenant_id: int | None = None,
    status: ContractStatus | None = None,
    expiring_within_days: int | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[ContractOut], int]:
    if property_id is not None:
        verify_property_access(db, current_user, property_id)
        accessible_ids: list[int] | None = [property_id]
    else:
        accessible_ids = get_accessible_property_ids(db, current_user)
        if accessible_ids is not None and not accessible_ids:
            return [], 0

    today = date.today()

    stmt = (
        select(Contract)
        .join(Room, Room.id == Contract.room_id)
        .join(Tenant, Tenant.id == Contract.tenant_id)
        .join(User, User.id == Tenant.user_id)
        .options(
            joinedload(Contract.room).joinedload(Room.property),
            joinedload(Contract.tenant).joinedload(Tenant.user),
        )
    )
    count_stmt = (
        select(Contract.id)
        .join(Room, Room.id == Contract.room_id)
        .join(Tenant, Tenant.id == Contract.tenant_id)
        .join(User, User.id == Tenant.user_id)
    )

    if accessible_ids is not None:
        stmt = stmt.where(Room.property_id.in_(accessible_ids))
        count_stmt = count_stmt.where(Room.property_id.in_(accessible_ids))

    if room_id is not None:
        stmt = stmt.where(Contract.room_id == room_id)
        count_stmt = count_stmt.where(Contract.room_id == room_id)

    if tenant_id is not None:
        stmt = stmt.where(Contract.tenant_id == tenant_id)
        count_stmt = count_stmt.where(Contract.tenant_id == tenant_id)

    if status is not None:
        soon_cutoff = date.fromordinal(today.toordinal() + EXPIRING_WARNING_DAYS)
        if status == ContractStatus.EXPIRING_SOON:
            cond_status = and_(
                Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
                Contract.end_date >= today,
                Contract.end_date < soon_cutoff,
            )
        elif status == ContractStatus.EXPIRED:
            cond_status = or_(
                Contract.status == ContractStatus.EXPIRED,
                and_(
                    Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
                    Contract.end_date < today,
                ),
            )
        elif status == ContractStatus.ACTIVE:
            cond_status = and_(
                Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
                Contract.end_date >= soon_cutoff,
            )
        else:
            cond_status = Contract.status == status
        stmt = stmt.where(cond_status)
        count_stmt = count_stmt.where(cond_status)

    if expiring_within_days is not None:
        cutoff = date.fromordinal(today.toordinal() + expiring_within_days)
        exp_cond = (
            Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
            Contract.end_date >= today,
            Contract.end_date <= cutoff,
        )
        stmt = stmt.where(*exp_cond)
        count_stmt = count_stmt.where(*exp_cond)

    if search and search.strip():
        kw = f"%{search.strip()}%"
        cond = or_(
            Contract.contract_code.ilike(kw),
            Room.room_number.ilike(kw),
            User.full_name.ilike(kw),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    contracts = list(
        db.scalars(
            stmt.order_by(Contract.id.desc()).offset((page - 1) * page_size).limit(page_size)
        ).all()
    )
    return [_to_contract_out(c, today) for c in contracts], total


def get_contract_detail(db: Session, current_user: User, contract_id: int) -> ContractOut:
    contract = _load_contract_or_404(db, contract_id)
    verify_property_access(db, current_user, contract.room.property_id)
    today = date.today()
    return _to_contract_out(contract, today)


def create_contract(
    db: Session,
    current_user: User,
    payload: ContractCreateRequest,
    ip_address: str | None = None,
) -> ContractOut:
    room = db.scalar(
        select(Room).options(joinedload(Room.property)).where(Room.id == payload.room_id)
    )
    if room is None:
        raise NotFoundException("Không tìm thấy phòng trọ yêu cầu")

    prop = verify_property_access(
        db, current_user, room.property_id, required_permission="manage_rooms"
    )

    if room.status not in (RoomStatus.AVAILABLE, RoomStatus.RESERVED):
        raise ConflictException(
            f"Phòng {room.room_number} đang ở trạng thái '{room.status.value}', chỉ được tạo hợp đồng cho phòng AVAILABLE hoặc RESERVED"
        )

    existing_active = db.scalar(
        select(Contract).where(
            Contract.room_id == room.id,
            Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
        )
    )
    if existing_active is not None:
        raise ConflictException(
            f"Phòng {room.room_number} đang có hợp đồng hiệu lực ({existing_active.contract_code})"
        )

    tenant = db.scalar(
        select(Tenant).options(joinedload(Tenant.user)).where(Tenant.id == payload.tenant_id)
    )
    if tenant is None:
        raise NotFoundException("Không tìm thấy hồ sơ khách thuê yêu cầu")

    if payload.contract_code and payload.contract_code.strip():
        contract_code = payload.contract_code.strip()
    else:
        total_for_room = int(
            db.scalar(select(func.count(Contract.id)).where(Contract.room_id == room.id)) or 0
        )
        contract_code = f"HD-{room.room_number}-{payload.start_date:%Y%m%d}-{total_for_room + 1:02d}"

    if db.scalar(select(Contract).where(Contract.contract_code == contract_code)) is not None:
        raise ConflictException(f"Mã hợp đồng '{contract_code}' đã tồn tại")

    # Snapshot all assets currently assigned to the room as handover record
    room_assets = list(
        db.scalars(
            select(Asset).where(Asset.room_id == room.id).order_by(Asset.code.asc())
        ).all()
    )
    handover_snapshot = [
        {
            "asset_id": asset.id,
            "asset_code": asset.code,
            "name": asset.name,
            "category": asset.category.value,
            "condition": asset.condition.value,
            "quantity": 1,
        }
        for asset in room_assets
    ]

    today = date.today()
    initial_status = compute_expiry_status(payload.end_date, ContractStatus.ACTIVE, today)
    service_fees = {k: float(v) for k, v in payload.service_fees_json.items()}

    contract = Contract(
        contract_code=contract_code,
        room_id=room.id,
        tenant_id=tenant.id,
        co_tenants_json=payload.co_tenants_json,
        start_date=payload.start_date,
        end_date=payload.end_date,
        monthly_rent=payload.monthly_rent if payload.monthly_rent is not None else room.base_rent,
        deposit_amount=payload.deposit_amount,
        payment_day=payload.payment_day,
        electricity_price=(
            payload.electricity_price
            if payload.electricity_price is not None
            else prop.default_electricity_price
        ),
        water_price=(
            payload.water_price if payload.water_price is not None else prop.default_water_price
        ),
        service_fees_json=service_fees,
        handover_assets_json=handover_snapshot,
        status=initial_status,
        notes=payload.notes,
    )
    db.add(contract)
    room.status = RoomStatus.OCCUPIED
    db.flush()

    db.add(
        Notification(
            user_id=tenant.user_id,
            title=f"Hợp đồng thuê phòng {room.room_number} đã được kích hoạt",
            message=(
                f"Hợp đồng {contract.contract_code} tại {prop.name} (phòng {room.room_number}) "
                f"có hiệu lực từ {contract.start_date:%d/%m/%Y} đến {contract.end_date:%d/%m/%Y}."
            ),
            type=NotificationType.CONTRACT,
            link_url="/tenant/contract",
        )
    )

    log_audit(
        db,
        user=current_user,
        action="CREATE_CONTRACT",
        entity_type="contracts",
        entity_id=contract.id,
        details={
            "contract_code": contract.contract_code,
            "property_id": prop.id,
            "room_id": room.id,
            "room_number": room.room_number,
            "tenant_id": tenant.id,
            "monthly_rent": str(contract.monthly_rent),
            "deposit_amount": str(contract.deposit_amount),
            "handover_asset_count": len(handover_snapshot),
        },
        ip_address=ip_address,
    )
    db.commit()
    return _to_contract_out(_load_contract_or_404(db, contract.id), today)


def renew_contract(
    db: Session,
    current_user: User,
    contract_id: int,
    payload: ContractRenewRequest,
    ip_address: str | None = None,
) -> ContractOut:
    contract = _load_contract_or_404(db, contract_id)
    verify_property_access(
        db, current_user, contract.room.property_id, required_permission="manage_rooms"
    )

    if contract.status == ContractStatus.TERMINATED:
        raise ConflictException("Không thể gia hạn hợp đồng đã thanh lý")

    if payload.new_end_date <= contract.end_date:
        raise BadRequestException(
            f"Ngày hết hạn mới ({payload.new_end_date}) phải lớn hơn ngày hết hạn hiện tại ({contract.end_date})"
        )

    old_end_date = contract.end_date
    old_rent = contract.monthly_rent

    contract.end_date = payload.new_end_date
    if payload.new_monthly_rent is not None:
        contract.monthly_rent = payload.new_monthly_rent
    if payload.new_electricity_price is not None:
        contract.electricity_price = payload.new_electricity_price
    if payload.new_water_price is not None:
        contract.water_price = payload.new_water_price
    if payload.notes is not None:
        contract.notes = payload.notes

    today = date.today()
    contract.status = compute_expiry_status(contract.end_date, ContractStatus.ACTIVE, today)

    db.add(
        Notification(
            user_id=contract.tenant.user_id,
            title=f"Gia hạn hợp đồng {contract.contract_code}",
            message=(
                f"Hợp đồng phòng {contract.room.room_number} đã được gia hạn đến ngày "
                f"{contract.end_date:%d/%m/%Y}."
            ),
            type=NotificationType.CONTRACT,
            link_url="/tenant/contract",
        )
    )

    log_audit(
        db,
        user=current_user,
        action="RENEW_CONTRACT",
        entity_type="contracts",
        entity_id=contract.id,
        details={
            "contract_code": contract.contract_code,
            "old_end_date": str(old_end_date),
            "new_end_date": str(contract.end_date),
            "old_monthly_rent": str(old_rent),
            "new_monthly_rent": str(contract.monthly_rent),
        },
        ip_address=ip_address,
    )
    db.commit()
    return _to_contract_out(_load_contract_or_404(db, contract.id), today)


def terminate_contract(
    db: Session,
    current_user: User,
    contract_id: int,
    payload: ContractTerminateRequest,
    ip_address: str | None = None,
) -> ContractTerminationSettlementOut:
    contract = _load_contract_or_404(db, contract_id)
    verify_property_access(
        db, current_user, contract.room.property_id, required_permission="manage_rooms"
    )

    if contract.status == ContractStatus.TERMINATED:
        raise ConflictException("Hợp đồng này đã được thanh lý trước đó")

    unpaid_invoices = list(
        db.scalars(
            select(Invoice).where(
                Invoice.contract_id == contract.id,
                Invoice.status != InvoiceStatus.PAID,
            )
        ).all()
    )
    unpaid_total = Decimal("0.00")
    unpaid_codes: list[str] = []
    for inv in unpaid_invoices:
        rem = max(Decimal("0.00"), Decimal(inv.total_amount) - Decimal(inv.paid_amount))
        if rem > Decimal("0.00"):
            unpaid_total += rem
            unpaid_codes.append(inv.invoice_code)

    deposit_amount = Decimal(contract.deposit_amount)
    net_settlement = (
        deposit_amount - unpaid_total - payload.damage_deduction - payload.other_deduction
    )
    refund_amount = max(Decimal("0.00"), net_settlement)
    tenant_owes_amount = max(Decimal("0.00"), -net_settlement)

    termination_dt = payload.termination_date or date.today()
    contract.status = ContractStatus.TERMINATED
    contract.end_date = termination_dt
    if payload.notes is not None:
        contract.notes = payload.notes

    contract.room.status = RoomStatus.AVAILABLE

    db.add(
        Notification(
            user_id=contract.tenant.user_id,
            title=f"Thanh lý hợp đồng {contract.contract_code}",
            message=(
                f"Hợp đồng phòng {contract.room.room_number} đã được thanh lý. "
                f"Tiền cọc hoàn trả dự kiến: {int(refund_amount):,}đ."
            ),
            type=NotificationType.CONTRACT,
            link_url="/tenant/contract",
        )
    )

    log_audit(
        db,
        user=current_user,
        action="TERMINATE_CONTRACT",
        entity_type="contracts",
        entity_id=contract.id,
        details={
            "contract_code": contract.contract_code,
            "room_id": contract.room_id,
            "room_number": contract.room.room_number,
            "termination_date": str(termination_dt),
            "deposit_amount": str(deposit_amount),
            "unpaid_invoices_total": str(unpaid_total),
            "unpaid_invoice_codes": unpaid_codes,
            "damage_deduction": str(payload.damage_deduction),
            "other_deduction": str(payload.other_deduction),
            "net_settlement": str(net_settlement),
            "refund_amount": str(refund_amount),
            "tenant_owes_amount": str(tenant_owes_amount),
        },
        ip_address=ip_address,
    )
    db.commit()

    refreshed = _load_contract_or_404(db, contract.id)
    return ContractTerminationSettlementOut(
        contract=_to_contract_out(refreshed, date.today()),
        deposit_amount=deposit_amount,
        unpaid_invoices_total=unpaid_total,
        unpaid_invoice_codes=unpaid_codes,
        damage_deduction=payload.damage_deduction,
        other_deduction=payload.other_deduction,
        net_settlement=net_settlement,
        refund_amount=refund_amount,
        tenant_owes_amount=tenant_owes_amount,
    )
