from datetime import date

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import BadRequestException, ForbiddenException, NotFoundException
from app.models.billing import Expense
from app.models.enums import (
    ContractStatus,
    ExpenseCategory,
    NotificationType,
    TicketCategory,
    TicketPriority,
    TicketStatus,
    UserRole,
)
from app.models.property import Property, Room, StaffAssignment
from app.models.tenant import Contract, Tenant
from app.models.ticket import SupportTicket
from app.models.user import Notification, User
from app.schemas.ticket import (
    TicketAdminUpdateOut,
    TicketAdminUpdateRequest,
    TicketCreateRequest,
    TicketOut,
    TicketRateRequest,
)
from app.services.access_control import get_accessible_property_ids, verify_property_access
from app.services.notification_service import notify_property_managers
from app.services.tenant_portal_service import get_current_tenant_profile
from app.utils.audit import log_audit

_ALLOWED_TICKET_TRANSITIONS: dict[TicketStatus, set[TicketStatus]] = {
    TicketStatus.OPEN: {
        TicketStatus.OPEN,
        TicketStatus.IN_PROGRESS,
        TicketStatus.RESOLVED,
        TicketStatus.CLOSED,
    },
    TicketStatus.IN_PROGRESS: {
        TicketStatus.IN_PROGRESS,
        TicketStatus.RESOLVED,
        TicketStatus.CLOSED,
    },
    TicketStatus.RESOLVED: {
        TicketStatus.RESOLVED,
        TicketStatus.CLOSED,
        TicketStatus.IN_PROGRESS,
    },
    TicketStatus.CLOSED: {TicketStatus.CLOSED},
}

_STATUS_VI_LABELS: dict[TicketStatus, str] = {
    TicketStatus.OPEN: "Mới tiếp nhận",
    TicketStatus.IN_PROGRESS: "Đang xử lý",
    TicketStatus.RESOLVED: "Đã xử lý xong",
    TicketStatus.CLOSED: "Đã đóng",
}


def _to_ticket_out(ticket: SupportTicket) -> TicketOut:
    tenant_user = ticket.tenant.user if ticket.tenant else None
    return TicketOut(
        id=ticket.id,
        ticket_code=ticket.ticket_code,
        property_id=ticket.property_id,
        property_name=ticket.property.name if ticket.property else None,
        room_id=ticket.room_id,
        room_number=ticket.room.room_number if ticket.room else None,
        tenant_id=ticket.tenant_id,
        tenant_name=tenant_user.full_name if tenant_user else None,
        tenant_phone=tenant_user.phone if tenant_user else None,
        category=ticket.category,
        priority=ticket.priority,
        title=ticket.title,
        description=ticket.description,
        images_json=ticket.images_json or [],
        status=ticket.status,
        assigned_to=ticket.assigned_to,
        assignee_name=ticket.assignee.full_name if ticket.assignee else None,
        resolution_note=ticket.resolution_note,
        tenant_rating=ticket.tenant_rating,
        tenant_feedback=ticket.tenant_feedback,
        created_at=ticket.created_at,
        updated_at=ticket.updated_at,
    )


def _load_ticket_or_404(db: Session, ticket_id: int) -> SupportTicket:
    ticket = db.scalar(
        select(SupportTicket)
        .options(
            joinedload(SupportTicket.property),
            joinedload(SupportTicket.room),
            joinedload(SupportTicket.tenant).joinedload(Tenant.user),
            joinedload(SupportTicket.assignee),
        )
        .where(SupportTicket.id == ticket_id)
    )
    if ticket is None:
        raise NotFoundException("Không tìm thấy yêu cầu hỗ trợ (ticket) yêu cầu")
    return ticket


