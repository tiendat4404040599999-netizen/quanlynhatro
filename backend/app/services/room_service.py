from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import BadRequestException, ConflictException, NotFoundException
from app.models.billing import Invoice
from app.models.enums import ContractStatus, RoomStatus
from app.models.property import Room
from app.models.tenant import Contract, Tenant
from app.models.user import User
from app.schemas.room import (
    CurrentRoomContractSummary,
    CurrentRoomTenantSummary,
    RoomBulkCreateRequest,
    RoomBulkCreateResult,
    RoomCreate,
    RoomOut,
    RoomUpdate,
)
from app.services.access_control import get_accessible_property_ids, verify_property_access
from app.utils.audit import log_audit


def _load_active_contracts_by_room(db: Session, room_ids: list[int]) -> dict[int, Contract]:
    if not room_ids:
        return {}
    contracts = list(
        db.scalars(
            select(Contract)
            .options(joinedload(Contract.tenant).joinedload(Tenant.user))
            .where(
                Contract.room_id.in_(room_ids),
                Contract.status.in_([ContractStatus.ACTIVE, ContractStatus.EXPIRING_SOON]),
            )
            .order_by(Contract.start_date.desc(), Contract.id.desc())
        ).all()
    )
    mapping: dict[int, Contract] = {}
    for contract in contracts:
        if contract.room_id not in mapping:
            mapping[contract.room_id] = contract
    return mapping


def _to_room_out(room: Room, active_contract: Contract | None = None) -> RoomOut:
    contract_summary: CurrentRoomContractSummary | None = None
    tenant_summary: CurrentRoomTenantSummary | None = None

    if active_contract is not None:
        contract_summary = CurrentRoomContractSummary(
            id=active_contract.id,
            contract_code=active_contract.contract_code,
            start_date=active_contract.start_date,
            end_date=active_contract.end_date,
            monthly_rent=active_contract.monthly_rent,
            deposit_amount=active_contract.deposit_amount,
            status=active_contract.status,
        )
        tenant = active_contract.tenant
        if tenant is not None and tenant.user is not None:
            tenant_summary = CurrentRoomTenantSummary(
                id=tenant.id,
                user_id=tenant.user_id,
                full_name=tenant.user.full_name,
                email=tenant.user.email,
                phone=tenant.user.phone,
                id_card_number=tenant.id_card_number,
                temporary_residence_status=tenant.temporary_residence_status,
            )

    return RoomOut(
        id=room.id,
        property_id=room.property_id,
        property_name=room.property.name if room.property is not None else None,
        room_number=room.room_number,
        floor=room.floor,
        area_sqm=room.area_sqm,
        base_rent=room.base_rent,
        max_occupants=room.max_occupants,
        status=room.status,
        description=room.description,
        current_contract=contract_summary,
        current_tenant=tenant_summary,
        created_at=room.created_at,
        updated_at=room.updated_at,
    )


