# Kiến trúc Hệ thống Quản lý Nhà trọ Chuyên nghiệp (SmartRent)

Tài liệu này là đặc tả kiến trúc chuẩn (Single Source of Truth) cho toàn bộ hệ thống **SmartRent — Boarding House Management System** theo mô hình monorepo.

---

## 1. Tổng quan & Sơ đồ Kiến trúc Tổng thể

### 1.1. Sơ đồ Kiến trúc (System Architecture)

```mermaid
flowchart TB
    subgraph Client["Client Tier (Browser SPA)"]
        FE["React 18 + TypeScript + Vite\nTailwind CSS + shadcn/ui\nReact Router + Axios + Recharts + RHF/Zod"]
    end

    subgraph API["Application Tier (FastAPI / Python 3.11+)"]
        CORS["CORS Middleware & Request Context"]
        ERR["Global Exception Handlers\n(Unified Error Envelope)"]
        ROUTER["RESTful API Routers (/api/v1/...)"]
        RBAC["RBAC & Property Scope Guard\n(JWT python-jose + Passlib bcrypt)"]
        SERVICE["Business Service Layer\n(Transactions, VietQR, Audit, Billing)"]
        MODELS["ORM Models & Repositories\n(SQLAlchemy 2.0 + Pydantic v2)"]
    end

    subgraph Storage["Data & File Tier"]
        DB[("SQLite (Dev)\nPostgreSQL (Prod)\nvia DATABASE_URL + Alembic")]
        UPLOADS["Local Storage (/uploads)\nhoặc S3-compatible Object Storage"]
        VIETQR["VietQR / Napas247\nPayload & QR Generator"]
    end

    FE -->|"HTTPS / JSON (Bearer JWT)"| CORS
    CORS --> ROUTER
    ROUTER --> RBAC
    RBAC --> SERVICE
    SERVICE --> MODELS
    MODELS --> DB
    SERVICE --> UPLOADS
    SERVICE --> VIETQR
    ROUTER -.->|"Exception"| ERR
    ERR -.->|"Unified JSON Error"| FE
```

### 1.2. Nguyên tắc Phân lớp Backend (3-Layer Architecture)

Mỗi tính năng backend tuân thủ chặt chẽ 3 lớp tách biệt, không viết truy vấn DB hay logic nghiệp vụ trực tiếp trong tầng HTTP:

1. **Router / Controller (`app/api/v1/`)**: Tiếp nhận HTTP request, xác thực token/role ở tầng dependency, validate input bằng Pydantic v2 schemas, gọi Service và trả về `ApiResponse`.
2. **Service (`app/services/`)**: Chứa toàn bộ logic nghiệp vụ (tính tiền điện nước bậc thang/đơn giá, sinh hóa đơn hàng loạt, tạo VietQR, kiểm tra chuyển trạng thái phòng/hợp đồng, ghi `AuditLog`), điều phối transaction (`commit`/`rollback`), và ném `AppException` nghiệp vụ.
3. **Model / Data Access (`app/models/`, `app/core/database.py`)**: Định nghĩa SQLAlchemy 2.0 declarative models, ràng buộc toàn vẹn (`PK`, `FK`, `UNIQUE`, `CHECK`), và quản lý phiên làm việc thông qua `DATABASE_URL` (chuyển đổi linh hoạt giữa SQLite và PostgreSQL bằng Alembic migrations).

### 1.3. Cấu trúc Thư mục Monorepo

