from datetime import date
from decimal import Decimal
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    JSON,
    CheckConstraint,
    Date,
    Enum as SAEnum,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin
from app.models.enums import ContractStatus, TemporaryResidenceStatus

if TYPE_CHECKING:
    from app.models.billing import Invoice
    from app.models.property import Room
    from app.models.ticket import SupportTicket
    from app.models.user import User


class Tenant(TimestampMixin, Base):
    """Extended tenant profile linked 1-to-1 with a TENANT user account."""

    __tablename__ = "tenants"

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    id_card_number: Mapped[str] = mapped_column(String(20), unique=True, index=True, nullable=False)
    id_card_front_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    id_card_back_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    hometown: Mapped[str | None] = mapped_column(String(200), nullable=True)
    occupation: Mapped[str | None] = mapped_column(String(150), nullable=True)
    emergency_contact: Mapped[str | None] = mapped_column(String(200), nullable=True)
    vehicle_plate: Mapped[str | None] = mapped_column(String(30), nullable=True)
    temporary_residence_status: Mapped[TemporaryResidenceStatus] = mapped_column(
        SAEnum(TemporaryResidenceStatus, native_enum=False, length=20),
        default=TemporaryResidenceStatus.PENDING,
        nullable=False,
    )

    user: Mapped["User"] = relationship(back_populates="tenant_profile")
    contracts: Mapped[list["Contract"]] = relationship(back_populates="tenant")
    invoices: Mapped[list["Invoice"]] = relationship(back_populates="tenant")
    support_tickets: Mapped[list["SupportTicket"]] = relationship(back_populates="tenant")


class Contract(TimestampMixin, Base):
    """Lease contract binding a primary tenant to a room with agreed rates and asset handover."""

    __tablename__ = "contracts"
    __table_args__ = (
        CheckConstraint("end_date >= start_date", name="ck_contracts_date_range"),
        CheckConstraint("monthly_rent >= 0", name="ck_contracts_monthly_rent_non_negative"),
        CheckConstraint("deposit_amount >= 0", name="ck_contracts_deposit_non_negative"),
        CheckConstraint("payment_day >= 1 AND payment_day <= 28", name="ck_contracts_payment_day_valid"),
        CheckConstraint("electricity_price >= 0", name="ck_contracts_elec_price_non_negative"),
        CheckConstraint("water_price >= 0", name="ck_contracts_water_price_non_negative"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    contract_code: Mapped[str] = mapped_column(String(50), unique=True, index=True, nullable=False)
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
    co_tenants_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, default=list, nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    monthly_rent: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    deposit_amount: Mapped[Decimal] = mapped_column(
        Numeric(12, 2),
        default=Decimal("0.00"),
        nullable=False,
    )
    payment_day: Mapped[int] = mapped_column(Integer, default=5, nullable=False)
    electricity_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    water_price: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    service_fees_json: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict, nullable=False)
    handover_assets_json: Mapped[list[dict[str, Any]]] = mapped_column(
        JSON,
        default=list,
        nullable=False,
    )
    status: Mapped[ContractStatus] = mapped_column(
        SAEnum(ContractStatus, native_enum=False, length=20),
        default=ContractStatus.ACTIVE,
        nullable=False,
        index=True,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    room: Mapped["Room"] = relationship(back_populates="contracts")
    tenant: Mapped["Tenant"] = relationship(back_populates="contracts")
    invoices: Mapped[list["Invoice"]] = relationship(back_populates="contract")
