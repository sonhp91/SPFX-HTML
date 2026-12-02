import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import * as WebIFC from "web-ifc";

const WASM_PATH = "https://cdn.jsdelivr.net/npm/web-ifc@0.0.77/";
const MAX_PROPERTY_ROWS = 350;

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
  elementCount: document.querySelector("#element-count"),
  meshCount: document.querySelector("#mesh-count"),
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
let ifcApi;
let ifcReadyPromise;
let modelID = null;
let selectedExpressID = null;
let selectedMeshes = [];
let propertyRows = [];
let pointerDown = null;

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

initScene();
bindEvents();
initializeIfcEngine();

function initScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x07111f);
  scene.fog = new THREE.FogExp2(0x07111f, 0.0009);

  camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100000);
  camera.position.set(12, 10, 12);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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

  const resizeObserver = new ResizeObserver(resizeRenderer);
  resizeObserver.observe(ui.viewport);
  resizeRenderer();
  renderer.setAnimationLoop(() => {
    controls.update();
    renderer.render(scene, camera);
  });
}

async function initializeIfcEngine() {
  if (ifcReadyPromise) return ifcReadyPromise;
  ifcReadyPromise = (async () => {
    try {
      setEngineState("loading", "Đang khởi tạo IFC Engine");
      ifcApi = new WebIFC.IfcAPI();
      ifcApi.SetWasmPath(WASM_PATH);
      await ifcApi.Init();
      setEngineState("ready", "IFC Engine sẵn sàng");
      setFooter("Sẵn sàng mở tệp IFC");
      return ifcApi;
    } catch (error) {
      ifcReadyPromise = null;
      setEngineState("error", "Không thể tải IFC Engine");
      showError(`Không thể khởi tạo bộ đọc IFC. Kiểm tra kết nối mạng hoặc chính sách CDN. ${error?.message ?? error}`);
      throw error;
    }
  })();
  return ifcReadyPromise;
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
  });
  ui.clearSelection.addEventListener("click", clearSelection);
  ui.propertyFilter.addEventListener("input", renderProperties);
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !ui.dropZone.hidden) {
      hideUploadPanel(true);
      return;
    }
    if (event.key === "Escape") clearSelection();
  });
}

