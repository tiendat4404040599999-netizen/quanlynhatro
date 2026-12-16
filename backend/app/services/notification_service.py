import math

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenException, NotFoundException
from app.models.enums import NotificationType
from app.models.property import Property, StaffAssignment
from app.models.user import Notification, User
from app.schemas.common import PaginationMeta
from app.schemas.notification import NotificationListOut, NotificationOut


def notify_property_managers(
    db: Session,
    *,
    property_id: int,
    title: str,
    message: str,
    notif_type: NotificationType,
    link_url: str | None = None,
) -> list[int]:
    """Stage Notification entries for the property owner and all active assigned staff."""
    recipient_ids: set[int] = set()

    owner_id = db.scalar(select(Property.owner_id).where(Property.id == property_id))
    if owner_id is not None:
        recipient_ids.add(int(owner_id))

    staff_ids = list(
        db.scalars(
            select(StaffAssignment.staff_id)
            .join(User, User.id == StaffAssignment.staff_id)
            .where(
                StaffAssignment.property_id == property_id,
                User.is_active.is_(True),
            )
        ).all()
    )
    recipient_ids.update(int(sid) for sid in staff_ids)

    for uid in sorted(recipient_ids):
        db.add(
            Notification(
                user_id=uid,
                title=title,
                message=message,
                type=notif_type,
                link_url=link_url,
            )
        )
    return sorted(recipient_ids)


def list_my_notifications(
    db: Session,
    current_user: User,
    *,
    is_read: bool | None = None,
    notif_type: NotificationType | None = None,
    page: int = 1,
    page_size: int = 20,
) -> NotificationListOut:
    stmt = select(Notification).where(Notification.user_id == current_user.id)
    count_stmt = select(Notification.id).where(Notification.user_id == current_user.id)

    if is_read is not None:
        stmt = stmt.where(Notification.is_read == is_read)
        count_stmt = count_stmt.where(Notification.is_read == is_read)

    if notif_type is not None:
        stmt = stmt.where(Notification.type == notif_type)
        count_stmt = count_stmt.where(Notification.type == notif_type)

    total_items = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    unread_count = int(
        db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == current_user.id,
                Notification.is_read.is_(False),
            )
        )
        or 0
    )

    items = list(
        db.scalars(
            stmt.order_by(Notification.created_at.desc(), Notification.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    total_pages = math.ceil(total_items / page_size) if total_items > 0 else 0

    return NotificationListOut(
        items=[NotificationOut.model_validate(item) for item in items],
        unread_count=unread_count,
        meta=PaginationMeta(
            page=page,
            page_size=page_size,
            total_items=total_items,
            total_pages=total_pages,
        ),
    )


def mark_notification_read(
    db: Session,
    current_user: User,
    notification_id: int,
) -> NotificationOut:
    notif = db.get(Notification, notification_id)
    if notif is None:
        raise NotFoundException("Không tìm thấy thông báo yêu cầu")

    if notif.user_id != current_user.id:
        raise ForbiddenException("Bạn không có quyền thao tác thông báo của người dùng khác")

    if not notif.is_read:
        notif.is_read = True
        db.commit()
        db.refresh(notif)

    return NotificationOut.model_validate(notif)


def mark_all_notifications_read(db: Session, current_user: User) -> int:
    result = db.execute(
        update(Notification)
        .where(
            Notification.user_id == current_user.id,
            Notification.is_read.is_(False),
        )
        .values(is_read=True)
    )
    db.commit()
    return int(result.rowcount or 0)