def create_ticket(
    db: Session,
    current_user: User,
    payload: TicketCreateRequest,
    ip_address: str | None = None,
) -> TicketOut:
    tenant = get_current_tenant_profile(db, current_user)

    active_contracts = list(
        db.scalars(
            select(Contract)
            .options(joinedload(Contract.room).joinedload(Room.property))
            .where(
                Contract.tenant_id == tenant.id,
                Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
            )
            .order_by(Contract.start_date.desc(), Contract.id.desc())
        ).all()
    )

    if payload.room_id is not None:
        matched_contract = next(
            (c for c in active_contracts if c.room_id == payload.room_id), None
        )
        if matched_contract is None:
            raise ForbiddenException(
                "Bạn chỉ được gửi yêu cầu hỗ trợ cho phòng mình đang có hợp đồng thuê hiệu lực"
            )
        target_contract = matched_contract
    else:
        if not active_contracts:
            raise BadRequestException(
                "Bạn hiện không có hợp đồng thuê phòng nào đang hiệu lực để tạo ticket"
            )
        target_contract = active_contracts[0]

    room = target_contract.room
    today = date.today()
    seq = int(db.scalar(select(func.count(SupportTicket.id))) or 0) + 1
    ticket_code = f"TK-{today:%Y%m%d}-{seq:03d}"
    while db.scalar(select(SupportTicket.id).where(SupportTicket.ticket_code == ticket_code)) is not None:
        seq += 1
        ticket_code = f"TK-{today:%Y%m%d}-{seq:03d}"

    ticket = SupportTicket(
        ticket_code=ticket_code,
        property_id=room.property_id,
        room_id=room.id,
        tenant_id=tenant.id,
        category=payload.category,
        priority=payload.priority,
        title=payload.title.strip(),
        description=payload.description.strip(),
        images_json=payload.images_json,
        status=TicketStatus.OPEN,
    )
    db.add(ticket)
    db.flush()

    notify_property_managers(
        db,
        property_id=room.property_id,
        title=f"[{payload.priority.value}] Yêu cầu hỗ trợ mới {ticket_code} - Phòng {room.room_number}",
        message=(
            f"Khách thuê {current_user.full_name} gửi yêu cầu: {ticket.title}."
        ),
        notif_type=NotificationType.TICKET,
        link_url=f"/admin/tickets/{ticket.id}",
    )

    log_audit(
        db,
        user=current_user,
        action="CREATE_TICKET",
        entity_type="support_tickets",
        entity_id=ticket.id,
        details={
            "ticket_code": ticket.ticket_code,
            "property_id": ticket.property_id,
            "room_number": room.room_number,
            "category": ticket.category.value,
            "priority": ticket.priority.value,
        },
        ip_address=ip_address,
    )
    db.commit()
    return _to_ticket_out(_load_ticket_or_404(db, ticket.id))


