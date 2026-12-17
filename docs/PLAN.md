# SmartRent — Kế hoạch Triển khai Toàn diện (Implementation Plan)

Tài liệu tổng hợp lộ trình thiết kế, triển khai và gia cố bảo mật cho hệ thống **SmartRent (Quản lý Nhà trọ & Chung cư mini)**.

---

## Phase 1: Khởi tạo Monorepo & Đặc tả Kiến trúc
- **Mục tiêu**: Thiết lập khung dự án chuẩn production tách biệt `backend/` (FastAPI + SQLAlchemy 2.0 + Alembic + Pydantic v2) và `frontend/` (React 18 + TypeScript + Vite + Tailwind CSS + Recharts).
- **Đầu ra chính**:
  - Cấu trúc thư mục chuẩn, cấu hình CORS, `.gitignore`, `.env.example`.
  - Tài liệu đặc tả tổng thể [ARCHITECTURE.md](../ARCHITECTURE.md) định nghĩa 3 vai trò RBAC (`LANDLORD`, `STAFF`, `TENANT`), 7 module nghiệp vụ, chuẩn response & error envelope.
  - Endpoint `GET /api/v1/health` và trang kiểm tra kết nối tại Frontend.

## Phase 2: Thiết kế Cơ sở dữ liệu & Dữ liệu mẫu (ORM + Alembic)
- **Mục tiêu**: Chuẩn hóa 13 bảng quan hệ kèm khóa ngoại, `TimestampMixin` (`created_at`, `updated_at`) và Enum trạng thái.
- **Đầu ra chính**:
  - Models: `users`, `properties`, `staff_assignments`, `rooms`, `assets`, `tenants`, `contracts`, `utility_readings`, `invoices`, `expenses`, `support_tickets`, `notifications`, `audit_logs`.
  - Migration khởi tạo Alembic (`89804316abfc`) và script seed dữ liệu tiếng Việt idempotent (`backend/app/utils/seed.py`: 1 chủ trọ, 2 nhân viên, 5 khách thuê, 2 khu trọ, 12 phòng, 3 tháng chỉ số điện-nước & hóa đơn, tài sản, chi phí, ticket).

## Phase 3: Backend Core APIs (Auth, RBAC, Khu trọ, Phòng, Nhân viên, Tài sản)
- **Mục tiêu**: Xây dựng lớp bảo mật JWT, phân quyền 3 vai trò, giới hạn phạm vi dữ liệu cho `STAFF` và ghi nhận Audit Log.
- **Đầu ra chính**:
  - `/api/v1/auth`: Login, Refresh Token, Profile & đổi mật khẩu.
  - `/api/v1/properties` & `/api/v1/rooms`: CRUD đa khu trọ, lọc phòng kèm hợp đồng/khách đang thuê, tạo nhanh hàng loạt phòng theo tầng.
  - `/api/v1/staff` & `/api/v1/audit-logs`: Phân quyền chi tiết nhân viên theo từng khu trọ (`LANDLORD` only).
  - `/api/v1/assets` & `/api/v1/uploads`: Điều chuyển tài sản, upload ảnh an toàn (kiểm tra magic bytes, đổi tên UUID, chống path traversal, giới hạn 5MB).

## Phase 4: Nghiệp vụ Hợp đồng, Điện-Nước, Hóa đơn VietQR & Báo cáo
- **Mục tiêu**: Xử lý giao dịch tài chính chính xác (`Decimal`), transaction an toàn khi cập nhật nhiều bảng.
- **Đầu ra chính**:
  - `/api/v1/tenants` & `/api/v1/contracts`: Tạo hợp đồng tự chụp biên bản bàn giao tài sản, gia hạn, thanh lý quyết toán tiền cọc (`Cọc - Công nợ - Khấu trừ = Hoàn trả`).
  - `/api/v1/utilities` & `/api/v1/invoices`: Chốt chỉ số điện nước đơn lẻ/hàng loạt (gợi ý số cũ), sinh hóa đơn tự động kèm mã **VietQR** động theo thông tin ngân hàng khu trọ và gửi thông báo tới khách thuê.
  - `/api/v1/expenses` & `/api/v1/reports/dashboard`: Tổng hợp KPI doanh thu, công nợ, lợi nhuận, tỷ lệ lấp đầy, biểu đồ 6 tháng và danh sách cảnh báo.

## Phase 5: Cổng Khách thuê, Ticket Hỗ trợ & Giao diện Frontend SaaS
- **Mục tiêu**: Hoàn thiện API chống IDOR cho `TENANT`, luồng tương tác ticket 2 chiều và toàn bộ giao diện React cho Admin & Khách thuê.
- **Đầu ra chính**:
  - Backend `/api/v1/tenant/...`, `/api/v1/tickets`, `/api/v1/notifications`.
  - Frontend Auth + `AdminLayout` (11 màn hình quản trị: Dashboard, Sơ đồ phòng, Tài sản, Khách thuê, Hợp đồng 4 bước + bản in PDF, Chốt điện nước inline, Hóa đơn VietQR, Chi phí, Ticket Bảng/Kanban, Nhân viên, Audit Log).
  - Frontend `TenantLayout` tối ưu Mobile/Desktop (`TenantHomePage`, `TenantInvoicesPage` với Recharts + VietQR + upload biên lai, `TenantTicketsPage` với tiến trình 3 bước & đánh giá 1–5 sao, `TenantContractPage`, `TenantNotificationsPage`).

## Phase 6: Đóng gói Docker, Audit Bảo mật & Kiểm thử Toàn diện
- **Mục tiêu**: Xử lý triệt để các lỗ hổng bảo mật, hiệu năng, Docker best practices và bổ sung test phủ negative/exception cases.
- **Hạng mục đã thực thi & nghiệm thu**:
  1. **Bảo vệ `/uploads` qua JWT & phân quyền**: Gỡ bỏ `StaticFiles` công khai; phục vụ ảnh qua endpoint xác thực JWT kèm kiểm tra quyền sở hữu/khu trọ và component `<ProtectedImage>` phía Frontend.
  2. **Fix IDOR `STAFF` trên `/tenants/{id}` & bỏ trả mật khẩu plaintext**: Bổ sung `_verify_tenant_access` trên `GET/PUT/DELETE /tenants/{id}`; bắt buộc client tự sinh/gửi `password` và không trả plaintext password trong response.
  3. **Logout & Rate Limiting & Config Production**: Thêm bảng `revoked_tokens` (Alembic migration `cba8a8daabc2`), `POST /api/v1/auth/logout`, rate limiter cho `/auth/login` và `/uploads`, validate `SECRET_KEY` trong `production`.
  4. **Chuẩn hóa Read/Write & Hiệu năng**: Xóa `db.commit()` khỏi `GET /contracts`, xử lý trạng thái hiệu lực trên bộ nhớ; loại bỏ N+1 query kiểm tra mã hóa đơn trùng trong `invoice_service.py`.
  5. **Docker & Testing**: Thêm `.dockerignore` cho `backend/` & `frontend/`, gỡ auto-seed khỏi `backend/Dockerfile`, tham số hóa port qua biến môi trường trong `docker-compose.yml`, chạy `pytest -v` (**27/27 PASS**) và `npm run build` (**0 lỗi**).
