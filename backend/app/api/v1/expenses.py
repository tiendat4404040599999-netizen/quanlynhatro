from typing import Annotated

from fastapi import APIRouter, Depends, Query, status

from app.api.deps import ClientIP, DBSession, require_roles
from app.models.enums import ExpenseCategory, UserRole
from app.models.user import User
from app.schemas.billing import BillingMonth
from app.schemas.common import ApiResponse, PaginatedData
from app.schemas.report import ExpenseCreateRequest, ExpenseOut, ExpenseUpdateRequest
from app.services import expense_service
from app.utils.response import ok, paginated

router = APIRouter(prefix="/expenses", tags=["Expenses (Chi phí vận hành)"])

AdminOrStaff = Annotated[User, Depends(require_roles([UserRole.LANDLORD, UserRole.STAFF]))]


@router.get(
    "",
    response_model=ApiResponse[PaginatedData[ExpenseOut]],
    summary="Danh sách chi phí vận hành theo tòa nhà, tháng và danh mục",
)
def list_expenses(
    db: DBSession,
    current_user: AdminOrStaff,
    property_id: int | None = Query(default=None, ge=1),
    month: BillingMonth | None = Query(default=None, description="Lọc theo tháng YYYY-MM"),
    category: ExpenseCategory | None = Query(default=None, description="Lọc theo danh mục chi phí"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
) -> ApiResponse[PaginatedData[ExpenseOut]]:
    items, total = expense_service.list_expenses(
        db,
        current_user,
        property_id=property_id,
        month=month,
        category=category,
        page=page,
        page_size=page_size,
    )
    return paginated(
        items,
        page=page,
        page_size=page_size,
        total_items=total,
        message="Lấy danh sách chi phí thành công",
    )


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[ExpenseOut],
    summary="Ghi nhận khoản chi phí vận hành mới",
)
def create_expense(
    payload: ExpenseCreateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[ExpenseOut]:
    exp = expense_service.create_expense(db, current_user, payload, ip_address=ip_address)
    return ok(exp, message="Ghi nhận chi phí thành công")


@router.get(
    "/{expense_id}",
    response_model=ApiResponse[ExpenseOut],
    summary="Xem chi tiết khoản chi phí",
)
def get_expense(
    expense_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
) -> ApiResponse[ExpenseOut]:
    exp = expense_service.get_expense_detail(db, current_user, expense_id)
    return ok(exp, message="Lấy chi tiết chi phí thành công")


@router.put(
    "/{expense_id}",
    response_model=ApiResponse[ExpenseOut],
    summary="Cập nhật khoản chi phí vận hành",
)
def update_expense(
    expense_id: int,
    payload: ExpenseUpdateRequest,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[ExpenseOut]:
    exp = expense_service.update_expense(
        db, current_user, expense_id, payload, ip_address=ip_address
    )
    return ok(exp, message="Cập nhật chi phí thành công")


@router.delete(
    "/{expense_id}",
    response_model=ApiResponse[dict[str, int]],
    summary="Xóa khoản chi phí vận hành",
)
def delete_expense(
    expense_id: int,
    db: DBSession,
    current_user: AdminOrStaff,
    ip_address: ClientIP,
) -> ApiResponse[dict[str, int]]:
    expense_service.delete_expense(db, current_user, expense_id, ip_address=ip_address)
    return ok({"deleted_id": expense_id}, message="Xóa chi phí thành công")
