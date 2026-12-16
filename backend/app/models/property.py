from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    JSON,
    CheckConstraint,
    Date,
    Enum as SAEnum,
    Float,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin
from app.models.enums import AssetCategory, AssetCondition, RoomStatus

if TYPE_CHECKING:
    from app.models.billing import Expense, Invoice, UtilityReading
    from app.models.tenant import Contract
    from app.models.ticket import SupportTicket
    from app.models.user import User


class Property(TimestampMixin, Base):
    """Boarding house building / branch managed by a landlord."""

    __tablename__ = "properties"
    __table_args__ = (
        CheckConstraint("total_floors >= 1", name="ck_properties_total_floors_positive"),
        CheckConstraint("default_electricity_price >= 0", name="ck_properties_elec_price_non_negative"),
        CheckConstraint("default_water_price >= 0", name="ck_properties_water_price_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    owner_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    address: Mapped[str] = mapped_column(String(300), nullable=False)
    total_floors: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    bank_name: Mapped[str | None] = mapped_column(String(100), nullable=True)
    bank_account_no: Mapped[str | None] = mapped_column(String(50), nullable=True)
    bank_account_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    bank_bin: Mapped[str | None] = mapped_column(String(20), nullable=True)
    default_electricity_price: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=Decimal("3500.00"),
        nullable=False,
    )
    default_water_price: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=Decimal("25000.00"),
        nullable=False,
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    owner: Mapped["User"] = relationship(back_populates="owned_properties")
    staff_assignments: Mapped[list["StaffAssignment"]] = relationship(
        back_populates="property",
        cascade="all, delete-orphan",
    )
    rooms: Mapped[list["Room"]] = relationship(
        back_populates="property",
        cascade="all, delete-orphan",
    )
    assets: Mapped[list["Asset"]] = relationship(
        back_populates="property",
        cascade="all, delete-orphan",
    )
    expenses: Mapped[list["Expense"]] = relationship(
        back_populates="property",
        cascade="all, delete-orphan",
    )
    support_tickets: Mapped[list["SupportTicket"]] = relationship(
        back_populates="property",
        cascade="all, delete-orphan",
    )


class StaffAssignment(TimestampMixin, Base):
    """Scoped assignment linking a STAFF user to a specific property with granular permissions."""

    __tablename__ = "staff_assignments"
    __table_args__ = (
        UniqueConstraint("staff_id", "property_id", name="uq_staff_assignments_staff_property"),
        CheckConstraint("salary >= 0", name="ck_staff_assignments_salary_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    staff_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    property_id: Mapped[int] = mapped_column(
        ForeignKey("properties.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    position: Mapped[str] = mapped_column(String(100), nullable=False)
    salary: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"), nullable=False)
    permissions_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)

    staff: Mapped["User"] = relationship(back_populates="staff_assignments")
    property: Mapped["Property"] = relationship(back_populates="staff_assignments")


class Room(TimestampMixin, Base):
    """Rentable room belonging to a property."""

    __tablename__ = "rooms"
    __table_args__ = (
        UniqueConstraint("property_id", "room_number", name="uq_rooms_property_room_number"),
        CheckConstraint("floor >= 1", name="ck_rooms_floor_positive"),
        CheckConstraint("area_sqm > 0", name="ck_rooms_area_positive"),
        CheckConstraint("base_rent >= 0", name="ck_rooms_base_rent_non_negative"),
        CheckConstraint("max_occupants >= 1", name="ck_rooms_max_occupants_positive"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    property_id: Mapped[int] = mapped_column(
        ForeignKey("properties.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    room_number: Mapped[str] = mapped_column(String(50), nullable=False)
    floor: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    area_sqm: Mapped[float] = mapped_column(Float, nullable=False)
    base_rent: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    max_occupants: Mapped[int] = mapped_column(Integer, default=2, nullable=False)
    status: Mapped[RoomStatus] = mapped_column(
        SAEnum(RoomStatus, native_enum=False, length=20),
        default=RoomStatus.AVAILABLE,
        nullable=False,
        index=True,
    )
    description: Mapped[str | None] = mapped_column(Text, nullable=True)

    property: Mapped["Property"] = relationship(back_populates="rooms")
    assets: Mapped[list["Asset"]] = relationship(back_populates="room")
    contracts: Mapped[list["Contract"]] = relationship(back_populates="room")
    utility_readings: Mapped[list["UtilityReading"]] = relationship(
        back_populates="room",
        cascade="all, delete-orphan",
    )
    invoices: Mapped[list["Invoice"]] = relationship(back_populates="room")
    expenses: Mapped[list["Expense"]] = relationship(back_populates="room")
    support_tickets: Mapped[list["SupportTicket"]] = relationship(back_populates="room")


class Asset(TimestampMixin, Base):
    """Physical equipment or facility asset assigned to a room or shared across a property."""

    __tablename__ = "assets"
    __table_args__ = (
        CheckConstraint("purchase_price >= 0", name="ck_assets_purchase_price_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    property_id: Mapped[int] = mapped_column(
        ForeignKey("properties.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    room_id: Mapped[int | None] = mapped_column(
        ForeignKey("rooms.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    code: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[AssetCategory] = mapped_column(
        SAEnum(
            AssetCategory,
            native_enum=False,
            length=30,
            values_callable=lambda enum_cls: [item.value for item in enum_cls],
        ),
        nullable=False,
    )
    purchase_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    purchase_price: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=Decimal("0.00"),
        nullable=False,
    )
    warranty_until: Mapped[date | None] = mapped_column(Date, nullable=True)
    condition: Mapped[AssetCondition] = mapped_column(
        SAEnum(AssetCondition, native_enum=False, length=20),
        default=AssetCondition.GOOD,
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    property: Mapped["Property"] = relationship(back_populates="assets")
    room: Mapped["Room | None"] = relationship(back_populates="assets")
