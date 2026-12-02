# IFC Viewer V1.1.1 — Initialization Patch

Bản vá này sửa toàn bộ lỗi đã xác định trong luồng khởi tạo của `src/app.js` và `src/ifc.worker.js`, đồng thời giữ nguyên logic đọc IFC, Turbo cache, GPU instancing và truy vấn thuộc tính.

## Lỗi gốc đã xác nhận

Trong `ifc.worker.js` gốc, `initialize()` được gọi trước khi câu lệnh `let initializationPromise;` được thực thi. Hàm `initialize()` truy cập biến này khi biến còn nằm trong Temporal Dead Zone (TDZ), làm Worker dừng ngay với lỗi:

```text
ReferenceError: Cannot access 'initializationPromise' before initialization
```

Đây là nguyên nhân trực tiếp của thông báo “Không thể khởi tạo bộ đọc IFC” trong ảnh lỗi.

## Các sửa đổi

### `src/ifc.worker.js`

- Đưa `initializationPromise` lên trước lời gọi `initialize()` và gán giá trị ban đầu `null`.
- Khởi tạo `IfcAPI` trong biến cục bộ; chỉ gán vào trạng thái toàn cục sau khi `Init()` thành công.
- Khi khởi tạo thất bại, xóa trạng thái `ifcApi` và `initializationPromise` để lần thử sau có thể khởi tạo lại.
- Chỉ gửi một lỗi khởi tạo không gắn `requestId` từ tác vụ khởi động; tránh báo lỗi trùng lặp.

### `src/app.js`

- Thêm `bootstrap()` để kiểm tra phần tử DOM trước khi khởi tạo scene và Worker.
- Thêm thông báo rõ ràng nếu trình duyệt không hỗ trợ Web Worker.
- Thêm giới hạn chờ khởi tạo Worker 45 giây để không treo vô hạn khi CDN/WASM không phản hồi.
- Xử lý cả sự kiện `error` và `messageerror` của Worker.
- Khi Worker hỏng, hủy Worker, xóa trạng thái Promise cũ và từ chối toàn bộ request đang chờ, cho phép khởi tạo lại sạch sẽ.
- Nếu `postMessage()` ném lỗi đồng bộ, xóa request khỏi hàng đợi thay vì để Promise treo.
- Thêm phương án dự phòng `window.resize` khi trình duyệt không có `ResizeObserver`.

## Cách cập nhật

1. Sao lưu hai tệp hiện tại.
2. Chép đè đúng đường dẫn:

```text
src/app.js
src/ifc.worker.js
```

3. Commit và push lên nhánh triển khai GitHub Pages.
4. Chờ GitHub Actions hoàn tất.
5. Mở trang và nhấn `Ctrl + F5` để bỏ cache cũ.
6. Kiểm tra trạng thái “Turbo IFC Engine sẵn sàng”, sau đó mở một tệp IFC nhỏ trước khi thử mô hình lớn.

## Tệp kèm theo

- `src/app.js`: bản cập nhật hoàn chỉnh.
- `src/ifc.worker.js`: bản cập nhật hoàn chỉnh.
- `initialization-fix.patch`: unified diff so với hai tệp gốc.
- `QA.md`: kết quả kiểm tra và giới hạn kiểm thử.
