# SmartRent — Workspace Engineering & Security Rules

Các quy chuẩn bắt buộc áp dụng cho toàn bộ thành viên và AI Agent khi phát triển hoặc chỉnh sửa mã nguồn dự án **SmartRent** (`d:\quanlynhatro`).

## 1. Kiến trúc & Hợp đồng API
- Tuân thủ tài liệu chuẩn [ARCHITECTURE.md](../../ARCHITECTURE.md).
- Mọi API endpoint đặt dưới prefix `/api/v1/...`, trả về envelope chuẩn `{"success": true, "message": "...", "data": ...}` và format lỗi thống nhất `{"success": false, "error": {"code": "...", "message": "...", "details": [...]}}`.
- API `GET` là thao tác chỉ đọc (read-only), tuyệt đối không `db.commit()` làm thay đổi trạng thái DB trong request `GET`.
- Tránh truy vấn N+1 trong vòng lặp bằng `joinedload` hoặc truy vấn gộp theo tập ID trước vòng lặp.

## 2. Phân quyền (RBAC) & Bảo mật
- Áp dụng 3 vai trò: `LANDLORD` (toàn quyền), `STAFF` (chỉ truy cập tài nguyên thuộc `property_id` được gán qua `verify_property_access`), `TENANT` (chỉ truy cập `/api/v1/tenant/...` dựa trên `current_user.id` từ JWT, chống IDOR).
- **Không bao giờ trả mật khẩu plaintext** trong HTTP response (khi tạo tài khoản mới, client tự nhập hoặc tự sinh mật khẩu tạm và gửi lên backend để hash bcrypt).
- **Không phục vụ file nhạy cảm công khai**: Mọi tệp trong `uploads/` (ảnh CCCD, biên lai thanh toán, công tơ, ticket) phải đi qua endpoint kiểm tra JWT và quyền sở hữu (`/uploads/{folder}/{filename}` hoặc `/api/v1/uploads/{folder}/{filename}`).
- Bảo vệ chống brute-force và spam đĩa bằng rate limiting ở `/auth/login` và `/uploads`, hỗ trợ thu hồi token qua `POST /auth/logout` (`revoked_tokens`).
- Ở môi trường `production`, bắt buộc cấu hình `SECRET_KEY` riêng qua biến môi trường (`>= 32` ký tự), không dùng giá trị mặc định dev.

## 3. Cơ sở dữ liệu & Migration
- Mọi thay đổi schema SQLAlchemy 2.0 phải tạo migration bằng Alembic (`alembic revision --autogenerate`) và kiểm tra `alembic upgrade head`.
- Container production không tự động chạy `seed.py` khi khởi động lại.

## 4. Giao diện (Frontend React + TypeScript)
- Tách biệt `AdminLayout` (`LANDLORD` / `STAFF`) và `TenantLayout` (`TENANT`, hỗ trợ Bottom Navigation trên mobile).
- Dùng `ProtectedImage` / Axios blob fetch cho ảnh cần xác thực JWT; dùng `CurrencyDisplay` (`tabular-nums`) cho tiền tệ VNĐ; không dùng emoji trong giao diện chuyên nghiệp (sử dụng icon SVG từ `lucide-react`).
- Bắt buộc qua `npm run typecheck` và `npm run build` không lỗi trước khi commit.

## 5. Kiểm thử & Quy trình Git
- Mọi tính năng mới hoặc bản sửa bảo mật phải có test `pytest` bao phủ cả happy path lẫn negative/exception cases (`401`, `403`, `422`, `429`).
- Tuyệt đối **không commit/push**: `.env`, `*.db`, `.venv/`, `node_modules/`, `uploads/*` (trừ `.gitkeep`), `__pycache__/`.
- Không sử dụng `git push --force` trên nhánh `main`; luôn dùng commit chuẩn và `git push` thông thường.
