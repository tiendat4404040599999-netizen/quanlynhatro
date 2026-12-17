---
name: fullstack-web-dev
description: >-
  Enforces mandatory architecture, contract-first design, and UI state handling
  rules when building full-stack web features with HTML/CSS/JS frontends and
  Python or Java backends. Use this skill whenever creating, modifying, or
  scaffolding web APIs, database schemas, backend services (FastAPI/Flask/Django,
  Spring Boot/Java), or frontend pages/components interacting with backend endpoints.
---

# Full-Stack Web Development Rules (HTML/CSS/JS + Python/Java)

Khi xây dựng hoặc mở rộng bất kỳ tính năng web full-stack nào, **bắt buộc** tuân thủ quy trình và các quy tắc kiến trúc dưới đây theo đúng thứ tự.

---

## 1. Thiết kế trước khi viết code (Design First)

Trước khi sinh code backend hoặc frontend, phải chốt rõ và trình bày ngắn gọn 2 thành phần sau:

1. **Cấu trúc Database (Schema Design)**
   - Liệt kê các bảng / collection, tên cột, kiểu dữ liệu, khóa chính (`PK`), khóa ngoại (`FK`), ràng buộc (`NOT NULL`, `UNIQUE`, `CHECK`), giá trị mặc định và index cần thiết.
2. **API Contract**
   - Xác định đầy đủ cho từng API:
     - **Endpoint** (ví dụ: `/api/v1/items`, `/api/v1/items/{id}`)
     - **HTTP Method** (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`)
     - **Request**: Path params, Query params, Headers và Request Body JSON (kèm kiểu dữ liệu & quy tắc bắt buộc)
     - **Response JSON**: Cấu trúc JSON trả về khi thành công và khi lỗi
     - **HTTP Status Codes**: Ví dụ `200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `404 Not Found`, `409 Conflict`, `422 Unprocessable Entity`, `500 Internal Server Error`

> Không bắt đầu viết code triển khai khi chưa thống nhất Database Schema và API Contract.

---

## 2. Quy tắc Backend (Python / Java)

### 2.1. Phân tách lớp kiến trúc rõ ràng
Luôn tổ chức code thành 3 lớp tách biệt, không viết logic nghiệp vụ hoặc truy vấn DB trực tiếp trong tầng HTTP:

- **Router / Controller** (`routers/`, `controllers/`):
  - Chỉ tiếp nhận HTTP request, parse params/body, gọi Service và trả về HTTP response với status code phù hợp.
- **Service** (`services/`):
  - Chứa toàn bộ business logic, điều phối transaction, kiểm tra quy tắc nghiệp vụ và ném exception nghiệp vụ khi vi phạm.
- **Model / Repository** (`models/`, `repositories/`):
  - Định nghĩa entity/schema dữ liệu và đóng gói toàn bộ thao tác truy vấn/cập nhật Database.

### 2.2. Validate dữ liệu đầu vào
- Luôn kiểm tra tính hợp lệ của mọi input (path/query/body) ở biên Controller/Router trước khi đưa vào Service:
  - **Python**: Dùng Pydantic models / schema validation (ví dụ FastAPI `BaseModel`, `Field` constraints).
  - **Java**: Dùng DTO kết hợp Bean Validation (`@Valid`, `@NotBlank`, `@NotNull`, `@Size`, `@Min`, v.v.).

### 2.3. Xử lý ngoại lệ & JSON lỗi thống nhất
- Thiết lập Global Exception Handler (ví dụ `@app.exception_handler` trong FastAPI hoặc `@RestControllerAdvice` trong Spring Boot).
- Mọi lỗi (validation error, not found, conflict, unexpected error) **phải** trả về cùng một cấu trúc JSON thống nhất và HTTP status code chính xác, không trả HTML lỗi mặc định hay làm lộ stack trace ra client:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Dữ liệu đầu vào không hợp lệ",
    "details": [
      { "field": "email", "reason": "Email không đúng định dạng" }
    ]
  }
}
```

### 2.4. Bật sẵn CORS cho môi trường local dev
- Cấu hình CORS middleware/filter ngay từ đầu để frontend chạy local (ví dụ `http://localhost:*`, `http://127.0.0.1:*`, hoặc `null` nếu mở file tĩnh khi dev) gọi được API mà không bị lỗi trình duyệt:
  - Cho phép các origin local dev (cấu hình qua biến môi trường hoặc danh sách dev origins rõ ràng).
  - Cho phép đầy đủ các HTTP methods (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`) và headers cần thiết (`Content-Type`, `Authorization`).

---

## 3. Quy tắc Frontend (HTML / CSS / JavaScript)

### 3.1. HTML chuẩn ngữ nghĩa (Semantic HTML)
- Sử dụng đúng thẻ ngữ nghĩa theo vai trò: `<header>`, `<nav>`, `<main>`, `<section>`, `<article>`, `<aside>`, `<footer>`, `<form>`, `<fieldset>`, `<label for="...">`, `<button type="button|submit">`.
- Không lạm dụng `<div>` cho các thành phần tương tác (như nút bấm hoặc liên kết).
- Đảm bảo accessibility cơ bản: thuộc tính `alt` cho ảnh, liên kết `label` với `input`, `aria-live="polite"` cho vùng thông báo trạng thái/lỗi.

### 3.2. CSS gọn gàng & hỗ trợ Responsive
- Dùng CSS variables (`--color-*`, `--space-*`, `--radius-*`) để thống nhất giao diện.
- Bố cục dùng Flexbox / CSS Grid, thiết kế responsive (mobile-first hoặc media queries rõ ràng cho desktop/tablet/mobile), tránh tràn ngang (`overflow-x`) và giữ style tối giản, dễ đọc.

### 3.3. JavaScript (`fetch` + `async/await`) & 3 trạng thái UI bắt buộc
- Mọi giao tiếp API dùng `fetch` với `async/await` và `try / catch / finally`.
- **Bắt buộc** kiểm tra `response.ok` trước khi coi là thành công; nếu `!response.ok`, parse JSON lỗi thống nhất từ server (`data?.error?.message`) để ném lỗi có thông tin rõ ràng.
- Mọi thao tác bất đồng bộ đều phải thể hiện đầy đủ **3 trạng thái UI**:
  1. **Đang tải (Loading):** Hiển thị indicator/skeleton hoặc trạng thái loading, vô hiệu hóa nút submit/hành động để tránh gửi request trùng lặp.
  2. **Thành công (Success):** Ẩn loading, render dữ liệu mới an toàn (ưu tiên `textContent` / tạo DOM node, tránh `innerHTML` với dữ liệu thô để phòng XSS) và hiển thị phản hồi thành công nếu là thao tác ghi.
  3. **Lỗi (Error):** Ẩn loading, hiển thị thông báo lỗi cụ thể nhận từ server (hoặc thông báo mất kết nối nếu lỗi mạng) ngay tại vùng thông báo trên UI để người dùng biết cách xử lý.

---

## Checklist tự kiểm tra trước khi hoàn thành

- [ ] Đã chốt Database Schema và API Contract trước khi code chưa?
- [ ] Backend đã tách rõ Router/Controller, Service, Model/Repository chưa?
- [ ] Input đã được validate và mọi lỗi đều trả về JSON thống nhất chưa?
- [ ] Backend đã bật sẵn CORS cho local dev chưa?
- [ ] Frontend đã dùng HTML ngữ nghĩa, CSS responsive chưa?
- [ ] Mọi lệnh `fetch` (`async/await`) đã xử lý đủ 3 trạng thái UI: Loading, Success, Error (hiển thị message từ server) chưa?
