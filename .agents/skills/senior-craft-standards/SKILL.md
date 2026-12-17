---
name: senior-craft-standards
description: >-
  Enforces senior engineering craft standards, up-to-date SDK/API verification,
  anti-AI-slop UI design discipline, and concise production-grade coding norms
  across all projects (HTML/CSS/JS, Python, Java). Always apply when designing,
  scaffolding, reviewing, or implementing features and user interfaces.
---

# Senior Engineering & UI Craft Standards

Áp dụng bộ tiêu chuẩn bắt buộc dưới đây cho mọi dự án nhằm đảm bảo tính hiện đại, độ chính xác kỹ thuật, thẩm mỹ giao diện chuyên nghiệp và tránh các mẫu code/UI rập khuôn kiểu AI.

---

## 1. Quy trình & Xu thế (Process & Up-to-Date APIs)

- **Kiểm tra cú pháp mới nhất trước khi dùng SDK/Thư viện mới:**
  - Khi tích hợp bất kỳ thư viện, framework hoặc Google/Cloud SDK mới nào, **bắt buộc** dùng skill `retrieving-developer-knowledge` (hoặc tra cứu tài liệu chính thức) để xác minh phiên bản, API signature và best practices mới nhất — tuyệt đối không dựa vào trí nhớ lỗi thời.
- **Chia nhỏ công việc & Thiết kế luồng dữ liệu trước khi code:**
  - Phân rã bài toán thành các bước/module nhỏ, độc lập và dễ kiểm chứng.
  - Làm rõ luồng dữ liệu (Input → Validation → Processing/State → Persistence → Output/UI rendering) trước khi viết code triển khai.

---

## 2. Chống "AI Slop" trên Giao diện (HTML / CSS / JS)

Giao diện phải mang tính thực dụng, tinh tế như sản phẩm thực tế của một design engineer:

- **KHÔNG dùng emoji trong text giao diện:**
  - Tuyệt đối không chèn emoji (`🚀`, `✨`, `🔥`, `✅`, `📊`, ...) vào tiêu đề, nút bấm, nhãn menu, badge hay thông báo trên UI.
  - Luôn sử dụng **SVG icon** gọn nhẹ, đồng bộ nét (stroke/fill nhất quán, ví dụ Lucide/Heroicons inline SVG) kèm `aria-hidden="true"` khi mang tính trang trí.
- **KHÔNG dùng dữ liệu mẫu sáo rỗng:**
  - Cấm dùng `"Lorem ipsum..."`, `"John Doe"`, `"Jane Smith"`, `"Acme Corp"`, `"example@email.com"` chung chung vô nghĩa.
  - Sử dụng dữ liệu giả lập sát ngữ cảnh thực tế của bài toán (tên, số liệu, trạng thái, ngày tháng hợp lý) hoặc trạng thái rỗng (empty state) rõ ràng nếu chưa có dữ liệu.
- **Tránh lạm dụng gradient tím / màu mè:**
  - Không tự ý dùng nền gradient tím-xanh rực rỡ, hiệu ứng neon/glow hay bóng đổ quá đà kiểu template AI mặc định.
  - Chọn bảng màu trung tính có chủ đích (surface, border, text hierarchy, 1 màu nhấn chính rõ ràng) với độ tương phản tốt.
- **Design System gọn gàng, trọng tâm vào Typography & Whitespace:**
  - Tổ chức CSS Variables (`--bg-*`, `--surface-*`, `--text-*`, `--border-*`, `--accent-*`, `--space-*`, `--radius-*`, `--font-*`) nhất quán ngay từ đầu.
  - Đầu tư vào tỷ lệ chữ (font scale, line-height, letter-spacing), khoảng trắng (padding/gap thoáng, căn chỉnh thẳng hàng) và trải nghiệm tương tác thực tế (focus state, hover tinh tế, responsive sạch sẽ).

---

## 3. Code chuẩn Senior (Python / Java / JS)

- **Súc tích & đúng chuẩn hiện đại của từng ngôn ngữ:**
  - **Python:** Dùng type hints hiện đại (`list[str]`, `X | None`), `pathlib`, dataclasses/Pydantic, context managers, xử lý bất đồng bộ/I/O sạch sẽ.
  - **Java:** Tận dụng cú pháp hiện đại phù hợp phiên bản (records, `Optional`, try-with-resources, Streams hợp lý, DTO/Bean Validation rõ ràng).
  - **JavaScript:** Dùng ES modules, `const`/`let`, `async/await`, destructuring, optional chaining, thao tác DOM an toàn (tránh `innerHTML` với dữ liệu động).
- **Kỷ luật viết Comment:**
  - **KHÔNG** viết comment giải thích những dòng code hiển nhiên (ví dụ: `# tăng biến đếm lên 1`, `// lấy danh sách user`).
  - **Chỉ** viết comment để giải thích **lý do nghiệp vụ / ràng buộc ẩn** (the *why*, không phải *what*) ở các đoạn logic phức tạp, trade-off hoặc edge case đặc biệt, cùng docstring ngắn gọn cho public API/class.
- **Xử lý lỗi rõ ràng & Không Over-engineer:**
  - Bắt lỗi cụ thể (explicit exceptions/errors), không nuốt lỗi âm thầm (`except: pass` hay `catch (e) {}`), trả về thông báo có ngữ cảnh để debug và hiển thị hợp lý cho người dùng.
  - Giữ kiến trúc vừa đủ cho bài toán hiện tại: không tạo tầng abstraction dư thừa, factory/interface rỗng hoặc config phức tạp khi chưa có nhu cầu thực tế.

---

## Checklist tự kiểm tra nhanh

- [ ] Đã kiểm tra tài liệu/API mới nhất (qua `retrieving-developer-knowledge` khi dùng SDK/thư viện mới) và chốt luồng dữ liệu chưa?
- [ ] Giao diện đã sạch 100% emoji, dùng SVG icon, không có Lorem ipsum/John Doe, không lạm dụng gradient tím/màu mè chưa?
- [ ] CSS Variables đã tổ chức thành Design System gọn gàng với typography và khoảng trắng hợp lý chưa?
- [ ] Code Python/Java/JS đã súc tích, không comment thừa, xử lý lỗi rõ ràng và không over-engineer chưa?
