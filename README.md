# IFC Viewer V1.1.0 — Turbo large-model edition

Web app tĩnh để mở IFC trực tiếp trong trình duyệt. Bản V1.1.0 giữ mô hình **local-first** và tập trung giảm thời gian chờ, mức dùng RAM/GPU và độ giật khi mở mô hình lớn.

## Tối ưu mới

1. **Web Worker:** `web-ifc` phân tích và tessellate mô hình ngoài luồng giao diện. Tab vẫn phản hồi khi IFC đang được xử lý.
2. **Khử hình học trùng lặp:** mỗi `geometryExpressID` chỉ tạo một `BufferGeometry`; các vị trí lặp lại dùng ma trận biến đổi.
3. **GPU instancing:** các phần hình học có cùng geometry + material được gom vào `THREE.InstancedMesh`, giảm draw calls đáng kể.
4. **Turbo cache cục bộ:** bản hình học nhị phân đã tối ưu được lưu trong IndexedDB. Lần mở sau bỏ qua bước parse/tessellation nặng.
5. **Lazy properties:** khi mở từ Turbo cache, IFC chỉ được parse lại để đọc thuộc tính sau lần nhấp cấu kiện đầu tiên.
6. **On-demand rendering:** không render 60 FPS khi camera đứng yên.
7. **Adaptive quality:** mô hình từ 75.000 phần hình học trở lên tự hạ pixel ratio về `1×` để ưu tiên hiệu năng.
8. **Bảo vệ dung lượng:** không tự cache một bản tối ưu lớn hơn 512 MB hoặc khi quota trình duyệt không đủ.

## Chức năng

- Mở hoặc kéo-thả `.ifc` từ máy người dùng.
- Xem 3D, orbit, pan, zoom, fit model, isometric và mặt bằng.
- Chọn cấu kiện bằng raycast trên `InstancedMesh`.
- Đọc, nhóm và lọc thuộc tính IFC theo Express ID.
- Hiển thị số đối tượng, số mesh gốc, số draw calls và nguồn tải.
- Xóa Turbo cache ngay trong giao diện.
- Responsive cho desktop, tablet và màn hình nhỏ.
- Không upload tệp IFC lên backend.

## Công nghệ đã ghim

- Three.js `0.186.1`
- web-ifc `0.0.77`
- ES Modules + module Web Worker
- IndexedDB
- GitHub Pages

Ứng dụng dùng CDN cho JavaScript và WASM. Máy người dùng cần truy cập được `cdn.jsdelivr.net`.

## Luồng mở mô hình

### Lần đầu

```text
IFC File
  → Web Worker / web-ifc
  → unique geometries + packed instance arrays
  → GPU instancing
  → render
  → lưu Turbo cache nền
```

### Lần sau trên cùng trình duyệt

```text
IFC File fingerprint
  → IndexedDB Turbo cache
  → GPU instancing
  → render
```

Turbo cache được nhận diện bằng SHA-256 của metadata và mẫu 64 KB đầu/cuối tệp. Cache hết hạn sau 30 ngày và có thể xóa thủ công.

## Chạy cục bộ

Không mở bằng `file://`; ES Modules, Worker và WASM cần HTTP.

```bash
cd IFC-Viewer-v1.1.0
python3 -m http.server 8080
```

Mở `http://localhost:8080`.

## Đưa lên GitHub Pages

```bash
git init
git add .
git commit -m "feat: release IFC Viewer v1.1.0 turbo performance"
git branch -M main
git remote add origin https://github.com/<OWNER>/<REPOSITORY>.git
git push -u origin main
git tag -a v1.1.0 -m "IFC Viewer v1.1.0"
git push origin v1.1.0
```

Trong repository, chọn **Settings → Pages → Source: GitHub Actions**. Workflow `.github/workflows/pages.yml` triển khai nhánh `main`.

## Cấu trúc

```text
IFC-Viewer-v1.1.0/
├── .github/workflows/pages.yml
├── src/
│   ├── app.js
│   └── ifc.worker.js
├── index.html
├── styles.css
├── ARCHITECTURE.md
├── CHANGELOG.md
├── QA.md
├── LICENSE
└── README.md
```

## Giới hạn và hướng nâng cấp

- Lần mở đầu vẫn phải parse IFC; Web Worker làm giao diện mượt hơn nhưng không loại bỏ chi phí đó.
- IndexedDB phụ thuộc quota và chính sách của trình duyệt; cache có thể bị hệ điều hành thu hồi.
- Tệp IFC cực lớn vẫn có thể vượt giới hạn RAM của thiết bị hoặc giới hạn `ArrayBuffer` của trình duyệt.
- Bước tiếp theo cho triển khai nhiều người dùng là **tiền xử lý IFC một lần** thành Fragments/XKT hoặc định dạng streaming phía server/CDN. Xem `ARCHITECTURE.md`.
- Cần đo benchmark trên chính các mô hình mục tiêu; không tuyên bố một tỷ lệ tăng tốc cố định khi chưa có dữ liệu thiết bị và tệp thực tế.
