# QA — IFC Viewer V1.1.0

Ngày kiểm tra: 2026-12-02

## Kiểm tra tự động/thực hiện trong gói phát hành

- `src/app.js` và `src/ifc.worker.js` vượt qua `node --check`.
- `index.html` được HTML parser phân tích thành công.
- DOM có đủ các điểm móc của viewer, thống kê hiệu năng, cache, loading và bảng thuộc tính.
- Import Map ghim Three.js `0.186.1`; Worker ghim web-ifc `0.0.77` và cùng đường dẫn WASM.
- Máy chủ HTTP cục bộ trả HTTP 200 cho `/`, `/styles.css`, `/src/app.js`, `/src/ifc.worker.js` và workflow Pages.
- ZIP chứa đúng một thư mục gốc `IFC-Viewer-v1.1.0/` và đủ tệp phát hành.
- Không còn `TODO`, `FIXME` hoặc `debugger` trong source phát hành.

## Kiểm tra logic quan trọng

- Dữ liệu hình học từ Worker dùng transferables thay vì clone các buffer lớn.
- Worker đóng model trước khi mở model khác.
- Hình học lặp lại được đóng gói một lần và tái sử dụng bởi `InstancedMesh`.
- Express ID được lưu theo instance để raycast vẫn chọn đúng cấu kiện.
- Highlight dùng overlay, không clone toàn bộ geometry.
- Cache có version format, thời hạn 30 ngày, giới hạn 512 MB/model và kiểm tra quota.
- Cache lỗi hoặc thiếu quota không làm hỏng luồng mở IFC.
- Mô hình từ cache vẫn đọc thuộc tính bằng lazy-open của IFC nguồn.
- Renderer không chạy liên tục khi camera đứng yên.
- Overlay upload vẫn ẩn mặc định và hỗ trợ đóng bằng nút ×/Esc.

## Smoke test bắt buộc trên trình duyệt

1. Mở GitHub Pages và xác nhận **Turbo IFC Engine sẵn sàng**.
2. Mở một IFC nhỏ; xác nhận mô hình xuất hiện, số mesh và draw calls lớn hơn 0.
3. Xác nhận draw calls nhỏ hơn hoặc bằng mesh gốc.
4. Orbit/pan/zoom; kiểm tra fit, isometric, top view và lưới.
5. Chọn cấu kiện; xác nhận highlight, Express ID, IFC type và thuộc tính.
6. Reload trang, mở lại đúng tệp; xác nhận **Nguồn tải: Turbo cache**.
7. Ở lần mở từ cache, chọn cấu kiện đầu tiên và xác nhận thuộc tính được tải theo nhu cầu.
8. Nhấn **Xóa cache**, reload và xác nhận tệp được xử lý lại.
9. Thử một mô hình lớn; xác nhận giao diện vẫn phản hồi khi Worker đang phân tích.
10. Mở DevTools → Performance/Memory để so sánh với V1.0.1 trên cùng tệp, trình duyệt và thiết bị.

## Giới hạn môi trường kiểm tra

Môi trường đóng gói không có browser runtime được bảo đảm truy cập CDN/WASM. Vì vậy không thể xác nhận thời gian parse thực tế, GPU instancing, IndexedDB quota và raycast trên tệp IFC thật trong môi trường này. Các mục đó cần smoke-test sau triển khai hoặc trên máy có quyền truy cập `cdn.jsdelivr.net`.

## Mẫu benchmark đề xuất

Ghi cho mỗi tệp: dung lượng IFC, số đối tượng, mesh gốc, draw calls, thời gian lần đầu, thời gian cache-hit, peak JS heap, GPU/device, trình duyệt và phiên bản. Chỉ so sánh V1.0.1/V1.1.0 khi dùng cùng tệp và cùng máy.
