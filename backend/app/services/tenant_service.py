from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import (
    BadRequestException,
    ConflictException,
    ForbiddenException,
    NotFoundException,
)
from app.core.security import hash_password
from app.models.billing import Invoice
from app.models.enums import ContractStatus, TemporaryResidenceStatus, UserRole
from app.models.property import Room
from app.models.tenant import Contract, Tenant
from app.models.user import User
from app.schemas.tenant import (
    TenantCreateOut,
    TenantCreateRequest,
    TenantCredentialsOut,
    TenantOut,
    TenantUpdateRequest,
)
from app.services.access_control import get_accessible_property_ids, verify_property_access
from app.utils.audit import log_audit


def _load_active_contract_by_tenant(db: Session, tenant_ids: list[int]) -> dict[int, Contract]:
    if not tenant_ids:
        return {}
    contracts = list(
        db.scalars(
            select(Contract)
            .options(joinedload(Contract.room))
            .where(
                Contract.tenant_id.in_(tenant_ids),
                Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
            )
            .order_by(Contract.start_date.desc(), Contract.id.desc())
        ).all()
    )
    mapping: dict[int, Contract] = {}
    for c in contracts:
        if c.tenant_id not in mapping:
            mapping[c.tenant_id] = c
    return mapping


def _to_tenant_out(tenant: Tenant, active_contract: Contract | None = None) -> TenantOut:
    user = tenant.user
    return TenantOut(
        id=tenant.id,
        user_id=tenant.user_id,
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        avatar_url=user.avatar_url,
        is_active=user.is_active,
        id_card_number=tenant.id_card_number,
        id_card_front_url=tenant.id_card_front_url,
        id_card_back_url=tenant.id_card_back_url,
        hometown=tenant.hometown,
        occupation=tenant.occupation,
        emergency_contact=tenant.emergency_contact,
        vehicle_plate=tenant.vehicle_plate,
        temporary_residence_status=tenant.temporary_residence_status,
        active_contract_code=active_contract.contract_code if active_contract else None,
        active_room_number=(
            active_contract.room.room_number if active_contract and active_contract.room else None
        ),
        created_at=tenant.created_at,
        updated_at=tenant.updated_at,
    )


def _get_tenant_or_404(db: Session, tenant_id: int) -> Tenant:
    tenant = db.scalar(
        select(Tenant).options(joinedload(Tenant.user)).where(Tenant.id == tenant_id)
    )
    if tenant is None:
        raise NotFoundException("Không tìm thấy hồ sơ khách thuê yêu cầu")
    return tenant


def _verify_tenant_access(
    db: Session,
    current_user: User,
    tenant_id: int,
    *,
    require_write: bool = False,
) -> None:
    """Enforce property-scoped access control for STAFF on tenant profiles (anti-IDOR)."""
    accessible_ids = get_accessible_property_ids(db, current_user)
    if accessible_ids is None:
        return  # LANDLORD has global access

    if not accessible_ids:
        raise ForbiddenException("Nhân viên chưa được phân công khu trọ để truy cập khách thuê")

    contract_prop_ids = list(
        db.scalars(
            select(Room.property_id)
            .join(Contract, Contract.room_id == Room.id)
            .where(Contract.tenant_id == tenant_id)
            .distinct()
        ).all()
    )
    accessible_set = set(accessible_ids)
    matched_props = [pid for pid in contract_prop_ids if pid in accessible_set]

    if contract_prop_ids and not matched_props:
        raise ForbiddenException(
            "Nhân viên không có quyền truy cập hồ sơ khách thuê thuộc khu trọ khác"
        )

    if require_write:
        target_prop_id = matched_props[0] if matched_props else accessible_ids[0]
        verify_property_access(db, current_user, target_prop_id, required_permission="manage_rooms")