def list_tickets(
    db: Session,
    current_user: User,
    *,
    property_id: int | None = None,
    status: TicketStatus | None = None,
    priority: TicketPriority | None = None,
    category: TicketCategory | None = None,
    assigned_to: int | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[TicketOut], int]:
    stmt = (
        select(SupportTicket)
        .join(Room, Room.id == SupportTicket.room_id)
        .join(Tenant, Tenant.id == SupportTicket.tenant_id)
        .join(User, User.id == Tenant.user_id)
        .options(
            joinedload(SupportTicket.property),
            joinedload(SupportTicket.room),
            joinedload(SupportTicket.tenant).joinedload(Tenant.user),
            joinedload(SupportTicket.assignee),
        )
    )
    count_stmt = (
        select(SupportTicket.id)
        .join(Room, Room.id == SupportTicket.room_id)
        .join(Tenant, Tenant.id == SupportTicket.tenant_id)
        .join(User, User.id == Tenant.user_id)
    )

    if current_user.role == UserRole.TENANT:
        tenant = get_current_tenant_profile(db, current_user)
        stmt = stmt.where(SupportTicket.tenant_id == tenant.id)
        count_stmt = count_stmt.where(SupportTicket.tenant_id == tenant.id)
    else:
        if property_id is not None:
            verify_property_access(db, current_user, property_id)
            accessible_ids: list[int] | None = [property_id]
        else:
            accessible_ids = get_accessible_property_ids(db, current_user)
            if accessible_ids is not None and not accessible_ids:
                return [], 0

        if accessible_ids is not None:
            stmt = stmt.where(SupportTicket.property_id.in_(accessible_ids))
            count_stmt = count_stmt.where(SupportTicket.property_id.in_(accessible_ids))

    if status is not None:
        stmt = stmt.where(SupportTicket.status == status)
        count_stmt = count_stmt.where(SupportTicket.status == status)

    if priority is not None:
        stmt = stmt.where(SupportTicket.priority == priority)
        count_stmt = count_stmt.where(SupportTicket.priority == priority)

    if category is not None:
        stmt = stmt.where(SupportTicket.category == category)
        count_stmt = count_stmt.where(SupportTicket.category == category)

    if assigned_to is not None:
        stmt = stmt.where(SupportTicket.assigned_to == assigned_to)
        count_stmt = count_stmt.where(SupportTicket.assigned_to == assigned_to)

    if search and search.strip():
        kw = f"%{search.strip()}%"
        cond = or_(
            SupportTicket.ticket_code.ilike(kw),
            SupportTicket.title.ilike(kw),
            Room.room_number.ilike(kw),
            User.full_name.ilike(kw),
        )
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    tickets = list(
        db.scalars(
            stmt.order_by(SupportTicket.created_at.desc(), SupportTicket.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return [_to_ticket_out(tk) for tk in tickets], total


def get_ticket_detail(db: Session, current_user: User, ticket_id: int) -> TicketOut:
    ticket = _load_ticket_or_404(db, ticket_id)
    if current_user.role == UserRole.TENANT:
        tenant = get_current_tenant_profile(db, current_user)
        if ticket.tenant_id != tenant.id:
            raise ForbiddenException("Bạn không có quyền xem ticket của khách thuê khác")
    else:
        verify_property_access(db, current_user, ticket.property_id)

    return _to_ticket_out(ticket)


def admin_update_ticket(
    db: Session,
    current_user: User,
    ticket_id: int,
    payload: TicketAdminUpdateRequest,
    ip_address: str | None = None,
) -> TicketAdminUpdateOut:
    ticket = _load_ticket_or_404(db, ticket_id)
    verify_property_access(
        db, current_user, ticket.property_id, required_permission="handle_tickets"
    )

    old_status = ticket.status
    changes: dict[str, object] = {}

    if payload.assigned_to is not None:
        assignee = db.get(User, payload.assigned_to)
        if assignee is None or not assignee.is_active:
            raise BadRequestException("Người được phân công xử lý không tồn tại hoặc đã bị khóa")
        if assignee.role == UserRole.TENANT:
            raise BadRequestException("Không thể phân công xử lý ticket cho tài khoản khách thuê")
        if assignee.role == UserRole.STAFF:
            has_assign = db.scalar(
                select(StaffAssignment.id).where(
                    StaffAssignment.staff_id == assignee.id,
                    StaffAssignment.property_id == ticket.property_id,
                )
            )
            if has_assign is None:
                raise BadRequestException("Nhân viên được chọn không thuộc khu trọ của ticket này")
        if ticket.assigned_to != payload.assigned_to:
            changes["assigned_to"] = {"old": ticket.assigned_to, "new": payload.assigned_to}
            ticket.assigned_to = payload.assigned_to

    if payload.status is not None and payload.status != ticket.status:
        allowed_next = _ALLOWED_TICKET_TRANSITIONS.get(ticket.status, set())
        if payload.status not in allowed_next:
            raise BadRequestException(
                f"Không thể chuyển trạng thái ticket từ '{ticket.status.value}' sang '{payload.status.value}'"
            )
        changes["status"] = {"old": ticket.status.value, "new": payload.status.value}
        ticket.status = payload.status

    if payload.resolution_note is not None:
        cleaned_note = payload.resolution_note.strip()
        if cleaned_note != ticket.resolution_note:
            changes["resolution_note"] = cleaned_note
            ticket.resolution_note = cleaned_note

    created_expense_id: int | None = None
    if payload.create_expense and payload.expense_amount is not None:
        exp_desc = (
            payload.expense_description.strip()
            if payload.expense_description and payload.expense_description.strip()
            else f"Chi phí sửa chữa theo ticket {ticket.ticket_code}: {ticket.title}"
        )
        expense = Expense(
            property_id=ticket.property_id,
            room_id=ticket.room_id,
            category=ExpenseCategory.REPAIR,
            amount=payload.expense_amount,
            expense_date=payload.expense_date or date.today(),
            description=exp_desc,
            created_by=current_user.id,
        )
        db.add(expense)
        db.flush()
        created_expense_id = expense.id
        changes["created_expense_id"] = created_expense_id

    if changes:
        status_label = _STATUS_VI_LABELS.get(ticket.status, ticket.status.value)
        note_part = f" Kết quả: {ticket.resolution_note}" if ticket.resolution_note else ""
        db.add(
            Notification(
                user_id=ticket.tenant.user_id,
                title=f"Cập nhật ticket {ticket.ticket_code}: {status_label}",
                message=(
                    f"Yêu cầu '{ticket.title}' tại phòng {ticket.room.room_number} "
                    f"đã chuyển sang trạng thái {status_label}.{note_part}"
                ),
                type=NotificationType.TICKET,
                link_url=f"/tenant/tickets/{ticket.id}",
            )
        )

        log_audit(
            db,
            user=current_user,
            action="UPDATE_TICKET",
            entity_type="support_tickets",
            entity_id=ticket.id,
            details={
                "ticket_code": ticket.ticket_code,
                "property_id": ticket.property_id,
                "old_status": old_status.value,
                "new_status": ticket.status.value,
                "changes": changes,
            },
            ip_address=ip_address,
        )
        db.commit()

    refreshed = _to_ticket_out(_load_ticket_or_404(db, ticket.id))
    return TicketAdminUpdateOut(**refreshed.model_dump(), created_expense_id=created_expense_id)


def rate_ticket(
    db: Session,
    current_user: User,
    ticket_id: int,
    payload: TicketRateRequest,
    ip_address: str | None = None,
) -> TicketOut:
    tenant = get_current_tenant_profile(db, current_user)
    ticket = _load_ticket_or_404(db, ticket_id)

    if ticket.tenant_id != tenant.id:
        raise ForbiddenException("Bạn không có quyền đánh giá ticket của khách thuê khác")

    if ticket.status not in (TicketStatus.RESOLVED, TicketStatus.CLOSED):
        raise BadRequestException(
            "Chỉ có thể đánh giá sau khi yêu cầu hỗ trợ đã được xử lý xong (RESOLVED hoặc CLOSED)"
        )

    ticket.tenant_rating = payload.rating
    ticket.tenant_feedback = payload.comment.strip() if payload.comment else None

    comment_text = f" Nhận xét: {ticket.tenant_feedback}" if ticket.tenant_feedback else ""
    notify_property_managers(
        db,
        property_id=ticket.property_id,
        title=f"Khách thuê đánh giá {payload.rating}/5 sao cho ticket {ticket.ticket_code}",
        message=(
            f"Khách thuê {current_user.full_name} (Phòng {ticket.room.room_number}) "
            f"đã đánh giá {payload.rating}/5 sao cho ticket '{ticket.title}'.{comment_text}"
        ),
        notif_type=NotificationType.TICKET,
        link_url=f"/admin/tickets/{ticket.id}",
    )

    log_audit(
        db,
        user=current_user,
        action="RATE_TICKET",
        entity_type="support_tickets",
        entity_id=ticket.id,
        details={
            "ticket_code": ticket.ticket_code,
            "rating": payload.rating,
            "comment": ticket.tenant_feedback,
        },
        ip_address=ip_address,
    )
    db.commit()
    return _to_ticket_out(_load_ticket_or_404(db, ticket.id))
