from typing import Any

from sqlalchemy.orm import Session

from app.models.user import AuditLog, User


def log_audit(
    db: Session,
    user: User | None,
    action: str,
    entity_type: str,
    entity_id: str | int,
    details: dict[str, Any] | None = None,
    ip_address: str | None = None,
) -> AuditLog:
    """Stage an immutable audit log record in the active database transaction."""
    entry = AuditLog(
        user_id=user.id if user is not None else None,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id),
        details_json=details or {},
        ip_address=ip_address,
    )
    db.add(entry)
    return entry