async function loadIfcFile(file) {
  if (!file.name.toLowerCase().endsWith(".ifc")) {
    showError("Vui lòng chọn tệp có phần mở rộng .ifc.");
    return;
  }

  hideError();
  showLoading("Đang đọc mô hình…", "Khởi tạo IFC Engine");
  setFooter(`Đang mở ${file.name}`);

  try {
    await initializeIfcEngine();
    await clearCurrentModel();

    showLoading("Đang đọc mô hình…", "Nạp dữ liệu IFC vào bộ nhớ");
    const bytes = new Uint8Array(await file.arrayBuffer());
    modelID = await ifcApi.OpenModel(bytes, {
      COORDINATE_TO_ORIGIN: true,
      USE_FAST_BOOLS: true
    });

    if (modelID === null || modelID === undefined || modelID < 0) {
      throw new Error("IFC Engine không tạo được model ID hợp lệ.");
    }

    showLoading("Đang dựng hình học…", "Chuyển đổi IFC thành mesh 3D");
    const elementIDs = new Set();
    let meshes = 0;
    const materialCache = new Map();

    ifcApi.StreamAllMeshes(modelID, (flatMesh) => {
      const expressID = Number(flatMesh.expressID);
      elementIDs.add(expressID);
      const geometries = flatMesh.geometries;

      for (let index = 0; index < geometries.size(); index += 1) {
        const placed = geometries.get(index);
        const geometry = ifcApi.GetGeometry(modelID, placed.geometryExpressID);
        try {
          const vertexData = ifcApi.GetVertexArray(geometry.GetVertexData(), geometry.GetVertexDataSize());
          const indexData = ifcApi.GetIndexArray(geometry.GetIndexData(), geometry.GetIndexDataSize());
          const bufferGeometry = createBufferGeometry(vertexData, indexData);
          const transform = new THREE.Matrix4().fromArray(placed.flatTransformation);
          bufferGeometry.applyMatrix4(transform);
          bufferGeometry.computeBoundingBox();
          bufferGeometry.computeBoundingSphere();

          const color = placed.color;
          const alpha = Number.isFinite(color.w) ? color.w : 1;
          const key = [color.x, color.y, color.z, alpha].map((value) => Number(value).toFixed(3)).join("|");
          let material = materialCache.get(key);
          if (!material) {
            material = new THREE.MeshStandardMaterial({
              color: new THREE.Color(color.x, color.y, color.z),
              metalness: 0.02,
              roughness: 0.76,
              side: THREE.DoubleSide,
              transparent: alpha < 0.999,
              opacity: alpha,
              depthWrite: alpha >= 0.999
            });
            materialCache.set(key, material);
          }

          const mesh = new THREE.Mesh(bufferGeometry, material);
          mesh.userData.expressID = expressID;
          mesh.userData.sharedMaterial = material;
          modelRoot.add(mesh);
          meshes += 1;
        } finally {
          if (typeof geometry.delete === "function") geometry.delete();
        }
      }
    });

    if (!meshes) throw new Error("Không tìm thấy hình học hiển thị trong tệp IFC này.");

    ui.fileName.textContent = file.name;
    ui.fileName.title = file.name;
    ui.fileSize.textContent = formatBytes(file.size);
    ui.elementCount.textContent = elementIDs.size.toLocaleString("vi-VN");
    ui.meshCount.textContent = meshes.toLocaleString("vi-VN");
    ui.modelState.textContent = "Đã tải";
    ui.modelState.classList.add("is-loaded");
    hideUploadPanel();
    setViewControlsEnabled(true);
    fitCameraToObject(modelRoot, "iso");
    setFooter(`Đã tải ${file.name} · ${elementIDs.size.toLocaleString("vi-VN")} đối tượng · ${meshes.toLocaleString("vi-VN")} mesh`);
  } catch (error) {
    console.error(error);
    await clearCurrentModel();
    showError(`Không thể mở tệp IFC. ${error?.message ?? error}`);
    setFooter("Mở tệp thất bại");
  } finally {
    hideLoading();
  }
}

function createBufferGeometry(vertices, indices) {
  const vertexCount = Math.floor(vertices.length / 6);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);

  for (let source = 0, target = 0; source + 5 < vertices.length; source += 6, target += 3) {
    positions[target] = vertices[source];
    positions[target + 1] = vertices[source + 1];
    positions[target + 2] = vertices[source + 2];
    normals[target] = vertices[source + 3];
    normals[target + 1] = vertices[source + 4];
    normals[target + 2] = vertices[source + 5];
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  return geometry;
}

async function clearCurrentModel() {
  clearSelection();
  const uniqueMaterials = new Set();
  for (const child of [...modelRoot.children]) {
    const materials = Array.isArray(child.material) ? child.material : [child.material];
    materials.filter(Boolean).forEach((material) => uniqueMaterials.add(material));
    modelRoot.remove(child);
    child.geometry?.dispose();
  }
  uniqueMaterials.forEach((material) => material.dispose());

  if (ifcApi && modelID !== null) {
    try { ifcApi.CloseModel(modelID); } catch (error) { console.warn("Không thể đóng model IFC", error); }
  }
  modelID = null;
  ui.modelState.textContent = "Chưa tải";
  ui.modelState.classList.remove("is-loaded");
  ui.fileName.textContent = "—";
  ui.fileSize.textContent = "—";
  ui.elementCount.textContent = "—";
  ui.meshCount.textContent = "—";
  setViewControlsEnabled(false);
}

function pickElement(event) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);
  const [hit] = raycaster.intersectObjects(modelRoot.children, false);
  if (!hit) {
    clearSelection();
    return;
  }
  const expressID = hit.object.userData.expressID;
  if (Number.isFinite(expressID)) selectElement(expressID);
}

