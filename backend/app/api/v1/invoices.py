from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import ClientIP, DBSession, require_roles
from app.models.enums import InvoiceStatus, UserRole
from app.models.user import User
from app.schemas.billing import (
    BillingMonth,
    InvoiceConfirmPaymentRequest,
    InvoiceGenerateRequest,
    InvoiceGenerateResult,
    InvoiceOut,
)
from app.schemas.common import ApiResponse, PaginatedData
from app.services import invoice_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/invoices", tags=["Invoices (Hóa đơn & Thanh toán VietQR)"])

AdminOrStaff = Annotated[User, Depends(require_roles([UserRole.LANDLORD, UserRole.STAFF]))]


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[InvoiceOut]],
    summary="Danh sách hóa đơn hàng tháng kèm link VietQR và số dư còn nợ",
)
def list_invoices(
    db: DBSession,
    current_user: AdminOrStaff,
    property_id: int | None = Query(default=None, ge=1),
    room_id: int | None = Query(default=None, ge=1),
    tenant_id: int | None = Query(default=None, ge=1),
    month: BillingMonth | None = Query(default=None),
    invoice_status: InvoiceStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, description="Tìm theo mã hóa đơn, số phòng, tên khách"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[InvoiceOut]]:
    items, total = invoice_service.list_invoices(
        db,
        current_user,
        property_id=property_id,
        room_id=room_id,
        tenant_id=tenant_id,
        month=month,
        status=invoice_status,
        search=search,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách hóa đơn thành công",
    )


@router.post(
    "/generate",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[InvoiceGenerateResult],
    summary="Sinh hóa đơn hàng loạt theo tháng, tự động tạo link VietQR và gửi thông báo cho khách thuê",
)
def generate_invoices(
    payload: InvoiceGenerateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[InvoiceGenerateResult]:
    result = invoice_service.generate_monthly_invoices(
        db, current_user, payload, ip_address=ip_address
    )
    return ok(result, message=f"Đã phát hành {result.generated_count} hóa đơn cho tháng {result.month}")


@router.get(
    "/{invoice_id}",
    response_model=ApiResponse[InvoiceOut],
    summary="Xem chi tiết hóa đơn",
)
def get_invoice(
    invoice_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
) -> ApiResponse[InvoiceOut]:
    inv = invoice_service.get_invoice_detail(db, current_user, invoice_id)
    return ok(inv, message="Lấy chi tiết hóa đơn thành công")


@router.post(
    "/{invoice_id}/confirm-payment",
    response_model=ApiResponse[InvoiceOut],
    summary="Duyệt / xác nhận thanh toán toàn phần hoặc một phần cho hóa đơn",
)
def confirm_payment(
    invoice_id: int,
    payload: InvoiceConfirmPaymentRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[InvoiceOut]:
    inv = invoice_service.confirm_invoice_payment(
        db, current_user, invoice_id, payload, ip_address=ip_address
    )
    return ok(inv, message="Xác nhận thanh toán hóa đơn thành công")