def list_tenants(
    db: Session,
    current_user: User,
    *,
    property_id: int | None = None,
    temporary_residence_status: TemporaryResidenceStatus | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[TenantOut], int]:
    accessible_ids = get_accessible_property_ids(db, current_user)
    if accessible_ids is not None and not accessible_ids:
        return [], 0

    stmt = select(Tenant).join(User, User.id == Tenant.user_id).options(joinedload(Tenant.user))
    count_stmt = select(Tenant.id).join(User, User.id == Tenant.user_id)

    if property_id is not None:
        if accessible_ids is not None and property_id not in accessible_ids:
            return [], 0
        scoped_subq = (
            select(Contract.tenant_id)
            .join(Room, Room.id == Contract.room_id)
            .where(Room.property_id == property_id)
        )
        stmt = stmt.where(Tenant.id.in_(scoped_subq))
        count_stmt = count_stmt.where(Tenant.id.in_(scoped_subq))
    elif accessible_ids is not None:
        # STAFF can see tenants who currently/previously contracted in their assigned properties, or unassigned new tenants
        assigned_tenants_subq = (
            select(Contract.tenant_id)
            .join(Room, Room.id == Contract.room_id)
            .where(Room.property_id.in_(accessible_ids))
        )
        any_contract_subq = select(Contract.tenant_id)
        cond_scope = or_(
            Tenant.id.in_(assigned_tenants_subq),
            ~Tenant.id.in_(any_contract_subq),
        )
        stmt = stmt.where(cond_scope)
        count_stmt = count_stmt.where(cond_scope)

    if temporary_residence_status is not None:
        stmt = stmt.where(Tenant.temporary_residence_status == temporary_residence_status)
        count_stmt = count_stmt.where(Tenant.temporary_residence_status == temporary_residence_status)

    if search and search.strip():
        keyword = f"%{search.strip()}%"
        cond = or_(
            User.full_name.ilike(keyword),
            User.phone.ilike(keyword),
            User.email.ilike(keyword),
            Tenant.id_card_number.ilike(keyword),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    tenants = list(
        db.scalars(
            stmt.order_by(Tenant.id.desc()).offset((page - 1) * page_size).limit(page_size)
        ).all()
    )

    active_contracts = _load_active_contract_by_tenant(db, [t.id for t in tenants])
    return [_to_tenant_out(t, active_contracts.get(t.id)) for t in tenants], total


def get_tenant_detail(db: Session, current_user: User, tenant_id: int) -> TenantOut:
    tenant = _get_tenant_or_404(db, tenant_id)
    _verify_tenant_access(db, current_user, tenant.id, require_write=False)
    active_contracts = _load_active_contract_by_tenant(db, [tenant.id])
    return _to_tenant_out(tenant, active_contracts.get(tenant.id))


def create_tenant(
    db: Session,
    current_user: User,
    payload: TenantCreateRequest,
    ip_address: str | None = None,
) -> TenantCreateOut:
    accessible_ids = get_accessible_property_ids(db, current_user)
    if accessible_ids is not None:
        if not accessible_ids:
            raise ForbiddenException("Nhân viên chưa được phân công khu trọ để tạo khách thuê")
        verify_property_access(db, current_user, accessible_ids[0], required_permission="manage_rooms")

    if db.scalar(select(User).where(User.email == payload.email)) is not None:
        raise ConflictException(f"Email '{payload.email}' đã tồn tại trên hệ thống")

    id_card_clean = payload.id_card_number.strip()
    if db.scalar(select(Tenant).where(Tenant.id_card_number == id_card_clean)) is not None:
        raise ConflictException(f"Số CCCD '{id_card_clean}' đã được đăng ký cho khách thuê khác")

    user = User(
        email=payload.email,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=UserRole.TENANT,
        is_active=True,
    )
    db.add(user)
    db.flush()

    tenant = Tenant(
        user_id=user.id,
        id_card_number=id_card_clean,
        id_card_front_url=payload.id_card_front_url,
        id_card_back_url=payload.id_card_back_url,
        hometown=payload.hometown,
        occupation=payload.occupation,
        emergency_contact=payload.emergency_contact,
        vehicle_plate=payload.vehicle_plate,
        temporary_residence_status=payload.temporary_residence_status,
    )
    db.add(tenant)
    db.flush()

    log_audit(
        db,
        user=current_user,
        action="CREATE_TENANT",
        entity_type="tenants",
        entity_id=tenant.id,
        details={
            "email": user.email,
            "full_name": user.full_name,
            "id_card_number": tenant.id_card_number,
        },
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(tenant)
    db.refresh(user)
    tenant.user = user

    base_out = _to_tenant_out(tenant)
    return TenantCreateOut(
        **base_out.model_dump(),
        initial_credentials=TenantCredentialsOut(
            email=user.email,
            role=UserRole.TENANT,
        ),
    )


def update_tenant(
    db: Session,
    current_user: User,
    tenant_id: int,
    payload: TenantUpdateRequest,
    ip_address: str | None = None,
) -> TenantOut:
    tenant = _get_tenant_or_404(db, tenant_id)
    _verify_tenant_access(db, current_user, tenant.id, require_write=True)
    user = tenant.user
    update_data = payload.model_dump(exclude_unset=True)

    user_fields = {"full_name", "phone", "avatar_url"}
    changes: dict[str, object] = {}

    if "id_card_number" in update_data and update_data["id_card_number"] is not None:
        new_cccd = update_data["id_card_number"].strip()
        update_data["id_card_number"] = new_cccd
        if new_cccd != tenant.id_card_number:
            dup = db.scalar(
                select(Tenant).where(Tenant.id_card_number == new_cccd, Tenant.id != tenant.id)
            )
            if dup is not None:
                raise ConflictException(f"Số CCCD '{new_cccd}' đã tồn tại trên hệ thống")

    for field, new_val in update_data.items():
        if field in user_fields:
            if field == "full_name" and new_val is None:
                raise BadRequestException("Họ tên khách thuê không được để trống")
            old_val = getattr(user, field)
            if old_val != new_val:
                setattr(user, field, new_val)
                changes[field] = {"old": old_val, "new": new_val}
        else:
            old_val = getattr(tenant, field)
            if old_val != new_val:
                setattr(tenant, field, new_val)
                changes[field] = {
                    "old": old_val.value if hasattr(old_val, "value") else str(old_val),
                    "new": new_val.value if hasattr(new_val, "value") else str(new_val),
                }

    if changes:
        log_audit(
            db,
            user=current_user,
            action="UPDATE_TENANT",
            entity_type="tenants",
            entity_id=tenant.id,
            details=changes,
            ip_address=ip_address,
        )
        db.commit()

    return get_tenant_detail(db, current_user, tenant.id)


def delete_tenant(
    db: Session,
    current_user: User,
    tenant_id: int,
    ip_address: str | None = None,
) -> None:
    tenant = _get_tenant_or_404(db, tenant_id)
    _verify_tenant_access(db, current_user, tenant.id, require_write=True)
    has_contracts = int(
        db.scalar(select(func.count(Contract.id)).where(Contract.tenant_id == tenant.id)) or 0
    )
    has_invoices = int(
        db.scalar(select(func.count(Invoice.id)).where(Invoice.tenant_id == tenant.id)) or 0
    )
    if has_contracts > 0 or has_invoices > 0:
        raise ConflictException(
            "Không thể xóa khách thuê đã phát sinh hợp đồng hoặc hóa đơn lịch sử"
        )

    user = tenant.user
    details = {"full_name": user.full_name, "email": user.email, "id_card_number": tenant.id_card_number}
    db.delete(tenant)
    db.delete(user)
    log_audit(
        db,
        user=current_user,
        action="DELETE_TENANT",
        entity_type="tenants",
        entity_id=tenant_id,
        details=details,
        ip_address=ip_address,
    )
    db.commit()
