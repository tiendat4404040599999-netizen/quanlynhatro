from fastapi import APIRouter, Depends, File, Form, UploadFile, status
from fastapi.responses import FileResponse

from app.api.deps import ClientIP, CurrentUser, DBSession
from app.core.rate_limit import rate_limit
from app.schemas.common import ApiResponse
from app.schemas.upload import UploadFileOut, UploadFolder
from app.services import upload_service
from app.utils.response import ok

router = APIRouter(prefix="/uploads", tags=["Uploads (Tải lên hình ảnh)"])
media_router = APIRouter(prefix="/uploads", tags=["Protected Media (Tệp đã tải lên)"])

_SAFE_MEDIA_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; img-src 'self'",
    "Cache-Control": "private, max-age=3600",
}


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[UploadFileOut],
    dependencies=[Depends(rate_limit("upload", max_requests=20, window_seconds=60))],
    summary="Tải ảnh lên máy chủ (kiểm tra định dạng ảnh thực, rate limit và giới hạn tối đa 5MB)",
)
async def upload_image(
    current_user: CurrentUser,
    db: DBSession,
    ip_address: ClientIP,
    file: UploadFile = File(..., description="Tệp ảnh JPG, PNG, WEBP hoặc GIF (tối đa 5MB)"),
    folder: UploadFolder = Form(
        default="general",
        description="Phân mục lưu trữ ảnh",
    ),
) -> ApiResponse[UploadFileOut]:
    result = await upload_service.save_uploaded_image(
        db,
        current_user,
        file=file,
        folder=folder,
        ip_address=ip_address,
    )
    return ok(result, message="Tải ảnh lên thành công")


@router.get(
    "/{folder}/{filename}",
    summary="Tải ảnh đã upload (yêu cầu JWT và kiểm tra quyền sở hữu)",
)
def read_uploaded_image_api(
    folder: str,
    filename: str,
    current_user: CurrentUser,
    db: DBSession,
) -> FileResponse:
    file_path = upload_service.get_authorized_upload_path(
        db, current_user, folder=folder, filename=filename
    )
    return FileResponse(path=file_path, headers=_SAFE_MEDIA_HEADERS)


@media_router.get(
    "/{folder}/{filename}",
    include_in_schema=False,
)
def read_uploaded_image_legacy_path(
    folder: str,
    filename: str,
    current_user: CurrentUser,
    db: DBSession,
) -> FileResponse:
    file_path = upload_service.get_authorized_upload_path(
        db, current_user, folder=folder, filename=filename
    )
    return FileResponse(path=file_path, headers=_SAFE_MEDIA_HEADERS)
