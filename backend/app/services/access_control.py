from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import ForbiddenException, NotFoundException
from app.models.enums import UserRole
from app.models.property import Property, StaffAssignment
from app.models.user import User


def get_staff_assigned_property_ids(db: Session, staff_user_id: int) -> list[int]:
    """Return sorted list of property IDs assigned to a STAFF user."""
    stmt = (
        select(StaffAssignment.property_id)
        .where(StaffAssignment.staff_id == staff_user_id)
        .order_by(StaffAssignment.property_id.asc())
    )
    return list(db.scalars(stmt).all())


def get_accessible_property_ids(db: Session, user: User) -> list[int] | None:
    """Return None for LANDLORD (all properties) or assigned property IDs for STAFF."""
    if user.role == UserRole.LANDLORD:
        return None
    if user.role == UserRole.STAFF:
        return get_staff_assigned_property_ids(db, user.id)
    raise ForbiddenException("Khách thuê không có quyền truy cập dữ liệu quản trị khu trọ")


def verify_property_access(
    db: Session,
    user: User,
    property_id: int,
    required_permission: str | None = None,
) -> Property:
    """Verify the property exists and the user has RBAC & property-scope access to it."""
    if user.role == UserRole.TENANT:
        raise ForbiddenException("Khách thuê không có quyền truy cập khu vực quản trị")

    if user.role == UserRole.STAFF:
        assignment = db.scalar(
            select(StaffAssignment).where(
                StaffAssignment.staff_id == user.id,
                StaffAssignment.property_id == property_id,
            )
        )
        if assignment is None:
            raise ForbiddenException("Nhân viên không được phân công quản lý khu trọ này")
        if required_permission and not bool(assignment.permissions_json.get(required_permission, False)):
            raise ForbiddenException(
                f"Nhân viên không được cấp quyền '{required_permission}' tại khu trọ này"
            )

    prop = db.get(Property, property_id)
    if prop is None:
        raise NotFoundException("Không tìm thấy khu trọ yêu cầu")

    return prop
