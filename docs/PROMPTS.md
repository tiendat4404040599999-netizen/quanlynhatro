# Lịch sử Toàn bộ Prompt Xây dựng Hệ thống SmartRent

Tài liệu tổng hợp **nguyên văn 13 prompt** theo đúng trình tự từ lúc khởi tạo kiến trúc đến khi hoàn thiện toàn bộ Backend, Frontend, Bảo mật, UX và Docker.

---

## 1. Khởi tạo Monorepo, Tech Stack, ARCHITECTURE.md & Health Check

*Thời điểm: `2026-12-16T13:59:29Z`*

````markdown
Bạn là Senior Full-stack Software Architect. Hãy khởi tạo dự án "Hệ thống Quản lý Nhà trọ Chuyên nghiệp (SmartRent / Boarding House Management System)" theo cấu trúc monorepo sạch sẽ, chuẩn production.

### Tech Stack bắt buộc:
- Backend: Python 3.11+, FastAPI, SQLAlchemy 2.0, Pydantic v2, Alembic, JWT (python-jose), Passlib (bcrypt), SQLite (cấu hình qua biến môi trường DATABASE_URL để dễ dàng chuyển sang PostgreSQL).
- Frontend: React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, Lucide React, React Router DOM, Axios, Recharts, React Hook Form + Zod.

### Nhiệm vụ bước này:
1. Tạo cấu trúc thư mục rõ ràng gồm:
   - `backend/` (app/core, app/models, app/schemas, app/api/v1, app/services, app/utils, uploads/, tests/)
   - `frontend/` (src/components, src/layouts, src/pages/admin, src/pages/tenant, src/services, src/hooks, src/stores, src/types, src/utils)
2. Khởi tạo môi trường và cài đặt đầy đủ dependencies cho cả `backend` (requirements.txt) và `frontend` (package.json), cấu hình CORS, file `.env.example`, và `.gitignore`.
3. Tạo file `ARCHITECTURE.md` tại thư mục gốc làm tài liệu chuẩn cho toàn bộ dự án, mô tả chi tiết:
   - Sơ đồ kiến trúc tổng thể và cấu trúc thư mục.
   - Hệ thống 3 vai trò (RBAC): `LANDLORD` (Chủ trọ - toàn quyền), `STAFF` (Nhân viên - quản lý theo cơ sở được phân công), `TENANT` (Khách thuê - chỉ truy cập cổng khách thuê).
   - Danh sách các module nghiệp vụ cốt lõi: Đa nhà trọ & Phòng, Nhân viên & Nhật ký thao tác (Audit Log), Tài sản & Bàn giao, Khách thuê & Hợp đồng, Điện-Nước & Hóa đơn (kèm VietQR), Thu-Chi & Doanh thu, Cổng khách thuê & Ticket hỗ trợ/báo hỏng.
   - Quy ước đặt tên API (RESTful `/api/v1/...`), định dạng response chuẩn, và quy ước xử lý lỗi.
4. Tạo endpoint `GET /api/v1/health` ở backend và trang kiểm tra kết nối đơn giản ở frontend.

### Tiêu chí nghiệm thu:
- Chạy thành công cả server backend (có Swagger UI tại `/docs`) và frontend dev server không báo lỗi.
- Báo cáo lại cấu trúc cây thư mục đã tạo và lệnh chạy cụ thể.
````

---

## 2. Thiết kế Database (13 bảng SQLAlchemy 2.0 + Alembic) & Seed Data

*Thời điểm: `2026-12-16T14:11:44Z`*

````markdown
Đọc file `ARCHITECTURE.md` để nắm toàn bộ quy ước dự án. Bây giờ hãy thiết kế tầng cơ sở dữ liệu hoàn chỉnh cho Backend bằng SQLAlchemy 2.0 và Alembic.

