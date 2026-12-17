# SmartRent — Hệ thống Quản lý Nhà trọ & Chung cư mini Chuyên nghiệp

SmartRent là nền tảng SaaS toàn diện giúp chủ trọ, nhân viên vận hành và khách thuê quản lý trọn vẹn vòng đời thuê phòng tại Việt Nam: từ quản lý đa cơ sở, tài sản, hợp đồng điện tử, chốt chỉ số điện nước, phát hành hóa đơn **VietQR**, đối soát thu chi đến **Cổng Khách thuê (Tenant Portal)** và hệ thống xử lý sự cố (Ticket) 2 chiều.

---

## 1. Tính năng nổi bật

### Phân quyền 3 vai trò (RBAC) & Bảo mật
- **Chủ trọ (`LANDLORD`)**: Toàn quyền trên tất cả khu trọ, quản lý nhân viên, ma trận phân quyền chi tiết theo cơ sở, xem Nhật ký thao tác (Audit Log), báo cáo tài chính hợp nhất.
- **Nhân viên (`STAFF`)**: Chỉ truy cập dữ liệu thuộc các khu trọ được phân công (`staff_assignments`) và bị giới hạn các màn hình quản trị nhân sự/audit log.
- **Khách thuê (`TENANT`)**: Cổng tự phục vụ tối ưu cho cả **Mobile (Bottom Navigation)** và **Desktop**, cách ly dữ liệu chống IDOR nghiêm ngặt (lấy `user_id` trực tiếp từ JWT).

### Nghiệp vụ Quản trị (`Admin / Staff`)
- **Dashboard Tổng quan**: 4 thẻ KPI (Doanh thu thực thu, Công nợ, Lợi nhuận ròng, Tỷ lệ lấp đầy), biểu đồ cột Doanh thu - Chi phí - Lợi nhuận 6 tháng, biểu đồ tròn cơ cấu phòng và danh sách cảnh báo "Cần xử lý ngay".
- **Đa khu trọ & Sơ đồ phòng trực quan**: Chế độ Visual Room Grid theo tầng + Table View, tạo nhanh hàng loạt phòng, cấu hình thông tin ngân hàng tạo VietQR và đơn giá điện/nước mặc định.
- **Khách thuê & Hợp đồng**: Quản lý CCCD (lightbox ảnh), tạm trú, tạo hợp đồng 4 bước tự động chụp snapshot bàn giao tài sản, **In / PDF Hợp đồng chuẩn Việt Nam**, gia hạn & thanh lý quyết toán tiền cọc tự động (`Cọc - Công nợ - Khấu trừ = Hoàn trả`).
- **Chốt Điện - Nước & Hóa đơn VietQR**: Bảng nhập chỉ số inline gợi ý số cũ tháng trước, tính tiền tự động, phát hành hóa đơn hàng loạt kèm link ảnh **VietQR**, duyệt biên lai thanh toán và in phiếu thu.
- **Tài sản, Chi phí & Trung tâm Ticket**: Điều chuyển tài sản giữa các phòng, sổ chi phí vận hành, xử lý Ticket dạng List/Kanban có tùy chọn ghi nhận chi phí sửa chữa sang bảng `expenses`.

### Cổng Khách thuê (`Tenant Portal`)
- **Trang chủ thông minh**: Thông tin phòng đang ở, thời hạn hợp đồng, hotline chủ trọ/nhân viên, banner nhắc thanh toán nổi bật và 4 lối tắt nhanh.
- **Hóa đơn & Thanh toán VietQR**: Biểu đồ đường (Recharts) tiêu thụ Điện - Nước 6 tháng, chi tiết hóa đơn, sao chép STK/nội dung, tải mã QR, tải lên ảnh biên lai chuyển khoản (`"Tôi đã chuyển khoản"`).
- **Báo hỏng & Hỗ trợ**: Chọn loại sự cố, mức độ ưu tiên, tải lên tối đa 3 ảnh hiện trường, theo dõi tiến trình (`Đã gửi -> Đang xử lý -> Hoàn thành`) và đánh giá 1–5 sao.
- **Hợp đồng & Thông báo**: Xem/in hợp đồng, danh mục tài sản bàn giao và trung tâm thông báo phân loại theo nhóm.

---

## 2. Kiến trúc & Tech Stack

