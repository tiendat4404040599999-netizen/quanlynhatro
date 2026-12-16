from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import DBSession, require_roles
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.common import ApiResponse, PaginatedData
from app.schemas.staff import AuditLogOut
from app.services import staff_service
from app.utils.response import paginated

router = APIRouter(prefix="/audit-logs", tags=["Audit Logs (Nhật ký thao tác)"])

LandlordOnly = Annotated[User, Depends(require_roles([UserRole.LANDLORD]))]


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[AuditLogOut]],
    summary="Tra cứu nhật ký thao tác hệ thống theo người dùng, hành động và thời gian (Chỉ LANDLORD)",
)
def list_audit_logs(
    db: DBSession,
    _current_user: LandlordOnly,
    user_id: int | None = Query(default=None, ge=1, description="Lọc theo ID nhân viên / người dùng"),
    action: str | None = Query(default=None, description="Lọc theo mã hành động (ví dụ: TRANSFER_ASSET)"),
    entity_type: str | None = Query(default=None, description="Lọc theo loại thực thể (rooms, assets, users)"),
    from_date: datetime | None = Query(default=None, description="Thời điểm bắt đầu (ISO-8601)"),
    to_date: datetime | None = Query(default=None, description="Thời điểm kết thúc (ISO-8601)"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[AuditLogOut]]:
    items, total = staff_service.list_audit_logs(
        db,
        user_id=user_id,
        action=action,
        entity_type=entity_type,
        from_date=from_date,
        to_date=to_date,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy nhật ký thao tác thành công",
    )
