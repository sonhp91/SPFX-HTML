import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const CACHE_DB_NAME = "ifc-viewer-turbo-v1";
const CACHE_STORE_NAME = "models";
const CACHE_FORMAT = 2;
const CACHE_MAX_MODEL_BYTES = 512 * 1024 * 1024;
const CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_PROPERTY_ROWS = 350;
const WORKER_INIT_TIMEOUT_MS = 45_000;

const ui = {
  viewport: document.querySelector("#viewport"),
  fileInput: document.querySelector("#file-input"),
  openFile: document.querySelector("#open-file"),
  openFileEmpty: document.querySelector("#open-file-empty"),
  closeUpload: document.querySelector("#close-upload"),
  dropZone: document.querySelector("#drop-zone"),
  loading: document.querySelector("#loading"),
  loadingTitle: document.querySelector("#loading-title"),
  loadingDetail: document.querySelector("#loading-detail"),
  viewerMessage: document.querySelector("#viewer-message"),
  engineStatus: document.querySelector("#engine-status"),
  footerStatus: document.querySelector("#footer-status"),
  modelState: document.querySelector("#model-state"),
  fileName: document.querySelector("#file-name"),
  fileSize: document.querySelector("#file-size"),
  loadSource: document.querySelector("#load-source"),
  elementCount: document.querySelector("#element-count"),
  meshCount: document.querySelector("#mesh-count"),
  drawCallCount: document.querySelector("#draw-call-count"),
  performanceMode: document.querySelector("#performance-mode"),
  cacheStatus: document.querySelector("#cache-status"),
  clearCache: document.querySelector("#clear-cache"),
  fitModel: document.querySelector("#fit-model"),
  viewIso: document.querySelector("#view-iso"),
  viewTop: document.querySelector("#view-top"),
  toggleGrid: document.querySelector("#toggle-grid"),
  selectedName: document.querySelector("#selected-name"),
  selectedType: document.querySelector("#selected-type"),
  clearSelection: document.querySelector("#clear-selection"),
  propertyFilter: document.querySelector("#property-filter"),
  propertyContent: document.querySelector("#property-content")
};

let renderer;
let scene;
let camera;
let controls;
let grid;
let modelRoot;
let selectionRoot;
let selectionMaterial;
let worker;
let workerReadyPromise;
let requestCounter = 0;
let activeFile = null;
let activeFileKey = null;
let workerModelKey = null;
let propertyOpenPromise = null;
let selectedExpressID = null;
let propertyRows = [];
let pointerDown = null;
let animationFrame = null;
let controlsActive = false;
let settleFrames = 0;
let cacheEpoch = 0;
const pendingWorkerRequests = new Map();

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const tempMatrix = new THREE.Matrix4();

bootstrap();

function bootstrap() {
  try {
    validateUiBindings();
    initScene();
    bindEvents();
  } catch (error) {
    console.error("Không thể khởi tạo IFC Viewer", error);
    if (ui.viewerMessage) {
      ui.viewerMessage.textContent = `Không thể khởi tạo giao diện IFC Viewer. ${error?.message ?? error}`;
      ui.viewerMessage.hidden = false;
    }
    return;
  }

  initializeCacheStatus().catch((error) => console.info("Không thể đọc trạng thái Turbo cache", error));
  initializeIfcWorker().catch((error) => console.error("Không thể khởi tạo IFC Worker", error));
}

function validateUiBindings() {
  const missing = Object.entries(ui)
    .filter(([, element]) => !element)
    .map(([name]) => name);
  if (missing.length) {
    throw new Error(`Thiếu phần tử giao diện bắt buộc: ${missing.join(", ")}`);
  }
}

function initScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07111f);
  scene.fog = new THREE.FogExp2(0x07111f, 0.0009);

  camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100000);
  camera.position.set(12, 10, 12);

  renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance"
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = false;
  ui.viewport.prepend(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.screenSpacePanning = true;
  controls.target.set(0, 0, 0);
  controls.addEventListener("start", () => {
    controlsActive = true;
    requestRender(60);
  });
  controls.addEventListener("end", () => {
    controlsActive = false;
    requestRender(24);
  });

  scene.add(new THREE.HemisphereLight(0xd9edff, 0x15202d, 2.4));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.2);
  keyLight.position.set(20, 35, 15);
  scene.add(keyLight);
  const fillLight = new THREE.DirectionalLight(0x7dcfff, 1.1);
  fillLight.position.set(-15, 8, -20);
  scene.add(fillLight);

  grid = new THREE.GridHelper(100, 100, 0x2c6d78, 0x183246);
  grid.material.transparent = true;
  grid.material.opacity = 0.34;
  scene.add(grid);

  modelRoot = new THREE.Group();
  modelRoot.name = "IFCModel";
  scene.add(modelRoot);

  selectionRoot = new THREE.Group();
  selectionRoot.name = "IFCSelection";
  scene.add(selectionRoot);

  selectionMaterial = new THREE.MeshStandardMaterial({
    color: 0x36d7c2,
    emissive: 0x0b5c55,
    emissiveIntensity: 1.05,
    metalness: 0,
    roughness: 0.5,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.82,
    depthTest: true,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  if ("ResizeObserver" in window) {
    const resizeObserver = new ResizeObserver(resizeRenderer);
    resizeObserver.observe(ui.viewport);
  } else {
    window.addEventListener("resize", resizeRenderer, { passive: true });
  }
  resizeRenderer();
  requestRender(2);
}

function bindEvents() {
  const openPicker = () => ui.fileInput.click();
  ui.openFile.addEventListener("click", showUploadPanel);
  ui.openFileEmpty.addEventListener("click", openPicker);
  ui.closeUpload.addEventListener("click", () => hideUploadPanel(true));
  ui.fileInput.addEventListener("change", () => {
    const [file] = ui.fileInput.files;
    if (file) loadIfcFile(file);
    ui.fileInput.value = "";
  });

  ["dragenter", "dragover"].forEach((eventName) => {
    ui.viewport.addEventListener(eventName, (event) => {
      event.preventDefault();
      ui.dropZone.classList.add("is-dragging");
    });
  });
  ["dragleave", "drop"].forEach((eventName) => {
    ui.viewport.addEventListener(eventName, (event) => {
      event.preventDefault();
      ui.dropZone.classList.remove("is-dragging");
    });
  });
  ui.viewport.addEventListener("drop", (event) => {
    const file = [...event.dataTransfer.files].find((item) => item.name.toLowerCase().endsWith(".ifc"));
    if (!file) {
      showError("Tệp được thả không phải định dạng .ifc.");
      return;
    }
    loadIfcFile(file);
  });

  renderer.domElement.addEventListener("pointerdown", (event) => {
    pointerDown = { x: event.clientX, y: event.clientY };
  });
  renderer.domElement.addEventListener("pointerup", (event) => {
    if (!pointerDown || !modelRoot.children.length) return;
    const distance = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
    pointerDown = null;
    if (distance <= 4 && event.button === 0) pickElement(event);
  });

  ui.fitModel.addEventListener("click", () => fitCameraToObject(modelRoot, "iso"));
  ui.viewIso.addEventListener("click", () => fitCameraToObject(modelRoot, "iso"));
  ui.viewTop.addEventListener("click", () => fitCameraToObject(modelRoot, "top"));
  ui.toggleGrid.addEventListener("click", () => {
    grid.visible = !grid.visible;
    ui.toggleGrid.classList.toggle("is-active", grid.visible);
    ui.toggleGrid.setAttribute("aria-pressed", String(grid.visible));
    requestRender(2);
  });
  ui.clearSelection.addEventListener("click", clearSelection);
  ui.propertyFilter.addEventListener("input", renderProperties);
  ui.clearCache.addEventListener("click", clearTurboCache);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !ui.dropZone.hidden) {
      hideUploadPanel(true);
      return;
    }
    if (event.key === "Escape") clearSelection();
  });
}

