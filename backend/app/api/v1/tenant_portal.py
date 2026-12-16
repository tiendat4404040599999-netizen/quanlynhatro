from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import ClientIP, DBSession, require_roles
from app.models.enums import InvoiceStatus, UserRole
from app.models.user import User
from app.schemas.billing import BillingMonth
from app.schemas.common import ApiResponse, PaginatedData
from app.schemas.contract import ContractOut
from app.schemas.tenant_portal import (
    TenantInvoiceOut,
    TenantInvoicesResponseOut,
    TenantOverviewOut,
    TenantSubmitPaymentRequest,
)
from app.services import tenant_portal_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/tenant", tags=["Tenant Portal (Cổng khách thuê)"])

TenantOnly = Annotated[User, Depends(require_roles([UserRole.TENANT]))]


@router.get(
    "/overview",
    response_model=ApiResponse[TenantOverviewOut],
    summary="Tổng quan phòng đang thuê, liên hệ quản lý, hóa đơn chưa thanh toán và ticket mở",
)
def get_tenant_overview(
    db: DBSession,
    current_user: TenantOnly,
) -> ApiResponse[TenantOverviewOut]:
    overview = tenant_portal_service.get_tenant_overview(db, current_user)
    return ok(overview, message="Lấy thông tin tổng quan cổng khách thuê thành công")


@router.get(
    "/contracts",
    response_model=ApiResponse[PaginatedData[ContractOut]],
    summary="Danh sách hợp đồng thuê của khách thuê hiện tại (kèm biên bản bàn giao tài sản)",
)
def list_my_contracts(
    db: DBSession,
    current_user: TenantOnly,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[ContractOut]]:
    items, total = tenant_portal_service.list_my_contracts(
        db, current_user, page=page, page_size=page_size
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách hợp đồng của bạn thành công",
    )


@router.get(
    "/contracts/{contract_id}",
    response_model=ApiResponse[ContractOut],
    summary="Xem chi tiết hợp đồng của bản thân (chặn truy cập hợp đồng khách thuê khác)",
)
def get_my_contract(
    contract_id: int,
    db: DBSession,
    current_user: TenantOnly,
) -> ApiResponse[ContractOut]:
    contract = tenant_portal_service.get_my_contract_detail(db, current_user, contract_id)
    return ok(contract, message="Lấy chi tiết hợp đồng thành công")


@router.get(
    "/invoices",
    response_model=ApiResponse[TenantInvoicesResponseOut],
    summary="Danh sách hóa đơn kèm chỉ số điện nước, mã VietQR và biểu đồ tiêu thụ 6 tháng gần nhất",
)
def list_my_invoices(
    db: DBSession,
    current_user: TenantOnly,
    month: BillingMonth | None = Query(default=None),
    invoice_status: InvoiceStatus | None = Query(default=None, alias="status"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[TenantInvoicesResponseOut]:
    result = tenant_portal_service.list_my_invoices(
        db,
        current_user,
        month=month,
        status=invoice_status,
        page=page,
        page_size=page_size,
    )
    return ok(result, message="Lấy danh sách hóa đơn và lịch sử tiêu thụ thành công")


@router.get(
    "/invoices/{invoice_id}",
    response_model=ApiResponse[TenantInvoiceOut],
    summary="Xem chi tiết hóa đơn của bản thân (chặn IDOR hóa đơn người khác)",
)
def get_my_invoice(
    invoice_id: int,
    db: DBSession,
    current_user: TenantOnly,
) -> ApiResponse[TenantInvoiceOut]:
    inv = tenant_portal_service.get_my_invoice_detail(db, current_user, invoice_id)
    return ok(inv, message="Lấy chi tiết hóa đơn thành công")


@router.post(
    "/invoices/{invoice_id}/submit-payment",
    response_model=ApiResponse[TenantInvoiceOut],
    summary="Gửi ảnh minh chứng chuyển khoản và chuyển hóa đơn sang PENDING_CONFIRM",
)
def submit_payment_proof(
    invoice_id: int,
    payload: TenantSubmitPaymentRequest,
    db: DBSession,
    current_user: TenantOnly,
    ip_address: ClientIP,
) -> ApiResponse[TenantInvoiceOut]:
    inv = tenant_portal_service.submit_invoice_payment_proof(
        db,
        current_user,
        invoice_id,
        payload,
        ip_address=ip_address,
    )
    return ok(inv, message="Đã gửi minh chứng thanh toán, chờ quản lý xác nhận")
