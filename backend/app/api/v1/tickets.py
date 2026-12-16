from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import ClientIP, CurrentUser, DBSession, require_roles
from app.models.enums import TicketCategory, TicketPriority, TicketStatus, UserRole
from app.models.user import User
from app.schemas.common import ApiResponse, PaginatedData
from app.schemas.ticket import (
    TicketAdminUpdateOut,
    TicketAdminUpdateRequest,
    TicketCreateRequest,
    TicketOut,
    TicketRateRequest,
)
from app.services import ticket_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/tickets", tags=["Support Tickets (Báo hỏng & Hỗ trợ)"])

TenantOnly = Annotated[User, Depends(require_roles([UserRole.TENANT]))]
AdminOrStaff = Annotated[User, Depends(require_roles([UserRole.LANDLORD, UserRole.STAFF]))]


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[TicketOut],
    summary="Khách thuê tạo ticket báo hỏng / yêu cầu hỗ trợ (tối đa 3 ảnh)",
)
def create_ticket(
    payload: TicketCreateRequest,
    db: DBSession,
    current_user: TenantOnly,
    ip_address: ClientIP,
) -> ApiResponse[TicketOut]:
    ticket = ticket_service.create_ticket(db, current_user, payload, ip_address=ip_address)
    return ok(ticket, message="Gửi yêu cầu hỗ trợ thành công")


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[TicketOut]],
    summary="Danh sách ticket (TENANT chỉ thấy của mình, STAFF theo tòa nhà được gán, LANDLORD thấy toàn bộ)",
)
def list_tickets(
    db: DBSession,
    current_user: CurrentUser,
    property_id: int | None = Query(default=None, ge=1),
    ticket_status: TicketStatus | None = Query(default=None, alias="status"),
    priority: TicketPriority | None = Query(default=None),
    category: TicketCategory | None = Query(default=None),
    assigned_to: int | None = Query(default=None, ge=1),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[TicketOut]]:
    items, total = ticket_service.list_tickets(
        db,
        current_user,
        property_id=property_id,
        status=ticket_status,
        priority=priority,
        category=category,
        assigned_to=assigned_to,
        search=search,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách ticket thành công",
    )


@router.get(
    "/{ticket_id}",
    response_model=ApiResponse[TicketOut],
    summary="Xem chi tiết ticket (kiểm tra chặt quyền sở hữu / phạm vi tòa nhà)",
)
def get_ticket(
    ticket_id: int,
    db: DBSession,
    current_user: CurrentUser,
) -> ApiResponse[TicketOut]:
    ticket = ticket_service.get_ticket_detail(db, current_user, ticket_id)
    return ok(ticket, message="Lấy chi tiết ticket thành công")


@router.patch(
    "/{ticket_id}",
    response_model=ApiResponse[TicketAdminUpdateOut],
    summary="Chủ trọ / Nhân viên phân công xử lý, đổi trạng thái, ghi chú và tạo nhanh chi phí sửa chữa",
)
def update_ticket(
    ticket_id: int,
    payload: TicketAdminUpdateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[TicketAdminUpdateOut]:
    updated = ticket_service.admin_update_ticket(
        db, current_user, ticket_id, payload, ip_address=ip_address
    )
    return ok(updated, message="Cập nhật xử lý ticket thành công")


@router.post(
    "/{ticket_id}/rate",
    response_model=ApiResponse[TicketOut],
    summary="Khách thuê đánh giá (1-5 sao) và bình luận sau khi ticket đã xử lý xong",
)
def rate_ticket(
    ticket_id: int,
    payload: TicketRateRequest,
    db: DBSession,
    current_user: TenantOnly,
    ip_address: ClientIP,
) -> ApiResponse[TicketOut]:
    rated = ticket_service.rate_ticket(
        db, current_user, ticket_id, payload, ip_address=ip_address
    )
    return ok(rated, message="Cảm ơn bạn đã gửi đánh giá cho yêu cầu hỗ trợ")
