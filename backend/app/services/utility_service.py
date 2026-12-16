from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import BadRequestException, NotFoundException
from app.models.billing import UtilityReading
from app.models.property import Room
from app.models.user import User
from app.schemas.billing import (
    UtilityPreviousSuggestionOut,
    UtilityReadingBulkRequest,
    UtilityReadingCreateRequest,
    UtilityReadingOut,
)
from app.services.access_control import get_accessible_property_ids, verify_property_access
from app.utils.audit import log_audit


def _get_latest_prior_reading(
    db: Session, room_id: int, before_month: str
) -> UtilityReading | None:
    return db.scalar(
        select(UtilityReading)
        .where(UtilityReading.room_id == room_id, UtilityReading.month < before_month)
        .order_by(UtilityReading.month.desc(), UtilityReading.id.desc())
        .limit(1)
    )


def _to_utility_out(reading: UtilityReading) -> UtilityReadingOut:
    room = reading.room
    return UtilityReadingOut(
        id=reading.id,
        property_id=room.property_id if room else 0,
        room_id=reading.room_id,
        room_number=room.room_number if room else None,
        month=reading.month,
        elec_old=reading.elec_old,
        elec_new=reading.elec_new,
        elec_used=round(reading.elec_new - reading.elec_old, 2),
        water_old=reading.water_old,
        water_new=reading.water_new,
        water_used=round(reading.water_new - reading.water_old, 2),
        meter_image_url=reading.meter_image_url,
        recorded_by=reading.recorded_by,
        recorded_at=reading.recorded_at,
        created_at=reading.created_at,
        updated_at=reading.updated_at,
    )


def get_previous_suggestions(
    db: Session,
    current_user: User,
    *,
    property_id: int,
    month: str,
) -> list[UtilityPreviousSuggestionOut]:
    verify_property_access(db, current_user, property_id)
    rooms = list(
        db.scalars(
            select(Room)
            .where(Room.property_id == property_id)
            .order_by(Room.floor.asc(), Room.room_number.asc())
        ).all()
    )
    if not rooms:
        return []

    room_ids = [r.id for r in rooms]
    prior_readings = list(
        db.scalars(
            select(UtilityReading)
            .where(UtilityReading.room_id.in_(room_ids), UtilityReading.month < month)
            .order_by(UtilityReading.room_id.asc(), UtilityReading.month.desc())
        ).all()
    )
    latest_by_room: dict[int, UtilityReading] = {}
    for reading in prior_readings:
        if reading.room_id not in latest_by_room:
            latest_by_room[reading.room_id] = reading

    suggestions: list[UtilityPreviousSuggestionOut] = []
    for room in rooms:
        prev = latest_by_room.get(room.id)
        suggestions.append(
            UtilityPreviousSuggestionOut(
                room_id=room.id,
                room_number=room.room_number,
                suggested_elec_old=prev.elec_new if prev else 0.0,
                suggested_water_old=prev.water_new if prev else 0.0,
                previous_month=prev.month if prev else None,
            )
        )
    return suggestions


