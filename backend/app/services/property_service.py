from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.exceptions import BadRequestException, ConflictException, NotFoundException
from app.models.enums import ContractStatus, RoomStatus
from app.models.property import Property, Room
from app.models.tenant import Contract
from app.models.user import User
from app.schemas.property import PropertyCreate, PropertyOut, PropertyUpdate
from app.services.access_control import get_accessible_property_ids, verify_property_access
from app.utils.audit import log_audit


def _build_room_stats_map(db: Session, property_ids: list[int]) -> dict[int, dict[str, int]]:
    stats_map: dict[int, dict[str, int]] = {
        pid: {
            "total_rooms": 0,
            "occupied_rooms": 0,
            "available_rooms": 0,
            "maintenance_rooms": 0,
            "reserved_rooms": 0,
        }
        for pid in property_ids
    }
    if not property_ids:
        return stats_map

    rows = db.execute(
        select(Room.property_id, Room.status, func.count(Room.id))
        .where(Room.property_id.in_(property_ids))
        .group_by(Room.property_id, Room.status)
    ).all()

    for pid, room_status, count in rows:
        bucket = stats_map[pid]
        cnt = int(count)
        bucket["total_rooms"] += cnt
        if room_status == RoomStatus.OCCUPIED:
            bucket["occupied_rooms"] += cnt
        elif room_status == RoomStatus.AVAILABLE:
            bucket["available_rooms"] += cnt
        elif room_status == RoomStatus.MAINTENANCE:
            bucket["maintenance_rooms"] += cnt
        elif room_status == RoomStatus.RESERVED:
            bucket["reserved_rooms"] += cnt
    return stats_map


def _to_property_out(prop: Property, stats: dict[str, int]) -> PropertyOut:
    return PropertyOut(
        id=prop.id,
        owner_id=prop.owner_id,
        name=prop.name,
        address=prop.address,
        total_floors=prop.total_floors,
        bank_name=prop.bank_name,
        bank_account_no=prop.bank_account_no,
        bank_account_name=prop.bank_account_name,
        bank_bin=prop.bank_bin,
        default_electricity_price=prop.default_electricity_price,
        default_water_price=prop.default_water_price,
        description=prop.description,
        total_rooms=stats.get("total_rooms", 0),
        occupied_rooms=stats.get("occupied_rooms", 0),
        available_rooms=stats.get("available_rooms", 0),
        maintenance_rooms=stats.get("maintenance_rooms", 0),
        reserved_rooms=stats.get("reserved_rooms", 0),
        created_at=prop.created_at,
        updated_at=prop.updated_at,
    )


def list_properties(
    db: Session,
    current_user: User,
    *,
    search: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[PropertyOut], int]:
    accessible_ids = get_accessible_property_ids(db, current_user)
    if accessible_ids is not None and not accessible_ids:
        return [], 0

    stmt = select(Property)
    if accessible_ids is not None:
        stmt = stmt.where(Property.id.in_(accessible_ids))

    if search and search.strip():
        keyword = f"%{search.strip()}%"
        stmt = stmt.where(or_(Property.name.ilike(keyword), Property.address.ilike(keyword)))

    total = int(db.scalar(select(func.count()).select_from(stmt.subquery())) or 0)
    properties = list(
        db.scalars(
            stmt.order_by(Property.id.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )

    stats_map = _build_room_stats_map(db, [p.id for p in properties])
    items = [_to_property_out(p, stats_map.get(p.id, {})) for p in properties]
    return items, total


def get_property_detail(db: Session, current_user: User, property_id: int) -> PropertyOut:
    prop = verify_property_access(db, current_user, property_id)
    stats_map = _build_room_stats_map(db, [prop.id])
    return _to_property_out(prop, stats_map.get(prop.id, {}))


def create_property(
    db: Session,
    current_user: User,
    payload: PropertyCreate,
    ip_address: str | None = None,
) -> PropertyOut:
    prop = Property(owner_id=current_user.id, **payload.model_dump())
    db.add(prop)
    db.flush()

    log_audit(
        db,
        user=current_user,
        action="CREATE_PROPERTY",
        entity_type="properties",
        entity_id=prop.id,
        details={"name": prop.name, "address": prop.address, "total_floors": prop.total_floors},
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(prop)
    return _to_property_out(prop, {})


def update_property(
    db: Session,
    current_user: User,
    property_id: int,
    payload: PropertyUpdate,
    ip_address: str | None = None,
) -> PropertyOut:
    prop = verify_property_access(db, current_user, property_id, required_permission="manage_rooms")
    update_data = payload.model_dump(exclude_unset=True)

    if "total_floors" in update_data and update_data["total_floors"] is not None:
        max_room_floor = db.scalar(
            select(func.max(Room.floor)).where(Room.property_id == prop.id)
        )
        if max_room_floor is not None and update_data["total_floors"] < max_room_floor:
            raise BadRequestException(
                f"Không thể giảm số tầng xuống {update_data['total_floors']} vì đang có phòng ở tầng {max_room_floor}"
            )

    changes: dict[str, object] = {}
    for field, new_val in update_data.items():
        old_val = getattr(prop, field)
        if old_val != new_val:
            setattr(prop, field, new_val)
            changes[field] = {"old": str(old_val), "new": str(new_val)}

    if changes:
        log_audit(
            db,
            user=current_user,
            action="UPDATE_PROPERTY",
            entity_type="properties",
            entity_id=prop.id,
            details=changes,
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(prop)

    stats_map = _build_room_stats_map(db, [prop.id])
    return _to_property_out(prop, stats_map.get(prop.id, {}))


def delete_property(
    db: Session,
    current_user: User,
    property_id: int,
    ip_address: str | None = None,
) -> None:
    prop = db.get(Property, property_id)
    if prop is None:
        raise NotFoundException("Không tìm thấy khu trọ yêu cầu")

    active_contract_count = int(
        db.scalar(
            select(func.count(Contract.id))
            .join(Room, Room.id == Contract.room_id)
            .where(
                Room.property_id == prop.id,
                Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
            )
        )
        or 0
    )
    if active_contract_count > 0:
        raise ConflictException(
            "Không thể xóa khu trọ đang có hợp đồng thuê còn hiệu lực. Vui lòng thanh lý hợp đồng trước."
        )

    existing_contracts = int(
        db.scalar(
            select(func.count(Contract.id))
            .join(Room, Room.id == Contract.room_id)
            .where(Room.property_id == prop.id)
        )
        or 0
    )
    if existing_contracts > 0:
        raise ConflictException(
            "Không thể xóa khu trọ đã phát sinh dữ liệu hợp đồng/hóa đơn lịch sử"
        )

    prop_name = prop.name
    db.delete(prop)
    log_audit(
        db,
        user=current_user,
        action="DELETE_PROPERTY",
        entity_type="properties",
        entity_id=property_id,
        details={"name": prop_name},
        ip_address=ip_address,
    )
    db.commit()
