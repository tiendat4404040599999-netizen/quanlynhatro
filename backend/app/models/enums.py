from enum import Enum

from app.core.security import UserRole


class RoomStatus(str, Enum):
    AVAILABLE = "AVAILABLE"
    OCCUPIED = "OCCUPIED"
    MAINTENANCE = "MAINTENANCE"
    RESERVED = "RESERVED"


class AssetCategory(str, Enum):
    COOLING = "Điện lạnh"
    FURNITURE = "Nội thất"
    FIRE_SAFETY = "PCCC"
    OTHER = "Khác"


class AssetCondition(str, Enum):
    NEW = "NEW"
    GOOD = "GOOD"
    DAMAGED = "DAMAGED"
    REPAIRING = "REPAIRING"
    DISPOSED = "DISPOSED"


class TemporaryResidenceStatus(str, Enum):
    REGISTERED = "REGISTERED"
    PENDING = "PENDING"
    EXPIRED = "EXPIRED"


class ContractStatus(str, Enum):
    ACTIVE = "ACTIVE"
    EXPIRING_SOON = "EXPIRING_SOON"
    EXPIRED = "EXPIRED"
    TERMINATED = "TERMINATED"


class InvoiceStatus(str, Enum):
    UNPAID = "UNPAID"
    PENDING_CONFIRM = "PENDING_CONFIRM"
    PARTIAL = "PARTIAL"
    PAID = "PAID"
    OVERDUE = "OVERDUE"


class ExpenseCategory(str, Enum):
    REPAIR = "Sửa chữa"
    SALARY = "Lương nhân viên"
    COMMON_UTILITY = "Điện nước chung"
    ASSET_PURCHASE = "Mua tài sản"
    OTHER = "Khác"


class TicketCategory(str, Enum):
    MAINTENANCE = "MAINTENANCE"
    BILLING = "BILLING"
    SECURITY = "SECURITY"
    CONTRACT = "CONTRACT"
    OTHER = "OTHER"


class TicketPriority(str, Enum):
    LOW = "LOW"
    MEDIUM = "MEDIUM"
    HIGH = "HIGH"
    URGENT = "URGENT"


class TicketStatus(str, Enum):
    OPEN = "OPEN"
    IN_PROGRESS = "IN_PROGRESS"
    RESOLVED = "RESOLVED"
    CLOSED = "CLOSED"


class NotificationType(str, Enum):
    INVOICE = "INVOICE"
    PAYMENT = "PAYMENT"
    TICKET = "TICKET"
    CONTRACT = "CONTRACT"
    SYSTEM = "SYSTEM"


__all__ = [
    "AssetCategory",
    "AssetCondition",
    "ContractStatus",
    "ExpenseCategory",
    "InvoiceStatus",
    "NotificationType",
    "RoomStatus",
    "TemporaryResidenceStatus",
    "TicketCategory",
    "TicketPriority",
    "TicketStatus",
    "UserRole",
]
