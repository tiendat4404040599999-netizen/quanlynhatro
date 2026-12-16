from fastapi import APIRouter

from app.api.deps import DBSession
from app.schemas.common import ApiResponse
from app.schemas.health import HealthStatusData
from app.services import health_service
from app.utils.response import ok

router = APIRouter()


@router.get(
    "/health",
    response_model=ApiResponse[HealthStatusData],
    summary="Kiểm tra trạng thái hệ thống và kết nối cơ sở dữ liệu",
)
def get_health(db: DBSession) -> ApiResponse[HealthStatusData]:
    """Return service readiness, database status, and runtime metadata."""
    health_data = health_service.check_system_health(db)
    message = (
        "Hệ thống hoạt động bình thường"
        if health_data.database == "connected"
        else "Hệ thống đang gặp sự cố kết nối cơ sở dữ liệu"
    )
    return ok(health_data, message=message)