async function initializeIfcWorker() {
  if (workerReadyPromise) return workerReadyPromise;
  if (!("Worker" in window)) {
    const error = new Error("Trình duyệt không hỗ trợ Web Worker.");
    setEngineState("error", "Turbo IFC Engine không được hỗ trợ");
    showError(error.message);
    throw error;
  }

  let resolveReady;
  let rejectReady;
  let initTimer = null;
  let candidate = null;
  let settled = false;

  const readyPromise = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  workerReadyPromise = readyPromise;

  const failWorker = (reason) => {
    const error = reason instanceof Error ? reason : new Error(String(reason));
    if (initTimer) clearTimeout(initTimer);
    initTimer = null;

    const failedWorker = candidate ?? worker;
    candidate = null;
    failedWorker?.terminate();
    if (worker === failedWorker) worker = null;
    if (workerReadyPromise === readyPromise) workerReadyPromise = null;

    rejectAllWorkerRequests(error);
    setEngineState("error", "Turbo IFC Engine lỗi");
    showError(`Không thể khởi tạo bộ đọc IFC. Kiểm tra kết nối CDN. ${error.message}`);
    if (!settled) {
      settled = true;
      rejectReady(error);
    }
  };

  try {
    setEngineState("loading", "Đang khởi tạo Turbo IFC Engine");
    candidate = new Worker(new URL("./ifc.worker.js", import.meta.url), { type: "module" });
    worker = candidate;

    candidate.addEventListener("message", (event) => {
      const message = event.data ?? {};
      if (message.type === "READY") {
        if (initTimer) clearTimeout(initTimer);
        initTimer = null;
        if (!settled) {
          settled = true;
          resolveReady();
        }
        return;
      }
      if (message.type === "ERROR" && !message.requestId) {
        failWorker(new Error(message.message || "IFC Worker không thể khởi tạo."));
        return;
      }
      handleWorkerMessage(event);
    });

    candidate.addEventListener("error", (event) => {
      event.preventDefault?.();
      failWorker(new Error(event.message || "IFC Worker không thể khởi động."));
    });
    candidate.addEventListener("messageerror", () => {
      failWorker(new Error("Không thể giải mã dữ liệu trả về từ IFC Worker."));
    });

    initTimer = setTimeout(() => {
      failWorker(new Error(`IFC Worker không phản hồi sau ${WORKER_INIT_TIMEOUT_MS / 1000} giây.`));
    }, WORKER_INIT_TIMEOUT_MS);
  } catch (error) {
    failWorker(error);
  }

  await readyPromise;
  setEngineState("ready", "Turbo IFC Engine sẵn sàng");
  setFooter("Sẵn sàng mở tệp IFC · Web Worker + Turbo cache");
  return readyPromise;
}

function handleWorkerMessage(event) {
  const message = event.data ?? {};
  if (message.type === "PROGRESS") {
    if (!ui.loading.hidden) showLoading(message.title, message.detail);
    return;
  }

  const pending = pendingWorkerRequests.get(message.requestId);
  if (!pending) return;
  pendingWorkerRequests.delete(message.requestId);
  if (message.type === "ERROR") {
    pending.reject(new Error(message.message || "IFC Worker gặp lỗi."));
  } else if (message.type === "RESULT") {
    pending.resolve(message.payload);
  } else {
    pending.reject(new Error(`Phản hồi IFC Worker không hợp lệ: ${message.type ?? "không xác định"}`));
  }
}

async function requestWorker(type, payload = {}, transferables = []) {
  await initializeIfcWorker();
  const targetWorker = worker;
  if (!targetWorker) throw new Error("IFC Worker chưa sẵn sàng.");

  const requestId = `request-${++requestCounter}`;
  return new Promise((resolve, reject) => {
    pendingWorkerRequests.set(requestId, { resolve, reject });
    try {
      targetWorker.postMessage({ requestId, type, payload }, transferables);
    } catch (error) {
      pendingWorkerRequests.delete(requestId);
      reject(error);
    }
  });
}

function rejectAllWorkerRequests(error) {
  for (const pending of pendingWorkerRequests.values()) pending.reject(error);
  pendingWorkerRequests.clear();
}

