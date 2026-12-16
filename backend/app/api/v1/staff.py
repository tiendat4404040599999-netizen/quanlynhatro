from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import ClientIP, DBSession, require_roles
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.common import ApiResponse, PaginatedData
from app.schemas.staff import (
    StaffCreateRequest,
    StaffOut,
    StaffStatusUpdateRequest,
    StaffUpdateAssignmentsRequest,
    StaffUpdateRequest,
)
from app.services import staff_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/staff", tags=["Staff Management (Nhân viên)"])

LandlordOnly = Annotated[User, Depends(require_roles([UserRole.LANDLORD]))]


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[StaffOut]],
    summary="Danh sách tài khoản nhân viên và khu trọ được phân công (Chỉ LANDLORD)",
)
def list_staff(
    db: DBSession,
    _current_user: LandlordOnly,
    property_id: int | None = Query(default=None, ge=1, description="Lọc theo khu trọ phụ trách"),
    is_active: bool | None = Query(default=None, description="Lọc theo trạng thái hoạt động"),
    search: str | None = Query(default=None, description="Tìm kiếm theo tên, email, số điện thoại"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[StaffOut]]:
    items, total = staff_service.list_staff(
        db,
        property_id=property_id,
        is_active=is_active,
        search=search,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách nhân viên thành công",
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[StaffOut],
    summary="Tạo tài khoản nhân viên mới và gán khu trọ phụ trách (Chỉ LANDLORD)",
)
def create_staff(
    payload: StaffCreateRequest,
    db: DBSession,
    current_user: LandlordOnly,
    ip_address: ClientIP,
) -> ApiResponse[StaffOut]:
    staff = staff_service.create_staff(db, current_user, payload, ip_address=ip_address)
    return ok(staff, message="Tạo tài khoản nhân viên thành công")


@router.get(
    "/{staff_id}",
    response_model=ApiResponse[StaffOut],
    summary="Xem chi tiết hồ sơ và phân công của nhân viên (Chỉ LANDLORD)",
)
def get_staff(
    staff_id: int,
    db: DBSession,
    _current_user: LandlordOnly,
) -> ApiResponse[StaffOut]:
    staff = staff_service.get_staff_detail(db, staff_id)
    return ok(staff, message="Lấy thông tin nhân viên thành công")


@router.put(
    "/{staff_id}",
    response_model=ApiResponse[StaffOut],
    summary="Cập nhật thông tin cá nhân hoặc đặt lại mật khẩu nhân viên (Chỉ LANDLORD)",
)
def update_staff(
    staff_id: int,
    payload: StaffUpdateRequest,
    db: DBSession,
    current_user: LandlordOnly,
    ip_address: ClientIP,
) -> ApiResponse[StaffOut]:
    staff = staff_service.update_staff(db, current_user, staff_id, payload, ip_address=ip_address)
    return ok(staff, message="Cập nhật thông tin nhân viên thành công")


@router.put(
    "/{staff_id}/assignments",
    response_model=ApiResponse[StaffOut],
    summary="Gán khu trọ, chức vụ, lương và quyền hạn chi tiết cho nhân viên (Chỉ LANDLORD)",
)
def update_staff_assignments(
    staff_id: int,
    payload: StaffUpdateAssignmentsRequest,
    db: DBSession,
    current_user: LandlordOnly,
    ip_address: ClientIP,
) -> ApiResponse[StaffOut]:
    staff = staff_service.update_staff_assignments(
        db,
        current_user,
        staff_id,
        payload,
        ip_address=ip_address,
    )
    return ok(staff, message="Cập nhật phân công nhân viên thành công")


@router.patch(
    "/{staff_id}/status",
    response_model=ApiResponse[StaffOut],
    summary="Khóa hoặc mở khóa tài khoản nhân viên (Chỉ LANDLORD)",
)
def update_staff_status(
    staff_id: int,
    payload: StaffStatusUpdateRequest,
    db: DBSession,
    current_user: LandlordOnly,
    ip_address: ClientIP,
) -> ApiResponse[StaffOut]:
    staff = staff_service.set_staff_active_status(
        db,
        current_user,
        staff_id,
        payload,
        ip_address=ip_address,
    )
    msg = "Đã mở khóa tài khoản nhân viên" if payload.is_active else "Đã khóa tài khoản nhân viên"
    return ok(staff, message=msg)
