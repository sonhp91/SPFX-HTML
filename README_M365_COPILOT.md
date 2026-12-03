# IFC Viewer v1.2.0 — Copilot Chat

## Nội dung cập nhật

- Thêm nút **Copilot** nổi ở góc phải và khung chat responsive.
- Kết nối với Copilot Studio theo hai phương thức:
  1. **Direct Line / Token Endpoint**: phù hợp với GitHub Pages và không cần sửa `index.html`.
  2. **Backend API / Microsoft 365 Agents SDK**: dùng khi cần Entra ID, SSO, chính sách doanh nghiệp hoặc logic server.
- Tự động gửi ngữ cảnh mô hình IFC đang mở và cấu kiện đang chọn:
  - tên, kích thước và nguồn tải của tệp;
  - số đối tượng, mesh, draw calls và chế độ hiệu năng;
  - Express ID, loại, tên và tối đa 100 dòng thuộc tính của cấu kiện đang chọn.
- Hỗ trợ lịch sử hội thoại trong phiên, suggested actions, citations/links, trạng thái kết nối, timeout và làm mới Direct Line token.
- Không dùng `innerHTML` cho nội dung do Agent trả về; tin nhắn được hiển thị bằng `textContent`.
- Không lưu Direct Line token vào `localStorage`; token chỉ tồn tại trong bộ nhớ trang.
- Sửa lỗi TDZ `initializationPromise` trong `ifc.worker.js` và chỉ gán `ifcApi` sau khi `Init()` thành công.
- Bổ sung timeout và dọn request cho IFC Worker; thêm fallback khi trình duyệt không có `ResizeObserver`.

## Cập nhật mã nguồn

Chép đè đúng hai tệp:

```text
src/app.js
src/ifc.worker.js
```

Không cần sửa HTML: `app.js` tự tạo giao diện chat và CSS khi trang chạy.

## Cách 1 — Copilot Studio Direct Line

### Chuẩn bị Agent

1. Mở Agent trong Microsoft Copilot Studio.
2. Save và **Publish** Agent.
3. Mở **Channels → Mobile app**.
4. Sao chép **Token Endpoint**.
5. Nếu tổ chức yêu cầu, cấu hình xác thực người dùng và quyền truy cập Agent trong Copilot Studio/Entra ID.

### Kết nối trong IFC Viewer

1. Mở Web App và nhấn **Copilot**.
2. Mở **Cài đặt** (biểu tượng bánh răng).
3. Chọn **Copilot Studio · Direct Line**.
4. Dán **Token Endpoint** vào trường Endpoint HTTPS.
5. Bật **Gửi ngữ cảnh mô hình và cấu kiện đang chọn**.
6. Nhấn **Lưu & kết nối**.

> Không dán Direct Line secret hoặc client secret vào trình duyệt. Mã JavaScript chỉ nhận conversation token ngắn hạn từ Token Endpoint.

## Cách 2 — Backend dùng Microsoft 365 Agents SDK

Chọn **M365 Agents SDK · Backend API**, sau đó nhập URL API HTTPS. Frontend gửi:

```json
{
  "message": "Tóm tắt cấu kiện đang chọn",
  "conversationId": null,
  "user": {
    "id": "ifc-user-...",
    "name": "IFC Viewer User"
  },
  "context": {
    "model": {
      "loaded": true,
      "fileName": "model.ifc",
      "fileSizeBytes": 123456,
      "source": "IFC mới",
      "elementCount": 1000,
      "meshCount": 2500,
      "drawCalls": 300,
      "performanceMode": "Cân bằng · 1.5×"
    },
    "selection": {
      "expressID": 42,
      "name": "Wall-01",
      "type": "IFCWALL · Express ID 42",
      "properties": []
    }
  },
  "client": {
    "name": "IFC Viewer",
    "version": "1.2.0"
  }
}
```

API trả về tối thiểu:

```json
{
  "text": "Nội dung trả lời",
  "conversationId": "optional-id",
  "suggestedActions": ["Câu hỏi tiếp theo"],
  "citations": [
    { "title": "Nguồn", "url": "https://example.com" }
  ]
}
```

Backend phải tự xử lý Entra ID/MSAL, quyền `CopilotStudio.Copilots.Invoke`, connection URL của Agent, CORS và authorization của người gọi. Không đưa app-only token, certificate hoặc client secret xuống frontend.

## Cấu hình tự động (tùy chọn)

Có thể khai báo trước khi module `src/app.js` chạy:

```html
<script>
window.IFC_COPILOT_CONFIG = {
  mode: "directline",
  endpoint: "https://...token-endpoint...",
  agentName: "IFC Copilot",
  userName: "IFC Viewer User",
  sendContext: true
};
</script>
```

Nếu không khai báo, người dùng cấu hình trực tiếp bằng nút bánh răng; cấu hình không chứa secret được lưu cục bộ trong trình duyệt.

## Giới hạn hiện tại

- Agent chỉ biết metadata mô hình và thuộc tính của **cấu kiện đang chọn** mà frontend gửi kèm; chưa có chỉ mục đầy đủ cho toàn bộ file IFC.
- Direct Line token không thay thế xác thực người dùng. Nếu cần danh tính và quyền M365 theo người dùng, cấu hình Agent authentication/SSO hoặc dùng backend Agents SDK.
- Phiên bản này là chat + truyền ngữ cảnh đọc; chưa tự động thực thi lệnh sửa hình học IFC.
- Cần smoke-test trên GitHub Pages với Agent thật vì CORS, quyền tenant và cấu hình channel phụ thuộc môi trường M365 của tổ chức.