```text
quanlynhatro/
├── ARCHITECTURE.md          # Tài liệu đặc tả kiến trúc, RBAC & quy ước REST API
├── docker-compose.yml       # Khởi chạy nhanh toàn bộ stack bằng Docker
├── backend/                 # FastAPI + SQLAlchemy 2.0 + Pydantic v2 + Alembic
│   ├── app/
│   │   ├── api/v1/          # Endpoints RESTful (/api/v1/...)
│   │   ├── core/            # Config, JWT Auth, DB session, Exception handlers
│   │   ├── models/          # 13 SQLAlchemy 2.0 ORM models
│   │   ├── schemas/         # Pydantic v2 validation schemas
│   │   ├── services/        # Business logic & transaction boundaries
│   │   └── utils/           # Seed data (seed.py), Audit Log, Response envelope
│   ├── alembic/             # Database migrations
│   └── tests/               # Pytest automated test suite
└── frontend/                # React 18 + TypeScript + Vite + Tailwind CSS + Recharts
    ├── src/
    │   ├── components/      # Common UI components (DataTable, StatusBadge, Modal...)
    │   ├── layouts/         # AdminLayout (Sidebar) & TenantLayout (Bottom Nav)
    │   ├── pages/admin/     # Toàn bộ màn hình Chủ trọ & Nhân viên
    │   ├── pages/tenant/    # Toàn bộ màn hình Cổng Khách thuê
    │   ├── services/        # Axios API client (auto refresh token) & domain services
    │   ├── stores/          # AuthContext & AppStore
    │   └── types/           # TypeScript domain contracts
```

---

## 3. Tài khoản Demo (Dữ liệu mẫu tiếng Việt)

Mật khẩu chung cho toàn bộ tài khoản demo: **`123456`**

| Vai trò | Email đăng nhập | Phạm vi / Mô tả |
| :--- | :--- | :--- |
| **Chủ trọ (`LANDLORD`)** | `chutro@smartrent.vn` | Toàn quyền 2 khu trọ (12 phòng), nhân viên, nhật ký thao tác |
| **Nhân viên (`STAFF`)** | `nhanvien1@smartrent.vn` | Quản lý **Khu trọ Cầu Giấy** (6 phòng) |
| **Nhân viên (`STAFF`)** | `nhanvien2@smartrent.vn` | Quản lý **Chung cư mini Mỹ Đình** (6 phòng) |
| **Khách thuê (`TENANT`)** | `khachthue1@smartrent.vn` | Phòng `P101` — Khu trọ Cầu Giấy (có hóa đơn & ticket mẫu) |
| **Khách thuê (`TENANT`)** | `khachthue2@smartrent.vn` | Phòng `P102` — Khu trọ Cầu Giấy |
| **Khách thuê (`TENANT`)** | `khachthue3@smartrent.vn` | Phòng `P201` — Khu trọ Cầu Giấy |
| **Khách thuê (`TENANT`)** | `khachthue4@smartrent.vn` | Phòng `M201` — Chung cư mini Mỹ Đình |
| **Khách thuê (`TENANT`)** | `khachthue5@smartrent.vn` | Phòng `M301` — Chung cư mini Mỹ Đình |

> Ghi chú: Trên màn hình Đăng nhập (`/login`) có sẵn khu vực **"Đăng nhập nhanh (Demo)"** cho phép bấm chọn nhanh 3 vai trò để kiểm thử tức thì.

---

## 4. Hướng dẫn Cài đặt & Chạy Cục bộ (Local Dev)

### Yêu cầu hệ thống
- Python **3.11+** (khuyến nghị 3.12)
- Node.js **20+** & npm

### Bước 1: Khởi chạy Backend (FastAPI)

```bash
cd backend
python -m venv .venv
```

Kích hoạt môi trường ảo:
- **Windows (PowerShell)**: `.\.venv\Scripts\Activate.ps1`
- **macOS / Linux**: `source .venv/bin/activate`

Cài dependencies, chạy migration và tạo dữ liệu mẫu:

```bash
pip install -r requirements.txt
alembic upgrade head
python -m app.utils.seed
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- Backend API chạy tại: `http://127.0.0.1:8000/api/v1`
- Tài liệu Swagger UI: `http://127.0.0.1:8000/docs`

### Bước 2: Khởi chạy Frontend (React + Vite)

Mở terminal mới:

```bash
cd frontend
npm install
npm run dev
```

- Truy cập ứng dụng tại: `http://127.0.0.1:5173`

---

## 5. Chạy nhanh bằng Docker Compose

Yêu cầu đã cài Docker Desktop / Docker Engine:

```bash
docker compose up --build -d
```

*(Tùy chọn tạo dữ liệu mẫu demo cho lần đầu chạy local/testing — mặc định container không tự seed để đảm bảo an toàn khi deploy production):*

```bash
docker compose exec backend python -m app.utils.seed
```

- Ứng dụng Web (Frontend Nginx): `http://localhost:3000` (có thể đổi port qua biến `FRONTEND_PORT`)
- Backend API & Swagger UI: `http://localhost:8000/docs` (có thể đổi port qua biến `BACKEND_PORT`)
- Khi triển khai production thực tế, bắt buộc cấu hình `ENVIRONMENT=production` và `SECRET_KEY` ngẫu nhiên tối thiểu 32 ký tự.

Dữ liệu SQLite (`/app/data/smartrent.db`) và file upload (`/app/uploads`) được lưu bền vững trong Docker volumes (`smartrent_db`, `smartrent_uploads`).

---

## 6. Kiểm thử & Build Production

### Kiểm thử Backend (`pytest`)
```bash
cd backend
pytest -v
```

### Kiểm tra TypeScript & Build Production Frontend
```bash
cd frontend
npm run typecheck
npm run build
```