```text
quanlynhatro/
├── .env.example                 # Biến môi trường mẫu cho toàn monorepo
├── .gitignore                   # Quy tắc loại trừ artifact Python, Node, DB, .env
├── ARCHITECTURE.md              # Tài liệu kiến trúc chuẩn toàn hệ thống
├── backend/
│   ├── alembic/                 # Cấu hình và lịch sử migration DB (Alembic)
│   │   ├── versions/
│   │   └── env.py
│   ├── app/
│   │   ├── api/
│   │   │   ├── deps.py          # Dependency injection (DBSession, CurrentUser, RoleGuard)
│   │   │   └── v1/
│   │   │       ├── router.py    # Tổng hợp tất cả v1 routers
│   │   │       └── health.py    # Endpoint GET /api/v1/health
│   │   ├── core/
│   │   │   ├── config.py        # Pydantic Settings đọc biến môi trường
│   │   │   ├── database.py      # SQLAlchemy 2.0 engine, SessionLocal, Base
│   │   │   ├── exceptions.py    # AppException và Global Exception Handlers
│   │   │   └── security.py      # UserRole enum, bcrypt hashing, JWT encode/decode
│   │   ├── models/              # SQLAlchemy 2.0 ORM entities + TimestampMixin
│   │   ├── schemas/             # Pydantic v2 Request/Response DTOs
│   │   ├── services/            # Business logic & transaction orchestration
│   │   ├── utils/               # Helper response chuẩn hóa, formatters, VietQR builder
│   │   └── main.py              # Entrypoint FastAPI, CORS, lifespan, static /uploads
│   ├── tests/                   # Pytest unit & integration tests
│   ├── uploads/                 # Lưu ảnh đồng hồ điện/nước, CCCD, biên bản bàn giao, ticket
│   ├── alembic.ini
│   ├── requirements.txt
│   └── .env.example
└── frontend/
    ├── src/
    │   ├── components/
    │   │   └── ui/              # shadcn/ui primitives (Button, Card, Badge, ...)
    │   ├── hooks/               # Custom React hooks (useHealthCheck, ...)
    │   ├── layouts/             # Layout vỏ ứng dụng (AdminShell, TenantPortalShell, SystemShell)
    │   ├── pages/
    │   │   ├── admin/           # Giao diện quản trị Chủ trọ & Nhân viên
    │   │   └── tenant/          # Giao diện Cổng Khách thuê
    │   ├── services/            # Axios client & API service modules
    │   ├── stores/              # State toàn cục (Auth context / workspace store)
    │   ├── types/               # TypeScript interfaces khớp API Contract
    │   ├── utils/               # cn(), formatters tiền tệ VND, ngày giờ vi-VN
    │   ├── App.tsx
    │   ├── index.css            # Tailwind v4 + Design System CSS Variables
    │   └── main.tsx
    ├── components.json          # Cấu hình shadcn/ui CLI
    ├── index.html
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    └── .env.example
```

---

## 2. Hệ thống Phân quyền 3 Vai trò (RBAC)

Hệ thống áp dụng kiểm soát truy cập theo vai trò (**Role-Based Access Control**) kết hợp kiểm soát phạm vi dữ liệu (**Scope & Ownership Guard**):

| Vai trò (`UserRole`) | Mô tả & Phạm vi Truy cập | Nguyên tắc Bảo mật |
| :--- | :--- | :--- |
| **`LANDLORD`** (Chủ trọ) | Toàn quyền trên toàn bộ hệ thống. Quản lý đa cơ sở nhà trọ, cấu hình bảng giá dịch vụ & tài khoản VietQR, tạo/phân công nhân viên (`STAFF`), xem báo cáo doanh thu tổng hợp và toàn bộ nhật ký thao tác (`Audit Log`). | Không giới hạn cơ sở; mọi thay đổi cấu hình nhạy cảm và dữ liệu tài chính đều được ghi vào `audit_logs`. |
| **`STAFF`** (Nhân viên vận hành) | Quản lý vận hành hàng ngày **chỉ trên các cơ sở nhà trọ được Chủ trọ phân công** qua bảng `property_staffs`. Có quyền thao tác phòng, tài sản, khách thuê, hợp đồng, chốt chỉ số điện-nước, phát hành/thu tiền hóa đơn, lập phiếu thu-chi vận hành và xử lý ticket báo hỏng trong cơ sở phụ trách. | Mọi truy vấn và thao tác ghi bắt buộc đi qua `PropertyScopeGuard`: từ chối (`403 Forbidden`) nếu `property_id` không nằm trong danh sách `assigned_property_ids`. Không được xóa cơ sở, không được quản lý nhân viên hay xem báo cáo tổng toàn hệ thống. |
| **`TENANT`** (Khách thuê) | Chỉ truy cập **Cổng Khách thuê (`/tenant/...`)**. Chỉ đọc và tương tác trên dữ liệu thuộc chính hợp đồng và phòng đang thuê của bản thân (Row-level ownership). | Mọi API cổng khách thuê lọc theo `current_user.tenant_id`. Tuyệt đối không truy cập được các endpoint `/api/v1/admin/...` hoặc dữ liệu của khách thuê/phòng khác. |