async function loadIfcFile(file) {
  if (!file.name.toLowerCase().endsWith(".ifc")) {
    showError("Vui lòng chọn tệp có phần mở rộng .ifc.");
    return;
  }

  hideError();
  showLoading("Đang chuẩn bị mô hình…", "Tạo dấu vân tay cục bộ để kiểm tra Turbo cache");
  setFooter(`Đang mở ${file.name}`);

  try {
    await initializeIfcWorker();
    await clearCurrentModel(true);
    activeFile = file;
    activeFileKey = await createFileKey(file);

    showLoading("Đang kiểm tra Turbo cache…", "Tìm bản hình học đã tối ưu trên thiết bị này");
    let payload = await getCachedModel(activeFileKey);
    let source = "Turbo cache";

    if (!payload) {
      source = "IFC mới";
      showLoading("Đang đọc mô hình…", "Dữ liệu IFC được chuyển sang Web Worker để giao diện không bị khóa");
      const buffer = await file.arrayBuffer();
      payload = await requestWorker("PARSE", { buffer }, [buffer]);
      workerModelKey = activeFileKey;
    }

    showLoading("Đang tạo mô hình 3D…", "Gộp hình học lặp lại bằng GPU instancing");
    const stats = await buildOptimizedModel(payload);
    applyAdaptiveRenderQuality(payload.meshCount);

    ui.fileName.textContent = file.name;
    ui.fileName.title = file.name;
    ui.fileSize.textContent = formatBytes(file.size);
    ui.loadSource.textContent = source;
    ui.elementCount.textContent = Number(payload.elementCount).toLocaleString("vi-VN");
    ui.meshCount.textContent = Number(payload.meshCount).toLocaleString("vi-VN");
    ui.drawCallCount.textContent = Number(stats.drawCalls).toLocaleString("vi-VN");
    ui.modelState.textContent = "Đã tải";
    ui.modelState.classList.add("is-loaded");
    hideUploadPanel();
    setViewControlsEnabled(true);
    fitCameraToObject(modelRoot, "iso");

    const reduction = payload.meshCount > 0
      ? Math.max(0, Math.round((1 - stats.drawCalls / payload.meshCount) * 100))
      : 0;
    setFooter(
      `${source === "Turbo cache" ? "Mở nhanh từ Turbo cache" : "Đã tối ưu"} · ` +
      `${Number(payload.elementCount).toLocaleString("vi-VN")} đối tượng · ` +
      `${Number(stats.drawCalls).toLocaleString("vi-VN")} draw calls · giảm ${reduction}%`
    );

    if (source === "Turbo cache") {
      ui.cacheStatus.textContent = "Đang dùng bản tối ưu lưu cục bộ. Thuộc tính IFC sẽ được đọc theo nhu cầu.";
    } else {
      ui.cacheStatus.textContent = "Mô hình đã tối ưu; đang lưu Turbo cache nền cho lần mở sau.";
      scheduleCacheStore(activeFileKey, payload, file);
    }
  } catch (error) {
    console.error(error);
    await clearCurrentModel(true);
    showError(`Không thể mở tệp IFC. ${error?.message ?? error}`);
    setFooter("Mở tệp thất bại");
  } finally {
    hideLoading();
  }
}

async function buildOptimizedModel(payload) {
  const geometries = payload.geometries.map((source) => {
    const geometry = new THREE.BufferGeometry();
    const positions = asTypedArray(source.positions, Float32Array);
    const normals = asTypedArray(source.normals, Float32Array);
    const indices = asTypedArray(source.indices, Uint32Array);
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  });

  const geometryIndices = asTypedArray(payload.geometryIndices, Uint32Array);
  const expressIDs = asTypedArray(payload.expressIDs, Uint32Array);
  const matrices = asTypedArray(payload.matrices, Float32Array);
  const colors = asTypedArray(payload.colors, Float32Array);
  const groups = new Map();

  for (let index = 0; index < geometryIndices.length; index += 1) {
    const colorOffset = index * 4;
    const r = colors[colorOffset] ?? 0.72;
    const g = colors[colorOffset + 1] ?? 0.76;
    const b = colors[colorOffset + 2] ?? 0.8;
    const a = colors[colorOffset + 3] ?? 1;
    const materialKey = [r, g, b, a].map((value) => Number(value).toFixed(4)).join("|");
    const key = `${geometryIndices[index]}|${materialKey}`;
    if (!groups.has(key)) {
      groups.set(key, {
        geometryIndex: geometryIndices[index],
        color: [r, g, b, a],
        instanceIndices: []
      });
    }
    groups.get(key).instanceIndices.push(index);
  }

  let groupIndex = 0;
  for (const group of groups.values()) {
    const [r, g, b, a] = group.color;
    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(r, g, b),
      metalness: 0.02,
      roughness: 0.76,
      side: THREE.DoubleSide,
      transparent: a < 0.999,
      opacity: a,
      depthWrite: a >= 0.999
    });
    const mesh = new THREE.InstancedMesh(
      geometries[group.geometryIndex],
      material,
      group.instanceIndices.length
    );
    mesh.name = `IFCInstanceGroup-${groupIndex++}`;
    mesh.userData.expressIDs = new Uint32Array(group.instanceIndices.length);

    group.instanceIndices.forEach((sourceIndex, instanceIndex) => {
      tempMatrix.fromArray(matrices, sourceIndex * 16);
      mesh.setMatrixAt(instanceIndex, tempMatrix);
      mesh.userData.expressIDs[instanceIndex] = expressIDs[sourceIndex];
    });

    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    modelRoot.add(mesh);
  }

  requestRender(3);
  await yieldToBrowser();
  return { drawCalls: groups.size, uniqueGeometries: geometries.length };
}

function asTypedArray(value, Type) {
  if (value instanceof Type) return value;
  if (value instanceof ArrayBuffer) return new Type(value);
  if (ArrayBuffer.isView(value)) {
    return new Type(value.buffer, value.byteOffset, value.byteLength / Type.BYTES_PER_ELEMENT);
  }
  return Type.from(value ?? []);
}

