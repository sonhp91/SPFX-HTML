# QA — IFC Viewer V1.1.1 Initialization Patch

## Kiểm tra đã thực hiện

- Tái hiện lỗi trên `ifc.worker.js` gốc bằng mô phỏng ES module: tiến trình kết thúc với `ReferenceError: Cannot access 'initializationPromise' before initialization`.
- Kiểm tra cú pháp cả hai tệp bằng `node --check`.
- Phân tích cú pháp ECMAScript module của cả hai tệp bằng Acorn (`ecmaVersion: latest`, `sourceType: module`).
- Mô phỏng khởi động Worker với `IfcAPI.Init()` thành công: Worker phát đúng một thông điệp `READY` và không phát `ERROR`.
- Mô phỏng khởi tạo `app.js` với DOM, Three.js, OrbitControls và Worker tối giản: bootstrap hoàn tất và footer chuyển sang “Turbo IFC Engine sẵn sàng”.
- Mô phỏng lần khởi tạo đầu thất bại, lần thứ hai thành công: trạng thái được đặt lại, Worker thử lại, phát `READY` và xử lý lệnh `CLOSE` thành công.
- Kiểm tra không còn tham chiếu cũ tới `rejectWorkerReady`.
- Kiểm tra thứ tự khai báo: `initializationPromise` được khởi tạo trước lời gọi `initialize()`.

## Kết quả

Tất cả kiểm tra tĩnh và kiểm tra mô phỏng khởi tạo đều đạt.

## Giới hạn

Gói đầu vào chỉ gồm `app.js`, `ifc.worker.js` và ảnh lỗi; không có toàn bộ `index.html`, import map, CSS hoặc tệp IFC mẫu. Vì vậy chưa thực hiện được smoke test trình duyệt đầy đủ với WebGL, CDN, WASM và mô hình IFC thật. Sau khi triển khai, cần kiểm tra trên GitHub Pages bằng cùng URL CDN và một tệp IFC thực tế.
