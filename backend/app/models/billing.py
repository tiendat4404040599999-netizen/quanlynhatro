from datetime import date, datetime
from decimal import Decimal
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    Enum as SAEnum,
    Float,
    ForeignKey,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin
from app.models.enums import ExpenseCategory, InvoiceStatus

if TYPE_CHECKING:
    from app.models.property import Property, Room
    from app.models.tenant import Contract, Tenant
    from app.models.user import User


class UtilityReading(TimestampMixin, Base):
    """Monthly electricity and water meter snapshot for a room."""

    __tablename__ = "utility_readings"
    __table_args__ = (
        UniqueConstraint("room_id", "month", name="uq_utility_readings_room_month"),
        CheckConstraint("elec_old >= 0 AND elec_new >= elec_old", name="ck_utility_elec_valid"),
        CheckConstraint("water_old >= 0 AND water_new >= water_old", name="ck_utility_water_valid"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    room_id: Mapped[int] = mapped_column(
        ForeignKey("rooms.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    month: Mapped[str] = mapped_column(String(7), nullable=False, index=True)
    elec_old: Mapped[float] = mapped_column(Float, nullable=False)
    elec_new: Mapped[float] = mapped_column(Float, nullable=False)
    water_old: Mapped[float] = mapped_column(Float, nullable=False)
    water_new: Mapped[float] = mapped_column(Float, nullable=False)
    meter_image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    recorded_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    recorded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    room: Mapped["Room"] = relationship(back_populates="utility_readings")
    recorder: Mapped["User | None"] = relationship(back_populates="recorded_utilities")


class Invoice(TimestampMixin, Base):
    """Monthly itemized invoice for a room contract, including VietQR payment metadata."""

    __tablename__ = "invoices"
    __table_args__ = (
        UniqueConstraint("contract_id", "month", name="uq_invoices_contract_month"),
        CheckConstraint("rent_amount >= 0", name="ck_invoices_rent_non_negative"),
        CheckConstraint("elec_amount >= 0", name="ck_invoices_elec_non_negative"),
        CheckConstraint("water_amount >= 0", name="ck_invoices_water_non_negative"),
        CheckConstraint("service_amount >= 0", name="ck_invoices_service_non_negative"),
        CheckConstraint("other_fees >= 0", name="ck_invoices_other_fees_non_negative"),
        CheckConstraint("discount >= 0", name="ck_invoices_discount_non_negative"),
        CheckConstraint("total_amount >= 0", name="ck_invoices_total_non_negative"),
        CheckConstraint("paid_amount >= 0", name="ck_invoices_paid_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    invoice_code: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
    contract_id: Mapped[int] = mapped_column(
        ForeignKey("contracts.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    room_id: Mapped[int] = mapped_column(
        ForeignKey("rooms.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    tenant_id: Mapped[int] = mapped_column(
        ForeignKey("tenants.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    month: Mapped[str] = mapped_column(String(7), nullable=False, index=True)
    rent_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"), nullable=False)
    elec_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"), nullable=False)
    water_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"), nullable=False)
    service_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"), nullable=False)
    other_fees: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"), nullable=False)
    discount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"), nullable=False)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"), nullable=False)
    paid_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0.00"), nullable=False)
    status: Mapped[InvoiceStatus] = mapped_column(
        SAEnum(InvoiceStatus, native_enum=False, length=20),
        default=InvoiceStatus.UNPAID,
        nullable=False,
        index=True,
    )
    due_date: Mapped[date] = mapped_column(Date, nullable=False)
    qr_url: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    payment_proof_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    contract: Mapped["Contract"] = relationship(back_populates="invoices")
    room: Mapped["Room"] = relationship(back_populates="invoices")
    tenant: Mapped["Tenant"] = relationship(back_populates="invoices")


class Expense(TimestampMixin, Base):
    """Operational expense ledger entry for a property or specific room."""

    __tablename__ = "expenses"
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_expenses_amount_positive"),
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
    category: Mapped[ExpenseCategory] = mapped_column(
        SAEnum(
            ExpenseCategory,
            native_enum=False,
            length=40,
            values_callable=lambda enum_cls: [item.value for item in enum_cls],
        ),
        nullable=False,
    )
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    expense_date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    created_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    property: Mapped["Property"] = relationship(back_populates="expenses")
    room: Mapped["Room | None"] = relationship(back_populates="expenses")
    creator: Mapped["User | None"] = relationship(back_populates="created_expenses")
