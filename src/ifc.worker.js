import * as WebIFC from "https://cdn.jsdelivr.net/npm/web-ifc@0.0.77/web-ifc-api.js";

const WASM_PATH = "https://cdn.jsdelivr.net/npm/web-ifc@0.0.77/";

let ifcApi = null;
let modelID = null;
let initializationPromise = null;

initialize().catch(() => {
  // The initialization error is reported to the main thread by initialize().
});

self.addEventListener("message", async (event) => {
  const { requestId, type, payload = {} } = event.data ?? {};
  try {
    await initialize();

    if (type === "PARSE") {
      const result = await parseIfc(payload.buffer, requestId);
      postResult(requestId, result, collectTransferables(result));
      return;
    }

    if (type === "OPEN_PROPERTIES") {
      await openForProperties(payload.buffer, requestId);
      postResult(requestId, { opened: true });
      return;
    }

    if (type === "GET_PROPERTIES") {
      const result = await getProperties(payload.expressID);
      postResult(requestId, result);
      return;
    }

    if (type === "CLOSE") {
      closeModel();
      postResult(requestId, { closed: true });
      return;
    }

    throw new Error(`Lệnh IFC Worker không được hỗ trợ: ${type}`);
  } catch (error) {
    postFailure(requestId, error);
  }
});

function initialize() {
  if (initializationPromise) return initializationPromise;
  initializationPromise = (async () => {
    const candidateApi = new WebIFC.IfcAPI();
    candidateApi.SetWasmPath(WASM_PATH);
    await candidateApi.Init();
    ifcApi = candidateApi;
    self.postMessage({ type: "READY" });
  })().catch((error) => {
    initializationPromise = null;
    postFailure(null, error);
    throw error;
  });
  return initializationPromise;
}

async function parseIfc(buffer, requestId) {
  closeModel();
  postProgress(requestId, "Đang phân tích cấu trúc IFC", "Tác vụ nặng đang chạy trong Web Worker");

  const bytes = new Uint8Array(buffer);
  modelID = await ifcApi.OpenModel(bytes, {
    COORDINATE_TO_ORIGIN: true,
    USE_FAST_BOOLS: true
  });
  if (!Number.isFinite(modelID) || modelID < 0) {
    throw new Error("IFC Engine không tạo được model ID hợp lệ.");
  }

  postProgress(requestId, "Đang tối ưu hình học", "Khử hình học trùng lặp và đóng gói dữ liệu GPU");

  const geometries = [];
  const geometryLookup = new Map();
  const geometryIndices = [];
  const expressIDs = [];
  const matrices = [];
  const colors = [];
  const elementIDs = new Set();
  let instanceCount = 0;

  ifcApi.StreamAllMeshes(modelID, (flatMesh) => {
    const expressID = Number(flatMesh.expressID);
    elementIDs.add(expressID);

    for (let index = 0; index < flatMesh.geometries.size(); index += 1) {
      const placed = flatMesh.geometries.get(index);
      const geometryExpressID = Number(placed.geometryExpressID);
      let geometryIndex = geometryLookup.get(geometryExpressID);

      if (geometryIndex === undefined) {
        const geometry = ifcApi.GetGeometry(modelID, geometryExpressID);
        try {
          const vertexData = ifcApi.GetVertexArray(geometry.GetVertexData(), geometry.GetVertexDataSize());
          const indexData = ifcApi.GetIndexArray(geometry.GetIndexData(), geometry.GetIndexDataSize());
          const vertexCount = Math.floor(vertexData.length / 6);
          const positions = new Float32Array(vertexCount * 3);
          const normals = new Float32Array(vertexCount * 3);

          for (let source = 0, target = 0; source + 5 < vertexData.length; source += 6, target += 3) {
            positions[target] = vertexData[source];
            positions[target + 1] = vertexData[source + 1];
            positions[target + 2] = vertexData[source + 2];
            normals[target] = vertexData[source + 3];
            normals[target + 1] = vertexData[source + 4];
            normals[target + 2] = vertexData[source + 5];
          }

          const indices = new Uint32Array(indexData.length);
          indices.set(indexData);
          geometryIndex = geometries.length;
          geometries.push({ geometryExpressID, positions, normals, indices });
          geometryLookup.set(geometryExpressID, geometryIndex);
        } finally {
          if (typeof geometry.delete === "function") geometry.delete();
        }
      }

      geometryIndices.push(geometryIndex);
      expressIDs.push(expressID);
      appendFixedLength(matrices, placed.flatTransformation, 16, 0);
      const color = placed.color;
      colors.push(
        Number.isFinite(color?.x) ? color.x : 0.72,
        Number.isFinite(color?.y) ? color.y : 0.76,
        Number.isFinite(color?.z) ? color.z : 0.8,
        Number.isFinite(color?.w) ? color.w : 1
      );
      instanceCount += 1;

      if (instanceCount % 750 === 0) {
        postProgress(
          requestId,
          "Đang tối ưu hình học",
          `Đã xử lý ${instanceCount.toLocaleString("vi-VN")} phần hình học`
        );
      }
    }
  });

  if (!instanceCount) {
    throw new Error("Không tìm thấy hình học hiển thị trong tệp IFC này.");
  }

  const packedGeometryIndices = Uint32Array.from(geometryIndices);
  const packedExpressIDs = Uint32Array.from(expressIDs);
  const packedMatrices = Float32Array.from(matrices);
  const packedColors = Float32Array.from(colors);
  const estimatedBytes = geometries.reduce(
    (total, item) => total + item.positions.byteLength + item.normals.byteLength + item.indices.byteLength,
    packedGeometryIndices.byteLength + packedExpressIDs.byteLength + packedMatrices.byteLength + packedColors.byteLength
  );

  postProgress(requestId, "Đang chuyển dữ liệu sang trình hiển thị", "Tạo nhóm instance để giảm draw calls");
  return {
    cacheFormat: 2,
    geometries,
    geometryIndices: packedGeometryIndices,
    expressIDs: packedExpressIDs,
    matrices: packedMatrices,
    colors: packedColors,
    elementCount: elementIDs.size,
    meshCount: instanceCount,
    uniqueGeometryCount: geometries.length,
    estimatedBytes
  };
}

