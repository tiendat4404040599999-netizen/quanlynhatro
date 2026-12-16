"""Idempotent seed data script for SmartRent Boarding House Management System."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from typing import Any
from urllib.parse import quote

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.security import UserRole, hash_password
from app.models import (
    Asset,
    AssetCategory,
    AssetCondition,
    AuditLog,
    Contract,
    ContractStatus,
    Expense,
    ExpenseCategory,
    Invoice,
    InvoiceStatus,
    Notification,
    NotificationType,
    Property,
    Room,
    RoomStatus,
    StaffAssignment,
    SupportTicket,
    TemporaryResidenceStatus,
    Tenant,
    TicketCategory,
    TicketPriority,
    TicketStatus,
    User,
    UtilityReading,
)


def _shift_month(base_date: date, offset_months: int) -> tuple[int, int]:
    total_months = base_date.year * 12 + (base_date.month - 1) + offset_months
    year = total_months // 12
    month = (total_months % 12) + 1
    return year, month


def _build_vietqr_url(
    bank_bin: str | None,
    account_no: str | None,
    account_name: str | None,
    amount: Decimal,
    invoice_code: str,
) -> str:
    if not bank_bin or not account_no:
        return ""
    encoded_name = quote(account_name or "")
    encoded_info = quote(f"SMR {invoice_code}")
    return (
        f"https://img.vietqr.io/image/{bank_bin}-{account_no}-compact2.png"
        f"?amount={int(amount)}&addInfo={encoded_info}&accountName={encoded_name}"
    )


def _get_or_create_user(
    db: Session,
    *,
    email: str,
    full_name: str,
    phone: str,
    role: UserRole,
    password_hash: str,
) -> User:
    existing = db.scalar(select(User).where(User.email == email))
    if existing:
        return existing
    user = User(
        email=email,
        phone=phone,
        password_hash=password_hash,
        full_name=full_name,
        role=role,
        is_active=True,
    )
    db.add(user)
    db.flush()
    return user


def _get_or_create_property(db: Session, *, owner_id: int, data: dict[str, Any]) -> Property:
    existing = db.scalar(select(Property).where(Property.name == data["name"]))
    if existing:
        return existing
    prop = Property(owner_id=owner_id, **data)
    db.add(prop)
    db.flush()
    return prop


def _get_or_create_room(db: Session, *, property_id: int, data: dict[str, Any]) -> Room:
    existing = db.scalar(
        select(Room).where(
            Room.property_id == property_id,
            Room.room_number == data["room_number"],
        )
    )
    if existing:
        return existing
    room = Room(property_id=property_id, **data)
    db.add(room)
    db.flush()
    return room


def seed_all(db: Session) -> dict[str, int]:
    """Populate realistic Vietnamese boarding-house data idempotently."""
    default_pw_hash = hash_password("123456")
    today = date.today()

    # 1. Users (1 Landlord, 2 Staff, 5 Tenants)
    landlord = _get_or_create_user(
        db,
        email="chutro@smartrent.vn",
        full_name="Trần Tiến Đạt",
        phone="0912345678",
        role=UserRole.LANDLORD,
        password_hash=default_pw_hash,
    )
    staff1 = _get_or_create_user(
        db,
        email="nhanvien1@smartrent.vn",
        full_name="Trần Thị Thu Hà",
        phone="0983112233",
        role=UserRole.STAFF,
        password_hash=default_pw_hash,
    )
    staff2 = _get_or_create_user(
        db,
        email="nhanvien2@smartrent.vn",
        full_name="Lê Hoàng Nam",
        phone="0976445566",
        role=UserRole.STAFF,
        password_hash=default_pw_hash,
    )

    tenant_users_spec = [
        ("khachthue1@smartrent.vn", "Phạm Anh Tuấn", "0904111222"),
        ("khachthue2@smartrent.vn", "Nguyễn Ngọc Linh", "0905222333"),
        ("khachthue3@smartrent.vn", "Đỗ Đức Thắng", "0936333444"),
        ("khachthue4@smartrent.vn", "Vũ Thảo Vy", "0967444555"),
        ("khachthue5@smartrent.vn", "Bùi Quang Huy", "0948555666"),
    ]
    tenant_users = [
        _get_or_create_user(
            db,
            email=email,
            full_name=name,
            phone=phone,
            role=UserRole.TENANT,
            password_hash=default_pw_hash,
        )
        for email, name, phone in tenant_users_spec
    ]

    # 2. Properties (2 khu trọ)
    prop_cg = _get_or_create_property(
        db,
        owner_id=landlord.id,
        data={
            "name": "Khu trọ Cầu Giấy",
            "address": "Số 42 Ngõ 165 Cầu Giấy, Phường Dịch Vọng, Quận Cầu Giấy, Hà Nội",
            "total_floors": 4,
            "bank_name": "MB Bank",
            "bank_account_no": "4404040599999",
            "bank_account_name": "TRAN TIEN DAT",
            "bank_bin": "970422",
            "default_electricity_price": Decimal("3800.00"),
            "default_water_price": Decimal("28000.00"),
            "description": "Khu trọ khép kín gần Đại học Quốc gia và tuyến Metro Cầu Giấy, có nhà xe tầng 1 và khóa vân tay.",
        },
    )
    prop_md = _get_or_create_property(
        db,
        owner_id=landlord.id,
        data={
            "name": "Chung cư mini Mỹ Đình",
            "address": "Số 18 Phố Đình Thôn, Phường Mỹ Đình 1, Quận Nam Từ Liêm, Hà Nội",
            "total_floors": 5,
            "bank_name": "MB Bank",
            "bank_account_no": "4404040599999",
            "bank_account_name": "TRAN TIEN DAT",
            "bank_bin": "970422",
            "default_electricity_price": Decimal("3800.00"),
            "default_water_price": Decimal("30000.00"),
            "description": "Chung cư mini có thang máy, ban công thoáng, trang bị đầy đủ nội thất cơ bản và hệ thống PCCC đạt chuẩn.",
        },
    )

    # 3. Staff Assignments
    assignments_spec = [
        {
            "staff_id": staff1.id,
            "property_id": prop_cg.id,
            "position": "Quản lý",
            "salary": Decimal("9500000.00"),
            "permissions_json": {
                "collect_payment": True,
                "record_utilities": True,
                "handle_tickets": True,
                "manage_rooms": True,
            },
        },
        {
            "staff_id": staff2.id,
            "property_id": prop_md.id,
            "position": "Kế toán & Kỹ thuật",
            "salary": Decimal("8500000.00"),
            "permissions_json": {
                "collect_payment": True,
                "record_utilities": True,
                "handle_tickets": True,
                "manage_rooms": True,
            },
        },
    ]
    for item in assignments_spec:
        existing_assign = db.scalar(
            select(StaffAssignment).where(
                StaffAssignment.staff_id == item["staff_id"],
                StaffAssignment.property_id == item["property_id"],
            )
        )
        if not existing_assign:
            db.add(StaffAssignment(**item))
    db.flush()

    # 4. Rooms (12 phòng đủ 4 trạng thái)
    cg_rooms_spec = [
        {"room_number": "P101", "floor": 1, "area_sqm": 22.0, "base_rent": Decimal("3800000.00"), "max_occupants": 2, "status": RoomStatus.OCCUPIED, "description": "Phòng tầng 1 có gác xép, cửa sổ thoáng"},
        {"room_number": "P102", "floor": 1, "area_sqm": 24.0, "base_rent": Decimal("4000000.00"), "max_occupants": 2, "status": RoomStatus.OCCUPIED, "description": "Phòng đầy đủ điều hòa, nóng lạnh, tủ áo"},
        {"room_number": "P201", "floor": 2, "area_sqm": 25.0, "base_rent": Decimal("4200000.00"), "max_occupants": 3, "status": RoomStatus.OCCUPIED, "description": "Phòng góc 2 mặt thoáng, có ban công phơi đồ"},
        {"room_number": "P202", "floor": 2, "area_sqm": 22.0, "base_rent": Decimal("3900000.00"), "max_occupants": 2, "status": RoomStatus.RESERVED, "description": "Đã nhận tiền cọc giữ phòng cho sinh viên nhập học"},
        {"room_number": "P301", "floor": 3, "area_sqm": 26.0, "base_rent": Decimal("4300000.00"), "max_occupants": 3, "status": RoomStatus.AVAILABLE, "description": "Phòng mới sơn sửa lại, sẵn sàng dọn vào ở ngay"},
        {"room_number": "P302", "floor": 3, "area_sqm": 22.0, "base_rent": Decimal("3800000.00"), "max_occupants": 2, "status": RoomStatus.MAINTENANCE, "description": "Đang xử lý chống thấm tường và bảo dưỡng đường ống nước"},
    ]
    md_rooms_spec = [
        {"room_number": "M201", "floor": 2, "area_sqm": 30.0, "base_rent": Decimal("5200000.00"), "max_occupants": 3, "status": RoomStatus.OCCUPIED, "description": "Căn hộ studio có bếp từ và máy giặt riêng"},
        {"room_number": "M202", "floor": 2, "area_sqm": 28.0, "base_rent": Decimal("4900000.00"), "max_occupants": 2, "status": RoomStatus.OCCUPIED, "description": "Căn hộ 1 phòng khách + khu bếp tách biệt"},
        {"room_number": "M301", "floor": 3, "area_sqm": 32.0, "base_rent": Decimal("5500000.00"), "max_occupants": 3, "status": RoomStatus.AVAILABLE, "description": "Căn hộ ban công rộng hướng Đông Nam"},
        {"room_number": "M302", "floor": 3, "area_sqm": 30.0, "base_rent": Decimal("5200000.00"), "max_occupants": 3, "status": RoomStatus.AVAILABLE, "description": "Căn hộ tầng trung yên tĩnh, đầy đủ nội thất"},
        {"room_number": "M401", "floor": 4, "area_sqm": 32.0, "base_rent": Decimal("5600000.00"), "max_occupants": 3, "status": RoomStatus.RESERVED, "description": "Khách đã đặt cọc 3.000.000đ hẹn nhận phòng đầu tháng sau"},
        {"room_number": "M402", "floor": 4, "area_sqm": 28.0, "base_rent": Decimal("4800000.00"), "max_occupants": 2, "status": RoomStatus.MAINTENANCE, "description": "Đang thay thế block điều hòa và kiểm tra tủ lạnh"},
    ]

    rooms_cg = {spec["room_number"]: _get_or_create_room(db, property_id=prop_cg.id, data=spec) for spec in cg_rooms_spec}
    rooms_md = {spec["room_number"]: _get_or_create_room(db, property_id=prop_md.id, data=spec) for spec in md_rooms_spec}
    all_rooms = {**rooms_cg, **rooms_md}

    # 5. Assets (Tài sản chung + Tài sản gắn theo phòng)
    assets_spec: list[dict[str, Any]] = [
        # Tài sản chung Cầu Giấy
        {"property_id": prop_cg.id, "room_id": None, "code": "TS-CG-CAM01", "name": "Đầu ghi & 4 Camera an ninh nhà xe", "category": AssetCategory.OTHER, "purchase_date": date(2024, 5, 10), "purchase_price": Decimal("6800000.00"), "warranty_until": date(2026, 5, 10), "condition": AssetCondition.GOOD, "notes": "Giám sát khu vực cổng và nhà xe tầng 1"},
        {"property_id": prop_cg.id, "room_id": None, "code": "TS-CG-PCCC01", "name": "Bộ bình chữa cháy bột ABC & tiêu lệnh", "category": AssetCategory.FIRE_SAFETY, "purchase_date": date(2025, 1, 15), "purchase_price": Decimal("2400000.00"), "warranty_until": date(2027, 1, 15), "condition": AssetCondition.NEW, "notes": "Lắp đặt tại hành lang mỗi tầng"},
        # Tài sản chung Mỹ Đình
        {"property_id": prop_md.id, "room_id": None, "code": "TS-MD-LOCK01", "name": "Khóa vân tay cổng chính Ronald Jack", "category": AssetCategory.OTHER, "purchase_date": date(2024, 9, 1), "purchase_price": Decimal("5200000.00"), "warranty_until": date(2026, 9, 1), "condition": AssetCondition.GOOD, "notes": "Tích hợp mở cửa bằng vân tay và thẻ từ"},
        {"property_id": prop_md.id, "room_id": None, "code": "TS-MD-PCCC01", "name": "Hệ thống báo cháy & thang dây thoát hiểm", "category": AssetCategory.FIRE_SAFETY, "purchase_date": date(2025, 3, 20), "purchase_price": Decimal("9500000.00"), "warranty_until": date(2027, 3, 20), "condition": AssetCondition.NEW, "notes": "Kiểm định PCCC định kỳ 6 tháng/lần"},
    ]

    room_asset_templates = [
        ("AC", "Điều hòa Casper 9000BTU Inverter", AssetCategory.COOLING, Decimal("6500000.00"), AssetCondition.GOOD),
        ("WH", "Bình nóng lạnh Ariston 20L", AssetCategory.COOLING, Decimal("2800000.00"), AssetCondition.GOOD),
        ("BED", "Giường gỗ công nghiệp 1m6 x 2m", AssetCategory.FURNITURE, Decimal("3200000.00"), AssetCondition.GOOD),
        ("WARD", "Tủ quần áo 2 cánh gỗ MDF", AssetCategory.FURNITURE, Decimal("2900000.00"), AssetCondition.NEW),
    ]
    for code_num, room in all_rooms.items():
        for suffix, name, category, price, default_cond in room_asset_templates:
            cond = default_cond
            if room.room_number == "M402" and suffix == "AC":
                cond = AssetCondition.REPAIRING
            elif room.room_number == "P302" and suffix == "WARD":
                cond = AssetCondition.DAMAGED
            assets_spec.append(
                {
                    "property_id": room.property_id,
                    "room_id": room.id,
                    "code": f"TS-{code_num}-{suffix}",
                    "name": name,
                    "category": category,
                    "purchase_date": date(2024, 6, 1),
                    "purchase_price": price,
                    "warranty_until": date(2026, 6, 1),
                    "condition": cond,
                    "notes": f"Bàn giao theo phòng {room.room_number}",
                }
            )

    for asset_data in assets_spec:
        existing_asset = db.scalar(select(Asset).where(Asset.code == asset_data["code"]))
        if not existing_asset:
            db.add(Asset(**asset_data))
    db.flush()

    # 6. Tenants (5 hồ sơ khách thuê)
    tenants_spec = [
        {
            "user_id": tenant_users[0].id,
            "id_card_number": "036098001234",
            "id_card_front_url": "/uploads/cccd/tenant1_front.jpg",
            "id_card_back_url": "/uploads/cccd/tenant1_back.jpg",
            "hometown": "TP. Nam Định, Tỉnh Nam Định",
            "occupation": "Kỹ sư phần mềm",
            "emergency_contact": "Phạm Văn Hùng (Bố) - 0913888999",
            "vehicle_plate": "18B2-345.67",
            "temporary_residence_status": TemporaryResidenceStatus.REGISTERED,
        },
        {
            "user_id": tenant_users[1].id,
            "id_card_number": "030199004567",
            "id_card_front_url": "/uploads/cccd/tenant2_front.jpg",
            "id_card_back_url": "/uploads/cccd/tenant2_back.jpg",
            "hometown": "TP. Hải Dương, Tỉnh Hải Dương",
            "occupation": "Kế toán viên",
            "emergency_contact": "Nguyễn Thị Mai (Mẹ) - 0982777888",
            "vehicle_plate": "34B3-678.90",
            "temporary_residence_status": TemporaryResidenceStatus.REGISTERED,
        },
        {
            "user_id": tenant_users[2].id,
            "id_card_number": "038097007891",
            "id_card_front_url": "/uploads/cccd/tenant3_front.jpg",
            "id_card_back_url": "/uploads/cccd/tenant3_back.jpg",
            "hometown": "TP. Thanh Hóa, Tỉnh Thanh Hóa",
            "occupation": "Nhân viên kinh doanh",
            "emergency_contact": "Đỗ Văn Lâm (Anh trai) - 0945666777",
            "vehicle_plate": "36B5-112.34",
            "temporary_residence_status": TemporaryResidenceStatus.PENDING,
        },
        {
            "user_id": tenant_users[3].id,
            "id_card_number": "040200002345",
            "id_card_front_url": "/uploads/cccd/tenant4_front.jpg",
            "id_card_back_url": "/uploads/cccd/tenant4_back.jpg",
            "hometown": "TP. Vinh, Tỉnh Nghệ An",
            "occupation": "Thiết kế đồ họa",
            "emergency_contact": "Vũ Thị Lan (Chị gái) - 0977555444",
            "vehicle_plate": "37B2-889.12",
            "temporary_residence_status": TemporaryResidenceStatus.EXPIRED,
        },
        {
            "user_id": tenant_users[4].id,
            "id_card_number": "034096005678",
            "id_card_front_url": "/uploads/cccd/tenant5_front.jpg",
            "id_card_back_url": "/uploads/cccd/tenant5_back.jpg",
            "hometown": "Huyện Đông Hưng, Tỉnh Thái Bình",
            "occupation": "Chuyên viên nhân sự",
            "emergency_contact": "Bùi Thị Hoa (Mẹ) - 0966333222",
            "vehicle_plate": "17B1-456.78",
            "temporary_residence_status": TemporaryResidenceStatus.REGISTERED,
        },
    ]
    tenants: list[Tenant] = []
    for t_data in tenants_spec:
        existing_tenant = db.scalar(select(Tenant).where(Tenant.user_id == t_data["user_id"]))
        if not existing_tenant:
            existing_tenant = Tenant(**t_data)
            db.add(existing_tenant)
            db.flush()
        tenants.append(existing_tenant)

    # 7. Contracts (Còn hạn ACTIVE & sắp hết hạn EXPIRING_SOON)
    contracts_spec = [
        {
            "contract_code": "HD-CG-101",
            "room": rooms_cg["P101"],
            "property": prop_cg,
            "tenant": tenants[0],
            "co_tenants_json": [
                {"full_name": "Lê Minh Đức", "phone": "0919888777", "id_card_number": "036099009876"}
            ],
            "start_date": today - timedelta(days=180),
            "end_date": today + timedelta(days=185),
            "deposit_amount": Decimal("3800000.00"),
            "payment_day": 5,
            "service_fees_json": {"wifi": 100000, "trash": 30000, "parking": 120000, "cleaning": 50000},
            "status": ContractStatus.ACTIVE,
            "notes": "Hợp đồng thuê 12 tháng, đã bàn giao 2 chìa khóa và 1 thẻ từ.",
        },
        {
            "contract_code": "HD-CG-102",
            "room": rooms_cg["P102"],
            "property": prop_cg,
            "tenant": tenants[1],
            "co_tenants_json": [],
            "start_date": today - timedelta(days=350),
            "end_date": today + timedelta(days=15),
            "deposit_amount": Decimal("4000000.00"),
            "payment_day": 5,
            "service_fees_json": {"wifi": 100000, "trash": 30000, "parking": 100000, "cleaning": 50000},
            "status": ContractStatus.EXPIRING_SOON,
            "notes": "Hợp đồng sắp hết hạn, cần liên hệ khách gia hạn trước 10 ngày.",
        },
        {
            "contract_code": "HD-CG-201",
            "room": rooms_cg["P201"],
            "property": prop_cg,
            "tenant": tenants[2],
            "co_tenants_json": [],
            "start_date": today - timedelta(days=120),
            "end_date": today + timedelta(days=245),
            "deposit_amount": Decimal("4200000.00"),
            "payment_day": 5,
            "service_fees_json": {"wifi": 100000, "trash": 30000, "parking": 100000, "cleaning": 50000},
            "status": ContractStatus.ACTIVE,
            "notes": "Khách thanh toán đúng hạn định kỳ hàng tháng.",
        },
        {
            "contract_code": "HD-MD-201",
            "room": rooms_md["M201"],
            "property": prop_md,
            "tenant": tenants[3],
            "co_tenants_json": [
                {"full_name": "Vũ Hà My", "phone": "0934111999", "id_card_number": "040202006655"}
            ],
            "start_date": today - timedelta(days=345),
            "end_date": today + timedelta(days=20),
            "deposit_amount": Decimal("5200000.00"),
            "payment_day": 5,
            "service_fees_json": {"wifi": 120000, "trash": 40000, "parking": 150000, "cleaning": 60000},
            "status": ContractStatus.EXPIRING_SOON,
            "notes": "Hợp đồng sắp hết hạn, khách dự kiến gia hạn thêm 1 năm.",
        },
        {
            "contract_code": "HD-MD-202",
            "room": rooms_md["M202"],
            "property": prop_md,
            "tenant": tenants[4],
            "co_tenants_json": [],
            "start_date": today - timedelta(days=95),
            "end_date": today + timedelta(days=270),
            "deposit_amount": Decimal("4900000.00"),
            "payment_day": 5,
            "service_fees_json": {"wifi": 120000, "trash": 40000, "parking": 100000, "cleaning": 60000},
            "status": ContractStatus.ACTIVE,
            "notes": "Đã bàn giao đầy đủ nội thất studio và khóa thẻ từ.",
        },
    ]

    contracts_with_prop: list[tuple[Contract, Property]] = []
    for c_spec in contracts_spec:
        existing_contract = db.scalar(
            select(Contract).where(Contract.contract_code == c_spec["contract_code"])
        )
        if not existing_contract:
            room = c_spec["room"]
            prop = c_spec["property"]
            handover_assets = [
                {"asset_code": f"TS-{room.room_number}-AC", "name": "Điều hòa Casper 9000BTU", "condition": "GOOD", "quantity": 1},
                {"asset_code": f"TS-{room.room_number}-WH", "name": "Bình nóng lạnh Ariston 20L", "condition": "GOOD", "quantity": 1},
                {"asset_code": f"TS-{room.room_number}-BED", "name": "Giường gỗ 1m6 x 2m", "condition": "GOOD", "quantity": 1},
                {"asset_code": f"TS-{room.room_number}-WARD", "name": "Tủ quần áo 2 cánh", "condition": "NEW", "quantity": 1},
            ]
            existing_contract = Contract(
                contract_code=c_spec["contract_code"],
                room_id=room.id,
                tenant_id=c_spec["tenant"].id,
                co_tenants_json=c_spec["co_tenants_json"],
                start_date=c_spec["start_date"],
                end_date=c_spec["end_date"],
                monthly_rent=room.base_rent,
                deposit_amount=c_spec["deposit_amount"],
                payment_day=c_spec["payment_day"],
                electricity_price=prop.default_electricity_price,
                water_price=prop.default_water_price,
                service_fees_json=c_spec["service_fees_json"],
                handover_assets_json=handover_assets,
                status=c_spec["status"],
                notes=c_spec["notes"],
            )
            db.add(existing_contract)
            db.flush()
        contracts_with_prop.append((existing_contract, c_spec["property"]))

    # 8 & 9. Utility Readings & Invoices for 3 recent months (T-2, T-1, T)
    recent_months = [_shift_month(today, offset) for offset in (-2, -1, 0)]
    base_meters = {
        "P101": (1240.0, 56.0),
        "P102": (980.0, 42.0),
        "P201": (1510.0, 68.0),
        "M201": (2120.0, 84.0),
        "M202": (860.0, 39.0),
    }

    for idx_c, (contract, prop) in enumerate(contracts_with_prop):
        room = contract.room
        recorder = staff1 if prop.id == prop_cg.id else staff2
        elec_cursor, water_cursor = base_meters[room.room_number]

        for m_idx, (yr, mo) in enumerate(recent_months):
            month_str = f"{yr:04d}-{mo:02d}"
            elec_used = float(115 + idx_c * 18 + m_idx * 12)
            water_used = float(4 + (idx_c % 3) + (m_idx % 2))
            elec_old = elec_cursor
            elec_new = elec_old + elec_used
            water_old = water_cursor
            water_new = water_old + water_used
            elec_cursor = elec_new
            water_cursor = water_new

            existing_reading = db.scalar(
                select(UtilityReading).where(
                    UtilityReading.room_id == room.id,
                    UtilityReading.month == month_str,
                )
            )
            if not existing_reading:
                db.add(
                    UtilityReading(
                        room_id=room.id,
                        month=month_str,
                        elec_old=elec_old,
                        elec_new=elec_new,
                        water_old=water_old,
                        water_new=water_new,
                        meter_image_url=f"/uploads/meters/{room.room_number}_{month_str}.jpg",
                        recorded_by=recorder.id,
                        recorded_at=datetime(yr, mo, 28 if mo != 2 else 25, 18, 0, tzinfo=timezone.utc),
                    )
                )

            invoice_code = f"INV-{yr}{mo:02d}-{room.room_number}"
            existing_inv = db.scalar(
                select(Invoice).where(Invoice.invoice_code == invoice_code)
            )
            if not existing_inv:
                elec_amount = Decimal(str(elec_used)) * contract.electricity_price
                water_amount = Decimal(str(water_used)) * contract.water_price
                service_amount = Decimal(str(sum(contract.service_fees_json.values())))
                total_amount = contract.monthly_rent + elec_amount + water_amount + service_amount

                due_dt = date(yr, mo, contract.payment_day)
                qr_url = _build_vietqr_url(
                    prop.bank_bin,
                    prop.bank_account_no,
                    prop.bank_account_name,
                    total_amount,
                    invoice_code,
                )

                # Distribute realistic statuses across 3 months: PAID, OVERDUE, PARTIAL, PENDING_CONFIRM, UNPAID
                if m_idx == 0:
                    inv_status = InvoiceStatus.PAID
                    paid_amount = total_amount
                    paid_at = datetime(yr, mo, contract.payment_day, 10, 30, tzinfo=timezone.utc)
                    proof_url = f"/uploads/payments/{invoice_code}_receipt.jpg"
                elif m_idx == 1:
                    if idx_c == 2:
                        inv_status = InvoiceStatus.OVERDUE
                        paid_amount = Decimal("0.00")
                        paid_at = None
                        proof_url = None
                    elif idx_c == 3:
                        inv_status = InvoiceStatus.PARTIAL
                        paid_amount = Decimal("3000000.00")
                        paid_at = datetime(yr, mo, contract.payment_day + 2, 14, 15, tzinfo=timezone.utc)
                        proof_url = f"/uploads/payments/{invoice_code}_partial.jpg"
                    else:
                        inv_status = InvoiceStatus.PAID
                        paid_amount = total_amount
                        paid_at = datetime(yr, mo, contract.payment_day, 15, 0, tzinfo=timezone.utc)
                        proof_url = f"/uploads/payments/{invoice_code}_receipt.jpg"
                else:
                    if idx_c in (0, 4):
                        inv_status = InvoiceStatus.PENDING_CONFIRM
                        paid_amount = Decimal("0.00")
                        paid_at = None
                        proof_url = f"/uploads/payments/{invoice_code}_pending.jpg"
                    elif idx_c == 1:
                        inv_status = InvoiceStatus.PAID
                        paid_amount = total_amount
                        paid_at = datetime(yr, mo, contract.payment_day, 9, 20, tzinfo=timezone.utc)
                        proof_url = f"/uploads/payments/{invoice_code}_receipt.jpg"
                    else:
                        inv_status = InvoiceStatus.UNPAID
                        paid_amount = Decimal("0.00")
                        paid_at = None
                        proof_url = None

                db.add(
                    Invoice(
                        invoice_code=invoice_code,
                        contract_id=contract.id,
                        room_id=room.id,
                        tenant_id=contract.tenant_id,
                        month=month_str,
                        rent_amount=contract.monthly_rent,
                        elec_amount=elec_amount,
                        water_amount=water_amount,
                        service_amount=service_amount,
                        other_fees=Decimal("0.00"),
                        discount=Decimal("0.00"),
                        total_amount=total_amount,
                        paid_amount=paid_amount,
                        status=inv_status,
                        due_date=due_dt,
                        qr_url=qr_url,
                        payment_proof_url=proof_url,
                        paid_at=paid_at,
                    )
                )
    db.flush()

    # 10. Expenses (Chi phí vận hành 3 tháng)
    expenses_spec = [
        {"property_id": prop_cg.id, "room_id": None, "category": ExpenseCategory.SALARY, "amount": Decimal("9500000.00"), "offset_months": -2, "day": 28, "description": "Trả lương tháng cho quản lý khu trọ Cầu Giấy", "created_by": landlord.id},
        {"property_id": prop_cg.id, "room_id": None, "category": ExpenseCategory.COMMON_UTILITY, "amount": Decimal("1450000.00"), "offset_months": -2, "day": 15, "description": "Tiền điện hành lang, bơm nước và internet tổng khu Cầu Giấy", "created_by": staff1.id},
        {"property_id": prop_md.id, "room_id": None, "category": ExpenseCategory.SALARY, "amount": Decimal("8500000.00"), "offset_months": -1, "day": 28, "description": "Trả lương kế toán & kỹ thuật Chung cư mini Mỹ Đình", "created_by": landlord.id},
        {"property_id": prop_cg.id, "room_id": rooms_cg["P302"].id, "category": ExpenseCategory.REPAIR, "amount": Decimal("2300000.00"), "offset_months": -1, "day": 18, "description": "Vật tư chống thấm và sửa đường ống phòng P302", "created_by": staff1.id},
        {"property_id": prop_md.id, "room_id": rooms_md["M402"].id, "category": ExpenseCategory.REPAIR, "amount": Decimal("1650000.00"), "offset_months": 0, "day": 4, "description": "Bảo dưỡng, nạp gas và thay tụ điều hòa phòng M402", "created_by": staff2.id},
        {"property_id": prop_cg.id, "room_id": None, "category": ExpenseCategory.ASSET_PURCHASE, "amount": Decimal("2400000.00"), "offset_months": 0, "day": 6, "description": "Bổ sung 4 bình chữa cháy bột ABC và đèn thoát hiểm", "created_by": landlord.id},
        {"property_id": prop_md.id, "room_id": None, "category": ExpenseCategory.OTHER, "amount": Decimal("600000.00"), "offset_months": 0, "day": 8, "description": "Thuê vệ sinh công nghiệp khu vực thang máy và sảnh tầng 1", "created_by": staff2.id},
    ]
    for exp in expenses_spec:
        yr, mo = _shift_month(today, exp["offset_months"])
        exp_date = date(yr, mo, min(exp["day"], 28))
        exists_exp = db.scalar(
            select(Expense).where(
                Expense.property_id == exp["property_id"],
                Expense.expense_date == exp_date,
                Expense.description == exp["description"],
            )
        )
        if not exists_exp:
            db.add(
                Expense(
                    property_id=exp["property_id"],
                    room_id=exp["room_id"],
                    category=exp["category"],
                    amount=exp["amount"],
                    expense_date=exp_date,
                    description=exp["description"],
                    created_by=exp["created_by"],
                )
            )
    db.flush()

    # 11. Support Tickets (5 ticket báo hỏng & hỗ trợ đủ trạng thái)
    tickets_spec = [
        {
            "ticket_code": "TK-2026-001",
            "property_id": prop_cg.id,
            "room_id": rooms_cg["P101"].id,
            "tenant_id": tenants[0].id,
            "category": TicketCategory.MAINTENANCE,
            "priority": TicketPriority.HIGH,
            "title": "Điều hòa phòng P101 bị chảy nước dàn lạnh",
            "description": "Khi bật chế độ làm lạnh khoảng 30 phút thì nước nhỏ giọt xuống bàn làm việc, nhờ kỹ thuật kiểm tra ống thoát nước.",
            "images_json": ["/uploads/tickets/tk001_ac_leak.jpg"],
            "status": TicketStatus.OPEN,
            "assigned_to": staff1.id,
            "resolution_note": None,
            "tenant_rating": None,
        },
        {
            "ticket_code": "TK-2026-002",
            "property_id": prop_md.id,
            "room_id": rooms_md["M201"].id,
            "tenant_id": tenants[3].id,
            "category": TicketCategory.MAINTENANCE,
            "priority": TicketPriority.URGENT,
            "title": "Rò rỉ ống xả dưới chậu rửa mặt nhà vệ sinh",
            "description": "Khớp nối ống thoát nước bị lỏng gây rò nước ra sàn nhà vệ sinh mỗi khi mở vòi.",
            "images_json": ["/uploads/tickets/tk002_sink_pipe.jpg"],
            "status": TicketStatus.IN_PROGRESS,
            "assigned_to": staff2.id,
            "resolution_note": "Kỹ thuật đã tiếp nhận và hẹn 17h30 chiều nay thay xi-phông mới.",
            "tenant_rating": None,
        },
        {
            "ticket_code": "TK-2026-003",
            "property_id": prop_cg.id,
            "room_id": rooms_cg["P102"].id,
            "tenant_id": tenants[1].id,
            "category": TicketCategory.BILLING,
            "priority": TicketPriority.MEDIUM,
            "title": "Đề nghị đối soát lại chỉ số nước tháng trước",
            "description": "Tháng vừa rồi mình đi công tác 1 tuần nhưng tiền nước tăng nhẹ so với tháng trước, nhờ quản lý gửi lại ảnh đồng hồ.",
            "images_json": [],
            "status": TicketStatus.RESOLVED,
            "assigned_to": staff1.id,
            "resolution_note": "Đã gửi ảnh chụp đồng hồ nước có dấu thời gian, chỉ số khớp thực tế và khách đã xác nhận.",
            "tenant_rating": None,
        },
        {
            "ticket_code": "TK-2026-004",
            "property_id": prop_md.id,
            "room_id": rooms_md["M202"].id,
            "tenant_id": tenants[4].id,
            "category": TicketCategory.SECURITY,
            "priority": TicketPriority.LOW,
            "title": "Làm lại thẻ từ mở cổng tầng 1",
            "description": "Thẻ từ cũ bị nứt lớp nhựa bên ngoài nên thỉnh thoảng quẹt không nhận, xin cấp lại thẻ mới.",
            "images_json": [],
            "status": TicketStatus.CLOSED,
            "assigned_to": staff2.id,
            "resolution_note": "Đã cấp lại thẻ từ mới và xóa mã thẻ cũ trên đầu đọc vân tay.",
            "tenant_rating": 5,
        },
        {
            "ticket_code": "TK-2026-005",
            "property_id": prop_cg.id,
            "room_id": rooms_cg["P201"].id,
            "tenant_id": tenants[2].id,
            "category": TicketCategory.CONTRACT,
            "priority": TicketPriority.MEDIUM,
            "title": "Đăng ký bổ sung thông tin tạm trú online",
            "description": "Nhờ quản lý hỗ trợ cập nhật tình trạng đăng ký tạm trú trên cổng VNeID để làm hồ sơ công ty.",
            "images_json": ["/uploads/tickets/tk005_cccd_note.jpg"],
            "status": TicketStatus.OPEN,
            "assigned_to": staff1.id,
            "resolution_note": None,
            "tenant_rating": None,
        },
    ]
    for tk in tickets_spec:
        existing_tk = db.scalar(
            select(SupportTicket).where(SupportTicket.ticket_code == tk["ticket_code"])
        )
        if not existing_tk:
            db.add(SupportTicket(**tk))
    db.flush()

    # 12. Notifications
    notifications_spec = [
        {
            "user_id": landlord.id,
            "title": "Có hóa đơn chờ duyệt thanh toán",
            "message": "Phòng P101 và M202 vừa tải lên minh chứng chuyển khoản VietQR tháng hiện tại.",
            "type": NotificationType.PAYMENT,
            "is_read": False,
            "link_url": "/admin/invoices",
        },
        {
            "user_id": staff1.id,
            "title": "Yêu cầu sửa chữa mới tại P101",
            "message": "Khách thuê Phạm Anh Tuấn báo điều hòa phòng P101 bị chảy nước dàn lạnh.",
            "type": NotificationType.TICKET,
            "is_read": False,
            "link_url": "/admin/tickets",
        },
        {
            "user_id": tenant_users[1].id,
            "title": "Hợp đồng sắp hết hạn",
            "message": "Hợp đồng HD-CG-102 của phòng P102 còn 15 ngày sẽ hết hạn. Vui lòng liên hệ quản lý để gia hạn.",
            "type": NotificationType.CONTRACT,
            "is_read": True,
            "link_url": "/tenant/contract",
        },
        {
            "user_id": tenant_users[2].id,
            "title": "Nhắc thanh toán hóa đơn quá hạn",
            "message": "Hóa đơn tháng trước của phòng P201 đã quá hạn thanh toán. Vui lòng quét mã VietQR để hoàn tất.",
            "type": NotificationType.INVOICE,
            "is_read": False,
            "link_url": "/tenant/invoices",
        },
    ]
    for notif in notifications_spec:
        exists_notif = db.scalar(
            select(Notification).where(
                Notification.user_id == notif["user_id"],
                Notification.title == notif["title"],
            )
        )
        if not exists_notif:
            db.add(Notification(**notif))
    db.flush()

    # 13. Audit Logs
    audit_spec = [
        {
            "user_id": landlord.id,
            "action": "SEED_INITIALIZE",
            "entity_type": "system",
            "entity_id": "smartrent",
            "details_json": {"source": "app.utils.seed", "properties": 2, "rooms": 12},
            "ip_address": "127.0.0.1",
        },
        {
            "user_id": staff1.id,
            "action": "CREATE_CONTRACT",
            "entity_type": "contracts",
            "entity_id": "HD-CG-101",
            "details_json": {"room": "P101", "monthly_rent": 3800000},
            "ip_address": "127.0.0.1",
        },
        {
            "user_id": staff2.id,
            "action": "RESOLVE_TICKET",
            "entity_type": "support_tickets",
            "entity_id": "TK-2026-004",
            "details_json": {"room": "M202", "status": "CLOSED"},
            "ip_address": "127.0.0.1",
        },
    ]
    for log_item in audit_spec:
        exists_log = db.scalar(
            select(AuditLog).where(
                AuditLog.action == log_item["action"],
                AuditLog.entity_type == log_item["entity_type"],
                AuditLog.entity_id == log_item["entity_id"],
            )
        )
        if not exists_log:
            db.add(AuditLog(**log_item))

    db.commit()
    return get_table_counts(db)


def get_table_counts(db: Session) -> dict[str, int]:
    """Return record counts for all 13 database tables."""
    models = [
        ("users", User),
        ("properties", Property),
        ("staff_assignments", StaffAssignment),
        ("rooms", Room),
        ("assets", Asset),
        ("tenants", Tenant),
        ("contracts", Contract),
        ("utility_readings", UtilityReading),
        ("invoices", Invoice),
        ("expenses", Expense),
        ("support_tickets", SupportTicket),
        ("notifications", Notification),
        ("audit_logs", AuditLog),
    ]
    return {
        table_name: int(db.scalar(select(func.count()).select_from(model_cls)) or 0)
        for table_name, model_cls in models
    }


def main() -> None:
    with SessionLocal() as db:
        counts = seed_all(db)
    print("=== SmartRent Seed Data Summary ===")
    for table_name, count in counts.items():
        print(f"  {table_name:<20}: {count}")


if __name__ == "__main__":
    main()
