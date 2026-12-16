from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import ClientIP, DBSession, require_roles
from app.models.enums import ContractStatus, UserRole
from app.models.user import User
from app.schemas.common import ApiResponse, PaginatedData
from app.schemas.contract import (
    ContractCreateRequest,
    ContractOut,
    ContractRenewRequest,
    ContractTerminateRequest,
    ContractTerminationSettlementOut,
)
from app.services import contract_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/contracts", tags=["Contracts (Hợp đồng thuê)"])

AdminOrStaff = Annotated[User, Depends(require_roles([UserRole.LANDLORD, UserRole.STAFF]))]


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[ContractOut]],
    summary="Danh sách hợp đồng thuê (tự động cập nhật cờ sắp hết hạn < 30 ngày)",
)
def list_contracts(
    db: DBSession,
    current_user: AdminOrStaff,
    property_id: int | None = Query(default=None, ge=1),
    room_id: int | None = Query(default=None, ge=1),
    tenant_id: int | None = Query(default=None, ge=1),
    contract_status: ContractStatus | None = Query(default=None, alias="status"),
    expiring_within_days: int | None = Query(
        default=None,
        ge=1,
        le=365,
        description="Lọc các hợp đồng sắp hết hạn trong vòng N ngày (ví dụ: 30)",
    ),
    search: str | None = Query(default=None, description="Tìm theo mã hợp đồng, số phòng, tên khách"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[ContractOut]]:
    items, total = contract_service.list_contracts(
        db,
        current_user,
        property_id=property_id,
        room_id=room_id,
        tenant_id=tenant_id,
        status=contract_status,
        expiring_within_days=expiring_within_days,
        search=search,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách hợp đồng thành công",
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[ContractOut],
    summary="Tạo hợp đồng thuê mới, tự động bàn giao tài sản phòng và chuyển phòng sang OCCUPIED",
)
def create_contract(
    payload: ContractCreateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[ContractOut]:
    contract = contract_service.create_contract(db, current_user, payload, ip_address=ip_address)
    return ok(contract, message="Tạo hợp đồng thuê phòng thành công")


@router.get(
    "/{contract_id}",
    response_model=ApiResponse[ContractOut],
    summary="Xem chi tiết hợp đồng thuê và biên bản bàn giao tài sản",
)
def get_contract(
    contract_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
) -> ApiResponse[ContractOut]:
    contract = contract_service.get_contract_detail(db, current_user, contract_id)
    return ok(contract, message="Lấy chi tiết hợp đồng thành công")


@router.post(
    "/{contract_id}/renew",
    response_model=ApiResponse[ContractOut],
    summary="Gia hạn hợp đồng thuê và cập nhật giá mới (nếu có)",
)
def renew_contract(
    contract_id: int,
    payload: ContractRenewRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[ContractOut]:
    contract = contract_service.renew_contract(
        db, current_user, contract_id, payload, ip_address=ip_address
    )
    return ok(contract, message="Gia hạn hợp đồng thành công")


@router.post(
    "/{contract_id}/terminate",
    response_model=ApiResponse[ContractTerminationSettlementOut],
    summary="Thanh lý hợp đồng, quyết toán tiền cọc/công nợ/hư hỏng và trả phòng về AVAILABLE",
)
def terminate_contract(
    contract_id: int,
    payload: ContractTerminateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[ContractTerminationSettlementOut]:
    settlement = contract_service.terminate_contract(
        db, current_user, contract_id, payload, ip_address=ip_address
    )
    return ok(settlement, message="Thanh lý hợp đồng và quyết toán tiền cọc thành công")