### 2.1. Ma trận Phân quyền Chi tiết (Permission Matrix)

| Module / Nghiệp vụ | `LANDLORD` | `STAFF` (Theo cơ sở gán) | `TENANT` (Chính chủ) |
| :--- | :---: | :---: | :---: |
| Tạo / Sửa / Xóa cơ sở nhà trọ (`Properties`) | Toàn quyền | Chỉ xem cơ sở được gán | Không |
| Quản lý tầng, phòng, trạng thái phòng | Toàn quyền | Tạo / Sửa trong cơ sở gán | Xem phòng đang thuê |
| Cấu hình giá điện, nước, dịch vụ, ngân hàng VietQR | Toàn quyền | Chỉ xem | Chỉ xem đơn giá áp dụng |
| Tạo tài khoản & phân quyền `STAFF` | Toàn quyền | Không | Không |
| Xem Nhật ký thao tác (`Audit Logs`) | Toàn hệ thống | Không | Không |
| Quản lý tài sản phòng & biên bản bàn giao | Toàn quyền | Tạo / Cập nhật / Bàn giao | Xem & xác nhận biên bản |
| Quản lý khách thuê, đặt cọc, hợp đồng | Toàn quyền | Tạo / Gia hạn / Thanh lý | Xem hợp đồng của mình |
| Ghi chỉ số điện-nước & phát hành hóa đơn | Toàn quyền | Ghi chỉ số / Phát hành / Thu | Xem chỉ số & hóa đơn + VietQR |
| Báo cáo Thu-Chi & Doanh thu tổng hợp | Toàn bộ cơ sở | Lập phiếu thu-chi tại cơ sở gán | Không |
| Ticket hỗ trợ / Báo hỏng & Thông báo | Toàn quyền | Tiếp nhận & xử lý tại cơ sở gán | Tạo ticket & theo dõi tiến độ |

### 2.2. Luồng Xác thực JWT

- Mật khẩu băm bằng **bcrypt** thông qua `passlib`.
- Khi đăng nhập thành công (`POST /api/v1/auth/login`), Backend cấp cặp `access_token` (ngắn hạn, mặc định 60 phút) và `refresh_token` (7 ngày).
- Payload `access_token` chứa các claims tối thiểu: `sub` (`user_id`), `role` (`LANDLORD | STAFF | TENANT`), `assigned_property_ids` (danh sách `property_id` đối với `STAFF`), `exp`, `iat`.

---

## 3. Danh sách 7 Module Nghiệp vụ Cốt lõi & Mô hình Dữ liệu

Hệ thống được chia thành 7 module nghiệp vụ liên kết chặt chẽ với nhau qua khóa ngoại (`FK`) và ràng buộc toàn vẹn:

### Module 1: Đa nhà trọ & Phòng (`Properties & Rooms`)
- **Nghiệp vụ**: Chủ trọ vận hành nhiều cơ sở/tòa nhà độc lập, phân chia theo tầng, cấu hình đơn giá dịch vụ mặc định (điện, nước, rác, internet, gửi xe) và thông tin ngân hàng nhận tiền VietQR riêng cho từng cơ sở hoặc dùng chung toàn hệ thống.
- **Bảng cốt lõi**:
  - `properties`: `id (PK)`, `landlord_id (FK -> users)`, `code (UNIQUE)`, `name`, `address`, `bank_bin`, `bank_account_no`, `bank_account_name`, `is_active`.
  - `floors`: `id (PK)`, `property_id (FK -> properties)`, `name`, `sort_order`.
  - `rooms`: `id (PK)`, `property_id (FK)`, `floor_id (FK)`, `room_number`, `area_sqm`, `max_occupants`, `base_rent`, `status` (`AVAILABLE | DEPOSITED | OCCUPIED | MAINTENANCE`), `UNIQUE(property_id, room_number)`.
  - `service_configs`: `id (PK)`, `property_id (FK)`, `name`, `unit`, `pricing_type` (`FIXED | PER_UNIT | PER_PERSON`), `unit_price`.