async function clearCurrentModel(closeWorker = false) {
  clearSelection();
  const geometries = new Set();
  const materials = new Set();
  for (const child of [...modelRoot.children]) {
    if (child.geometry) geometries.add(child.geometry);
    const childMaterials = Array.isArray(child.material) ? child.material : [child.material];
    childMaterials.filter(Boolean).forEach((material) => materials.add(material));
    modelRoot.remove(child);
  }
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());

  if (closeWorker && workerReadyPromise) {
    try {
      await requestWorker("CLOSE");
    } catch (error) {
      console.warn("Không thể đóng model IFC trong Worker", error);
    }
    workerModelKey = null;
  }

  activeFile = null;
  activeFileKey = null;
  propertyOpenPromise = null;
  ui.modelState.textContent = "Chưa tải";
  ui.modelState.classList.remove("is-loaded");
  ui.fileName.textContent = "—";
  ui.fileSize.textContent = "—";
  ui.loadSource.textContent = "—";
  ui.elementCount.textContent = "—";
  ui.meshCount.textContent = "—";
  ui.drawCallCount.textContent = "—";
  setViewControlsEnabled(false);
  requestRender(2);
}

function pickElement(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const [hit] = raycaster.intersectObjects(modelRoot.children, false);
  if (!hit || !Number.isInteger(hit.instanceId)) {
    clearSelection();
    return;
  }
  const expressID = Number(hit.object.userData.expressIDs?.[hit.instanceId]);
  if (Number.isFinite(expressID)) selectElement(expressID);
}

async function selectElement(expressID) {
  clearSelectionOverlay();
  selectedExpressID = expressID;

  for (const child of modelRoot.children) {
    const ids = child.userData.expressIDs;
    if (!ids) continue;
    for (let instanceId = 0; instanceId < ids.length; instanceId += 1) {
      if (ids[instanceId] !== expressID) continue;
      child.getMatrixAt(instanceId, tempMatrix);
      const overlay = new THREE.Mesh(child.geometry, selectionMaterial);
      overlay.matrix.copy(child.matrix).multiply(tempMatrix);
      overlay.matrixAutoUpdate = false;
      overlay.frustumCulled = true;
      selectionRoot.add(overlay);
    }
  }

  ui.clearSelection.disabled = false;
  ui.propertyFilter.disabled = false;
  ui.selectedName.textContent = `Express ID ${expressID}`;
  ui.selectedType.textContent = "Đang đọc thuộc tính IFC…";
  ui.propertyContent.innerHTML = '<div class="empty-properties"><div class="spinner"></div><p>Đang truy vấn dữ liệu phần tử…</p></div>';
  requestRender(2);

  const selectionToken = expressID;
  try {
    await ensureWorkerModelForProperties();
    const result = await requestWorker("GET_PROPERTIES", { expressID });
    if (selectedExpressID !== selectionToken) return;
    const properties = result.properties;
    const displayName = unwrapValue(properties?.Name) || unwrapValue(properties?.LongName) || `Express ID ${expressID}`;
    ui.selectedName.textContent = displayName;
    ui.selectedType.textContent = `${result.typeName || "IFC Entity"} · Express ID ${expressID}`;
    propertyRows = flattenProperties(properties, result.typeName);
    ui.propertyFilter.value = "";
    renderProperties();
  } catch (error) {
    console.error(error);
    if (selectedExpressID !== selectionToken) return;
    propertyRows = [];
    ui.selectedType.textContent = `Express ID ${expressID}`;
    ui.propertyContent.innerHTML = '<div class="no-results">Không thể đọc thuộc tính của phần tử này.</div>';
  }
}

async function ensureWorkerModelForProperties() {
  if (workerModelKey === activeFileKey) return;
  if (!activeFile || !activeFileKey) throw new Error("Không còn tệp IFC nguồn để đọc thuộc tính.");
  if (propertyOpenPromise) return propertyOpenPromise;

  propertyOpenPromise = (async () => {
    const buffer = await activeFile.arrayBuffer();
    await requestWorker("OPEN_PROPERTIES", { buffer }, [buffer]);
    workerModelKey = activeFileKey;
  })();

  try {
    await propertyOpenPromise;
  } finally {
    propertyOpenPromise = null;
  }
}