def list_utility_readings(
    db: Session,
    current_user: User,
    *,
    property_id: int | None = None,
    room_id: int | None = None,
    month: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[UtilityReadingOut], int]:
    if property_id is not None:
        verify_property_access(db, current_user, property_id)
        accessible_ids: list[int] | None = [property_id]
    elif room_id is not None:
        room = db.get(Room, room_id)
        if room is None:
            raise NotFoundException("Không tìm thấy phòng trọ yêu cầu")
        verify_property_access(db, current_user, room.property_id)
        accessible_ids = [room.property_id]
    else:
        accessible_ids = get_accessible_property_ids(db, current_user)
        if accessible_ids is not None and not accessible_ids:
            return [], 0

    stmt = (
        select(UtilityReading)
        .join(Room, Room.id == UtilityReading.room_id)
        .options(joinedload(UtilityReading.room))
    )
    count_stmt = select(UtilityReading.id).join(Room, Room.id == UtilityReading.room_id)

    if accessible_ids is not None:
        stmt = stmt.where(Room.property_id.in_(accessible_ids))
        count_stmt = count_stmt.where(Room.property_id.in_(accessible_ids))

    if room_id is not None:
        stmt = stmt.where(UtilityReading.room_id == room_id)
        count_stmt = count_stmt.where(UtilityReading.room_id == room_id)

    if month is not None:
        stmt = stmt.where(UtilityReading.month == month)
        count_stmt = count_stmt.where(UtilityReading.month == month)

    total = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    items = list(
        db.scalars(
            stmt.order_by(UtilityReading.month.desc(), Room.room_number.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return [_to_utility_out(r) for r in items], total


def _upsert_reading(
    db: Session,
    *,
    room: Room,
    month: str,
    elec_old: float | None,
    elec_new: float,
    water_old: float | None,
    water_new: float,
    meter_image_url: str | None,
    recorded_by_id: int,
) -> tuple[UtilityReading, bool]:
    prior = _get_latest_prior_reading(db, room.id, month)
    resolved_elec_old = elec_old if elec_old is not None else (prior.elec_new if prior else 0.0)
    resolved_water_old = water_old if water_old is not None else (prior.water_new if prior else 0.0)

    if elec_new < resolved_elec_old:
        raise BadRequestException(
            f"Phòng {room.room_number}: Chỉ số điện mới ({elec_new}) phải lớn hơn hoặc bằng chỉ số cũ ({resolved_elec_old})"
        )
    if water_new < resolved_water_old:
        raise BadRequestException(
            f"Phòng {room.room_number}: Chỉ số nước mới ({water_new}) phải lớn hơn hoặc bằng chỉ số cũ ({resolved_water_old})"
        )

    now = datetime.now(timezone.utc)
    existing = db.scalar(
        select(UtilityReading).where(
            UtilityReading.room_id == room.id,
            UtilityReading.month == month,
        )
    )
    if existing is not None:
        existing.elec_old = resolved_elec_old
        existing.elec_new = elec_new
        existing.water_old = resolved_water_old
        existing.water_new = water_new
        if meter_image_url is not None:
            existing.meter_image_url = meter_image_url
        existing.recorded_by = recorded_by_id
        existing.recorded_at = now
        existing.room = room
        return existing, False

    reading = UtilityReading(
        room_id=room.id,
        month=month,
        elec_old=resolved_elec_old,
        elec_new=elec_new,
        water_old=resolved_water_old,
        water_new=water_new,
        meter_image_url=meter_image_url,
        recorded_by=recorded_by_id,
        recorded_at=now,
    )
    db.add(reading)
    reading.room = room
    return reading, True


def record_utility_reading(
    db: Session,
    current_user: User,
    payload: UtilityReadingCreateRequest,
    ip_address: str | None = None,
) -> UtilityReadingOut:
    room = db.get(Room, payload.room_id)
    if room is None:
        raise NotFoundException("Không tìm thấy phòng trọ yêu cầu")

    verify_property_access(
        db, current_user, room.property_id, required_permission="record_utilities"
    )

    reading, created = _upsert_reading(
        db,
        room=room,
        month=payload.month,
        elec_old=payload.elec_old,
        elec_new=payload.elec_new,
        water_old=payload.water_old,
        water_new=payload.water_new,
        meter_image_url=payload.meter_image_url,
        recorded_by_id=current_user.id,
    )
    db.flush()

    log_audit(
        db,
        user=current_user,
        action="CREATE_UTILITY_READING" if created else "UPDATE_UTILITY_READING",
        entity_type="utility_readings",
        entity_id=reading.id,
        details={
            "property_id": room.property_id,
            "room_id": room.id,
            "room_number": room.room_number,
            "month": payload.month,
            "elec": f"{reading.elec_old}->{reading.elec_new}",
            "water": f"{reading.water_old}->{reading.water_new}",
        },
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(reading)
    reading.room = room
    return _to_utility_out(reading)


def bulk_record_utility_readings(
    db: Session,
    current_user: User,
    payload: UtilityReadingBulkRequest,
    ip_address: str | None = None,
) -> list[UtilityReadingOut]:
    verify_property_access(
        db, current_user, payload.property_id, required_permission="record_utilities"
    )

    room_ids = [item.room_id for item in payload.readings]
    if len(set(room_ids)) != len(room_ids):
        raise BadRequestException("Danh sách chốt chỉ số bị trùng lặp phòng")

    rooms = list(db.scalars(select(Room).where(Room.id.in_(room_ids))).all())
    room_map = {r.id: r for r in rooms}
    missing = sorted(set(room_ids) - set(room_map.keys()))
    if missing:
        raise NotFoundException(f"Không tìm thấy phòng với ID: {', '.join(map(str, missing))}")

    for room in rooms:
        if room.property_id != payload.property_id:
            raise BadRequestException(
                f"Phòng {room.room_number} (ID {room.id}) không thuộc khu trọ đã chọn"
            )

    saved_readings: list[UtilityReading] = []
    for item in payload.readings:
        room = room_map[item.room_id]
        reading, _ = _upsert_reading(
            db,
            room=room,
            month=payload.month,
            elec_old=item.elec_old,
            elec_new=item.elec_new,
            water_old=item.water_old,
            water_new=item.water_new,
            meter_image_url=item.meter_image_url,
            recorded_by_id=current_user.id,
        )
        saved_readings.append(reading)

    db.flush()
    log_audit(
        db,
        user=current_user,
        action="BULK_RECORD_UTILITIES",
        entity_type="utility_readings",
        entity_id=f"property:{payload.property_id}:{payload.month}",
        details={
            "property_id": payload.property_id,
            "month": payload.month,
            "room_count": len(saved_readings),
        },
        ip_address=ip_address,
    )
    db.commit()

    for r in saved_readings:
        room_obj = room_map[r.room_id]
        db.refresh(r)
        r.room = room_obj

    return [_to_utility_out(r) for r in saved_readings]
