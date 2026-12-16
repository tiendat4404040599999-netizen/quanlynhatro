from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, joinedload

from app.core.exceptions import BadRequestException, ConflictException, NotFoundException
from app.models.enums import AssetCategory, AssetCondition
from app.models.property import Asset, Room
from app.models.user import User
from app.schemas.asset import (
    AssetConditionUpdateRequest,
    AssetCreate,
    AssetOut,
    AssetTransferRequest,
    AssetUpdate,
)
from app.services.access_control import get_accessible_property_ids, verify_property_access
from app.utils.audit import log_audit


def _to_asset_out(asset: Asset) -> AssetOut:
    return AssetOut(
        id=asset.id,
        property_id=asset.property_id,
        property_name=asset.property.name if asset.property is not None else None,
        room_id=asset.room_id,
        room_number=asset.room.room_number if asset.room is not None else None,
        code=asset.code,
        name=asset.name,
        category=asset.category,
        purchase_date=asset.purchase_date,
        purchase_price=asset.purchase_price,
        warranty_until=asset.warranty_until,
        condition=asset.condition,
        notes=asset.notes,
        created_at=asset.created_at,
        updated_at=asset.updated_at,
    )


def _load_asset_or_404(db: Session, asset_id: int) -> Asset:
    asset = db.scalar(
        select(Asset)
        .options(joinedload(Asset.property), joinedload(Asset.room))
        .where(Asset.id == asset_id)
    )
    if asset is None:
        raise NotFoundException("Không tìm thấy tài sản yêu cầu")
    return asset


def _validate_room_belongs_to_property(
    db: Session, property_id: int, room_id: int | None
) -> Room | None:
    if room_id is None:
        return None
    room = db.get(Room, room_id)
    if room is None:
        raise NotFoundException(f"Không tìm thấy phòng ID {room_id}")
    if room.property_id != property_id:
        raise BadRequestException("Phòng được chọn không thuộc cùng khu trọ của tài sản")
    return room