def list_rooms(
    db: Session,
    current_user: User,
    *,
    property_id: int | None = None,
    floor: int | None = None,
    status: RoomStatus | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[RoomOut], int]:
    if property_id is not None:
        verify_property_access(db, current_user, property_id)
        accessible_ids: list[int] | None = [property_id]
    else:
        accessible_ids = get_accessible_property_ids(db, current_user)
        if accessible_ids is not None and not accessible_ids:
            return [], 0

    stmt = select(Room).options(joinedload(Room.property))
    count_stmt = select(Room)

    if accessible_ids is not None:
        stmt = stmt.where(Room.property_id.in_(accessible_ids))
        count_stmt = count_stmt.where(Room.property_id.in_(accessible_ids))

    if floor is not None:
        stmt = stmt.where(Room.floor == floor)
        count_stmt = count_stmt.where(Room.floor == floor)

    if status is not None:
        stmt = stmt.where(Room.status == status)
        count_stmt = count_stmt.where(Room.status == status)

    if search and search.strip():
        keyword = f"%{search.strip()}%"
        stmt = stmt.where(Room.room_number.ilike(keyword))
        count_stmt = count_stmt.where(Room.room_number.ilike(keyword))

    total = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    rooms = list(
        db.scalars(
            stmt.order_by(Room.property_id.asc(), Room.floor.asc(), Room.room_number.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )

    active_contracts = _load_active_contracts_by_room(db, [r.id for r in rooms])
    items = [_to_room_out(r, active_contracts.get(r.id)) for r in rooms]
    return items, total


def get_room_detail(db: Session, current_user: User, room_id: int) -> RoomOut:
    room = db.scalar(
        select(Room).options(joinedload(Room.property)).where(Room.id == room_id)
    )
    if room is None:
        raise NotFoundException("Không tìm thấy phòng trọ yêu cầu")

    verify_property_access(db, current_user, room.property_id)
    active_contracts = _load_active_contracts_by_room(db, [room.id])
    return _to_room_out(room, active_contracts.get(room.id))


def create_room(
    db: Session,
    current_user: User,
    payload: RoomCreate,
    ip_address: str | None = None,
) -> RoomOut:
    prop = verify_property_access(
        db, current_user, payload.property_id, required_permission="manage_rooms"
    )
    if payload.floor > prop.total_floors:
        raise BadRequestException(
            f"Số tầng ({payload.floor}) vượt quá tổng số tầng của khu trọ ({prop.total_floors})"
        )

    room_number_clean = payload.room_number.strip()
    duplicate = db.scalar(
        select(Room).where(
            Room.property_id == payload.property_id,
            Room.room_number == room_number_clean,
        )
    )
    if duplicate is not None:
        raise ConflictException(f"Phòng '{room_number_clean}' đã tồn tại trong khu trọ này")

    room = Room(
        property_id=payload.property_id,
        room_number=room_number_clean,
        floor=payload.floor,
        area_sqm=payload.area_sqm,
        base_rent=payload.base_rent,
        max_occupants=payload.max_occupants,
        status=payload.status,
        description=payload.description,
    )
    db.add(room)
    db.flush()

    log_audit(
        db,
        user=current_user,
        action="CREATE_ROOM",
        entity_type="rooms",
        entity_id=room.id,
        details={
            "property_id": room.property_id,
            "room_number": room.room_number,
            "floor": room.floor,
            "base_rent": str(room.base_rent),
        },
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(room)
    room.property = prop
    return _to_room_out(room)


def bulk_create_rooms(
    db: Session,
    current_user: User,
    payload: RoomBulkCreateRequest,
    ip_address: str | None = None,
) -> RoomBulkCreateResult:
    prop = verify_property_access(
        db, current_user, payload.property_id, required_permission="manage_rooms"
    )
    if payload.floor > prop.total_floors:
        raise BadRequestException(
            f"Số tầng ({payload.floor}) vượt quá tổng số tầng của khu trọ ({prop.total_floors})"
        )

    prefix_clean = payload.prefix.strip()
    target_numbers = [
        f"{prefix_clean}{num}" for num in range(payload.from_number, payload.to_number + 1)
    ]

    existing_numbers = set(
        db.scalars(
            select(Room.room_number).where(
                Room.property_id == payload.property_id,
                Room.room_number.in_(target_numbers),
            )
        ).all()
    )

    if existing_numbers and not payload.skip_existing:
        sorted_dups = ", ".join(sorted(existing_numbers))
        raise ConflictException(f"Các số phòng sau đã tồn tại trong khu trọ: {sorted_dups}")

    created_rooms: list[Room] = []
    skipped_numbers: list[str] = []

    for room_num in target_numbers:
        if room_num in existing_numbers:
            skipped_numbers.append(room_num)
            continue
        room = Room(
            property_id=payload.property_id,
            room_number=room_num,
            floor=payload.floor,
            area_sqm=payload.area_sqm,
            base_rent=payload.base_rent,
            max_occupants=payload.max_occupants,
            status=payload.status,
            description=payload.description,
        )
        db.add(room)
        created_rooms.append(room)

    db.flush()
    log_audit(
        db,
        user=current_user,
        action="BULK_CREATE_ROOMS",
        entity_type="rooms",
        entity_id=f"property:{payload.property_id}",
        details={
            "property_id": payload.property_id,
            "floor": payload.floor,
            "created_room_numbers": [r.room_number for r in created_rooms],
            "skipped_room_numbers": skipped_numbers,
        },
        ip_address=ip_address,
    )
    db.commit()

    for r in created_rooms:
        db.refresh(r)
        r.property = prop

    return RoomBulkCreateResult(
        created_count=len(created_rooms),
        skipped_room_numbers=skipped_numbers,
        rooms=[_to_room_out(r) for r in created_rooms],
    )


def update_room(
    db: Session,
    current_user: User,
    room_id: int,
    payload: RoomUpdate,
    ip_address: str | None = None,
) -> RoomOut:
    room = db.scalar(select(Room).options(joinedload(Room.property)).where(Room.id == room_id))
    if room is None:
        raise NotFoundException("Không tìm thấy phòng trọ yêu cầu")

    prop = verify_property_access(
        db, current_user, room.property_id, required_permission="manage_rooms"
    )
    update_data = payload.model_dump(exclude_unset=True)

    if "floor" in update_data and update_data["floor"] is not None:
        if update_data["floor"] > prop.total_floors:
            raise BadRequestException(
                f"Số tầng ({update_data['floor']}) vượt quá tổng số tầng của khu trọ ({prop.total_floors})"
            )

    if "room_number" in update_data and update_data["room_number"] is not None:
        new_num = update_data["room_number"].strip()
        update_data["room_number"] = new_num
        if new_num != room.room_number:
            dup = db.scalar(
                select(Room).where(
                    Room.property_id == room.property_id,
                    Room.room_number == new_num,
                    Room.id != room.id,
                )
            )
            if dup is not None:
                raise ConflictException(f"Phòng '{new_num}' đã tồn tại trong khu trọ này")

    active_contracts = _load_active_contracts_by_room(db, [room.id])
    active_contract = active_contracts.get(room.id)
    if (
        "status" in update_data
        and update_data["status"] == RoomStatus.AVAILABLE
        and active_contract is not None
    ):
        raise ConflictException(
            f"Phòng đang có hợp đồng hiệu lực ({active_contract.contract_code}), không thể chuyển sang trạng thái AVAILABLE"
        )

    changes: dict[str, object] = {}
    for field, new_val in update_data.items():
        old_val = getattr(room, field)
        if old_val != new_val:
            setattr(room, field, new_val)
            changes[field] = {
                "old": old_val.value if hasattr(old_val, "value") else str(old_val),
                "new": new_val.value if hasattr(new_val, "value") else str(new_val),
            }

    if changes:
        log_audit(
            db,
            user=current_user,
            action="UPDATE_ROOM",
            entity_type="rooms",
            entity_id=room.id,
            details={"room_number": room.room_number, "changes": changes},
            ip_address=ip_address,
        )
        db.commit()
        db.refresh(room)
        room.property = prop

    return _to_room_out(room, active_contract)


def delete_room(
    db: Session,
    current_user: User,
    room_id: int,
    ip_address: str | None = None,
) -> None:
    room = db.get(Room, room_id)
    if room is None:
        raise NotFoundException("Không tìm thấy phòng trọ yêu cầu")

    verify_property_access(db, current_user, room.property_id, required_permission="manage_rooms")

    contract_count = int(
        db.scalar(select(func.count(Contract.id)).where(Contract.room_id == room.id)) or 0
    )
    invoice_count = int(
        db.scalar(select(func.count(Invoice.id)).where(Invoice.room_id == room.id)) or 0
    )
    if contract_count > 0 or invoice_count > 0:
        raise ConflictException(
            "Không thể xóa phòng đã phát sinh hợp đồng hoặc hóa đơn. Vui lòng chuyển trạng thái bảo trì thay vì xóa."
        )

    details = {"property_id": room.property_id, "room_number": room.room_number}
    db.delete(room)
    log_audit(
        db,
        user=current_user,
        action="DELETE_ROOM",
        entity_type="rooms",
        entity_id=room_id,
        details=details,
        ip_address=ip_address,
    )
    db.commit()
