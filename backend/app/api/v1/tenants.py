from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import ClientIP, DBSession, require_roles
from app.models.enums import TemporaryResidenceStatus, UserRole
from app.models.user import User
from app.schemas.common import ApiResponse, PaginatedData
from app.schemas.tenant import (
    TenantCreateOut,
    TenantCreateRequest,
    TenantOut,
    TenantUpdateRequest,
)
from app.services import tenant_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/tenants", tags=["Tenants (Khách thuê)"])

AdminOrStaff = Annotated[User, Depends(require_roles([UserRole.LANDLORD, UserRole.STAFF]))]


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[TenantOut]],
    summary="Danh sách khách thuê (tìm kiếm theo tên, SĐT, CCCD; lọc theo trạng thái tạm trú)",
)
def list_tenants(
    db: DBSession,
    current_user: AdminOrStaff,
    property_id: int | None = Query(default=None, ge=1, description="Lọc theo khu trọ"),
    temporary_residence_status: TemporaryResidenceStatus | None = Query(
        default=None,
        description="Lọc theo trạng thái đăng ký tạm trú (REGISTERED, PENDING, EXPIRED)",
    ),
    search: str | None = Query(default=None, description="Tìm theo họ tên, SĐT, email hoặc CCCD"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[TenantOut]]:
    items, total = tenant_service.list_tenants(
        db,
        current_user,
        property_id=property_id,
        temporary_residence_status=temporary_residence_status,
        search=search,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách khách thuê thành công",
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[TenantCreateOut],
    summary="Tạo hồ sơ khách thuê và tự động cấp tài khoản đăng nhập role TENANT",
)
def create_tenant(
    payload: TenantCreateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[TenantCreateOut]:
    created = tenant_service.create_tenant(db, current_user, payload, ip_address=ip_address)
    return ok(created, message="Tạo hồ sơ khách thuê và tài khoản đăng nhập thành công")


@router.get(
    "/{tenant_id}",
    response_model=ApiResponse[TenantOut],
    summary="Xem chi tiết hồ sơ khách thuê",
)
def get_tenant(
    tenant_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
) -> ApiResponse[TenantOut]:
    tenant = tenant_service.get_tenant_detail(db, current_user, tenant_id)
    return ok(tenant, message="Lấy thông tin khách thuê thành công")


@router.put(
    "/{tenant_id}",
    response_model=ApiResponse[TenantOut],
    summary="Cập nhật hồ sơ khách thuê",
)
def update_tenant(
    tenant_id: int,
    payload: TenantUpdateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[TenantOut]:
    tenant = tenant_service.update_tenant(
        db,
        current_user,
        tenant_id,
        payload,
        ip_address=ip_address,
    )
    return ok(tenant, message="Cập nhật hồ sơ khách thuê thành công")


@router.delete(
    "/{tenant_id}",
    response_model=ApiResponse[dict[str, int]],
    summary="Xóa hồ sơ khách thuê chưa phát sinh hợp đồng/hóa đơn",
)
def delete_tenant(
    tenant_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[dict[str, int]]:
    tenant_service.delete_tenant(db, current_user, tenant_id, ip_address=ip_address)
    return ok({"deleted_id": tenant_id}, message="Xóa hồ sơ khách thuê thành công")
