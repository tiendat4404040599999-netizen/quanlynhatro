from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import ClientIP, DBSession, require_roles
from app.models.enums import RoomStatus, UserRole
from app.models.user import User
from app.schemas.common import ApiResponse, PaginatedData
from app.schemas.room import (
    RoomBulkCreateRequest,
    RoomBulkCreateResult,
    RoomCreate,
    RoomOut,
    RoomUpdate,
)
from app.services import room_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/rooms", tags=["Rooms (Phòng trọ)"])

AdminOrStaff = Annotated[User, Depends(require_roles([UserRole.LANDLORD, UserRole.STAFF]))]


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[RoomOut]],
    summary="Danh sách phòng trọ kèm hợp đồng hiện tại và khách đang thuê",
)
def list_rooms(
    db: DBSession,
    current_user: AdminOrStaff,
    property_id: int | None = Query(default=None, ge=1, description="Lọc theo khu trọ"),
    floor: int | None = Query(default=None, ge=1, description="Lọc theo tầng"),
    room_status: RoomStatus | None = Query(
        default=None,
        alias="status",
        description="Lọc theo trạng thái phòng (AVAILABLE, OCCUPIED, MAINTENANCE, RESERVED)",
    ),
    search: str | None = Query(default=None, description="Tìm kiếm theo số phòng"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[RoomOut]]:
    items, total = room_service.list_rooms(
        db,
        current_user,
        property_id=property_id,
        floor=floor,
        status=room_status,
        search=search,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách phòng trọ thành công",
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[RoomOut],
    summary="Tạo phòng trọ đơn lẻ",
)
def create_room(
    payload: RoomCreate,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[RoomOut]:
    room = room_service.create_room(db, current_user, payload, ip_address=ip_address)
    return ok(room, message="Tạo phòng trọ thành công")


@router.post(
    "/bulk",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[RoomBulkCreateResult],
    summary="Tạo nhanh hàng loạt phòng theo tầng (ví dụ: 201 đến 206)",
)
def bulk_create_rooms(
    payload: RoomBulkCreateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[RoomBulkCreateResult]:
    result = room_service.bulk_create_rooms(db, current_user, payload, ip_address=ip_address)
    return ok(result, message=f"Đã tạo thành công {result.created_count} phòng trọ")


@router.get(
    "/{room_id}",
    response_model=ApiResponse[RoomOut],
    summary="Chi tiết phòng trọ kèm hợp đồng và khách đang thuê",
)
def get_room(
    room_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
) -> ApiResponse[RoomOut]:
    room = room_service.get_room_detail(db, current_user, room_id)
    return ok(room, message="Lấy chi tiết phòng trọ thành công")


@router.put(
    "/{room_id}",
    response_model=ApiResponse[RoomOut],
    summary="Cập nhật thông tin hoặc trạng thái phòng trọ",
)
def update_room(
    room_id: int,
    payload: RoomUpdate,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[RoomOut]:
    room = room_service.update_room(db, current_user, room_id, payload, ip_address=ip_address)
    return ok(room, message="Cập nhật phòng trọ thành công")


@router.delete(
    "/{room_id}",
    response_model=ApiResponse[dict[str, int]],
    summary="Xóa phòng trọ chưa phát sinh hợp đồng/hóa đơn",
)
def delete_room(
    room_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[dict[str, int]]:
    room_service.delete_room(db, current_user, room_id, ip_address=ip_address)
    return ok({"deleted_id": room_id}, message="Xóa phòng trọ thành công")
