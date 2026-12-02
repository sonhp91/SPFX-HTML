# IFC Viewer V1.0.1

Web App tĩnh để tải và xem mô hình IFC trực tiếp trong trình duyệt. V1.0 tập trung vào một luồng ổn định: **mở IFC → xem 3D → chọn cấu kiện → đọc thuộc tính**.

## Chức năng

- Mở hoặc kéo-thả tệp `.ifc` từ máy người dùng.
- Dựng hình học IFC bằng `web-ifc` và hiển thị bằng Three.js.
- Orbit, pan, zoom; góc nhìn isometric, mặt bằng và vừa mô hình.
- Chọn cấu kiện bằng raycasting và làm nổi bật cấu kiện.
- Đọc, nhóm và lọc thuộc tính IFC theo Express ID.
- Hiển thị tên tệp, dung lượng, số đối tượng và số mesh.
- Responsive cho desktop, tablet và màn hình nhỏ.
- Không tải tệp IFC lên máy chủ ứng dụng; dữ liệu được xử lý trong trình duyệt.
- Mục tải tệp chỉ hiện khi nhấn **Mở tệp IFC** và tự ẩn sau khi mô hình tải thành công.

## Công nghệ và phiên bản đã ghim

- Three.js `0.186.1`
- web-ifc `0.0.77`
- ES Modules + Import Map
- GitHub Pages

Ứng dụng dùng CDN cho thư viện JavaScript và tệp WASM. Máy người dùng cần truy cập được `cdn.jsdelivr.net`.

## Chạy cục bộ

Không mở trực tiếp bằng `file://`, vì ES Modules và WASM cần HTTP.

```bash
cd IFC-Viewer-v1.0.1
python3 -m http.server 8080
```

Sau đó mở `http://localhost:8080`.

## Đưa lên GitHub

```bash
git init
git add .
git commit -m "fix: release IFC Viewer v1.0.1"
git branch -M main
git remote add origin https://github.com/<OWNER>/<REPOSITORY>.git
git push -u origin main
git tag -a v1.0.1 -m "IFC Viewer v1.0.1"
git push origin v1.0.1
```

Trong repository:

1. Vào **Settings → Pages**.
2. Tại **Build and deployment**, chọn **Source: GitHub Actions**.
3. Workflow `.github/workflows/pages.yml` sẽ triển khai nhánh `main`.

## Cấu trúc

```text
IFC-Viewer-v1.0.1/
├── .github/workflows/pages.yml
├── src/app.js
├── index.html
├── styles.css
├── .nojekyll
├── CHANGELOG.md
├── LICENSE
├── QA.md
└── README.md
```

## Giới hạn V1.0

- Tệp rất lớn có thể dùng nhiều RAM và làm chậm tab vì quá trình dựng hình chạy phía trình duyệt.
- V1.0 chưa có cây không gian, mặt cắt, đo kích thước, phân loại theo tầng, ghi/sửa IFC hoặc xuất IFC.
- V1.0 chưa tích hợp Microsoft 365 Copilot, Excel hoặc PDF.
- Một số thuộc tính quan hệ sâu được giới hạn số dòng hiển thị để bảo vệ giao diện.

## Lộ trình gần nhất

- **V1.1:** tải lại tệp gốc, cây Project/Site/Building/Storey, cô lập/ẩn đối tượng.
- **V1.2:** đọc Excel/PDF và liên kết dữ liệu tài liệu với đối tượng IFC.
- **V2.0:** tích hợp Copilot Agent qua backend có xác thực.
