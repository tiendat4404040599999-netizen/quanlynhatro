from typing import TYPE_CHECKING

from sqlalchemy import JSON, CheckConstraint, Enum as SAEnum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin
from app.models.enums import TicketCategory, TicketPriority, TicketStatus

if TYPE_CHECKING:
    from app.models.property import Property, Room
    from app.models.tenant import Tenant
    from app.models.user import User


class SupportTicket(TimestampMixin, Base):
    """Maintenance request or support inquiry submitted by a tenant."""

    __tablename__ = "support_tickets"
    __table_args__ = (
        CheckConstraint(
            "tenant_rating IS NULL OR (tenant_rating >= 1 AND tenant_rating <= 5)",
            name="ck_support_tickets_rating_range",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    ticket_code: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    property_id: Mapped[int] = mapped_column(
        ForeignKey("properties.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    room_id: Mapped[int] = mapped_column(
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    tenant_id: Mapped[int] = mapped_column(
        ForeignKey("tenants.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    category: Mapped[TicketCategory] = mapped_column(
        SAEnum(TicketCategory, native_enum=False, length=20),
        nullable=False,
    )
    priority: Mapped[TicketPriority] = mapped_column(
        SAEnum(TicketPriority, native_enum=False, length=20),
        default=TicketPriority.MEDIUM,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    images_json: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    status: Mapped[TicketStatus] = mapped_column(
        SAEnum(TicketStatus, native_enum=False, length=20),
        default=TicketStatus.OPEN,
        nullable=False,
        index=True,
    )
    assigned_to: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    resolution_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    tenant_rating: Mapped[int | None] = mapped_column(Integer, nullable=True)
    tenant_feedback: Mapped[str | None] = mapped_column(Text, nullable=True)

    property: Mapped["Property"] = relationship(back_populates="support_tickets")
    room: Mapped["Room"] = relationship(back_populates="support_tickets")
    tenant: Mapped["Tenant"] = relationship(back_populates="support_tickets")
    assignee: Mapped["User | None"] = relationship(back_populates="assigned_tickets")