### Module 2: Nhân viên & Nhật ký thao tác (`Staff & Audit Logs`)
- **Nghiệp vụ**: Phân quyền nhân viên theo từng cơ sở; mọi hành động thay đổi trạng thái nhạy cảm (đổi giá, hủy hóa đơn, thanh lý hợp đồng, xác nhận thanh toán, sửa chỉ số điện nước) đều ghi nhận bất biến (immutable).
- **Bảng cốt lõi**:
  - `users`: `id (PK)`, `username (UNIQUE)`, `email (UNIQUE)`, `phone`, `full_name`, `password_hash`, `role` (`LANDLORD | STAFF | TENANT`), `is_active`.
  - `property_staffs`: `id (PK)`, `property_id (FK)`, `staff_id (FK -> users)`, `assigned_at`, `UNIQUE(property_id, staff_id)`.
  - `audit_logs`: `id (PK)`, `actor_id (FK -> users)`, `actor_role`, `property_id (FK, nullable)`, `action`, `entity_type`, `entity_id`, `old_values (JSON)`, `new_values (JSON)`, `ip_address`, `created_at` (chỉ cho phép `INSERT`, không cho phép sửa/xóa).

### Module 3: Tài sản & Bàn giao (`Assets & Handover`)
- **Nghiệp vụ**: Theo dõi trang thiết bị gắn liền từng phòng (điều hòa, nóng lạnh, giường, tủ, khóa vân tay), tình trạng hiện tại, giá trị bồi thường và lập biên bản bàn giao có ảnh minh chứng khi nhận phòng (`CHECK_IN`) hoặc trả phòng (`CHECK_OUT`).
- **Bảng cốt lõi**:
  - `room_assets`: `id (PK)`, `room_id (FK)`, `name`, `serial_number`, `quantity`, `condition` (`GOOD | NORMAL | DAMAGED | LOST`), `compensation_value`.
  - `asset_handovers`: `id (PK)`, `contract_id (FK)`, `room_id (FK)`, `handover_type` (`CHECK_IN | CHECK_OUT`), `handover_date`, `staff_id (FK)`, `tenant_confirmed`, `notes`.
  - `asset_handover_items`: `id (PK)`, `handover_id (FK)`, `asset_id (FK)`, `condition_at_handover`, `damage_fee`, `photo_url`.

### Module 4: Khách thuê & Hợp đồng (`Tenants & Contracts`)
- **Nghiệp vụ**: Quản lý hồ sơ khách thuê (CCCD, ảnh mặt trước/sau, thông tin tạm trú, liên hệ khẩn cấp), quản lý tiền đặt cọc giữ phòng, lập hợp đồng thuê, danh sách thành viên ở ghép, gia hạn và thanh lý hợp đồng (tự động quyết toán cọc & hoàn trả phòng về `AVAILABLE`).
- **Bảng cốt lõi**:
  - `tenants`: `id (PK)`, `user_id (FK -> users, nullable)`, `full_name`, `phone`, `id_card_no (UNIQUE)`, `id_card_front_url`, `id_card_back_url`, `permanent_address`, `residence_registered (BOOLEAN)`.
  - `deposits`: `id (PK)`, `room_id (FK)`, `tenant_id (FK)`, `amount`, `status` (`HELD | CONVERTED | REFUNDED | FORFEITED`), `deposited_at`.
  - `contracts`: `id (PK)`, `contract_code (UNIQUE)`, `property_id (FK)`, `room_id (FK)`, `primary_tenant_id (FK)`, `start_date`, `end_date`, `monthly_rent`, `deposit_amount`, `payment_due_day`, `status` (`DRAFT | ACTIVE | EXPIRING | TERMINATED | LIQUIDATED`).
  - `contract_members`: `id (PK)`, `contract_id (FK)`, `tenant_id (FK)`, `is_primary`, `joined_at`, `left_at`.

