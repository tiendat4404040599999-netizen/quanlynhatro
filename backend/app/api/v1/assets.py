from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import ClientIP, DBSession, require_roles
from app.models.enums import AssetCategory, AssetCondition, UserRole
from app.models.user import User
from app.schemas.asset import (
    AssetConditionUpdateRequest,
    AssetCreate,
    AssetOut,
    AssetTransferRequest,
    AssetUpdate,
)
from app.schemas.common import ApiResponse, PaginatedData
from app.services import asset_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/assets", tags=["Assets (Tài sản & Thiết bị)"])

AdminOrStaff = Annotated[User, Depends(require_roles([UserRole.LANDLORD, UserRole.STAFF]))]


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[AssetOut]],
    summary="Danh sách tài sản tòa nhà và tài sản phòng (có lọc theo khu trọ, phòng, danh mục, tình trạng)",
)
def list_assets(
    db: DBSession,
    current_user: AdminOrStaff,
    property_id: int | None = Query(default=None, ge=1, description="Lọc theo khu trọ"),
    room_id: int | None = Query(default=None, ge=1, description="Lọc theo phòng cụ thể"),
    shared_only: bool | None = Query(
        default=None,
        description="True: chỉ lấy tài sản chung/trong kho (room_id=null); False: chỉ lấy tài sản gắn phòng",
    ),
    category: AssetCategory | None = Query(default=None, description="Lọc theo danh mục tài sản"),
    condition: AssetCondition | None = Query(default=None, description="Lọc theo tình trạng tài sản"),
    search: str | None = Query(default=None, description="Tìm kiếm theo mã hoặc tên tài sản"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[AssetOut]]:
    items, total = asset_service.list_assets(
        db,
        current_user,
        property_id=property_id,
        room_id=room_id,
        shared_only=shared_only,
        category=category,
        condition=condition,
        search=search,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách tài sản thành công",
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[AssetOut],
    summary="Thêm tài sản chung của tòa nhà hoặc tài sản gắn theo phòng",
)
def create_asset(
    payload: AssetCreate,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[AssetOut]:
    asset = asset_service.create_asset(db, current_user, payload, ip_address=ip_address)
    return ok(asset, message="Tạo tài sản thành công")


@router.get(
    "/{asset_id}",
    response_model=ApiResponse[AssetOut],
    summary="Xem chi tiết tài sản",
)
def get_asset(
    asset_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
) -> ApiResponse[AssetOut]:
    asset = asset_service.get_asset_detail(db, current_user, asset_id)
    return ok(asset, message="Lấy chi tiết tài sản thành công")


@router.put(
    "/{asset_id}",
    response_model=ApiResponse[AssetOut],
    summary="Cập nhật thông tin tài sản",
)
def update_asset(
    asset_id: int,
    payload: AssetUpdate,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[AssetOut]:
    asset = asset_service.update_asset(
        db,
        current_user,
        asset_id,
        payload,
        ip_address=ip_address,
    )
    return ok(asset, message="Cập nhật tài sản thành công")


@router.patch(
    "/{asset_id}/transfer",
    response_model=ApiResponse[AssetOut],
    summary="Chuyển tài sản sang phòng khác hoặc rút về kho chung (Tự động ghi Audit Log)",
)
def transfer_asset(
    asset_id: int,
    payload: AssetTransferRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[AssetOut]:
    asset = asset_service.transfer_asset(
        db,
        current_user,
        asset_id,
        payload,
        ip_address=ip_address,
    )
    return ok(asset, message="Điều chuyển tài sản thành công")


@router.patch(
    "/{asset_id}/condition",
    response_model=ApiResponse[AssetOut],
    summary="Cập nhật trạng thái hư hỏng / sửa chữa / thanh lý của tài sản (Tự động ghi Audit Log)",
)
def update_asset_condition(
    asset_id: int,
    payload: AssetConditionUpdateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[AssetOut]:
    asset = asset_service.update_asset_condition(
        db,
        current_user,
        asset_id,
        payload,
        ip_address=ip_address,
    )
    return ok(asset, message="Cập nhật tình trạng tài sản thành công")


@router.delete(
    "/{asset_id}",
    response_model=ApiResponse[dict[str, int]],
    summary="Xóa tài sản khỏi hệ thống",
)
def delete_asset(
    asset_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[dict[str, int]]:
    asset_service.delete_asset(db, current_user, asset_id, ip_address=ip_address)
    return ok({"deleted_id": asset_id}, message="Xóa tài sản thành công")