function clearSelection() {
  clearSelectionOverlay();
  selectedExpressID = null;
  propertyRows = [];
  ui.selectedName.textContent = "Chưa chọn đối tượng";
  ui.selectedType.textContent = "Nhấp vào mô hình để kiểm tra dữ liệu IFC.";
  ui.clearSelection.disabled = true;
  ui.propertyFilter.disabled = true;
  ui.propertyFilter.value = "";
  ui.propertyContent.innerHTML = '<div class="empty-properties"><div aria-hidden="true">◎</div><p>Thuộc tính IFC sẽ xuất hiện tại đây.</p></div>';
  requestRender(2);
}

function clearSelectionOverlay() {
  for (const child of [...selectionRoot.children]) selectionRoot.remove(child);
}

function flattenProperties(root, typeName) {
  const rows = [];
  const visited = new WeakSet();

  const walk = (value, path, group, depth) => {
    if (rows.length >= MAX_PROPERTY_ROWS) return;
    const unwrapped = unwrapValue(value);

    if (unwrapped === null || unwrapped === undefined || typeof unwrapped !== "object") {
      if (path) rows.push({ group, key: path, value: formatPropertyValue(unwrapped) });
      return;
    }
    if (visited.has(unwrapped)) return;
    visited.add(unwrapped);

    if (Array.isArray(unwrapped)) {
      if (!unwrapped.length && path) rows.push({ group, key: path, value: "[]" });
      unwrapped.forEach((item, index) => walk(item, `${path}[${index}]`, group, depth + 1));
      return;
    }

    const entries = Object.entries(unwrapped).filter(([key]) => !["expressID", "type"].includes(key));
    for (const [key, item] of entries) {
      const nextPath = path ? `${path}.${key}` : key;
      const nextGroup = depth === 0 ? key : group;
      walk(item, nextPath, nextGroup || "Thông tin", depth + 1);
      if (rows.length >= MAX_PROPERTY_ROWS) break;
    }
  };

  rows.push({ group: "Định danh", key: "expressID", value: String(root?.expressID ?? selectedExpressID ?? "—") });
  rows.push({ group: "Định danh", key: "type", value: typeName || "IFC Entity" });
  walk(root, "", "Thông tin", 0);
  return rows;
}

function renderProperties() {
  const query = ui.propertyFilter.value.trim().toLocaleLowerCase("vi");
  const filtered = propertyRows.filter((row) => `${row.group} ${row.key} ${row.value}`.toLocaleLowerCase("vi").includes(query));
  if (!filtered.length) {
    ui.propertyContent.innerHTML = '<div class="no-results">Không có thuộc tính phù hợp.</div>';
    return;
  }

  const groups = new Map();
  filtered.forEach((row) => {
    const groupName = row.group || "Thông tin";
    if (!groups.has(groupName)) groups.set(groupName, []);
    groups.get(groupName).push(row);
  });

  ui.propertyContent.replaceChildren();
  for (const [groupName, rows] of groups) {
    const section = document.createElement("section");
    section.className = "property-group";
    const heading = document.createElement("h3");
    heading.textContent = groupName;
    section.appendChild(heading);

    rows.forEach((row) => {
      const line = document.createElement("div");
      line.className = "property-row";
      const key = document.createElement("span");
      key.className = "property-key";
      key.textContent = row.key;
      const value = document.createElement("span");
      value.className = "property-value";
      value.textContent = row.value;
      line.append(key, value);
      section.appendChild(line);
    });
    ui.propertyContent.appendChild(section);
  }
}

function unwrapValue(value) {
  if (value && typeof value === "object" && "value" in value && Object.keys(value).length <= 4) return value.value;
  return value;
}

function formatPropertyValue(value) {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "True" : "False";
  if (typeof value === "number") return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(6)));
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function fitCameraToObject(object, view = "iso") {
  if (!object.children.length) return;
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const sphere = box.getBoundingSphere(new THREE.Sphere());
  const radius = Math.max(sphere.radius, 0.1);
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const distance = (radius / Math.sin(fov / 2)) * 1.15;
  const direction = view === "top"
    ? new THREE.Vector3(0.001, 1, 0.001)
    : new THREE.Vector3(1, 0.82, 1).normalize();

  camera.near = Math.max(radius / 1000, 0.01);
  camera.far = Math.max(radius * 100, 1000);
  camera.updateProjectionMatrix();
  camera.position.copy(center).add(direction.multiplyScalar(distance));
  camera.up.set(0, 1, 0);
  controls.target.copy(center);
  controls.minDistance = radius * 0.01;
  controls.maxDistance = radius * 50;
  controls.update();

  grid.position.y = box.min.y - Math.max(radius * 0.003, 0.002);
  const gridScale = Math.max(radius / 30, 0.1);
  grid.scale.setScalar(gridScale);
  requestRender(3);
}

