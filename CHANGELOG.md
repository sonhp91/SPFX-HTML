# Changelog

## [1.1.0] - 2026-12-02

### Added

- Module Web Worker `src/ifc.worker.js` để parse IFC và tạo hình học ngoài main thread.
- Turbo cache IndexedDB cho bản hình học đã tối ưu.
- Dấu vân tay SHA-256 từ metadata và mẫu đầu/cuối tệp để nhận diện cache.
- GPU instancing theo geometry + material.
- Thống kê nguồn tải, mesh gốc, draw calls và chế độ render.
- Nút xóa Turbo cache.
- Tài liệu so sánh Flinker, Fragments, xeokit, Autodesk Platform Services và Speckle.

### Changed

- Mỗi `geometryExpressID` chỉ tạo một `BufferGeometry` dùng chung.
- Renderer chuyển từ animation loop liên tục sang on-demand rendering.
- Pixel ratio tự giảm cho mô hình lớn.
- Khi mở từ cache, thuộc tính IFC được nạp theo nhu cầu ở lần chọn cấu kiện đầu tiên.
- Cập nhật giao diện và trạng thái tải cho pipeline tối ưu.

### Preserved

- Mở/kéo-thả IFC, orbit, pan, zoom, fit, isometric và top view.
- Chọn cấu kiện, highlight, đọc và lọc thuộc tính IFC.
- Chỉ hiện mục upload khi người dùng nhấn **Mở tệp IFC**.
- Xử lý local-first và triển khai GitHub Pages.

## [1.0.1] - 2026-12-02

### Fixed

- Khung upload ẩn mặc định, tự đóng sau khi mô hình tải và chỉ hiện khi người dùng yêu cầu.
- Bổ sung nút đóng và hỗ trợ phím Esc.

## [1.0.0] - 2026-12-02

### Added

- Bản IFC Viewer đầu tiên bằng Three.js và web-ifc.
