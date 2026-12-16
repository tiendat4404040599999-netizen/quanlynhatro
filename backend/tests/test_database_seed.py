from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import sessionmaker

from app.core.security import verify_password
from app.models import (
    Base,
    Contract,
    ContractStatus,
    Invoice,
    InvoiceStatus,
    Room,
    RoomStatus,
    SupportTicket,
    TicketStatus,
    User,
)
from app.utils.seed import seed_all


def _create_isolated_session():
    engine = create_engine("sqlite:///:memory:", connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _enable_fk(dbapi_connection, _record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    return sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)


def test_seed_is_idempotent_and_covers_all_required_entities() -> None:
    session_factory = _create_isolated_session()

    with session_factory() as db:
        first_counts = seed_all(db)
        second_counts = seed_all(db)

        assert first_counts == second_counts
        assert first_counts["users"] == 8
        assert first_counts["properties"] == 2
        assert first_counts["staff_assignments"] == 2
        assert first_counts["rooms"] == 12
        assert first_counts["tenants"] == 5
        assert first_counts["contracts"] == 5
        assert first_counts["utility_readings"] == 15
        assert first_counts["invoices"] == 15
        assert first_counts["expenses"] == 7
        assert first_counts["support_tickets"] == 5
        assert first_counts["notifications"] == 4
        assert first_counts["audit_logs"] == 3
        assert first_counts["assets"] == 52

        landlord = db.scalar(select(User).where(User.email == "chutro@smartrent.vn"))
        assert landlord is not None
        assert verify_password("123456", landlord.password_hash) is True

        room_statuses = set(db.scalars(select(Room.status)).all())
        assert room_statuses == {
            RoomStatus.AVAILABLE,
            RoomStatus.OCCUPIED,
            RoomStatus.MAINTENANCE,
            RoomStatus.RESERVED,
        }

        contract_statuses = set(db.scalars(select(Contract.status)).all())
        assert {ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON}.issubset(contract_statuses)

        invoice_statuses = set(db.scalars(select(Invoice.status)).all())
        assert {
            InvoiceStatus.PAID,
            InvoiceStatus.PENDING_CONFIRM,
            InvoiceStatus.OVERDUE,
            InvoiceStatus.PARTIAL,
            InvoiceStatus.UNPAID,
        }.issubset(invoice_statuses)

        ticket_statuses = set(db.scalars(select(SupportTicket.status)).all())
        assert ticket_statuses == {
            TicketStatus.OPEN,
            TicketStatus.IN_PROGRESS,
            TicketStatus.RESOLVED,
            TicketStatus.CLOSED,
        }