### Module 5: Điện-Nước & Hóa đơn kèm VietQR (`Utilities & Billing with VietQR`)
- **Nghiệp vụ**: Ghi nhận chỉ số điện-nước định kỳ hàng tháng (kiểm tra `current_index >= previous_index`, lưu ảnh đồng hồ), tự động tổng hợp hóa đơn tiền phòng + điện + nước + dịch vụ + phát sinh/khấu trừ, sinh mã **VietQR (chuẩn Napas247)** động theo đúng số tiền còn nợ và nội dung chuyển khoản định danh (`SMR <INVOICE_CODE>`).
- **Bảng cốt lõi**:
  - `utility_readings`: `id (PK)`, `room_id (FK)`, `billing_month` (`YYYY-MM`), `electric_prev`, `electric_curr`, `water_prev`, `water_curr`, `electric_photo_url`, `water_photo_url`, `recorded_by (FK)`, `CHECK(electric_curr >= electric_prev)`, `CHECK(water_curr >= water_prev)`, `UNIQUE(room_id, billing_month)`.
  - `invoices`: `id (PK)`, `invoice_code (UNIQUE)`, `property_id (FK)`, `room_id (FK)`, `contract_id (FK)`, `billing_month`, `total_amount`, `paid_amount`, `due_date`, `status` (`DRAFT | ISSUED | PARTIALLY_PAID | PAID | OVERDUE | CANCELLED`), `vietqr_url`, `payment_proof_url`.
  - `invoice_items`: `id (PK)`, `invoice_id (FK)`, `item_type` (`RENT | ELECTRIC | WATER | SERVICE | ADJUSTMENT`), `description`, `quantity`, `unit_price`, `amount`.

### Module 6: Thu-Chi & Doanh thu (`Finance & Revenue Analytics`)
- **Nghiệp vụ**: Hạch toán mọi dòng tiền thực thu (tiền phòng, cọc, bồi thường) và thực chi (sửa chữa điện nước, bảo trì cơ sở, hoàn cọc) theo từng cơ sở và toàn hệ thống; cung cấp dữ liệu biểu đồ doanh thu, tỷ lệ lấp đầy phòng (`occupancy_rate`) và công nợ quá hạn cho Dashboard (`Recharts`).
- **Bảng cốt lõi**:
  - `transactions`: `id (PK)`, `transaction_code (UNIQUE)`, `property_id (FK)`, `invoice_id (FK, nullable)`, `ticket_id (FK, nullable)`, `tx_type` (`INCOME | EXPENSE`), `category`, `amount`, `payment_method` (`BANK_TRANSFER | VIETQR | CASH`), `occurred_at`, `created_by (FK)`, `notes`.

### Module 7: Cổng khách thuê & Ticket hỗ trợ/báo hỏng (`Tenant Portal & Support Tickets`)
- **Nghiệp vụ**: Không gian tự phục vụ cho khách thuê xem hợp đồng, hóa đơn, quét mã VietQR nộp tiền, tải biên lai chuyển khoản lên để nhân viên đối soát, nhận thông báo chung từ ban quản lý và gửi yêu cầu sửa chữa/báo hỏng kèm hình ảnh.
- **Bảng cốt lõi**:
  - `tickets`: `id (PK)`, `ticket_code (UNIQUE)`, `property_id (FK)`, `room_id (FK)`, `reporter_id (FK -> users)`, `assigned_to (FK -> users, nullable)`, `category` (`ELECTRICAL | PLUMBING | APPLIANCE | SECURITY | OTHER`), `priority` (`LOW | MEDIUM | HIGH | URGENT`), `title`, `description`, `status` (`OPEN | IN_PROGRESS | RESOLVED | CLOSED`), `repair_cost`.
  - `ticket_attachments`: `id (PK)`, `ticket_id (FK)`, `file_url`, `uploaded_by (FK)`.
  - `ticket_comments`: `id (PK)`, `ticket_id (FK)`, `author_id (FK)`, `content`, `created_at`.
  - `announcements`: `id (PK)`, `property_id (FK, nullable)`, `title`, `content`, `published_by (FK)`, `published_at`.

---

## 4. Quy ước Đặt tên API, Định dạng Response Chuẩn & Xử lý Lỗi

### 4.1. Quy ước URL & RESTful Endpoints (`/api/v1/...`)

- Mọi endpoint nằm dưới prefix `/api/v1`.
- Tên tài nguyên dùng **danh từ số nhiều, viết thường, phân cách bằng dấu gạch ngang (`kebab-case`)**.
- Tham số phân trang, tìm kiếm, sắp xếp chuẩn hóa: `?page=1&page_size=20&search=...&property_id=...&sort_by=created_at&sort_order=desc`.

