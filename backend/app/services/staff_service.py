from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.exceptions import BadRequestException, ConflictException, NotFoundException
from app.core.security import hash_password
from app.models.enums import UserRole
from app.models.property import Property, StaffAssignment
from app.models.user import AuditLog, User
from app.schemas.staff import (
    AuditLogOut,
    StaffAssignmentInput,
    StaffAssignmentOut,
    StaffCreateRequest,
    StaffOut,
    StaffStatusUpdateRequest,
    StaffUpdateAssignmentsRequest,
    StaffUpdateRequest,
)
from app.utils.audit import log_audit


def _to_staff_out(user: User) -> StaffOut:
    sorted_assignments = sorted(user.staff_assignments, key=lambda a: a.property_id)
    assignments_out = [
        StaffAssignmentOut(
            id=assign.id,
            property_id=assign.property_id,
            property_name=assign.property.name if assign.property is not None else None,
            position=assign.position,
            salary=assign.salary,
            permissions_json=assign.permissions_json,
            created_at=assign.created_at,
            updated_at=assign.updated_at,
        )
        for assign in sorted_assignments
    ]
    return StaffOut(
        id=user.id,
        email=user.email,
        phone=user.phone,
        full_name=user.full_name,
        avatar_url=user.avatar_url,
        role=user.role,
        is_active=user.is_active,
        assignments=assignments_out,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


def _get_staff_or_404(db: Session, staff_id: int) -> User:
    staff = db.scalar(
        select(User)
        .options(selectinload(User.staff_assignments).joinedload(StaffAssignment.property))
        .where(User.id == staff_id, User.role == UserRole.STAFF)
    )
    if staff is None:
        raise NotFoundException("Không tìm thấy tài khoản nhân viên yêu cầu")
    return staff


def _validate_assignment_inputs(
    db: Session, assignments: list[StaffAssignmentInput]
) -> dict[int, Property]:
    seen_property_ids: set[int] = set()
    for item in assignments:
        if item.property_id in seen_property_ids:
            raise BadRequestException(
                f"Khu trọ ID {item.property_id} bị lặp lại trong danh sách phân công"
            )
        seen_property_ids.add(item.property_id)

    if not seen_property_ids:
        return {}

    properties = list(
        db.scalars(select(Property).where(Property.id.in_(seen_property_ids))).all()
    )
    prop_map = {p.id: p for p in properties}
    missing = sorted(seen_property_ids - set(prop_map.keys()))
    if missing:
        raise NotFoundException(f"Không tìm thấy khu trọ với ID: {', '.join(map(str, missing))}")
    return prop_map


def list_staff(
    db: Session,
    *,
    property_id: int | None = None,
    is_active: bool | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[StaffOut], int]:
    stmt = (
        select(User)
        .options(selectinload(User.staff_assignments).joinedload(StaffAssignment.property))
        .where(User.role == UserRole.STAFF)
    )
    count_stmt = select(User.id).where(User.role == UserRole.STAFF)

    if property_id is not None:
        subq = select(StaffAssignment.staff_id).where(StaffAssignment.property_id == property_id)
        stmt = stmt.where(User.id.in_(subq))
        count_stmt = count_stmt.where(User.id.in_(subq))

    if is_active is not None:
        stmt = stmt.where(User.is_active == is_active)
        count_stmt = count_stmt.where(User.is_active == is_active)

    if search and search.strip():
        keyword = f"%{search.strip()}%"
        cond = or_(
            User.full_name.ilike(keyword),
            User.email.ilike(keyword),
            User.phone.ilike(keyword),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    staff_users = list(
        db.scalars(
            stmt.order_by(User.id.asc()).offset((page - 1) * page_size).limit(page_size)
        ).all()
    )
    return [_to_staff_out(u) for u in staff_users], total


def get_staff_detail(db: Session, staff_id: int) -> StaffOut:
    staff = _get_staff_or_404(db, staff_id)
    return _to_staff_out(staff)


def create_staff(
    db: Session,
    current_user: User,
    payload: StaffCreateRequest,
    ip_address: str | None = None,
) -> StaffOut:
    existing_user = db.scalar(select(User).where(User.email == payload.email))
    if existing_user is not None:
        raise ConflictException(f"Email '{payload.email}' đã được sử dụng trong hệ thống")

    _validate_assignment_inputs(db, payload.assignments)

    staff = User(
        email=payload.email,
        phone=payload.phone,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name,
        avatar_url=payload.avatar_url,
        role=UserRole.STAFF,
        is_active=True,
    )
    db.add(staff)
    db.flush()

    for item in payload.assignments:
        db.add(
            StaffAssignment(
                staff_id=staff.id,
                property_id=item.property_id,
                position=item.position,
                salary=item.salary,
                permissions_json=item.permissions.model_dump(),
            )
        )
    db.flush()

    log_audit(
        db,
        user=current_user,
        action="CREATE_STAFF",
        entity_type="users",
        entity_id=staff.id,
        details={
            "email": staff.email,
            "full_name": staff.full_name,
            "assigned_property_ids": [a.property_id for a in payload.assignments],
        },
        ip_address=ip_address,
    )
    db.commit()
    return get_staff_detail(db, staff.id)


def update_staff(
    db: Session,
    current_user: User,
    staff_id: int,
    payload: StaffUpdateRequest,
    ip_address: str | None = None,
) -> StaffOut:
    staff = _get_staff_or_404(db, staff_id)
    update_data = payload.model_dump(exclude_unset=True)
    changes: dict[str, object] = {}

    if "new_password" in update_data:
        new_pw = update_data.pop("new_password")
        if new_pw:
            staff.password_hash = hash_password(new_pw)
            changes["password_reset"] = True

    for field, new_val in update_data.items():
        if field == "full_name" and new_val is None:
            raise BadRequestException("Họ tên nhân viên không được để trống")
        old_val = getattr(staff, field)
        if old_val != new_val:
            setattr(staff, field, new_val)
            changes[field] = {"old": old_val, "new": new_val}

    if changes:
        log_audit(
            db,
            user=current_user,
            action="UPDATE_STAFF",
            entity_type="users",
            entity_id=staff.id,
            details=changes,
            ip_address=ip_address,
        )
        db.commit()

    return get_staff_detail(db, staff.id)


def update_staff_assignments(
    db: Session,
    current_user: User,
    staff_id: int,
    payload: StaffUpdateAssignmentsRequest,
    ip_address: str | None = None,
) -> StaffOut:
    staff = _get_staff_or_404(db, staff_id)
    _validate_assignment_inputs(db, payload.assignments)

    old_summary = [
        {
            "property_id": a.property_id,
            "position": a.position,
            "salary": str(a.salary),
            "permissions": a.permissions_json,
        }
        for a in sorted(staff.staff_assignments, key=lambda x: x.property_id)
    ]

    existing_by_prop = {a.property_id: a for a in staff.staff_assignments}
    incoming_prop_ids = {item.property_id for item in payload.assignments}

    for prop_id, existing_assign in list(existing_by_prop.items()):
        if prop_id not in incoming_prop_ids:
            db.delete(existing_assign)

    for item in payload.assignments:
        perms_dict = item.permissions.model_dump()
        if item.property_id in existing_by_prop:
            target = existing_by_prop[item.property_id]
            target.position = item.position
            target.salary = item.salary
            target.permissions_json = perms_dict
        else:
            db.add(
                StaffAssignment(
                    staff_id=staff.id,
                    property_id=item.property_id,
                    position=item.position,
                    salary=item.salary,
                    permissions_json=perms_dict,
                )
            )

    db.flush()
    new_summary = [
        {
            "property_id": item.property_id,
            "position": item.position,
            "salary": str(item.salary),
            "permissions": item.permissions.model_dump(),
        }
        for item in sorted(payload.assignments, key=lambda x: x.property_id)
    ]

    log_audit(
        db,
        user=current_user,
        action="UPDATE_STAFF_ASSIGNMENTS",
        entity_type="staff_assignments",
        entity_id=f"staff:{staff.id}",
        details={"staff_email": staff.email, "before": old_summary, "after": new_summary},
        ip_address=ip_address,
    )
    db.commit()
    db.expire(staff)
    return get_staff_detail(db, staff.id)


def set_staff_active_status(
    db: Session,
    current_user: User,
    staff_id: int,
    payload: StaffStatusUpdateRequest,
    ip_address: str | None = None,
) -> StaffOut:
    staff = _get_staff_or_404(db, staff_id)
    if staff.is_active != payload.is_active:
        staff.is_active = payload.is_active
        action = "UNLOCK_STAFF" if payload.is_active else "LOCK_STAFF"
        log_audit(
            db,
            user=current_user,
            action=action,
            entity_type="users",
            entity_id=staff.id,
            details={"email": staff.email, "is_active": payload.is_active},
            ip_address=ip_address,
        )
        db.commit()
    return get_staff_detail(db, staff.id)


def list_audit_logs(
    db: Session,
    *,
    user_id: int | None = None,
    action: str | None = None,
    entity_type: str | None = None,
    from_date: datetime | None = None,
    to_date: datetime | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[AuditLogOut], int]:
    stmt = select(AuditLog).options(joinedload(AuditLog.user))
    count_stmt = select(AuditLog.id)

    if user_id is not None:
        stmt = stmt.where(AuditLog.user_id == user_id)
        count_stmt = count_stmt.where(AuditLog.user_id == user_id)

    if action and action.strip():
        act = f"%{action.strip()}%"
        stmt = stmt.where(AuditLog.action.ilike(act))
        count_stmt = count_stmt.where(AuditLog.action.ilike(act))

    if entity_type and entity_type.strip():
        et = entity_type.strip().lower()
        stmt = stmt.where(func.lower(AuditLog.entity_type) == et)
        count_stmt = count_stmt.where(func.lower(AuditLog.entity_type) == et)

    if from_date is not None:
        stmt = stmt.where(AuditLog.created_at >= from_date)
        count_stmt = count_stmt.where(AuditLog.created_at >= from_date)

    if to_date is not None:
        stmt = stmt.where(AuditLog.created_at <= to_date)
        count_stmt = count_stmt.where(AuditLog.created_at <= to_date)

    total = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    logs = list(
        db.scalars(
            stmt.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )

    items = [
        AuditLogOut(
            id=entry.id,
            user_id=entry.user_id,
            actor_name=entry.user.full_name if entry.user is not None else None,
            actor_email=entry.user.email if entry.user is not None else None,
            actor_role=entry.user.role if entry.user is not None else None,
            action=entry.action,
            entity_type=entry.entity_type,
            entity_id=entry.entity_id,
            details_json=entry.details_json,
            ip_address=entry.ip_address,
            created_at=entry.created_at,
        )
        for entry in logs
    ]
    return items, total
