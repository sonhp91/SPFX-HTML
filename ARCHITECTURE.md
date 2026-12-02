# Kiến trúc tối ưu IFC trên web

## Kết luận

V1.1.0 chọn giải pháp **local-first, không backend** để vẫn triển khai được bằng GitHub Pages:

- Web Worker cho parse/tessellation.
- Khử geometry trùng lặp.
- GPU instancing để giảm draw calls.
- Turbo cache IndexedDB để lần mở sau bỏ qua parse/tessellation.
- Lazy property loading và on-demand rendering.

Đây là bước nâng cấp ít phá vỡ nhất từ V1.0.1. Với hệ thống sản xuất nhiều người dùng hoặc mô hình cực lớn, kiến trúc mục tiêu nên tiền xử lý IFC một lần thành định dạng nhị phân streaming và phân phối qua object storage/CDN.

## So sánh các hướng tương tự Flinker IFC

| Hướng | Cơ chế chính | Điểm mạnh | Đổi lại | Mức phù hợp |
|---|---|---|---|---|
| Flinker IFC/IFCZIP optimizer | Loại property/quantity/classification không dùng và deflate `.ifczip` | File nhỏ; giữ hình học và spatial hierarchy | Mất dữ liệu thuộc tính đã loại; cần bước tối ưu ngoài viewer | Tốt cho dashboard chỉ cần geometry |
| That Open Fragments | Binary, deduplicated, worker, progressive/chunked loading và instancing | Open source MIT; giữ BIM data; phù hợp streaming | Cần chuyển IFC → Fragments và quản lý file dẫn xuất | Lựa chọn mục tiêu tốt nhất cho open-source stack |
| xeokit XKT/XGF | Tiền xử lý IFC sang định dạng tối ưu cho xeokit | WebGL BIM viewer hiệu năng cao, tải nhanh | Thay rendering stack và thêm conversion pipeline | Tốt khi chấp nhận chuyển khỏi Three.js trực tiếp |
| Autodesk Platform Services / SVF2 | Cloud Model Derivative dịch mô hình cho Viewer SDK | Pipeline cloud trưởng thành, multi-format | Cần backend, OAuth, storage và chi phí dịch vụ | Tốt cho enterprise Autodesk ecosystem |
| Speckle Viewer | Convert mô hình sang object/bundle tối ưu và tải bằng viewer | Versioning/collaboration và viewer sẵn có | Phụ thuộc Speckle server/cloud workflow | Tốt cho cộng tác dữ liệu mô hình |
| V1.1 Turbo local | Worker + dedupe + instancing + IndexedDB | Không backend, không upload, giữ app hiện tại | Lần đầu vẫn parse IFC; cache theo từng trình duyệt | Tốt nhất cho GitHub Pages hiện tại |

## Vì sao không sao chép nguyên cách tối ưu IFCZIP

Ứng dụng này cần chọn cấu kiện và đọc thuộc tính IFC. Việc xóa property sets/quantities như một IFCZIP geometry-only optimizer sẽ làm mất dữ liệu mà panel thuộc tính đang dùng. Vì vậy V1.1.0 tối ưu **biểu diễn hình học và đường tải**, không sửa tệp nguồn.

## Pipeline V1.1.0

```text
Main thread                         IFC Worker
-----------                         ----------
File fingerprint ────────────────►  web-ifc Init
       │                            OpenModel
       ├─ cache hit                 StreamAllMeshes
       │     │                      dedupe geometryExpressID
       │     └──► build instances ◄ packed typed arrays
       │
       └─ cache miss ────────────► parse once
                    ◄──────────── transferable buffers
                           │
                           ├─ GPU InstancedMesh
                           ├─ on-demand rendering
                           └─ IndexedDB cache (background)
```

### Dữ liệu đóng gói từ Worker

- `geometries[]`: position, normal và index của mỗi geometry duy nhất.
- `geometryIndices`: geometry được dùng bởi từng instance.
- `expressIDs`: ánh xạ instance → IFC Express ID.
- `matrices`: ma trận 4×4 đóng gói liên tục.
- `colors`: RGBA đóng gói liên tục.

Các typed array được chuyển quyền sở hữu bằng `postMessage(..., transferables)` để tránh clone buffer lớn.

## Lộ trình khuyến nghị

### V1.1 — đã thực hiện

Tối ưu local-first trong trình duyệt, không thay backend/deployment.

### V1.2 — preprocessed Fragments

1. Tạo CLI/Azure Function/GitHub Action chuyển IFC thành `.frag` một lần.
2. Lưu `.frag` và metadata trong object storage/CDN.
3. Viewer mở `.frag` trước; chỉ dùng IFC runtime import làm fallback.
4. Phân tách dữ liệu theo model/storey/discipline khi cần streaming theo vùng.

### V1.3 — production delivery

- HTTP range/CDN cache.
- Manifest phiên bản và content hash.
- Worker pool có giới hạn.
- Telemetry thời gian tải, memory và lỗi theo kích thước model.
- Regression benchmark bằng bộ IFC chuẩn của dự án.

## Nguồn tham khảo

- Flinker optimizer: https://docs.flinker.app/docs/IFC_to_IFCZIP_Optimizer.html
- Flinker browser viewer: https://viewer.flinker.app/
- That Open Fragments: https://thatopen.com/bim-software-open-source/fragments/
- That Open IfcImporter: https://docs.thatopen.com/Tutorials/Fragments/Fragments/IfcImporter
- xeokit Convert: https://xeokit.io/sdk-v2/api-doc/xeokit-convert/
- Autodesk Model Derivative API: https://aps.autodesk.com/developer/overview/model-derivative-api
- Speckle Viewer docs: https://docs.speckle.systems/developers/viewer/introduction