async function selectElement(expressID) {
  restoreSelectedMaterials();
  selectedExpressID = expressID;
  selectedMeshes = modelRoot.children.filter((mesh) => mesh.userData.expressID === expressID);
  selectedMeshes.forEach((mesh) => {
    mesh.userData.selectionMaterial = mesh.material.clone();
    mesh.userData.selectionMaterial.color.lerp(new THREE.Color(0x36d7c2), 0.48);
    mesh.userData.selectionMaterial.emissive.setHex(0x0b5c55);
    mesh.userData.selectionMaterial.emissiveIntensity = 0.9;
    mesh.material = mesh.userData.selectionMaterial;
  });

  ui.clearSelection.disabled = false;
  ui.propertyFilter.disabled = false;
  ui.selectedName.textContent = `Express ID ${expressID}`;
  ui.selectedType.textContent = "Đang đọc thuộc tính IFC…";
  ui.propertyContent.innerHTML = '<div class="empty-properties"><div class="spinner"></div><p>Đang truy vấn dữ liệu phần tử…</p></div>';

  try {
    const properties = await ifcApi.GetLine(modelID, expressID, true);
    const typeName = getIfcTypeName(properties?.type);
    const displayName = unwrapValue(properties?.Name) || unwrapValue(properties?.LongName) || `Express ID ${expressID}`;
    ui.selectedName.textContent = displayName;
    ui.selectedType.textContent = `${typeName} · Express ID ${expressID}`;
    propertyRows = flattenProperties(properties);
    ui.propertyFilter.value = "";
    renderProperties();
  } catch (error) {
    console.error(error);
    propertyRows = [];
    ui.selectedType.textContent = `Express ID ${expressID}`;
    ui.propertyContent.innerHTML = '<div class="no-results">Không thể đọc thuộc tính của phần tử này.</div>';
  }
}

function clearSelection() {
  restoreSelectedMaterials();
  selectedExpressID = null;
  selectedMeshes = [];
  propertyRows = [];
  ui.selectedName.textContent = "Chưa chọn đối tượng";
  ui.selectedType.textContent = "Nhấp vào mô hình để kiểm tra dữ liệu IFC.";
  ui.clearSelection.disabled = true;
  ui.propertyFilter.disabled = true;
  ui.propertyFilter.value = "";
  ui.propertyContent.innerHTML = '<div class="empty-properties"><div aria-hidden="true">◎</div><p>Thuộc tính IFC sẽ xuất hiện tại đây.</p></div>';
}

function restoreSelectedMaterials() {
  selectedMeshes.forEach((mesh) => {
    if (mesh.userData.selectionMaterial) {
      mesh.userData.selectionMaterial.dispose();
      delete mesh.userData.selectionMaterial;
    }
    mesh.material = mesh.userData.sharedMaterial;
  });
}

function flattenProperties(root) {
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
  rows.push({ group: "Định danh", key: "type", value: getIfcTypeName(root?.type) });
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
  try { return JSON.stringify(value); } catch { return String(value); }
}

function getIfcTypeName(typeCode) {
  if (!Number.isFinite(typeCode)) return "IFC Entity";
  try {
    if (typeof ifcApi?.GetNameFromTypeCode === "function") return ifcApi.GetNameFromTypeCode(typeCode) || `IFC type ${typeCode}`;
    if (typeof WebIFC.GetNameFromTypeCode === "function") return WebIFC.GetNameFromTypeCode(typeCode) || `IFC type ${typeCode}`;
  } catch (error) {
    console.debug("Không ánh xạ được IFC type", error);
  }
  return `IFC type ${typeCode}`;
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
}

function resizeRenderer() {
  const width = Math.max(ui.viewport.clientWidth, 1);
  const height = Math.max(ui.viewport.clientHeight, 1);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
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
function hideLoading() { ui.loading.hidden = true; }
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
function hideError() { ui.viewerMessage.hidden = true; }
function setFooter(message) { ui.footerStatus.textContent = message; }
function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} ${units[index]}`;
}
