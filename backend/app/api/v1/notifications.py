from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, DBSession
from app.models.enums import NotificationType
from app.schemas.common import ApiResponse
from app.schemas.notification import NotificationListOut, NotificationOut
from app.services import notification_service
from app.utils.response import ok

router = APIRouter(prefix="/notifications", tags=["Notifications (Thông báo)"])


@router.get(
    "",
    response_model=ApiResponse[NotificationListOut],
    summary="Lấy danh sách thông báo của tài khoản hiện tại kèm số lượng chưa đọc",
)
def list_notifications(
    db: DBSession,
    current_user: CurrentUser,
    is_read: bool | None = Query(default=None),
    notif_type: NotificationType | None = Query(default=None, alias="type"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[NotificationListOut]:
    result = notification_service.list_my_notifications(
        db,
        current_user,
        is_read=is_read,
        notif_type=notif_type,
        page=page,
        page_size=page_size,
    )
    return ok(result, message="Lấy danh sách thông báo thành công")


@router.patch(
    "/read-all",
    response_model=ApiResponse[dict[str, int]],
    summary="Đánh dấu tất cả thông báo của tài khoản hiện tại là đã đọc",
)
def mark_all_read(
    db: DBSession,
    current_user: CurrentUser,
) -> ApiResponse[dict[str, int]]:
    updated_count = notification_service.mark_all_notifications_read(db, current_user)
    return ok({"updated_count": updated_count}, message="Đã đánh dấu đọc toàn bộ thông báo")


@router.patch(
    "/{notification_id}/read",
    response_model=ApiResponse[NotificationOut],
    summary="Đánh dấu một thông báo cụ thể là đã đọc",
)
def mark_read(
    notification_id: int,
    db: DBSession,
    current_user: CurrentUser,
) -> ApiResponse[NotificationOut]:
    notif = notification_service.mark_notification_read(db, current_user, notification_id)
    return ok(notif, message="Đã đánh dấu thông báo đã đọc")
