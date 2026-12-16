import math
from typing import TypeVar

from app.schemas.common import ApiResponse, PaginatedData, PaginationMeta

T = TypeVar("T")


def ok(data: T, message: str = "Thành công") -> ApiResponse[T]:
    """Wrap response payload in the standard ApiResponse envelope."""
    return ApiResponse(success=True, message=message, data=data)


def paginated(
    items: list[T],
    *,
    page: int,
    page_size: int,
    total_items: int,
    message: str = "Lấy danh sách thành công",
) -> ApiResponse[PaginatedData[T]]:
    """Wrap paginated list results in the standard ApiResponse[PaginatedData[T]] envelope."""
    total_pages = math.ceil(total_items / page_size) if total_items > 0 else 0
    return ApiResponse(
        success=True,
        message=message,
        data=PaginatedData(
            items=items,
            meta=PaginationMeta(
                page=page,
                page_size=page_size,
                total_items=total_items,
                total_pages=total_pages,
            ),
        ),
    )