function applyAdaptiveRenderQuality(meshCount) {
  const largeModel = meshCount >= 75000;
  const pixelRatio = largeModel ? 1 : Math.min(window.devicePixelRatio, 1.5);
  renderer.setPixelRatio(pixelRatio);
  ui.performanceMode.textContent = largeModel ? "Hiệu năng cao · 1×" : `Cân bằng · ${pixelRatio.toFixed(1)}×`;
  resizeRenderer();
}

function requestRender(frames = 1) {
  settleFrames = Math.max(settleFrames, frames);
  if (!animationFrame) animationFrame = requestAnimationFrame(renderFrame);
}

function renderFrame() {
  animationFrame = null;
  const changed = controls.update();
  renderer.render(scene, camera);
  settleFrames = Math.max(0, settleFrames - 1);
  if (controlsActive || changed || settleFrames > 0) {
    animationFrame = requestAnimationFrame(renderFrame);
  }
}

function resizeRenderer() {
  const width = Math.max(ui.viewport.clientWidth, 1);
  const height = Math.max(ui.viewport.clientHeight, 1);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  requestRender(2);
}

async function createFileKey(file) {
  const sampleSize = 64 * 1024;
  const first = new Uint8Array(await file.slice(0, Math.min(sampleSize, file.size)).arrayBuffer());
  const lastStart = Math.max(0, file.size - sampleSize);
  const last = new Uint8Array(await file.slice(lastStart, file.size).arrayBuffer());
  const metadata = new TextEncoder().encode(`${file.name}|${file.size}|${file.lastModified}`);
  const combined = new Uint8Array(metadata.length + first.length + last.length);
  combined.set(metadata, 0);
  combined.set(first, metadata.length);
  combined.set(last, metadata.length + first.length);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", combined));
  return [...digest].map((value) => value.toString(16).padStart(2, "0")).join("");
}

function openCacheDatabase() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) {
      reject(new Error("Trình duyệt không hỗ trợ IndexedDB."));
      return;
    }
    const request = indexedDB.open(CACHE_DB_NAME, 1);
    request.addEventListener("upgradeneeded", () => {
      if (!request.result.objectStoreNames.contains(CACHE_STORE_NAME)) {
        request.result.createObjectStore(CACHE_STORE_NAME, { keyPath: "key" });
      }
    });
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

async function getCachedModel(key) {
  try {
    const db = await openCacheDatabase();
    const record = await idbRequest(db, "readonly", (store) => store.get(key));
    db.close();
    if (!record || record.cacheFormat !== CACHE_FORMAT) return null;
    if (Date.now() - record.cachedAt > CACHE_MAX_AGE_MS) {
      await deleteCachedRecord(key);
      return null;
    }
    return record.payload;
  } catch (error) {
    console.info("Turbo cache chưa khả dụng", error);
    ui.cacheStatus.textContent = "Turbo cache không khả dụng; mô hình vẫn được tối ưu trong Web Worker.";
    return null;
  }
}

function scheduleCacheStore(key, payload, file) {
  const scheduledEpoch = cacheEpoch;
  const store = () => {
    if (scheduledEpoch !== cacheEpoch) return;
    putCachedModel(key, payload, file);
  };
  if ("requestIdleCallback" in window) {
    window.requestIdleCallback(store, { timeout: 2500 });
  } else {
    setTimeout(store, 300);
  }
}

async function putCachedModel(key, payload, file) {
  const estimatedBytes = Number(payload.estimatedBytes) || estimatePayloadBytes(payload);
  if (estimatedBytes > CACHE_MAX_MODEL_BYTES) {
    if (activeFileKey === key) {
      ui.cacheStatus.textContent = `Không lưu cache vì bản tối ưu lớn hơn ${formatBytes(CACHE_MAX_MODEL_BYTES)}.`;
    }
    return;
  }

  try {
    if (navigator.storage?.estimate) {
      const { usage = 0, quota = 0 } = await navigator.storage.estimate();
      const available = Math.max(0, quota - usage);
      if (quota && available < estimatedBytes * 1.25) {
        if (activeFileKey === key) {
          ui.cacheStatus.textContent = "Không đủ dung lượng trình duyệt để lưu Turbo cache; mô hình hiện tại vẫn hoạt động.";
        }
        return;
      }
    }

    const db = await openCacheDatabase();
    await idbRequest(db, "readwrite", (store) => store.put({
      key,
      cacheFormat: CACHE_FORMAT,
      cachedAt: Date.now(),
      sourceName: file.name,
      sourceSize: file.size,
      estimatedBytes,
      payload
    }));
    db.close();
    if (activeFileKey === key) {
      ui.cacheStatus.textContent = `Đã lưu ${formatBytes(estimatedBytes)} Turbo cache cục bộ cho lần mở sau.`;
    }
    await initializeCacheStatus(false);
  } catch (error) {
    console.info("Không thể lưu Turbo cache", error);
    if (activeFileKey === key) {
      ui.cacheStatus.textContent = "Không thể lưu Turbo cache (có thể do giới hạn dung lượng); mô hình hiện tại vẫn hoạt động.";
    }
  }
}

