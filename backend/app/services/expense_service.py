import calendar
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import BadRequestException, NotFoundException
from app.models.billing import Expense
from app.models.enums import ExpenseCategory
from app.models.property import Room
from app.models.user import User
from app.schemas.report import ExpenseCreateRequest, ExpenseOut, ExpenseUpdateRequest
from app.services.access_control import get_accessible_property_ids, verify_property_access
from app.utils.audit import log_audit


def _to_expense_out(expense: Expense) -> ExpenseOut:
    return ExpenseOut(
        id=expense.id,
        property_id=expense.property_id,
        property_name=expense.property.name if expense.property else None,
        room_id=expense.room_id,
        room_number=expense.room.room_number if expense.room else None,
        category=expense.category,
        amount=expense.amount,
        expense_date=expense.expense_date,
        description=expense.description,
        created_by=expense.created_by,
        creator_name=expense.creator.full_name if expense.creator else None,
        created_at=expense.created_at,
        updated_at=expense.updated_at,
    )


def _load_expense_or_404(db: Session, expense_id: int) -> Expense:
    exp = db.scalar(
        select(Expense)
        .options(
            joinedload(Expense.property),
            joinedload(Expense.room),
            joinedload(Expense.creator),
        )
        .where(Expense.id == expense_id)
    )
    if exp is None:
        raise NotFoundException("Không tìm thấy khoản chi phí yêu cầu")
    return exp


def _validate_room_in_property(db: Session, property_id: int, room_id: int | None) -> None:
    if room_id is None:
        return
    room = db.get(Room, room_id)
    if room is None:
        raise NotFoundException(f"Không tìm thấy phòng ID {room_id}")
    if room.property_id != property_id:
        raise BadRequestException("Phòng được chọn không thuộc cùng khu trọ của khoản chi")


def list_expenses(
    db: Session,
    current_user: User,
    *,
    property_id: int | None = None,
    month: str | None = None,
    category: ExpenseCategory | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[ExpenseOut], int]:
    if property_id is not None:
        verify_property_access(db, current_user, property_id)
        accessible_ids: list[int] | None = [property_id]
    else:
        accessible_ids = get_accessible_property_ids(db, current_user)
        if accessible_ids is not None and not accessible_ids:
            return [], 0

    stmt = select(Expense).options(
        joinedload(Expense.property),
        joinedload(Expense.room),
        joinedload(Expense.creator),
    )
    count_stmt = select(Expense.id)

    if accessible_ids is not None:
        stmt = stmt.where(Expense.property_id.in_(accessible_ids))
        count_stmt = count_stmt.where(Expense.property_id.in_(accessible_ids))

    if month is not None:
        yr, mo = map(int, month.split("-"))
        last_day = calendar.monthrange(yr, mo)[1]
        start_dt = date(yr, mo, 1)
        end_dt = date(yr, mo, last_day)
        stmt = stmt.where(Expense.expense_date >= start_dt, Expense.expense_date <= end_dt)
        count_stmt = count_stmt.where(
            Expense.expense_date >= start_dt, Expense.expense_date <= end_dt
        )

    if category is not None:
        stmt = stmt.where(Expense.category == category)
        count_stmt = count_stmt.where(Expense.category == category)

    total = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    items = list(
        db.scalars(
            stmt.order_by(Expense.expense_date.desc(), Expense.id.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return [_to_expense_out(e) for e in items], total


def get_expense_detail(db: Session, current_user: User, expense_id: int) -> ExpenseOut:
    exp = _load_expense_or_404(db, expense_id)
    verify_property_access(db, current_user, exp.property_id)
    return _to_expense_out(exp)


def create_expense(
    db: Session,
    current_user: User,
    payload: ExpenseCreateRequest,
    ip_address: str | None = None,
) -> ExpenseOut:
    verify_property_access(db, current_user, payload.property_id)
    _validate_room_in_property(db, payload.property_id, payload.room_id)

    exp = Expense(
        property_id=payload.property_id,
        room_id=payload.room_id,
        category=payload.category,
        amount=payload.amount,
        expense_date=payload.expense_date,
        description=payload.description.strip(),
        created_by=current_user.id,
    )
    db.add(exp)
    db.flush()

    log_audit(
        db,
        user=current_user,
        action="CREATE_EXPENSE",
        entity_type="expenses",
        entity_id=exp.id,
        details={
            "property_id": exp.property_id,
            "room_id": exp.room_id,
            "category": exp.category.value,
            "amount": str(exp.amount),
            "expense_date": str(exp.expense_date),
        },
        ip_address=ip_address,
    )
    db.commit()
    return _to_expense_out(_load_expense_or_404(db, exp.id))


def update_expense(
    db: Session,
    current_user: User,
    expense_id: int,
    payload: ExpenseUpdateRequest,
    ip_address: str | None = None,
) -> ExpenseOut:
    exp = _load_expense_or_404(db, expense_id)
    verify_property_access(db, current_user, exp.property_id)

    update_data = payload.model_dump(exclude_unset=True)
    clear_room = bool(update_data.pop("clear_room", False))
    if clear_room:
        update_data["room_id"] = None
    elif "room_id" in update_data:
        _validate_room_in_property(db, exp.property_id, update_data["room_id"])

    changes: dict[str, object] = {}
    for field, new_val in update_data.items():
        if field == "description" and new_val is not None:
            new_val = new_val.strip()
        old_val = getattr(exp, field)
        if old_val != new_val:
            setattr(exp, field, new_val)
            changes[field] = {
                "old": old_val.value if hasattr(old_val, "value") else str(old_val),
                "new": new_val.value if hasattr(new_val, "value") else str(new_val),
            }

    if changes:
        log_audit(
            db,
            user=current_user,
            action="UPDATE_EXPENSE",
            entity_type="expenses",
            entity_id=exp.id,
            details=changes,
            ip_address=ip_address,
        )
        db.commit()

    return _to_expense_out(_load_expense_or_404(db, exp.id))


def delete_expense(
    db: Session,
    current_user: User,
    expense_id: int,
    ip_address: str | None = None,
) -> None:
    exp = _load_expense_or_404(db, expense_id)
    verify_property_access(db, current_user, exp.property_id)

    details = {
        "property_id": exp.property_id,
        "category": exp.category.value,
        "amount": str(exp.amount),
        "expense_date": str(exp.expense_date),
    }
    db.delete(exp)
    log_audit(
        db,
        user=current_user,
        action="DELETE_EXPENSE",
        entity_type="expenses",
        entity_id=expense_id,
        details=details,
        ip_address=ip_address,
    )
    db.commit()