| Nhóm API | Prefix chuẩn | Ví dụ Endpoint tiêu biểu |
| :--- | :--- | :--- |
| System Health | `/api/v1/health` | `GET /api/v1/health` |
| Auth & Profile | `/api/v1/auth` | `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `GET /api/v1/auth/me` |
| Đa nhà trọ & Phòng | `/api/v1/properties`, `/api/v1/rooms` | `GET /api/v1/properties/{id}/rooms`, `PATCH /api/v1/rooms/{id}/status` |
| Nhân viên & Audit | `/api/v1/staffs`, `/api/v1/audit-logs` | `POST /api/v1/staffs/{id}/assign-properties`, `GET /api/v1/audit-logs` |
| Tài sản & Bàn giao | `/api/v1/room-assets`, `/api/v1/handovers` | `POST /api/v1/contracts/{id}/handovers` |
| Khách thuê & Hợp đồng | `/api/v1/tenants`, `/api/v1/contracts` | `POST /api/v1/contracts/{id}/terminate`, `POST /api/v1/contracts/{id}/renew` |
| Điện-Nước & Hóa đơn | `/api/v1/utility-readings`, `/api/v1/invoices` | `POST /api/v1/invoices/generate-monthly`, `GET /api/v1/invoices/{id}/vietqr` |
| Thu-Chi & Thống kê | `/api/v1/transactions`, `/api/v1/analytics` | `GET /api/v1/analytics/revenue-summary` |
| Cổng Khách thuê | `/api/v1/tenant-portal` | `GET /api/v1/tenant-portal/my-invoices`, `POST /api/v1/tenant-portal/tickets` |
| Ticket Hỗ trợ | `/api/v1/tickets` | `PATCH /api/v1/tickets/{id}/status`, `POST /api/v1/tickets/{id}/comments` |

### 4.2. Định dạng Response JSON Chuẩn

**Thành công (Single Object / Action):**
```json
{
  "success": true,
  "message": "Lấy trạng thái hệ thống thành công",
  "data": {
    "status": "healthy",
    "service": "SmartRent API",
    "version": "1.0.0",
    "environment": "development",
    "database": "connected",
    "database_dialect": "sqlite",
    "timestamp": "2026-12-16T14:00:00Z"
  }
}
```

**Thành công (Danh sách có Phân trang):**
```json
{
  "success": true,
  "message": "Lấy danh sách thành công",
  "data": {
    "items": [],
    "meta": {
      "page": 1,
      "page_size": 20,
      "total_items": 0,
      "total_pages": 0
    }
  }
}
```

### 4.3. Định dạng Lỗi Thống nhất & Bảng Mã Lỗi

Mọi lỗi từ Validation (`422`), Nghiệp vụ (`400`, `401`, `403`, `404`, `409`), đến Lỗi hệ thống (`500`) đều đi qua Global Exception Handler và trả về cấu trúc duy nhất (tuyệt đối không lộ stack trace ra client):

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu đầu vào không hợp lệ",
    "details": [
      {
        "field": "electric_curr",
        "reason": "Chỉ số điện mới phải lớn hơn hoặc bằng chỉ số cũ"
      }
    ]
  }
}
```

| HTTP Status | Application `error.code` | Ngữ cảnh áp dụng |
| :--- | :--- | :--- |
| `400` | `BAD_REQUEST` | Tham số hoặc chuyển đổi trạng thái nghiệp vụ không hợp lệ |
| `401` | `UNAUTHORIZED` | Thiếu JWT, token hết hạn hoặc chữ ký không hợp lệ |
| `403` | `FORBIDDEN` | Vai trò không đủ quyền hoặc `STAFF` truy cập cơ sở ngoài phạm vi gán |
| `404` | `NOT_FOUND` | Không tìm thấy tài nguyên hoặc endpoint |
| `409` | `CONFLICT` | Trùng mã phòng/CCCD, phòng đã có hợp đồng hiệu lực, chốt điện-nước trùng tháng |
| `422` | `VALIDATION_ERROR` | Lỗi ràng buộc kiểu dữ liệu, định dạng từ Pydantic v2 |
| `500` | `INTERNAL_ERROR` | Lỗi hệ thống không mong muốn (log chi tiết phía server, ẩn khỏi response) |