async function openForProperties(buffer, requestId) {
  closeModel();
  postProgress(requestId, "Đang chuẩn bị dữ liệu thuộc tính", "Mô hình lấy từ Turbo cache; IFC chỉ được đọc khi bạn chọn cấu kiện");
  const bytes = new Uint8Array(buffer);
  modelID = await ifcApi.OpenModel(bytes, {
    COORDINATE_TO_ORIGIN: true,
    USE_FAST_BOOLS: true
  });
  if (!Number.isFinite(modelID) || modelID < 0) {
    throw new Error("Không thể mở IFC để đọc thuộc tính.");
  }
}

async function getProperties(expressID) {
  if (!Number.isFinite(modelID) || modelID < 0) {
    throw new Error("Mô hình IFC chưa sẵn sàng để truy vấn thuộc tính.");
  }
  const numericID = Number(expressID);
  const properties = await ifcApi.GetLine(modelID, numericID, true);
  let typeName = "IFC Entity";
  try {
    const typeCode = Number(properties?.type);
    if (Number.isFinite(typeCode)) {
      typeName = ifcApi.GetNameFromTypeCode(typeCode) || `IFC type ${typeCode}`;
    }
  } catch {
    // Keep the safe fallback label.
  }
  return { properties: toPlainValue(properties), typeName };
}

function appendFixedLength(target, source, length, fallback) {
  for (let index = 0; index < length; index += 1) {
    const value = Number(source?.[index]);
    target.push(Number.isFinite(value) ? value : fallback);
  }
}

function closeModel() {
  if (ifcApi && modelID !== null) {
    try {
      ifcApi.CloseModel(modelID);
    } catch {
      // Closing is best-effort when the previous parse failed midway.
    }
  }
  modelID = null;
}

function collectTransferables(result) {
  const transferables = [
    result.geometryIndices.buffer,
    result.expressIDs.buffer,
    result.matrices.buffer,
    result.colors.buffer
  ];
  for (const geometry of result.geometries) {
    transferables.push(geometry.positions.buffer, geometry.normals.buffer, geometry.indices.buffer);
  }
  return transferables;
}

function toPlainValue(value, depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (["string", "number", "boolean"].includes(typeof value)) return value;
  if (typeof value === "bigint") return value.toString();
  if (depth > 14) return "[Giới hạn độ sâu]";
  if (typeof value !== "object") return String(value);
  if (seen.has(value)) return "[Tham chiếu vòng]";
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => toPlainValue(item, depth + 1, seen));
  }

  if (ArrayBuffer.isView(value)) {
    return Array.from(value);
  }

  const plain = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "function") continue;
    plain[key] = toPlainValue(item, depth + 1, seen);
  }
  return plain;
}

function postProgress(requestId, title, detail) {
  self.postMessage({ type: "PROGRESS", requestId, title, detail });
}

function postResult(requestId, payload, transferables = []) {
  self.postMessage({ type: "RESULT", requestId, payload }, transferables);
}

function postFailure(requestId, error) {
  self.postMessage({
    type: "ERROR",
    requestId,
    message: error?.message ?? String(error),
    stack: error?.stack ?? ""
  });
}
