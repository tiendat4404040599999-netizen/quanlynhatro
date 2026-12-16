from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import ClientIP, DBSession, require_roles
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.billing import (
    BillingMonth,
    UtilityPreviousSuggestionOut,
    UtilityReadingBulkRequest,
    UtilityReadingCreateRequest,
    UtilityReadingOut,
)
from app.schemas.common import ApiResponse, PaginatedData
from app.services import utility_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/utilities", tags=["Utilities (Chốt điện - nước)"])

AdminOrStaff = Annotated[User, Depends(require_roles([UserRole.LANDLORD, UserRole.STAFF]))]


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[UtilityReadingOut]],
    summary="Danh sách chỉ số điện-nước theo phòng và tháng",
)
def list_utilities(
    db: DBSession,
    current_user: AdminOrStaff,
    property_id: int | None = Query(default=None, ge=1),
    room_id: int | None = Query(default=None, ge=1),
    month: BillingMonth | None = Query(default=None, description="Lọc theo tháng YYYY-MM"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[UtilityReadingOut]]:
    items, total = utility_service.list_utility_readings(
        db,
        current_user,
        property_id=property_id,
        room_id=room_id,
        month=month,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách chỉ số điện-nước thành công",
    )


@router.get(
    "/suggestions",
    response_model=ApiResponse[list[UtilityPreviousSuggestionOut]],
    summary="Gợi ý chỉ số điện-nước cũ từ tháng liền trước cho toàn bộ phòng thuộc khu trọ",
)
def get_previous_suggestions(
    db: DBSession,
    current_user: AdminOrStaff,
    property_id: int = Query(..., ge=1),
    month: BillingMonth = Query(..., description="Tháng chuẩn bị chốt chỉ số (YYYY-MM)"),
) -> ApiResponse[list[UtilityPreviousSuggestionOut]]:
    items = utility_service.get_previous_suggestions(
        db, current_user, property_id=property_id, month=month
    )
    return ok(items, message="Lấy gợi ý chỉ số cũ từ tháng trước thành công")


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[UtilityReadingOut],
    summary="Chốt chỉ số điện-nước đơn lẻ theo phòng và tháng",
)
def record_utility(
    payload: UtilityReadingCreateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[UtilityReadingOut]:
    reading = utility_service.record_utility_reading(
        db, current_user, payload, ip_address=ip_address
    )
    return ok(reading, message="Lưu chỉ số điện-nước thành công")


@router.post(
    "/bulk",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[list[UtilityReadingOut]],
    summary="Chốt chỉ số điện-nước hàng loạt cho nhiều phòng trong một tòa nhà",
)
def bulk_record_utilities(
    payload: UtilityReadingBulkRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[list[UtilityReadingOut]]:
    readings = utility_service.bulk_record_utility_readings(
        db, current_user, payload, ip_address=ip_address
    )
    return ok(readings, message=f"Đã chốt chỉ số cho {len(readings)} phòng thành công")