def list_assets(
    db: Session,
    current_user: User,
    *,
    property_id: int | None = None,
    room_id: int | None = None,
    shared_only: bool | None = None,
    category: AssetCategory | None = None,
    condition: AssetCondition | None = None,
    search: str | None = None,
    page: int = 1,
    page_size: int = 20,
) -> tuple[list[AssetOut], int]:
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

    stmt = select(Asset).options(joinedload(Asset.property), joinedload(Asset.room))
    count_stmt = select(Asset.id)

    if accessible_ids is not None:
        stmt = stmt.where(Asset.property_id.in_(accessible_ids))
        count_stmt = count_stmt.where(Asset.property_id.in_(accessible_ids))

    if room_id is not None:
        stmt = stmt.where(Asset.room_id == room_id)
        count_stmt = count_stmt.where(Asset.room_id == room_id)
    elif shared_only is True:
        stmt = stmt.where(Asset.room_id.is_(None))
        count_stmt = count_stmt.where(Asset.room_id.is_(None))
    elif shared_only is False:
        stmt = stmt.where(Asset.room_id.is_not(None))
        count_stmt = count_stmt.where(Asset.room_id.is_not(None))

    if category is not None:
        stmt = stmt.where(Asset.category == category)
        count_stmt = count_stmt.where(Asset.category == category)

    if condition is not None:
        stmt = stmt.where(Asset.condition == condition)
        count_stmt = count_stmt.where(Asset.condition == condition)

    if search and search.strip():
        keyword = f"%{search.strip()}%"
        cond = or_(Asset.code.ilike(keyword), Asset.name.ilike(keyword))
        stmt = stmt.where(cond)
        count_stmt = count_stmt.where(cond)

    total = int(db.scalar(select(func.count()).select_from(count_stmt.subquery())) or 0)
    assets = list(
        db.scalars(
            stmt.order_by(Asset.property_id.asc(), Asset.room_id.asc(), Asset.code.asc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        ).all()
    )
    return [_to_asset_out(a) for a in assets], total


def get_asset_detail(db: Session, current_user: User, asset_id: int) -> AssetOut:
    asset = _load_asset_or_404(db, asset_id)
    verify_property_access(db, current_user, asset.property_id)
    return _to_asset_out(asset)


def create_asset(
    db: Session,
    current_user: User,
    payload: AssetCreate,
    ip_address: str | None = None,
) -> AssetOut:
    prop = verify_property_access(
        db, current_user, payload.property_id, required_permission="manage_rooms"
    )
    room = _validate_room_belongs_to_property(db, payload.property_id, payload.room_id)

    code_clean = payload.code.strip()
    dup = db.scalar(select(Asset).where(Asset.code == code_clean))
    if dup is not None:
        raise ConflictException(f"Mã tài sản '{code_clean}' đã tồn tại trên hệ thống")

    asset = Asset(
        property_id=payload.property_id,
        room_id=payload.room_id,
        code=code_clean,
        name=payload.name.strip(),
        category=payload.category,
        purchase_date=payload.purchase_date,
        purchase_price=payload.purchase_price,
        warranty_until=payload.warranty_until,
        condition=payload.condition,
        notes=payload.notes,
    )
    db.add(asset)
    db.flush()

    log_audit(
        db,
        user=current_user,
        action="CREATE_ASSET",
        entity_type="assets",
        entity_id=asset.id,
        details={
            "code": asset.code,
            "name": asset.name,
            "property_id": asset.property_id,
            "room_id": asset.room_id,
            "condition": asset.condition.value,
        },
        ip_address=ip_address,
    )
    db.commit()
    db.refresh(asset)
    asset.property = prop
    asset.room = room
    return _to_asset_out(asset)


def update_asset(
    db: Session,
    current_user: User,
    asset_id: int,
    payload: AssetUpdate,
    ip_address: str | None = None,
) -> AssetOut:
    asset = _load_asset_or_404(db, asset_id)
    verify_property_access(db, current_user, asset.property_id, required_permission="manage_rooms")

    update_data = payload.model_dump(exclude_unset=True)
    clear_room = bool(update_data.pop("clear_room", False))

    if clear_room:
        update_data["room_id"] = None
    elif "room_id" in update_data:
        _validate_room_belongs_to_property(db, asset.property_id, update_data["room_id"])

    if "code" in update_data and update_data["code"] is not None:
        new_code = update_data["code"].strip()
        update_data["code"] = new_code
        if new_code != asset.code:
            dup = db.scalar(select(Asset).where(Asset.code == new_code, Asset.id != asset.id))
            if dup is not None:
                raise ConflictException(f"Mã tài sản '{new_code}' đã tồn tại")

    changes: dict[str, object] = {}
    for field, new_val in update_data.items():
        old_val = getattr(asset, field)
        if old_val != new_val:
            setattr(asset, field, new_val)
            changes[field] = {
                "old": old_val.value if hasattr(old_val, "value") else str(old_val),
                "new": new_val.value if hasattr(new_val, "value") else str(new_val),
            }

    if changes:
        log_audit(
            db,
            user=current_user,
            action="UPDATE_ASSET",
            entity_type="assets",
            entity_id=asset.id,
            details={"code": asset.code, "changes": changes},
            ip_address=ip_address,
        )
        db.commit()
        db.expire(asset)

    return _to_asset_out(_load_asset_or_404(db, asset.id))


def transfer_asset(
    db: Session,
    current_user: User,
    asset_id: int,
    payload: AssetTransferRequest,
    ip_address: str | None = None,
) -> AssetOut:
    asset = _load_asset_or_404(db, asset_id)
    verify_property_access(db, current_user, asset.property_id, required_permission="manage_rooms")

    target_room = _validate_room_belongs_to_property(
        db, asset.property_id, payload.target_room_id
    )

    old_room_id = asset.room_id
    old_room_number = asset.room.room_number if asset.room is not None else "KHO_CHUNG"
    new_room_number = target_room.room_number if target_room is not None else "KHO_CHUNG"
    old_condition = asset.condition

    asset.room_id = payload.target_room_id
    asset.room = target_room
    if payload.condition is not None:
        asset.condition = payload.condition
    if payload.notes is not None:
        asset.notes = payload.notes

    log_audit(
        db,
        user=current_user,
        action="TRANSFER_ASSET",
        entity_type="assets",
        entity_id=asset.id,
        details={
            "code": asset.code,
            "name": asset.name,
            "property_id": asset.property_id,
            "from_room_id": old_room_id,
            "from_location": old_room_number,
            "to_room_id": payload.target_room_id,
            "to_location": new_room_number,
            "old_condition": old_condition.value,
            "new_condition": asset.condition.value,
            "notes": payload.notes,
        },
        ip_address=ip_address,
    )
    db.commit()
    db.expire(asset)
    return _to_asset_out(_load_asset_or_404(db, asset.id))


def update_asset_condition(
    db: Session,
    current_user: User,
    asset_id: int,
    payload: AssetConditionUpdateRequest,
    ip_address: str | None = None,
) -> AssetOut:
    asset = _load_asset_or_404(db, asset_id)
    verify_property_access(db, current_user, asset.property_id, required_permission="manage_rooms")

    old_condition = asset.condition
    asset.condition = payload.condition
    if payload.notes is not None:
        asset.notes = payload.notes

    log_audit(
        db,
        user=current_user,
        action="UPDATE_ASSET_CONDITION",
        entity_type="assets",
        entity_id=asset.id,
        details={
            "code": asset.code,
            "property_id": asset.property_id,
            "room_id": asset.room_id,
            "old_condition": old_condition.value,
            "new_condition": payload.condition.value,
            "notes": payload.notes,
        },
        ip_address=ip_address,
    )
    db.commit()
    return _to_asset_out(_load_asset_or_404(db, asset.id))


def delete_asset(
    db: Session,
    current_user: User,
    asset_id: int,
    ip_address: str | None = None,
) -> None:
    asset = _load_asset_or_404(db, asset_id)
    verify_property_access(db, current_user, asset.property_id, required_permission="manage_rooms")

    details = {
        "code": asset.code,
        "name": asset.name,
        "property_id": asset.property_id,
        "room_id": asset.room_id,
    }
    db.delete(asset)
    log_audit(
        db,
        user=current_user,
        action="DELETE_ASSET",
        entity_type="assets",
        entity_id=asset_id,
        details=details,
        ip_address=ip_address,
    )
    db.commit()
