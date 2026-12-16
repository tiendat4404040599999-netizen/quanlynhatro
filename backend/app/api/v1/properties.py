from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import ClientIP, DBSession, require_roles
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.common import ApiResponse, PaginatedData
from app.schemas.property import PropertyCreate, PropertyOut, PropertyUpdate
from app.services import property_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/properties", tags=["Properties (Khu trọ)"])

LandlordOnly = Annotated[User, Depends(require_roles([UserRole.LANDLORD]))]
AdminOrStaff = Annotated[User, Depends(require_roles([UserRole.LANDLORD, UserRole.STAFF]))]


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[PropertyOut]],
    summary="Danh sách khu trọ (LANDLORD xem toàn bộ, STAFF chỉ xem khu trọ được phân công)",
)
def list_properties(
    db: DBSession,
    current_user: AdminOrStaff,
    search: str | None = Query(default=None, description="Tìm kiếm theo tên hoặc địa chỉ khu trọ"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[PropertyOut]]:
    items, total = property_service.list_properties(
        db,
        current_user,
        search=search,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách khu trọ thành công",
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[PropertyOut],
    summary="Tạo khu trọ mới (Chỉ LANDLORD)",
)
def create_property(
    payload: PropertyCreate,
    db: DBSession,
    current_user: LandlordOnly,
    ip_address: ClientIP,
) -> ApiResponse[PropertyOut]:
    prop = property_service.create_property(db, current_user, payload, ip_address=ip_address)
    return ok(prop, message="Tạo khu trọ thành công")


@router.get(
    "/{property_id}",
    response_model=ApiResponse[PropertyOut],
    summary="Chi tiết khu trọ kèm thống kê trạng thái phòng",
)
def get_property(
    property_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
) -> ApiResponse[PropertyOut]:
    prop = property_service.get_property_detail(db, current_user, property_id)
    return ok(prop, message="Lấy thông tin khu trọ thành công")


@router.put(
    "/{property_id}",
    response_model=ApiResponse[PropertyOut],
    summary="Cập nhật thông tin khu trọ",
)
def update_property(
    property_id: int,
    payload: PropertyUpdate,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[PropertyOut]:
    prop = property_service.update_property(
        db,
        current_user,
        property_id,
        payload,
        ip_address=ip_address,
    )
    return ok(prop, message="Cập nhật khu trọ thành công")


@router.delete(
    "/{property_id}",
    response_model=ApiResponse[dict[str, int]],
    summary="Xóa khu trọ (Chỉ LANDLORD)",
)
def delete_property(
    property_id: int,
    db: DBSession,
    current_user: LandlordOnly,
    ip_address: ClientIP,
) -> ApiResponse[dict[str, int]]:
    property_service.delete_property(db, current_user, property_id, ip_address=ip_address)
    return ok({"deleted_id": property_id}, message="Xóa khu trọ thành công")
