import uuid
from pathlib import Path
from typing import get_args

from fastapi import UploadFile
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import BadRequestException, ForbiddenException, NotFoundException
from app.models.billing import Invoice, UtilityReading
from app.models.enums import UserRole
from app.models.property import Room
from app.models.tenant import Contract, Tenant
from app.models.ticket import SupportTicket
from app.models.user import AuditLog, User
from app.schemas.upload import UploadFileOut, UploadFolder
from app.services.access_control import get_staff_assigned_property_ids
from app.utils.audit import log_audit

_ALLOWED_FOLDERS: set[str] = set(get_args(UploadFolder))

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


def _is_uploaded_by_user(db: Session, filename: str, user_id: int) -> bool:
    log_entry = db.scalar(
        select(AuditLog.id).where(
            AuditLog.action == "UPLOAD_IMAGE",
            AuditLog.entity_id == filename,
            AuditLog.user_id == user_id,
        )
    )
    return log_entry is not None


def _verify_upload_read_access(
    db: Session,
    current_user: User,
    *,
    folder: str,
    filename: str,
    stored_url: str,
) -> None:
    if current_user.role == UserRole.LANDLORD:
        return

    if current_user.role == UserRole.TENANT:
        if current_user.avatar_url == stored_url or _is_uploaded_by_user(db, filename, current_user.id):
            return
        tenant = db.scalar(select(Tenant).where(Tenant.user_id == current_user.id))
        if tenant is not None:
            if stored_url in (tenant.id_card_front_url, tenant.id_card_back_url):
                return
            if (
                db.scalar(
                    select(Invoice.id).where(
                        Invoice.tenant_id == tenant.id,
                        Invoice.payment_proof_url == stored_url,
                    )
                )
                is not None
            ):
                return
            if (
                db.scalar(
                    select(UtilityReading.id)
                    .join(Contract, Contract.room_id == UtilityReading.room_id)
                    .where(
                        Contract.tenant_id == tenant.id,
                        UtilityReading.meter_image_url == stored_url,
                    )
                )
                is not None
            ):
                return
            tenant_tickets = list(
                db.scalars(select(SupportTicket).where(SupportTicket.tenant_id == tenant.id)).all()
            )
            if any(stored_url in (t.images_json or []) for t in tenant_tickets):
                return
        raise ForbiddenException("Bạn không có quyền truy cập tệp hình ảnh này")

    # STAFF: enforce assigned property scope
    accessible_ids = set(get_staff_assigned_property_ids(db, current_user.id))
    if not accessible_ids and not _is_uploaded_by_user(db, filename, current_user.id):
        raise ForbiddenException("Nhân viên chưa được phân công khu trọ để xem tệp này")

    if folder == "cccd":
        linked_tenant = db.scalar(
            select(Tenant).where(
                or_(
                    Tenant.id_card_front_url == stored_url,
                    Tenant.id_card_back_url == stored_url,
                )
            )
        )
        if linked_tenant is not None:
            tenant_prop_ids = set(
                db.scalars(
                    select(Room.property_id)
                    .join(Contract, Contract.room_id == Room.id)
                    .where(Contract.tenant_id == linked_tenant.id)
                ).all()
            )
            if tenant_prop_ids and not (tenant_prop_ids & accessible_ids):
                raise ForbiddenException("Nhân viên không có quyền xem ảnh CCCD của khách thuê thuộc khu trọ khác")
    elif folder == "payments":
        inv_prop_id = db.scalar(
            select(Room.property_id)
            .join(Invoice, Invoice.room_id == Room.id)
            .where(Invoice.payment_proof_url == stored_url)
        )
        if inv_prop_id is not None and inv_prop_id not in accessible_ids:
            raise ForbiddenException("Nhân viên không có quyền xem biên lai thuộc khu trọ khác")
    elif folder == "meters":
        meter_prop_id = db.scalar(
            select(Room.property_id)
            .join(UtilityReading, UtilityReading.room_id == Room.id)
            .where(UtilityReading.meter_image_url == stored_url)
        )
        if meter_prop_id is not None and meter_prop_id not in accessible_ids:
            raise ForbiddenException("Nhân viên không có quyền xem ảnh công tơ thuộc khu trọ khác")
    elif folder == "tickets":
        all_tickets = list(db.scalars(select(SupportTicket)).all())
        matched_props = {t.property_id for t in all_tickets if stored_url in (t.images_json or [])}
        if matched_props and not (matched_props & accessible_ids):
            raise ForbiddenException("Nhân viên không có quyền xem ảnh ticket thuộc khu trọ khác")


def get_authorized_upload_path(
    db: Session,
    current_user: User,
    *,
    folder: str,
    filename: str,
) -> Path:
    """Validate path safety, enforce RBAC/IDOR file permissions, and return the readable Path."""
    if folder not in _ALLOWED_FOLDERS:
        raise BadRequestException("Thư mục tệp không hợp lệ")
    if not filename or Path(filename).name != filename or ".." in filename:
        raise BadRequestException("Tên tệp không hợp lệ")

    base_dir = Path(settings.UPLOAD_DIR).resolve()
    target_dir = (base_dir / folder).resolve()
    if not target_dir.is_relative_to(base_dir):
        raise BadRequestException("Thư mục tệp không hợp lệ")

    target_path = (target_dir / filename).resolve()
    if not target_path.is_relative_to(target_dir) or not target_path.is_file():
        raise NotFoundException("Không tìm thấy tệp hình ảnh yêu cầu")

    stored_url = f"/uploads/{folder}/{filename}"
    _verify_upload_read_access(
        db,
        current_user,
        folder=folder,
        filename=filename,
        stored_url=stored_url,
    )
    return target_path
