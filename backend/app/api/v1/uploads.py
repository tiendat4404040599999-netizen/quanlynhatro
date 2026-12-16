from fastapi import APIRouter, File, Form, UploadFile, status

from app.api.deps import ClientIP, CurrentUser, DBSession
from app.schemas.common import ApiResponse
from app.schemas.upload import UploadFileOut, UploadFolder
from app.services import upload_service
from app.utils.response import ok

router = APIRouter(prefix="/uploads", tags=["Uploads (Tải lên hình ảnh)"])


@router.post(
    "",
    status_code=status.HTTP_201_CREATED,
    response_model=ApiResponse[UploadFileOut],
    summary="Tải ảnh lên máy chủ (kiểm tra định dạng ảnh thực và giới hạn tối đa 5MB)",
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