async function clearTurboCache() {
  cacheEpoch += 1;
  ui.clearCache.disabled = true;
  try {
    const db = await openCacheDatabase();
    await idbRequest(db, "readwrite", (store) => store.clear());
    db.close();
    ui.cacheStatus.textContent = "Đã xóa toàn bộ Turbo cache trên thiết bị này.";
    await initializeCacheStatus(false);
  } catch (error) {
    showError(`Không thể xóa Turbo cache. ${error?.message ?? error}`);
  } finally {
    ui.clearCache.disabled = false;
  }
}

async function deleteCachedRecord(key) {
  const db = await openCacheDatabase();
  await idbRequest(db, "readwrite", (store) => store.delete(key));
  db.close();
}

function idbRequest(db, mode, operation) {
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(CACHE_STORE_NAME, mode);
    const request = operation(transaction.objectStore(CACHE_STORE_NAME));
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
    transaction.addEventListener("abort", () => reject(transaction.error));
  });
}

async function initializeCacheStatus(replaceMessage = true) {
  if (!navigator.storage?.estimate) {
    if (replaceMessage) ui.cacheStatus.textContent = "Turbo cache dùng IndexedDB cục bộ khi trình duyệt hỗ trợ.";
    return;
  }
  try {
    const { usage = 0, quota = 0 } = await navigator.storage.estimate();
    ui.clearCache.title = `Bộ nhớ trình duyệt đang dùng ${formatBytes(usage)} / ${formatBytes(quota)}`;
    if (replaceMessage) {
      ui.cacheStatus.textContent = `Turbo cache cục bộ · đang dùng ${formatBytes(usage)} / ${formatBytes(quota)}`;
    }
  } catch {
    if (replaceMessage) ui.cacheStatus.textContent = "Turbo cache dùng IndexedDB cục bộ.";
  }
}

function estimatePayloadBytes(payload) {
  let total = 0;
  const add = (value) => {
    if (value?.byteLength) total += value.byteLength;
  };
  add(payload.geometryIndices);
  add(payload.expressIDs);
  add(payload.matrices);
  add(payload.colors);
  for (const geometry of payload.geometries ?? []) {
    add(geometry.positions);
    add(geometry.normals);
    add(geometry.indices);
  }
  return total;
}

function yieldToBrowser() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function setViewControlsEnabled(enabled) {
  ui.fitModel.disabled = !enabled;
  ui.viewIso.disabled = !enabled;
  ui.viewTop.disabled = !enabled;
}

function setEngineState(state, text) {
  ui.engineStatus.classList.toggle("is-ready", state === "ready");
  ui.engineStatus.classList.toggle("is-error", state === "error");
  ui.engineStatus.querySelector("span:last-child").textContent = text;
}

function showLoading(title, detail) {
  ui.loading.hidden = false;
  ui.loadingTitle.textContent = title;
  ui.loadingDetail.textContent = detail;
}

function hideLoading() {
  ui.loading.hidden = true;
}

function showUploadPanel() {
  hideError();
  ui.dropZone.hidden = false;
  ui.openFile.setAttribute("aria-expanded", "true");
  requestAnimationFrame(() => ui.openFileEmpty.focus());
}

function hideUploadPanel(restoreFocus = false) {
  ui.dropZone.hidden = true;
  ui.dropZone.classList.remove("is-dragging");
  ui.openFile.setAttribute("aria-expanded", "false");
  if (restoreFocus) ui.openFile.focus();
}

function showError(message) {
  ui.viewerMessage.textContent = message;
  ui.viewerMessage.hidden = false;
}

function hideError() {
  ui.viewerMessage.hidden = true;
}

function setFooter(message) {
  ui.footerStatus.textContent = message;
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} ${units[index]}`;
}
