import uuid
from pathlib import Path

from fastapi import UploadFile
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import BadRequestException
from app.models.user import User
from app.schemas.upload import UploadFileOut, UploadFolder
from app.utils.audit import log_audit

MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB
CHUNK_SIZE_BYTES = 64 * 1024

_ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".gif"}
_ALLOWED_MIME_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
}


def _detect_image_mime_from_magic(header: bytes) -> str | None:
    """Inspect magic bytes to guarantee the uploaded payload is a genuine raster image."""
    if header.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if header.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if header.startswith((b"GIF87a", b"GIF89a")):
        return "image/gif"
    if len(header) >= 12 and header[:4] == b"RIFF" and header[8:12] == b"WEBP":
        return "image/webp"
    return None


async def save_uploaded_image(
    db: Session,
    current_user: User,
    file: UploadFile,
    folder: UploadFolder = "general",
    ip_address: str | None = None,
) -> UploadFileOut:
    """Validate format, magic bytes, and <=5MB limit, then save safely with a UUID filename."""
    original_name = (file.filename or "upload").strip()
    ext = Path(original_name).suffix.lower()
    if ext not in _ALLOWED_EXTENSIONS:
        raise BadRequestException(
            "Định dạng tệp không được hỗ trợ. Chỉ chấp nhận ảnh JPG, JPEG, PNG, WEBP hoặc GIF."
        )

    declared_mime = (file.content_type or "").lower().strip()
    if declared_mime and declared_mime not in _ALLOWED_MIME_TYPES:
        raise BadRequestException(
            f"Kiểu nội dung '{declared_mime}' không hợp lệ. Chỉ chấp nhận tệp hình ảnh."
        )

    buffer = bytearray()
    while True:
        chunk = await file.read(CHUNK_SIZE_BYTES)
        if not chunk:
            break
        buffer.extend(chunk)
        if len(buffer) > MAX_IMAGE_SIZE_BYTES:
            raise BadRequestException("Dung lượng ảnh vượt quá giới hạn tối đa 5MB")

    if len(buffer) == 0:
        raise BadRequestException("Tệp tải lên đang trống")

    detected_mime = _detect_image_mime_from_magic(bytes(buffer[:16]))
    if detected_mime is None:
        raise BadRequestException("Nội dung tệp không phải định dạng ảnh hợp lệ")

    canonical_ext = _ALLOWED_MIME_TYPES[detected_mime]
    safe_filename = f"{uuid.uuid4().hex}{canonical_ext}"

    base_dir = Path(settings.UPLOAD_DIR).resolve()
    target_dir = (base_dir / folder).resolve()
    if not target_dir.is_relative_to(base_dir):
        raise BadRequestException("Thư mục lưu trữ không hợp lệ")

    target_dir.mkdir(parents=True, exist_ok=True)
    target_path = (target_dir / safe_filename).resolve()
    if not target_path.is_relative_to(target_dir):
        raise BadRequestException("Tên tệp lưu trữ không hợp lệ")

    target_path.write_bytes(bytes(buffer))
    url = f"/uploads/{folder}/{safe_filename}"

    log_audit(
        db,
        user=current_user,
        action="UPLOAD_IMAGE",
        entity_type="uploads",
        entity_id=safe_filename,
        details={
            "folder": folder,
            "original_filename": original_name,
            "content_type": detected_mime,
            "size_bytes": len(buffer),
            "url": url,
        },
        ip_address=ip_address,
    )
    db.commit()

    return UploadFileOut(
        filename=safe_filename,
        original_filename=original_name,
        folder=folder,
        content_type=detected_mime,
        size_bytes=len(buffer),
        url=url,
    )
