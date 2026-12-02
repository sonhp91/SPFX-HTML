# QA — IFC Viewer V1.0.1

Ngày kiểm tra: 2026-12-02

## Đã đạt

- `src/app.js` vượt qua kiểm tra cú pháp bằng `node --check`.
- `index.html` được phân tích thành công bằng HTML parser.
- Máy chủ HTTP cục bộ trả về HTTP 200 cho `/`, `/styles.css`, `/src/app.js` và workflow GitHub Pages.
- DOM có đủ các điểm móc chính: file input, nút mở tệp, viewport và vùng thuộc tính.
- Bố cục desktop 1440 × 900 được giữ nguyên từ V1.0.0; thay đổi V1.0.1 chỉ bổ sung trạng thái ẩn/hiện và nút đóng cho mục tải tệp.
- Phiên bản Three.js, web-ifc và đường dẫn `web-ifc.wasm` được ghim cố định.
- Không còn TODO/FIXME trong mã nguồn phát hành.
- Mục tải tệp có thuộc tính `hidden` khi khởi động và CSS bắt buộc `.drop-zone[hidden] { display: none; }`.
- Nút **Mở tệp IFC** chỉ mở mục tải tệp; nút **Chọn tệp từ máy** mới kích hoạt bộ chọn tệp.
- Luồng tải thành công gọi `hideUploadPanel()`; nút đóng và phím `Esc` cũng ẩn mục tải tệp.

## Giới hạn môi trường kiểm tra

Môi trường đóng gói hiện không có Chromium binary cho Playwright và có thể chặn trình duyệt headless truy cập CDN bên ngoài bằng chính sách DNS/CORS. Vì vậy, vòng kiểm thử trình duyệt cuối cùng — tải thư viện từ CDN, khởi tạo WASM, mở một tệp IFC thật và xác nhận trực quan lớp upload — cần được chạy sau khi triển khai GitHub Pages hoặc trên máy có quyền truy cập `cdn.jsdelivr.net`.

## Smoke test sau triển khai

1. Mở URL GitHub Pages và xác nhận trạng thái **IFC Engine sẵn sàng**.
2. Kéo-thả một tệp IFC2X3 hoặc IFC4 hợp lệ.
3. Xác nhận mô hình xuất hiện và thống kê đối tượng/mesh lớn hơn 0.
4. Orbit, pan, zoom; kiểm tra nút Vừa mô hình, Isometric và Mặt bằng.
5. Nhấp một cấu kiện; xác nhận Express ID, IFC type và bảng thuộc tính xuất hiện.
6. Tìm một từ khóa trong ô Lọc thuộc tính và nhấn Esc để bỏ chọn.
7. Xác nhận mục tải tệp không đè lên mô hình sau khi tải; nhấn **Mở tệp IFC** để hiện lại và nhấn nút × hoặc `Esc` để đóng.
