from typing import Annotated

from fastapi import APIRouter, Depends, Query

from app.api.deps import DBSession, require_roles
from app.models.enums import UserRole
from app.models.user import User
from app.schemas.billing import BillingMonth
from app.schemas.common import ApiResponse
from app.schemas.report import DashboardReportOut
from app.services import report_service
from app.utils.response import ok

router = APIRouter(prefix="/reports", tags=["Reports & Dashboard (Báo cáo)"])

AdminOrStaff = Annotated[User, Depends(require_roles([UserRole.LANDLORD, UserRole.STAFF]))]


@router.get(
    "/dashboard",
    response_model=ApiResponse[DashboardReportOut],
    summary="Tổng quan tài chính, tỷ lệ lấp đầy, biểu đồ 6 tháng và danh sách cảnh báo vận hành",
)
def get_dashboard_report(
    db: DBSession,
    current_user: AdminOrStaff,
    property_id: int | None = Query(
        default=None,
        ge=1,
        description="Lọc theo 1 khu trọ hoặc bỏ trống để tổng hợp toàn hệ thống (theo phạm vi quyền)",
    ),
    month: BillingMonth | None = Query(
        default=None,
        description="Tháng báo cáo YYYY-MM (mặc định là tháng hiện tại)",
    ),
) -> ApiResponse[DashboardReportOut]:
    report = report_service.get_dashboard_report(
        db,
        current_user,
        property_id=property_id,
        month=month,
    )
    return ok(report, message="Lấy báo cáo tổng quan thành công")