### Yêu cầu thiết kế các bảng (Models) chuẩn hóa, có khóa ngoại, timestamps (`created_at`, `updated_at`), và enum rõ ràng:
1. `users`: id, email, phone, password_hash, full_name, avatar_url, role (`LANDLORD`, `STAFF`, `TENANT`), is_active.
2. `properties` (Tòa nhà / Khu trọ): id, owner_id, name, address, total_floors, bank_name, bank_account_no, bank_account_name, bank_bin (dùng tạo VietQR), default_electricity_price, default_water_price, description.
3. `staff_assignments`: id, staff_id (FK users), property_id (FK properties), position (Quản lý/Kế toán/Kỹ thuật), salary, permissions_json (quyền chi tiết: thu tiền, chốt điện nước, xử lý ticket, quản lý phòng).
4. `rooms`: id, property_id, room_number, floor, area_sqm, base_rent, max_occupants, status (`AVAILABLE`, `OCCUPIED`, `MAINTENANCE`, `RESERVED`), description.
5. `assets` (Tài sản & Thiết bị): id, property_id, room_id (nullable nếu là tài sản chung của tòa nhà), code, name, category (Điện lạnh, Nội thất, PCCC, Khác), purchase_date, purchase_price, warranty_until, condition (`NEW`, `GOOD`, `DAMAGED`, `REPAIRING`, `DISPOSED`), notes.
6. `tenants` (Hồ sơ khách thuê mở rộng): id, user_id (FK users), id_card_number (CCCD), id_card_front_url, id_card_back_url, hometown, occupation, emergency_contact, vehicle_plate, temporary_residence_status (`REGISTERED`, `PENDING`, `EXPIRED`).
7. `contracts` (Hợp đồng thuê): id, contract_code, room_id, tenant_id, co_tenants_json (danh sách người ở ghép), start_date, end_date, monthly_rent, deposit_amount, payment_day, electricity_price, water_price, service_fees_json (wifi, rác, gửi xe, vệ sinh), handover_assets_json (biên bản bàn giao tài sản lúc nhận phòng), status (`ACTIVE`, `EXPIRING_SOON`, `EXPIRED`, `TERMINATED`), notes.
8. `utility_readings` (Chốt chỉ số điện nước): id, room_id, month (YYYY-MM), elec_old, elec_new, water_old, water_new, meter_image_url, recorded_by, recorded_at.
9. `invoices` (Hóa đơn hàng tháng): id, invoice_code, contract_id, room_id, tenant_id, month (YYYY-MM), rent_amount, elec_amount, water_amount, service_amount, other_fees, discount, total_amount, paid_amount, status (`UNPAID`, `PENDING_CONFIRM`, `PARTIAL`, `PAID`, `OVERDUE`), due_date, qr_url, payment_proof_url, paid_at.
10. `expenses` (Chi phí vận hành nhà trọ): id, property_id, room_id (nullable), category (Sửa chữa, Lương nhân viên, Điện nước chung, Mua tài sản, Khác), amount, expense_date, description, created_by.
11. `support_tickets` (Báo hỏng & Yêu cầu hỗ trợ từ khách thuê): id, ticket_code, property_id, room_id, tenant_id, category (`MAINTENANCE`, `BILLING`, `SECURITY`, `CONTRACT`, `OTHER`), priority (`LOW`, `MEDIUM`, `HIGH`, `URGENT`), title, description, images_json, status (`OPEN`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`), assigned_to (FK users), resolution_note, tenant_rating (1-5).
12. `notifications`: id, user_id, title, message, type, is_read, link_url.
13. `audit_logs`: id, user_id, action, entity_type, entity_id, details_json, ip_address.

### Yêu cầu Seed Data (`backend/app/utils/seed.py`):
Viết script tạo dữ liệu mẫu thực tế tại Việt Nam (chạy idempotent - chạy lại không bị trùng lặp):
- 1 Chủ trọ (`chutro@smartrent.vn` / `123456`), 2 Nhân viên (`nhanvien1@smartrent.vn`, `nhanvien2@smartrent.vn` / `123456`), 5 Khách thuê (`khachthue1@smartrent.vn` ... `khachthue5@smartrent.vn` / `123456`).
- 2 Khu trọ (ví dụ: "Khu trọ Cầu Giấy", "Chung cư mini Mỹ Đình"), tổng 12 phòng với đủ trạng thái (đang thuê, trống, bảo trì, đã cọc).
- Đầy đủ tài sản gắn theo phòng & tài sản chung, hợp đồng còn hạn & sắp hết hạn, chỉ số điện nước & hóa đơn của 3 tháng gần nhất (có hóa đơn đã thanh toán, chờ duyệt, quá hạn), chi phí vận hành 3 tháng, và 5 ticket báo hỏng/hỗ trợ với các trạng thái khác nhau.

### Tiêu chí nghiệm thu:
- Tạo migration Alembic thành công, migrate tạo file DB sạch sẽ.
- Chạy `seed.py` thành công và viết lệnh kiểm tra in ra số lượng bản ghi của từng bảng.
````

---

## 3. Backend Core APIs (Auth/RBAC, Khu trọ, Phòng, Nhân viên, Tài sản, Uploads)

*Thời điểm: `2026-12-16T14:15:48Z`*

````markdown
Đọc `ARCHITECTURE.md` và các models đã tạo. Hãy xây dựng nhóm API Backend cốt lõi với đầy đủ validation (Pydantic v2), phân quyền chặt chẽ và xử lý lỗi nhất quán.

### 1. Authentication & RBAC (`/api/v1/auth`):
- `POST /login`: Trả về `access_token`, `refresh_token`, và thông tin user kèm role.
- `POST /refresh`: Cấp mới access token.
- `GET /me` & `PUT /me/profile` & `PUT /me/password`: Xem/sửa thông tin cá nhân và đổi mật khẩu.
- Xây dựng dependency phân quyền tái sử dụng: `require_roles([...])` và helper kiểm tra phạm vi dữ liệu cho `STAFF` (nhân viên chỉ được xem/sửa dữ liệu thuộc các `property_id` mà họ được phân công).
- Viết helper `log_audit(db, user, action, entity_type, entity_id, details)` để ghi nhận mọi thao tác tạo/sửa/xóa quan trọng.

### 2. Quản lý Khu trọ & Phòng trọ (`/api/v1/properties`, `/api/v1/rooms`):
- CRUD đầy đủ cho `properties` (chỉ `LANDLORD` được tạo/xóa khu trọ).
- CRUD cho `rooms`: hỗ trợ lọc theo `property_id`, `floor`, `status`, tìm kiếm theo số phòng; trả kèm thông tin hợp đồng hiện tại và khách đang thuê (nếu có).
- Endpoint tạo nhanh hàng loạt phòng theo tầng (ví dụ: tạo phòng 201 đến 206 cùng cấu hình cơ bản).

### 3. Quản lý Nhân viên (`/api/v1/staff`):
- Chỉ `LANDLORD` có quyền truy cập.
- Tạo tài khoản nhân viên mới, gán danh sách khu trọ phụ trách, cập nhật chức vụ/lương/quyền hạn chi tiết, khóa/mở khóa tài khoản nhân viên.
- Endpoint xem `GET /api/v1/audit-logs` có lọc theo nhân viên, hành động và khoảng thời gian.

### 4. Quản lý Tài sản & Thiết bị (`/api/v1/assets`):
- CRUD tài sản chung của tòa nhà và tài sản gắn trong từng phòng.
- Hỗ trợ lọc theo `property_id`, `room_id`, `category`, `condition`.
- Endpoint chuyển tài sản giữa các phòng hoặc chuyển về kho / cập nhật trạng thái hư hỏng - sửa chữa (tự động ghi Audit Log).
- API upload ảnh cơ bản (`POST /api/v1/uploads`) lưu vào thư mục `uploads/` có kiểm tra định dạng ảnh và giới hạn dung lượng (max 5MB), serve static files an toàn.

### Tiêu chí nghiệm thu:
- Mọi endpoint hiển thị đầy đủ schema trên Swagger `/docs`.
- Chạy test kiểm chứng: Đăng nhập thành công với cả 3 role; chứng minh `TENANT` gọi API quản trị bị trả về `403 Forbidden`, và `STAFF` truy cập tòa nhà không được phân công bị chặn.
````

---

## 4. Backend Tài chính & Hợp đồng (Khách thuê, Hợp đồng, Điện-Nước, Hóa đơn VietQR, Chi phí & Dashboard)

*Thời điểm: `2026-12-16T14:26:00Z`*

````markdown
Tiếp tục phát triển Backend cho các nghiệp vụ tài chính và hợp đồng cốt lõi. Đảm bảo mọi phép tính tiền chính xác, dùng transaction khi cập nhật nhiều bảng liên quan.

### 1. Quản lý Khách thuê (`/api/v1/tenants`):
- CRUD hồ sơ khách thuê (khi tạo khách thuê mới, tự động tạo tài khoản đăng nhập role `TENANT` với mật khẩu mặc định hoặc tùy chọn và trả về thông tin tài khoản để chủ trọ bàn giao).
- Tìm kiếm khách theo tên, SĐT, số CCCD; lọc theo trạng thái đăng ký tạm trú.

### 2. Quản lý Hợp đồng (`/api/v1/contracts`):
- Tạo hợp đồng mới:
  - Validate phòng phải ở trạng thái `AVAILABLE` hoặc `RESERVED`.
  - Tự động chụp snapshot danh sách tài sản hiện có trong phòng lưu vào `handover_assets_json` làm biên bản bàn giao.
  - Tự động đổi trạng thái phòng thành `OCCUPIED`.
- Gia hạn hợp đồng (`POST /contracts/{id}/renew`): cập nhật ngày hết hạn và giá thuê mới (nếu có).
- Thanh lý hợp đồng (`POST /contracts/{id}/terminate`): tính quyết toán tiền cọc (tiền cọc - công nợ hóa đơn chưa trả - khấu trừ hư hỏng tài sản = số tiền hoàn trả khách), chuyển phòng về `AVAILABLE`, ghi Audit Log.
- Tự động gắn cờ/cảnh báo các hợp đồng còn ít hơn 30 ngày là hết hạn.

### 3. Chốt Điện - Nước & Phát hành Hóa đơn (`/api/v1/utilities`, `/api/v1/invoices`):
- Nhập chỉ số điện nước theo phòng/tháng (hỗ trợ nhập đơn lẻ và nhập hàng loạt theo tòa nhà).
  - Validate chặt chẽ: `elec_new >= elec_old`, `water_new >= water_old`; tự gợi ý chỉ số cũ từ tháng trước.
- Endpoint `POST /api/v1/invoices/generate`: tự động tính và sinh hóa đơn cho toàn bộ phòng đang có hợp đồng hiệu lực trong tháng (Tiền phòng + Điện + Nước + Phí dịch vụ cố định trong hợp đồng).
  - Tự động sinh URL ảnh mã **VietQR** theo chuẩn `https://img.vietqr.io/image/{bank_bin}-{bank_account_no}-compact2.png?amount={total}&addInfo={invoice_code}&accountName={account_name}` dựa trên thông tin ngân hàng của khu trọ.
  - Tự động tạo `Notification` thông báo có hóa đơn mới gửi tới từng khách thuê.
- Endpoint duyệt/xác nhận thanh toán (`POST /invoices/{id}/confirm-payment`): ghi nhận thanh toán toàn phần hoặc một phần, cập nhật trạng thái `PAID`/`PARTIAL`, gửi thông báo xác nhận cho khách.

### 4. Quản lý Chi phí & Báo cáo Doanh thu (`/api/v1/expenses`, `/api/v1/reports`):
- CRUD chi phí vận hành (`expenses`) theo tòa nhà/tháng/danh mục.
- Endpoint `GET /api/v1/reports/dashboard`: trả về tổng quan theo tòa nhà (hoặc toàn hệ thống):
  - Tổng số phòng, số phòng đang thuê, tỷ lệ lấp đầy (%).
  - Tổng doanh thu thực thu, tổng công nợ chưa thu, tổng chi phí vận hành, lợi nhuận ròng trong tháng.
  - Dữ liệu biểu đồ Doanh thu vs Chi phí vs Lợi nhuận 6 tháng gần nhất.
  - Danh sách cảnh báo: hợp đồng sắp hết hạn, hóa đơn quá hạn, ticket khẩn cấp chưa xử lý.

### Tiêu chí nghiệm thu:
- Kiểm thử thành công luồng trọn vẹn: Tạo hợp đồng -> Chốt điện nước -> Sinh hóa đơn tự động (có link VietQR hợp lệ) -> Xác nhận thanh toán -> Kiểm tra số liệu Dashboard tăng chính xác.
````

---

## 5. Backend Cổng Khách thuê (Chống IDOR), Support Tickets & Thông báo

*Thời điểm: `2026-12-16T14:59:37Z`*

````markdown
Hãy hoàn thiện phần Backend cho Cổng Khách thuê (Tenant Portal), hệ thống Ticket báo hỏng/hỗ trợ và Thông báo.

### Yêu cầu bảo mật tối thượng (Chống IDOR):
- Mọi endpoint thuộc `/api/v1/tenant/...` chỉ được lấy `user_id` từ JWT token hiện tại. Tuyệt đối không tin tưởng `tenant_id` truyền từ client. Khách thuê A không bao giờ được xem hợp đồng, hóa đơn hay ticket của Khách thuê B.

### 1. API Cổng Khách thuê (`/api/v1/tenant`):
- `GET /tenant/overview`: Thông tin phòng đang thuê, thông tin khu trọ, liên hệ chủ trọ/nhân viên phụ trách, tóm tắt hóa đơn chưa thanh toán và số ticket đang mở.
- `GET /tenant/contracts`: Danh sách hợp đồng của bản thân (bao gồm chi tiết điều khoản và biên bản tài sản bàn giao).
- `GET /tenant/invoices`: Danh sách hóa đơn theo tháng (kèm chỉ số điện nước, biểu đồ lịch sử tiêu thụ điện/nước 6 tháng gần nhất và mã VietQR).
- `POST /tenant/invoices/{id}/submit-payment`: Khách thuê tải lên ảnh biên lai chuyển khoản (`payment_proof_url`) và ghi chú -> Chuyển trạng thái hóa đơn thành `PENDING_CONFIRM` và gửi thông báo ngay cho Chủ trọ/Nhân viên phụ trách tòa nhà.

### 2. Hệ thống Report & Yêu cầu hỗ trợ (`/api/v1/tickets`):
- Phía Khách thuê:
  - Tạo ticket mới (chọn danh mục: Sửa chữa/Báo hỏng, Hóa đơn, An ninh/Tiếng ồn, Hợp đồng/Gia hạn/Trả phòng, Khác; chọn mức độ ưu tiên; đính kèm tối đa 3 ảnh).
  - Xem danh sách & chi tiết tiến độ ticket của chính mình.
  - Đánh giá (1–5 sao) và bình luận sau khi ticket chuyển sang `RESOLVED`.
- Phía Chủ trọ & Nhân viên:
  - Xem toàn bộ ticket (lọc theo tòa nhà, trạng thái, mức độ ưu tiên, danh mục).
  - Phân công nhân viên xử lý (`assigned_to`), cập nhật trạng thái (`OPEN` -> `IN_PROGRESS` -> `RESOLVED` -> `CLOSED`), ghi chú kết quả xử lý và (tùy chọn) tạo nhanh khoản chi phí sửa chữa liên kết vào bảng `expenses`.
  - Mọi thay đổi trạng thái ticket đều tạo `Notification` gửi cho khách thuê tương ứng.

### 3. Hệ thống Thông báo (`/api/v1/notifications`):
- `GET /notifications`: Lấy danh sách thông báo của user hiện tại kèm số lượng chưa đọc (`unread_count`).
- `PATCH /notifications/{id}/read` và `PATCH /notifications/read-all`: Đánh dấu đã đọc.

### Tiêu chí nghiệm thu:
- Kiểm thử luồng tương tác 2 chiều: Khách thuê tạo ticket báo hỏng điều hòa -> Chủ trọ/Nhân viên nhận thông báo & xử lý -> Khách thuê nhận thông báo hoàn thành và đánh giá 5 sao.
- Kiểm thử bảo mật: Dùng token của `khachthue1` gọi vào hóa đơn/ticket của `khachthue2` phải trả về `403` hoặc `404`.
````

---

## 6. Frontend SaaS Foundation (API Client, Auth/RBAC Routing, Login, AdminLayout & TenantLayout)

*Thời điểm: `2026-12-16T15:08:59Z`*

````markdown
Chuyển sang xây dựng Frontend (`frontend/`). Hãy thiết kế nền tảng giao diện chuẩn SaaS quản trị bất động sản hiện đại (sạch sẽ, tương phản tốt, font chữ dễ đọc, khoảng trắng hợp lý, tông màu chủ đạo Indigo/Slate kết hợp màu trạng thái trực quan Emerald/Amber/Rose).

### Nhiệm vụ chi tiết:
1. **Cấu hình API Client (`src/services/api.ts`)**:
   - Tạo Axios instance trỏ tới `VITE_API_URL`.
   - Tự động đính kèm `Authorization: Bearer <token>`.
   - Xử lý interceptor: khi gặp `401`, tự động gọi `/auth/refresh` một lần; nếu vẫn thất bại thì xóa session và chuyển về `/login`.
2. **State & Auth Context (`src/stores/authStore.ts` hoặc Context)**:
   - Lưu thông tin user hiện tại, role, trạng thái loading, hàm login/logout.
   - Tạo `ProtectedRoute` phân luồng tự động:
     - `LANDLORD` và `STAFF` vào `/admin/...`
     - `TENANT` vào `/tenant/...`
     - Truy cập sai vùng phân quyền sẽ tự động điều hướng về đúng trang của role đó.
3. **Trang Đăng nhập (`src/pages/LoginPage.tsx`)**:
   - Thiết kế split-screen hiện đại (một bên giới thiệu ngắn gọn hệ thống SmartRent, một bên form đăng nhập có validate).
   - Bổ sung khu vực **"Đăng nhập nhanh (Demo)"** với 3 nút bấm điền sẵn thông tin: Chủ trọ, Nhân viên, Khách thuê để kiểm thử tức thì.
4. **2 Layout tách biệt chuyên nghiệp**:
   - `AdminLayout`: Sidebar có thể thu gọn, phân nhóm menu rõ ràng (Tổng quan, Nhà trọ & Phòng, Khách thuê & Hợp đồng, Điện nước & Hóa đơn, Tài sản, Thu chi & Báo cáo, Yêu cầu hỗ trợ, Nhân viên & Nhật ký), thanh Topbar có bộ chọn Khu trọ (Property Switcher), chuông thông báo (dropdown + badge số chưa đọc), và menu tài khoản. Ẩn các mục chỉ dành cho Chủ trọ (như Nhân viên, Nhật ký) khi đăng nhập bằng role `STAFF`.
   - `TenantLayout`: Giao diện gọn gàng, thân thiện tối ưu cả trên Desktop lẫn Mobile (Bottom Navigation trên mobile + Top Header trên desktop) với các mục: Trang chủ phòng trọ, Hóa đơn & Đóng tiền, Báo hỏng & Hỗ trợ, Hợp đồng & Tài sản, Thông báo.
5. **Bộ Component dùng chung (`src/components/common/`)**:
   - `StatusBadge` (màu sắc thống nhất cho trạng thái phòng, hóa đơn, hợp đồng, ticket).
   - `DataTable` hỗ trợ tìm kiếm, lọc, phân trang và trạng thái Empty State đẹp mắt.
   - `ConfirmDialog`, `LoadingSkeleton`, `CurrencyDisplay` (định dạng chuẩn VNĐ: `4.500.000 ₫`), và `Toast` thông báo.

### Tiêu chí nghiệm thu:
- Đăng nhập mượt mà với cả 3 vai trò demo và tự động vào đúng Layout tương ứng.
- Refresh trang (F5) không mất trạng thái đăng nhập.
- Giao diện hiển thị tốt không vỡ layout trên cả màn hình máy tính và điện thoại.
````

---

## 7. Frontend Quản trị Phần 1 (Dashboard, Sơ đồ phòng, Tài sản, Nhân viên & Audit Log)

*Thời điểm: `2026-12-16T15:24:35Z`*

````markdown
Xây dựng nửa đầu các màn hình quản trị dành cho Chủ trọ (`LANDLORD`) và Nhân viên (`STAFF`), kết nối trực tiếp với các API backend đã hoàn thiện.

### 1. Trang Tổng quan Dashboard (`src/pages/admin/DashboardPage.tsx`):
- Bộ lọc theo từng khu trọ hoặc "Tất cả khu trọ" và chọn tháng.
- 4 KPI Cards lớn: Tổng doanh thu thực thu (kèm % so với tháng trước), Công nợ chưa thu, Lợi nhuận ròng (Thu - Chi), Tỷ lệ lấp đầy phòng.
- Biểu đồ cột nhóm (Recharts) so sánh Doanh thu - Chi phí - Lợi nhuận 6 tháng gần nhất.
- Biểu đồ tròn (Donut Chart) tỷ trọng cơ cấu phòng (Đang thuê / Trống / Bảo trì / Đã cọc).
- Khu vực **"Cần xử lý ngay"**: danh sách rút gọn các hóa đơn chờ duyệt thanh toán, hợp đồng sắp hết hạn, và ticket khẩn cấp kèm nút bấm đi thẳng tới mục xử lý.

### 2. Quản lý Khu trọ & Sơ đồ Phòng (`src/pages/admin/PropertiesRoomsPage.tsx`):
- Tab/thanh chuyển đổi giữa các Khu trọ, nút thêm/sửa Khu trọ (bao gồm cấu hình thông tin ngân hàng tạo VietQR và đơn giá điện nước mặc định).
- **Chế độ xem Sơ đồ Phòng trực quan (Visual Room Grid)** nhóm theo từng tầng: mỗi thẻ phòng hiển thị số phòng, màu sắc trạng thái, giá thuê, tên khách đang ở, và số lượng ticket đang mở. Có nút chuyển đổi sang chế độ Bảng (Table View).
- Hỗ trợ "Tạo nhanh hàng loạt phòng" và Drawer/Modal chi tiết phòng (xem khách thuê, hợp đồng hiện tại, danh sách tài sản trong phòng, lịch sử hóa đơn).

### 3. Quản lý Tài sản & Thiết bị (`src/pages/admin/AssetsPage.tsx`):
- Bảng quản lý toàn bộ tài sản theo khu trọ, phòng, danh mục và tình trạng.
- Modal Thêm/Sửa tài sản, chức năng chuyển tài sản sang phòng khác hoặc đánh dấu cần bảo trì/hư hỏng.
- Thống kê nhanh tổng giá trị tài sản và số thiết bị đang hư hỏng/cần bảo hành.

### 4. Quản lý Nhân viên & Nhật ký hệ thống (`src/pages/admin/StaffPage.tsx`, `AuditLogPage.tsx` - chỉ LANDLORD):
- Bảng danh sách nhân viên: chức vụ, khu trọ được giao, mức lương, trạng thái hoạt động.
- Modal tạo nhân viên & ma trận checkbox phân quyền chi tiết theo khu trọ.
- Trang Nhật ký thao tác (Audit Log) dạng timeline/table giúp chủ trọ giám sát mọi hoạt động của nhân viên.

### Tiêu chí nghiệm thu:
- Toàn bộ dữ liệu hiển thị thật từ Backend (từ dữ liệu seed).
- Thao tác thêm/sửa/xóa Khu trọ, Phòng, Tài sản, Nhân viên hoạt động trơn tru, tự động cập nhật UI và hiển thị Toast phản hồi rõ ràng.
````

---

## 8. Frontend Quản trị Phần 2 (Khách thuê, Hợp đồng 4 bước + In PDF, Chốt Điện-Nước, Hóa đơn VietQR, Chi phí & Kanban Ticket)

*Thời điểm: `2026-12-16T15:29:52Z`*

````markdown
Hoàn thiện toàn bộ các màn hình nghiệp vụ trọng tâm còn lại cho khu vực Quản trị (Admin/Staff).

### 1. Quản lý Khách thuê & Hợp đồng (`TenantsPage.tsx`, `ContractsPage.tsx`):
- Quản lý hồ sơ khách thuê: xem ảnh CCCD (có lightbox phóng to), trạng thái đăng ký tạm trú, biển số xe; thêm/sửa khách thuê (hiển thị hộp thoại sao chép thông tin tài khoản đăng nhập mới tạo cho khách).
- Quản lý Hợp đồng:
  - Form tạo hợp đồng mới theo từng bước (Chọn phòng trống -> Chọn/tạo khách thuê & người ở ghép -> Thiết lập thời hạn, tiền cọc, giá dịch vụ -> Kiểm tra danh sách tài sản bàn giao).
  - Modal **Xem & In Hợp đồng / Biên bản bàn giao** trình bày chuẩn văn bản hợp đồng thuê nhà Việt Nam (hỗ trợ `window.print()` với CSS `@media print` sạch đẹp).
  - Luồng Gia hạn hợp đồng và Thanh lý hợp đồng (hiển thị bảng tính tự động: Tiền cọc - Công nợ - Khấu trừ hư hỏng = Tiền hoàn khách).

### 2. Chốt Điện - Nước & Quản lý Hóa đơn (`UtilitiesPage.tsx`, `InvoicesPage.tsx`):
- **Trang Chốt Điện - Nước nhanh**: Hiển thị dạng bảng chỉnh sửa trực tiếp (inline editing) theo tòa nhà và tháng, tự động điền số cũ tháng trước, nhập số mới sẽ tự tính ngay số tiêu thụ và thành tiền dự kiến, báo lỗi đỏ ngay nếu số mới nhỏ hơn số cũ, cho phép tải ảnh công tơ và lưu hàng loạt bằng 1 nút bấm.
- **Trang Hóa đơn & Thu tiền**:
  - Nút **"Phát hành hóa đơn tháng"** hàng loạt với hộp thoại xem trước tổng số phòng và tổng tiền dự kiến.
  - Bộ lọc trạng thái (`Chưa đóng`, `Chờ duyệt biên lai`, `Quá hạn`, `Đã thanh toán`).
  - Modal chi tiết hóa đơn: bảng kê rõ ràng từng khoản, hiển thị mã **VietQR**, ảnh biên lai khách đã nộp (nếu có), nút **"Xác nhận đã nhận tiền"** hoặc ghi nhận thanh toán một phần, và nút in phiếu thu.

### 3. Quản lý Chi phí vận hành (`ExpensesPage.tsx`):
- Thêm/sửa/xóa các khoản chi phí (sửa chữa, lương nhân viên, điện nước chung, mua sắm tài sản) theo tháng và tòa nhà, hiển thị tổng chi theo danh mục.

### 4. Trung tâm Xử lý Báo hỏng & Hỗ trợ (`AdminTicketsPage.tsx`):
- Cho phép chuyển đổi giữa chế độ **Bảng (List)** và **Kanban Board** theo 4 cột trạng thái (`Mới tiếp nhận`, `Đang xử lý`, `Đã hoàn thành`, `Đã đóng`).
- Modal chi tiết ticket: xem ảnh hiện trường khách gửi, phân công nhân viên, đổi trạng thái, nhập ghi chú xử lý, và có tùy chọn checkbox **"Ghi nhận chi phí sửa chữa vào sổ Chi phí"** (nhập số tiền để tự động lưu sang bảng `expenses`).

### Tiêu chí nghiệm thu:
- Thực hiện trơn tru toàn bộ nghiệp vụ từ Tạo hợp đồng -> Chốt điện nước -> Sinh hóa đơn -> Duyệt thanh toán -> Xử lý ticket có phát sinh chi phí -> Quay lại Dashboard thấy số liệu cập nhật tức thì.
````

---

## 9. Frontend Cổng Khách thuê, Tối ưu Build, Automated Tests (Pytest) & Đóng gói Docker/README

*Thời điểm: `2026-12-16T15:35:29Z`*

````markdown
Hãy hoàn thiện toàn bộ giao diện Cổng Khách thuê (`src/pages/tenant/...`), sau đó rà soát, kiểm thử và đóng gói toàn bộ dự án để sẵn sàng vận hành.

### Phần A: Xây dựng Cổng Khách thuê (tối ưu trải nghiệm cả Mobile và Desktop)
1. **Trang chủ Khách thuê (`TenantHomePage.tsx`)**:
   - Thẻ thông tin phòng đang ở (Số phòng, tầng, tòa nhà, ngày hết hạn hợp đồng, hotline chủ trọ/quản lý).
   - Banner nhắc thanh toán nổi bật nếu đang có hóa đơn chưa đóng (kèm nút "Thanh toán ngay").
   - Lối tắt nhanh: Đóng tiền phòng, Báo hỏng/Hỗ trợ, Xem hợp đồng, Tài sản trong phòng.
2. **Hóa đơn & Đóng tiền (`TenantInvoicesPage.tsx`)**:
   - Biểu đồ đường (Recharts) theo dõi mức tiêu thụ điện và nước của phòng trong 6 tháng gần nhất.
   - Danh sách hóa đơn từng tháng. Khi mở chi tiết hoặc bấm **"Đóng tiền"**:
     - Hiển thị bảng kê chi tiết từng khoản.
     - Hiển thị ảnh mã **VietQR** đúng số tiền và nội dung chuyển khoản, kèm nút "Sao chép số tài khoản / nội dung" và "Tải mã QR".
     - Khu vực **Upload ảnh biên lai chuyển khoản** và bấm "Tôi đã chuyển khoản" -> Trạng thái chuyển sang `Đang chờ chủ trọ xác nhận`.
3. **Báo hỏng & Yêu cầu hỗ trợ (`TenantTicketsPage.tsx`)**:
   - Form gửi yêu cầu trực quan: chọn loại sự cố (Điện/Nước/Điều hòa, An ninh/Tiếng ồn, Hóa đơn, Gia hạn/Trả phòng...), mức độ gấp, mô tả và tải lên tối đa 3 ảnh minh chứng.
   - Danh sách yêu cầu kèm thanh tiến trình trực quan (`Đã gửi` -> `Đang xử lý` -> `Hoàn thành`).
   - Khi trạng thái là `Hoàn thành`, hiện khung đánh giá 1–5 sao và nhận xét cho nhân viên xử lý.
4. **Hợp đồng, Tài sản & Thông báo (`TenantContractPage.tsx`, `TenantNotificationsPage.tsx`)**:
   - Xem đầy đủ thông tin hợp đồng, tải/in bản hợp đồng, xem danh sách tài sản đã bàn giao trong phòng.
   - Trung tâm thông báo (hóa đơn mới, xác nhận đã nhận tiền, cập nhật sửa chữa).

### Phần B: Kiểm thử, Bảo mật & Đóng gói toàn dự án
1. Chạy `npm run build` ở frontend và kiểm tra toàn bộ lỗi TypeScript / ESLint; xử lý triệt để mọi warning/error.
2. Viết bộ automated tests (`backend/tests/test_core_flows.py` bằng `pytest`) kiểm tra:
   - Phân quyền RBAC và chống IDOR trên các route của `TENANT` và `STAFF`.
   - Logic tính tiền điện nước, sinh hóa đơn hàng loạt, và quyết toán tiền cọc khi thanh lý hợp đồng.
3. Tạo file `docker-compose.yml` (tùy chọn cho chạy nhanh) và viết lại `README.md` chuẩn chỉnh gồm:
   - Tính năng nổi bật, kiến trúc hệ thống, hướng dẫn cài đặt & chạy cục bộ từng bước.
   - Bảng tài khoản Demo (Chủ trọ, Nhân viên, Khách thuê) để test ngay.

### Tiêu chí nghiệm thu cuối cùng:
- Toàn bộ pytest đều PASS.
- `frontend` build production thành công không lỗi.
- Kiểm tra trực tiếp luồng tương tác chéo giữa 2 trình duyệt/tab (Tab 1: Khách thuê nộp biên lai & tạo ticket báo hỏng -> Tab 2: Chủ trọ nhận thông báo, duyệt tiền & xử lý ticket -> Tab 1: Hóa đơn chuyển Đã thanh toán & Ticket chuyển Hoàn thành).
````

---

## 10. Yêu cầu tùy biến mã VietQR sang tài khoản Chủ trọ thực tế

*Thời điểm: `2026-12-16T15:53:18Z`*

````markdown
thay bằng mã qr chủ trọ của tôi được không
````

---

## 11. Cung cấp thông tin tài khoản MB Bank Chủ trọ (TRAN TIEN DAT - 4404040599999)

*Thời điểm: `2026-12-16T15:54:18Z`*

````markdown
mã qr của tôi dây và tôi là chủ trọ
````

---

## 12. Review Kỹ thuật & Bảo mật (Lộ /uploads, IDOR nhân viên, Plaintext Password, Logout, Rate Limit, Docker, N+1, GET ghi DB)

*Thời điểm: `2026-12-17T02:49:01Z`*

````markdown
ĐIỂM TRỪ
Thiếu hoàn toàn Frontend, chỉ có backend => quản lý source kém nên push lên git sai source
Không có .gitignore (và cũng không có .dockerignore). COPY . . khi không có .dockerignore sẽ đóng gói luôn cả .venv, .git, db, test,... sẽ làm image phinng to không cần thiết
Commit nguyên .venv/ của Windows, sang Linux/macOS hay máy Windows khác hoàn toàn vô dụng k chạy được
Commit pycache/*.pyc nằm rải rác trong app, tests, alembic,...
Commit file .env
Commit file database
Commit thư mục chứa file upload của ứng dụng
Không có README.md hướng dẫn cài đặt, chạy server,...
Có Dockerfile nhưng thiếu docker-compose.yml
CMD chạy alembic upgrade head && python -m app.utils.seed && uvicorn ...: tự động seed tài khoản mật khẩu 123456 mỗi lần container restart — cực kỳ nguy hiểm nếu mang đi deploy
Dòng RUN mkdir -p /app/data /app/uploads tạo /app/data, nhưng DATABASE_URL mặc định trỏ tới ./smartrent.db (lưu thẳng trong /app, không dùng /app/data)
Lộ công khai ảnh CCCD và biên lai thanh toán mount thẳng /uploads qua StaticFiles không có xác thực. Trong khi hệ thống lưu ảnh CCCD và ảnh biên lai chuyển khoản ở đó bất kỳ ai có URL đều tải được mà không cần JWT
Có lỗ hổng IDOR nhân viên chỉ được gán Khu trọ A vẫn xem được CCCD, sửa, hoặc xóa khách thuê của Khu trọ B, vài lỗi khác tương tự
Hardcode trong file config.py
Tạo khách thuê không truyền mật khẩu sẽ tự gán mật khẩu và trả plaintext password trong response. bất cứ hệ thống nào server không được gửi mật khẩu về. ở đây có thể làm gửi mail chứa mật khẩu cho user hoặc bắt buộc phải điển pass. bét nhất nếu vẫn muốn tự sinh pass thì client sinh pass và hiển thị còn api thì gửi đủ lên backend
Không có Logout / Revoke Refresh Token
Không có rate limiting chống brute-force hay chống spam /uploads làm đầy ổ đĩa
Có thể tạo hoá đơn có cùng mã có thể dẫn đến lỗi
API GET không được phép ghi DB
N+1 query
test viết hầu như là happy case mà k bắt lỗi các case exception ──────
ĐIỂM CỘNG
Kiến trúc layer ok
có chuẩn response json
Xử lý upload ảnh có đổi tên UUID, chống path traversal
Có viết test
Xử lý task nhanh (mỗi tội ẩu)
````

---

## 13. Review Giao diện & UX (Mở rộng Container, Lightbox Modal xem ảnh, Đổi mật khẩu, Quên mật khẩu, Trang 404 & Dọn code thừa)

*Thời điểm: `2026-12-17T03:00:59Z`*

````markdown
bản mới giao diện tạm dc container page còn thừa nhiều 2 bên 1 số mục xem ảnh lại mở trang khác thay vì mở modal để phóng to ảnh xem biểu đồ, giao diện chức năng tổng the oke
hiện tại k có chức nawg đổi mật khẩu cho bản thân
thiếu quen mật khẩu
cài 1 vài thuư viện thừa mà k dùng có tạo 1 số component mà k dùng
k có trang lỗi cụ thể là 404
[12:30 SA](https://sphoton.workdone.vn/sphoton/pl/g545iue5yf8yifp97czhbk6jgo)
nếu đi theo happy case và enduser sử dụng thì oke. còn về công nghệ & code thì dừng lại mức demo
````
