import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';

const container = document.getElementById('canvas-container');
const viewportWrap = document.getElementById('viewport-wrap');
const labelsOverlay = document.getElementById('labels-overlay');
const modelSelect = document.getElementById('model-select');
const langSelect = document.getElementById('lang-select');
const modelDesc = document.getElementById('model-description');
const paramsForm = document.getElementById('params-form');
const btnRebuild = document.getElementById('btn-rebuild');
const btnReset = document.getElementById('btn-reset-params');
const buildFeedback = document.getElementById('build-feedback');
const hudDims = document.getElementById('hud-dims');
const hudBed = document.getElementById('hud-bed');
const hudVariantBadge = document.getElementById('hud-variant-badge');
const statusBadge = document.getElementById('status-badge');
const metricsList = document.getElementById('metrics-list');
const alertsBox = document.getElementById('alerts-box');
const exportButtons = document.getElementById('export-buttons');
const overhangLegend = document.getElementById('overhang-legend');

const btnVariantPrint = document.getElementById('btn-variant-print');
const btnVariantAssembly = document.getElementById('btn-variant-assembly');
const btnToggleDims = document.getElementById('btn-toggle-dims');
const btnToggleMeasure = document.getElementById('btn-toggle-measure');
const measurePanel = document.getElementById('measure-panel');
const measureStatus = document.getElementById('measure-status');
const measureSnapRow = document.getElementById('measure-snap-row');
const measureSnap = document.getElementById('measure-snap');
const measureList = document.getElementById('measure-list');
const btnClearMeasure = document.getElementById('btn-clear-measure');

const progressOverlay = document.getElementById('build-progress-overlay');
const progressStage = document.getElementById('progress-stage');
const progressPct = document.getElementById('progress-pct');
const progressBarFill = document.getElementById('progress-bar-fill');
const progressElapsed = document.getElementById('progress-elapsed');

const clipEnabled = document.getElementById('clip-enabled');
const clipAxis = document.getElementById('clip-axis');
const clipSlider = document.getElementById('clip-slider');
const clipValue = document.getElementById('clip-value');

// Three.js scene setup (1 unit = 1 mm, Y-up build plate at Y = 0)
const scene = new THREE.Scene();
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;
container.appendChild(renderer.domElement);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(
  42,
  container.clientWidth / Math.max(1, container.clientHeight),
  0.5,
  4000
);
camera.position.set(85, 70, 95);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(0, 20, 0);

// Studio lights
const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.55);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
keyLight.position.set(110, 180, 120);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 10;
keyLight.shadow.camera.far = 600;
const d = 140;
keyLight.shadow.camera.left = -d;
keyLight.shadow.camera.right = d;
keyLight.shadow.camera.top = d;
keyLight.shadow.camera.bottom = -d;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x93c5fd, 0.65);
rimLight.position.set(-120, 80, -100);
scene.add(rimLight);

const i18n = {
  lang: 'en',
  dict: {},
  fallback: {},
  available: [],
};

function getNestedValue(obj, pathStr) {
  let cur = obj;
  for (const part of pathStr.split('.')) {
    if (!cur || typeof cur !== 'object' || !(part in cur)) return undefined;
    cur = cur[part];
  }
  return cur;
}

function t(key, vars = {}) {
  let val = getNestedValue(i18n.dict, key);
  if (val === undefined) val = getNestedValue(i18n.fallback, key);
  if (typeof val !== 'string') return key;
  return val.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
}

function applyI18nToDom() {
  document.documentElement.lang = i18n.lang;
  document.title = t('pageTitle');
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  document.querySelectorAll('[data-i18n-html]').forEach((el) => {
    el.innerHTML = t(el.dataset.i18nHtml);
  });
  document.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.title = t(el.dataset.i18nTitle);
  });
}

async function fetchJsonSafe(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function loadLocale(langCode, persist = false) {
  if (!Object.keys(i18n.fallback).length) {
    try {
      i18n.fallback = await fetchJsonSafe('/public/locales/en.json');
    } catch {
      i18n.fallback = {};
    }
  }
  const code = (langCode || 'en').toLowerCase();
  if (code === 'en') {
    i18n.lang = 'en';
    i18n.dict = i18n.fallback;
  } else {
    try {
      i18n.dict = await fetchJsonSafe(`/public/locales/${encodeURIComponent(code)}.json`);
      i18n.lang = code;
    } catch {
      i18n.lang = 'en';
      i18n.dict = i18n.fallback;
    }
  }
  if (persist) {
    try {
      localStorage.setItem('cad_studio_lang', i18n.lang);
    } catch {
      // Ignore storage errors
    }
  }
  if (langSelect) {
    langSelect.value = i18n.lang;
  }
  applyI18nToDom();

  // Re-render dynamic state when switching languages live
  if (state.currentSchema) {
    updateVariantButtons();
  }
  if (state.currentMeta) {
    renderMetaPanel(state.currentMeta);
  }
  if (currentFloorSize > 0) {
    hudBed.textContent =
      state.viewVariant === 'assembly'
        ? t('hudAssemblyGrid', { size: currentFloorSize })
        : t('hudBed');
  }
  if (state.measureMode || state.measurements.length > 0) {
    renderMeasureList();
    updateMeasurePanelVisibility();
  }
}

async function initI18n() {
  let info = { defaultLocale: 'en', available: [{ code: 'en', label: 'English' }] };
  try {
    info = await fetchJsonSafe('/api/locales');
  } catch {
    // Use fallback English only
  }
  i18n.available = info.available || [{ code: 'en', label: 'English' }];
  if (langSelect) {
    langSelect.innerHTML = i18n.available
      .map((item) => `<option value="${item.code}">${item.label}</option>`)
      .join('');
  }

  const urlLang = new URLSearchParams(window.location.search).get('lang')?.toLowerCase();
  let storedLang = null;
  try {
    storedLang = localStorage.getItem('cad_studio_lang')?.toLowerCase() || null;
  } catch {
    storedLang = null;
  }

  const hasCode = (c) => Boolean(c && i18n.available.some((item) => item.code === c));
  const chosen = hasCode(urlLang)
    ? urlLang
    : (hasCode(storedLang) ? storedLang : (hasCode(info.defaultLocale) ? info.defaultLocale : 'en'));

  await loadLocale(chosen, false);
}

// Floor grid + shadow catcher (dynamically resized for print bed vs assembly)
const floorGroup = new THREE.Group();
scene.add(floorGroup);
let currentFloorSize = 0;

function updateFloorGrid(sizeMm, isAssembly = false) {
  const targetSize = isAssembly
    ? Math.max(300, Math.ceil(sizeMm / 100) * 100 + 100)
    : 220;
  if (targetSize !== currentFloorSize) {
    disposeObject(floorGroup);
    floorGroup.clear();

    const divisions = isAssembly ? Math.max(12, Math.round(targetSize / 25)) : 22;
    const grid = new THREE.GridHelper(targetSize, divisions, 0x334155, 0x1e293b);
    grid.position.y = 0;
    floorGroup.add(grid);

    const bedPlaneGeo = new THREE.PlaneGeometry(targetSize, targetSize);
    const bedPlaneMat = new THREE.ShadowMaterial({ opacity: 0.28 });
    const bedPlane = new THREE.Mesh(bedPlaneGeo, bedPlaneMat);
    bedPlane.rotation.x = -Math.PI / 2;
    bedPlane.position.y = -0.02;
    bedPlane.receiveShadow = true;
    floorGroup.add(bedPlane);

    const axes = new THREE.AxesHelper(Math.min(45, targetSize * 0.14));
    axes.position.set(-targetSize / 2 + 10, 0.1, targetSize / 2 - 10);
    floorGroup.add(axes);

    const shadowHalf = Math.max(140, targetSize * 0.65);
    keyLight.shadow.camera.left = -shadowHalf;
    keyLight.shadow.camera.right = shadowHalf;
    keyLight.shadow.camera.top = shadowHalf;
    keyLight.shadow.camera.bottom = -shadowHalf;
    keyLight.shadow.camera.updateProjectionMatrix();

    currentFloorSize = targetSize;
  }

  hudBed.textContent = isAssembly
    ? t('hudAssemblyGrid', { size: currentFloorSize })
    : t('hudBed');
}
updateFloorGrid(220, false);

const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);

const gltfLoader = new GLTFLoader();
const stlLoader = new STLLoader();

const state = {
  models: [],
  currentModel: null,
  currentSchema: null,
  currentMeta: null,
  printMeta: null,
  assemblyMeta: null,
  viewVariant: 'print', // 'print' | 'assembly'
  currentMode: 'shaded',
  modelGroup: null,
  modelBounds: null,
  hasError: false,
  showDimensions: true,
  dimensionsGroup: null,
  dimensionLabels: [],
  measureMode: false,
  measureType: 'point', // 'point' | 'edge' | 'face'
  pendingPoint: null,
  measurements: [],
  nextMeasureId: 1,
  topologyCache: new WeakMap(),
};

let progressTimer = null;
let progressStartTime = 0;

function showProgress(percent, stageText) {
  if (!progressStartTime) {
    progressStartTime = performance.now();
  }
  progressOverlay.classList.remove('hidden');
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  progressBarFill.style.width = `${clamped}%`;
  progressPct.textContent = `${clamped}%`;
  if (stageText) {
    progressStage.textContent = stageText;
  }
  if (!progressTimer) {
    progressTimer = setInterval(() => {
      const sec = (performance.now() - progressStartTime) / 1000;
      progressElapsed.textContent = `${sec.toFixed(1)} s`;
    }, 100);
  }
}

function hideProgress() {
  if (progressTimer) {
    clearInterval(progressTimer);
    progressTimer = null;
  }
  progressStartTime = 0;
  progressElapsed.textContent = '0.0 s';
  progressOverlay.classList.add('hidden');
}

const hoverOverlayGroup = new THREE.Group();
scene.add(hoverOverlayGroup);

function clearHoverOverlay() {
  disposeObject(hoverOverlayGroup);
  hoverOverlayGroup.clear();
}

const raycaster = new THREE.Raycaster();
const pointerDownPos = { x: 0, y: 0, active: false };

const hoverMarker = new THREE.Mesh(
  new THREE.SphereGeometry(1, 16, 16),
  new THREE.MeshBasicMaterial({ color: 0x22d3ee, depthTest: false })
);
hoverMarker.visible = false;
hoverMarker.renderOrder = 1001;
scene.add(hoverMarker);

const pendingMarker = new THREE.Mesh(
  new THREE.SphereGeometry(1, 16, 16),
  new THREE.MeshBasicMaterial({ color: 0xfbbf24, depthTest: false })
);
pendingMarker.visible = false;
pendingMarker.renderOrder = 1001;
scene.add(pendingMarker);

const previewLineGeom = new THREE.BufferGeometry().setFromPoints([
  new THREE.Vector3(),
  new THREE.Vector3(),
]);
const previewLine = new THREE.Line(
  previewLineGeom,
  new THREE.LineBasicMaterial({ color: 0xfde047, depthTest: false })
);
previewLine.visible = false;
previewLine.renderOrder = 998;
scene.add(previewLine);

const previewLabelEl = document.createElement('div');
previewLabelEl.className = 'dim-label dim-measure hidden';
labelsOverlay.appendChild(previewLabelEl);
let previewLabelPos = null;

function disposeObject(root) {
  if (!root) return;
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => m.dispose());
    }
  });
}

function getActiveClippingPlanes() {
  return clipEnabled.checked ? [clipPlane] : [];
}

function buildOverhangMesh(sourceMesh) {
  const geom = sourceMesh.geometry.index
    ? sourceMesh.geometry.toNonIndexed()
    : sourceMesh.geometry.clone();
  sourceMesh.updateMatrixWorld(true);
  geom.applyMatrix4(sourceMesh.matrixWorld);
  geom.computeVertexNormals();

  const pos = geom.attributes.position;
  const count = pos.count;
  const colors = new Float32Array(count * 3);

  const safeColor = new THREE.Color(0x64748b);
  const warnColor = new THREE.Color(0xf59e0b);
  const dangerColor = new THREE.Color(0xef4444);

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();

  const threshold45 = -Math.sin((45 * Math.PI) / 180);
  const threshold55 = -Math.sin((55 * Math.PI) / 180);

  for (let i = 0; i < count; i += 3) {
    vA.fromBufferAttribute(pos, i);
    vB.fromBufferAttribute(pos, i + 1);
    vC.fromBufferAttribute(pos, i + 2);
    ab.subVectors(vB, vA);
    ac.subVectors(vC, vA);
    normal.crossVectors(ab, ac).normalize();

    const minY = Math.min(vA.y, vB.y, vC.y);
    let c = safeColor;
    if (minY > 0.25 && normal.y < threshold55) {
      c = dangerColor;
    } else if (minY > 0.25 && normal.y < threshold45) {
      c = warnColor;
    }
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = c.r;
      colors[(i + k) * 3 + 1] = c.g;
      colors[(i + k) * 3 + 2] = c.b;
    }
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    clippingPlanes: getActiveClippingPlanes(),
  });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function applyDisplayMode(mode) {
  state.currentMode = mode;
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });
  overhangLegend.classList.toggle('hidden', mode !== 'overhang');

  if (!state.modelGroup) return;

  // Clear any previously generated overhang overlay
  const existingOverhang = state.modelGroup.getObjectByName('__overhang_overlay__');
  if (existingOverhang) {
    disposeObject(existingOverhang);
    state.modelGroup.remove(existingOverhang);
  }

  const baseGroup = state.modelGroup.getObjectByName('__base_model__');
  if (!baseGroup) return;

  const planes = getActiveClippingPlanes();

  if (mode === 'overhang') {
    baseGroup.visible = false;
    const ohGroup = new THREE.Group();
    ohGroup.name = '__overhang_overlay__';
    baseGroup.traverse((child) => {
      if (child.isMesh && !child.userData.isEdgeLine) {
        const ohMesh = buildOverhangMesh(child);
        ohGroup.add(ohMesh);
        const edges = new THREE.EdgesGeometry(ohMesh.geometry, 25);
        const line = new THREE.LineSegments(
          edges,
          new THREE.LineBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.45 })
        );
        line.userData.isEdgeLine = true;
        ohGroup.add(line);
      }
    });
    state.modelGroup.add(ohGroup);
    return;
  }

  baseGroup.visible = true;
  baseGroup.traverse((child) => {
    if (child.isLineSegments && child.userData.isEdgeLine) {
      child.visible = mode === 'shaded' || mode === 'xray';
      child.material.clippingPlanes = planes;
      return;
    }
    if (!child.isMesh) return;

    if (!child.userData.origColor) {
      const srcColor = child.material?.color ? child.material.color.clone() : new THREE.Color(0x3882d6);
      child.userData.origColor = srcColor;
    }
    const baseColor = child.userData.origColor;
    if (child.material) child.material.dispose();

    if (mode === 'wireframe') {
      child.material = new THREE.MeshBasicMaterial({
        color: 0x60a5fa,
        wireframe: true,
        clippingPlanes: planes,
      });
    } else if (mode === 'xray') {
      child.material = new THREE.MeshStandardMaterial({
        color: baseColor,
        roughness: 0.35,
        metalness: 0.1,
        transparent: true,
        opacity: 0.32,
        depthWrite: false,
        side: THREE.DoubleSide,
        clippingPlanes: planes,
      });
    } else {
      child.material = new THREE.MeshStandardMaterial({
        color: baseColor,
        roughness: 0.42,
        metalness: 0.14,
        side: THREE.DoubleSide,
        clippingPlanes: planes,
      });
    }
    child.castShadow = mode === 'shaded';
    child.receiveShadow = mode === 'shaded';
  });
}

function updateClippingPlane() {
  const bounds = state.modelBounds;
  if (!clipEnabled.checked || !bounds) {
    clipSlider.disabled = true;
    clipAxis.disabled = true;
    clipValue.textContent = '–';
    applyDisplayMode(state.currentMode);
    return;
  }
  clipSlider.disabled = false;
  clipAxis.disabled = false;

  const axis = clipAxis.value;
  const val = parseFloat(clipSlider.value);
  clipValue.textContent = `${val.toFixed(1)} mm`;

  if (axis === 'x') {
    clipPlane.normal.set(-1, 0, 0);
    clipPlane.constant = val;
  } else if (axis === 'y') {
    // CAD Y corresponds to Three.js -Z, keep simple world Z cut
    clipPlane.normal.set(0, 0, -1);
    clipPlane.constant = val;
  } else {
    // CAD Z height corresponds to Three.js +Y
    clipPlane.normal.set(0, -1, 0);
    clipPlane.constant = val;
  }
  applyDisplayMode(state.currentMode);
}

function configureClipSliderForBounds(bounds) {
  if (!bounds) return;
  const axis = clipAxis.value;
  let min = 0;
  let max = 50;
  if (axis === 'x') {
    min = bounds.min.x - 1;
    max = bounds.max.x + 1;
  } else if (axis === 'y') {
    min = bounds.min.z - 1;
    max = bounds.max.z + 1;
  } else {
    min = bounds.min.y - 0.5;
    max = bounds.max.y + 1;
  }
  clipSlider.min = min.toFixed(1);
  clipSlider.max = max.toFixed(1);
  clipSlider.value = max.toFixed(1);
  updateClippingPlane();
}

function fitCameraToObject(object, preset = 'iso') {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 10);
  const dist = maxDim * 2.55;

  const dirMap = {
    iso: new THREE.Vector3(1.0, 0.78, 1.05),
    front: new THREE.Vector3(0, 0.12, 1),
    back: new THREE.Vector3(0, 0.12, -1),
    right: new THREE.Vector3(1, 0.12, 0),
    top: new THREE.Vector3(0.001, 1, 0.001),
    bottom: new THREE.Vector3(0.001, -1, 0.001),
    center: new THREE.Vector3(1.0, 0.78, 1.05),
  };
  const dir = (dirMap[preset] || dirMap.iso).clone().normalize();

  camera.position.copy(center).addScaledVector(dir, dist);
  controls.target.copy(center);
  controls.update();

  document.querySelectorAll('.pill[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === preset);
  });
}

function loadGltfWithProgress(url, startPct = 70, endPct = 95) {
  return new Promise((resolve, reject) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf),
      (xhr) => {
        if (xhr.lengthComputable && xhr.total > 0) {
          const ratio = Math.min(1, xhr.loaded / xhr.total);
          const pct = startPct + ratio * (endPct - startPct);
          const kb = (xhr.loaded / 1024).toFixed(0);
          const totalKb = (xhr.total / 1024).toFixed(0);
          showProgress(pct, t('progress.load3dBytes', { kb, totalKb }));
        } else if (xhr.loaded > 0) {
          const kb = (xhr.loaded / 1024).toFixed(0);
          showProgress(startPct + 8, t('progress.load3dBytesUnknown', { kb }));
        }
      },
      (err) => reject(err)
    );
  });
}

async function load3DModel(meta, keepCamera = false) {
  if (!meta || !meta.files) return;

  if (state.modelGroup) {
    disposeObject(state.modelGroup);
    scene.remove(state.modelGroup);
    state.modelGroup = null;
  }

  const rootGroup = new THREE.Group();
  const baseGroup = new THREE.Group();
  baseGroup.name = '__base_model__';
  rootGroup.add(baseGroup);

  const cacheBust = `?t=${Date.now()}`;
  const glbFile = meta.files.glb;
  const stlFile = meta.files.stl;

  try {
    if (glbFile) {
      const gltf = await loadGltfWithProgress(glbFile.url + cacheBust, 70, 95);
      showProgress(96, t('progress.prepareScene'));
      const scaleToMm = Number(meta.gltf_scale_to_mm || 1000.0);
      gltf.scene.scale.setScalar(scaleToMm);
      gltf.scene.updateMatrixWorld(true);
      baseGroup.add(gltf.scene);
    } else if (stlFile) {
      showProgress(75, t('progress.loadStl'));
      const geom = await stlLoader.loadAsync(stlFile.url + cacheBust);
      geom.rotateX(-Math.PI / 2);
      const mesh = new THREE.Mesh(
        geom,
        new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.42, metalness: 0.15 })
      );
      baseGroup.add(mesh);
    }

    // Add CAD edge lines to every mesh inside baseGroup
    const meshes = [];
    baseGroup.traverse((child) => {
      if (child.isMesh) meshes.push(child);
    });
    for (const mesh of meshes) {
      const edges = new THREE.EdgesGeometry(mesh.geometry, 25);
      const line = new THREE.LineSegments(
        edges,
        new THREE.LineBasicMaterial({
          color: 0x0f172a,
          transparent: true,
          opacity: 0.65,
        })
      );
      line.userData.isEdgeLine = true;
      mesh.add(line);
    }

    rootGroup.updateMatrixWorld(true);
    state.modelGroup = rootGroup;
    state.modelBounds = new THREE.Box3().setFromObject(baseGroup);
    state.topologyCache = new WeakMap();
    scene.add(rootGroup);

    const bSize = state.modelBounds.getSize(new THREE.Vector3());
    updateFloorGrid(Math.max(bSize.x, bSize.z), state.viewVariant === 'assembly');

    clearMeasurements();
    rebuildDimensionGuides();
    configureClipSliderForBounds(state.modelBounds);
    applyDisplayMode(state.currentMode);
    if (!keepCamera) {
      fitCameraToObject(rootGroup, 'iso');
    }
    state.hasError = false;
  } catch (err) {
    state.hasError = true;
    showFeedback(t('load3dError', { msg: err.message }), true);
  }
}

function showFeedback(message, isError = false) {
  if (!message) {
    buildFeedback.classList.add('hidden');
    return;
  }
  buildFeedback.textContent = message;
  buildFeedback.classList.toggle('error', isError);
  buildFeedback.classList.remove('hidden');
}

function renderParamsForm(schemaData, activeParams) {
  paramsForm.innerHTML = '';
  const schema = schemaData?.schema;
  if (!schema || !schema.properties) return;

  const props = schema.properties;
  const values = activeParams || schemaData.defaults || {};

  for (const [key, prop] of Object.entries(props)) {
    const field = document.createElement('div');
    field.className = 'param-field';

    const val = values[key] !== undefined ? values[key] : prop.default;
    const isBool = prop.type === 'boolean';
    const isEnum = Array.isArray(prop.enum);
    const isNum = prop.type === 'number' || prop.type === 'integer';

    if (isBool) {
      const label = document.createElement('label');
      label.className = 'param-checkbox';
      label.innerHTML = `<span class="param-label">${key}</span>`;
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.name = key;
      input.checked = Boolean(val);
      label.appendChild(input);
      field.appendChild(label);
    } else if (isEnum) {
      const top = document.createElement('div');
      top.className = 'param-top';
      top.innerHTML = `<label class="param-label" for="param-${key}">${key}</label>`;
      const select = document.createElement('select');
      select.id = `param-${key}`;
      select.name = key;
      for (const opt of prop.enum) {
        const option = document.createElement('option');
        option.value = opt;
        option.textContent = opt;
        if (opt === val) option.selected = true;
        select.appendChild(option);
      }
      top.appendChild(select);
      field.appendChild(top);
    } else if (isNum) {
      const min = prop.minimum ?? prop.exclusiveMinimum ?? 0;
      const max = prop.maximum ?? prop.exclusiveMaximum ?? 200;
      const step = prop.type === 'integer' ? 1 : (max - min <= 10 ? 0.1 : 0.5);

      const top = document.createElement('div');
      top.className = 'param-top';
      top.innerHTML = `<label class="param-label" for="param-${key}">${key}</label>`;
      field.appendChild(top);

      const inputs = document.createElement('div');
      inputs.className = 'param-inputs';

      const range = document.createElement('input');
      range.type = 'range';
      range.min = String(min);
      range.max = String(max);
      range.step = String(step);
      range.value = String(val);

      const num = document.createElement('input');
      num.type = 'number';
      num.id = `param-${key}`;
      num.name = key;
      num.dataset.numType = prop.type;
      num.min = String(min);
      num.max = String(max);
      num.step = String(step);
      num.value = String(val);

      range.addEventListener('input', () => { num.value = range.value; });
      num.addEventListener('input', () => { range.value = num.value; });

      inputs.appendChild(range);
      inputs.appendChild(num);
      field.appendChild(inputs);
    }

    if (prop.description) {
      const desc = document.createElement('div');
      desc.className = 'param-desc';
      desc.textContent = prop.description;
      field.appendChild(desc);
    }

    paramsForm.appendChild(field);
  }
}

function collectFormParams() {
  const out = {};
  const elements = paramsForm.querySelectorAll('input[name], select[name]');
  elements.forEach((el) => {
    const key = el.name;
    if (el.type === 'checkbox') {
      out[key] = el.checked;
    } else if (el.type === 'number') {
      out[key] = el.dataset.numType === 'integer' ? parseInt(el.value, 10) : parseFloat(el.value);
    } else {
      out[key] = el.value;
    }
  });
  return out;
}

function renderMetaPanel(meta) {
  if (!meta || !meta.validation) {
    statusBadge.textContent = t('dfam.noBuild');
    statusBadge.className = 'status-badge';
    hudDims.textContent = t('hudDimsEmpty');
    metricsList.innerHTML = '';
    alertsBox.innerHTML = '';
    exportButtons.innerHTML = '';
    return;
  }

  const val = meta.validation;
  const brep = val.brep;
  const bbox = brep.bbox_mm;
  const est = val.estimates;
  const step = val.onshape_step || {};
  const mesh = val.mesh_dfam || {};

  hudDims.textContent = t('hudDims', { x: bbox.x, y: bbox.y, z: bbox.z });
  statusBadge.textContent = val.status.toUpperCase();
  statusBadge.className = `status-badge ${val.status}`;

  const rows = [
    [t('dfam.volume'), `${brep.volume_cm3} cm³`],
    [t('dfam.plaInfill'), `${est.pla_20pct_infill_est_g} g`],
    [t('dfam.brepSolids'), `${brep.solid_count} (${brep.is_valid ? t('dfam.valid') : t('dfam.invalid')})`],
    [t('dfam.onshapeStep'), step.ok ? t('dfam.roundtripOk') : t('dfam.check')],
    [t('dfam.watertight'), mesh.watertight ? t('dfam.yes') : t('dfam.no')],
    [t('dfam.bedContact'), `${mesh.bed_contact_mm2 ?? '–'} mm²`],
    [t('dfam.overhangs'), `${mesh.overhang_area_mm2 ?? 0} mm² (${mesh.overhang_pct ?? 0}%)`],
    [t('dfam.triangles'), `${mesh.triangle_count ?? '–'}`],
  ];
  metricsList.innerHTML = rows
    .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
    .join('');

  const alerts = [
    ...(val.errors || []).map((e) => `<div class="alert-item error">${e}</div>`),
    ...(val.warnings || []).map((w) => `<div class="alert-item warn">${w}</div>`),
  ];
  alertsBox.innerHTML = alerts.join('');

  const exportMeta = state.viewVariant === 'assembly' && state.printMeta ? state.printMeta : meta;
  const formatLabels = {
    step: t('exports.step'),
    '3mf': t('exports.3mf'),
    stl: t('exports.stl'),
  };
  const linksHtml = ['step', '3mf', 'stl']
    .filter((fmt) => exportMeta.files?.[fmt])
    .map((fmt) => {
      const f = exportMeta.files[fmt];
      const kb = (f.size_bytes / 1024).toFixed(1);
      return `<a class="export-link" href="${f.url}?download=1" download="${f.filename}">
        <span>${formatLabels[fmt]}</span>
        <span class="export-meta">${kb} KB</span>
      </a>`;
    })
    .join('');
  exportButtons.innerHTML =
    (state.viewVariant === 'assembly'
      ? `<div class="muted-desc">${t('exports.assemblyNote')}</div>`
      : '') + linksHtml;
}

function updateVariantButtons() {
  const supported = Boolean(state.currentSchema?.assembly?.supported);
  btnVariantAssembly.disabled = !supported;
  btnVariantAssembly.title = supported
    ? t('variants.assemblyTitle')
    : t('variants.assemblyUnsupportedTitle');
  btnVariantPrint.classList.toggle('active', state.viewVariant === 'print');
  btnVariantAssembly.classList.toggle('active', state.viewVariant === 'assembly');
  hudVariantBadge.classList.toggle('hidden', state.viewVariant !== 'assembly');
}

function paramsMatchIgnoringViewMode(a, b) {
  if (!a || !b) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (k === 'view_mode') continue;
    if (a[k] !== b[k]) return false;
  }
  return true;
}

async function streamBuildModel(modelName, params, isAssembly) {
  showProgress(5, t('progress.startBuild'));
  const res = await fetch('/api/build-stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: modelName, params, assembly: isAssembly }),
  });
  if (!res.ok && !res.body) {
    throw new Error(`Build error (HTTP ${res.status})`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let finalMeta = null;

  const handleEvt = (evt) => {
    if (evt.type === 'progress') {
      const stageMsg = evt.stageKey ? t(`progress.stages.${evt.stageKey}`) : null;
      const msg = stageMsg && stageMsg !== `progress.stages.${evt.stageKey}` ? stageMsg : evt.message;
      showProgress(evt.percent, msg);
    } else if (evt.type === 'error') {
      throw new Error(evt.error || 'Build failed');
    } else if (evt.type === 'done') {
      finalMeta = evt.meta;
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) continue;
      handleEvt(JSON.parse(line));
    }
  }
  if (buffer.trim()) {
    handleEvt(JSON.parse(buffer.trim()));
  }
  if (!finalMeta) {
    throw new Error('No build response received');
  }
  return finalMeta;
}

async function selectModel(modelName, preloaded = null) {
  showProgress(preloaded ? 55 : 20, t('progress.loadModel', { name: modelName }));
  try {
    let data = preloaded?.schemaData
      ? { ...preloaded.schemaData, meta: preloaded.meta, assemblyMeta: preloaded.assemblyMeta }
      : null;
    if (!data) {
      const res = await fetch(`/api/models/${encodeURIComponent(modelName)}/schema`);
      if (!res.ok) throw new Error('Failed to load model schema');
      data = await res.json();
    }
    state.currentModel = modelName;
    state.currentSchema = data;
    state.printMeta = data.meta || null;
    state.assemblyMeta = data.assemblyMeta || null;
    state.viewVariant = 'print';
    state.currentMeta = state.printMeta;
    modelDesc.textContent = data.description || '';

    const activeParams = state.printMeta?.params || data.defaults;
    renderParamsForm(data, activeParams);
    updateVariantButtons();

    if (state.printMeta) {
      renderMetaPanel(state.printMeta);
      showProgress(70, t('progress.load3d'));
      await load3DModel(state.printMeta, false);
      showProgress(100, t('progress.done'));
    } else {
      await rebuildCurrentModel(false);
    }
  } finally {
    hideProgress();
  }
}

async function switchVariant(variant) {
  if (!state.currentModel) return;
  if (variant === 'assembly' && !state.currentSchema?.assembly?.supported) return;
  state.viewVariant = variant;
  updateVariantButtons();

  const params = collectFormParams();
  const isAssembly = variant === 'assembly';

  try {
    let meta = isAssembly ? state.assemblyMeta : state.printMeta;
    const canReuse = meta && paramsMatchIgnoringViewMode(meta.params, params);
    if (canReuse) {
      showProgress(65, t('progress.loadView'));
    } else {
      meta = await streamBuildModel(state.currentModel, params, isAssembly);
      if (isAssembly) {
        state.assemblyMeta = meta;
      } else {
        state.printMeta = meta;
      }
    }
    state.currentMeta = meta;
    renderMetaPanel(meta);
    showProgress(92, t('progress.refreshViewport'));
    await load3DModel(meta, false);
    showProgress(100, t('progress.done'));
  } catch (err) {
    showFeedback(t('buildError', { msg: err.message }), true);
  } finally {
    hideProgress();
  }
}

async function rebuildCurrentModel(keepCamera = true) {
  if (!state.currentModel) return;
  const params = collectFormParams();
  const assemblyInfo = state.currentSchema?.assembly;
  if (
    assemblyInfo?.supported &&
    assemblyInfo.strategy === 'view_mode' &&
    params.view_mode === assemblyInfo.assembly_value &&
    state.viewVariant !== 'assembly'
  ) {
    state.viewVariant = 'assembly';
    updateVariantButtons();
  }
  const isAssembly = state.viewVariant === 'assembly';

  btnRebuild.disabled = true;
  btnRebuild.textContent = t('btnRebuilding');
  showFeedback(t('buildCalculating'), false);

  try {
    const meta = await streamBuildModel(state.currentModel, params, isAssembly);
    if (isAssembly) {
      state.assemblyMeta = meta;
    } else {
      state.printMeta = meta;
    }
    state.currentMeta = meta;
    renderMetaPanel(meta);
    showProgress(95, t('progress.load3d'));
    await load3DModel(meta, keepCamera);
    showProgress(100, t('progress.done'));
    showFeedback(t('buildUpdated', { sec: meta.build_seconds ?? '?' }), false);
  } catch (err) {
    showFeedback(t('buildError', { msg: err.message }), true);
  } finally {
    hideProgress();
    btnRebuild.disabled = false;
    btnRebuild.textContent = t('btnRebuild');
  }
}

async function init() {
  await initI18n();
  showProgress(15, t('progress.loadLibrary'));
  try {
    const res = await fetch('/api/models');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.models = data.models || [];

    modelSelect.innerHTML = state.models
      .map((m) => `<option value="${m.name}">${m.title} (${m.name})</option>`)
      .join('');

    if (state.models.length > 0) {
      showProgress(55, t('progress.initModel', { name: state.models[0].name }));
      await selectModel(state.models[0].name, state.models[0]);
    }
  } finally {
    hideProgress();
  }
}

function makeAxisDimensionSegments(pStart, pEnd, witnessAStart, witnessBStart, tickVec, color) {
  const pts = [
    // Main dimension line
    pStart, pEnd,
    // Witness lines
    witnessAStart, pStart,
    witnessBStart, pEnd,
    // End ticks
    pStart.clone().sub(tickVec), pStart.clone().add(tickVec),
    pEnd.clone().sub(tickVec), pEnd.clone().add(tickVec),
  ];
  const geom = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color,
    transparent: true,
    opacity: 0.9,
  });
  return new THREE.LineSegments(geom, mat);
}

function clearDimensionGuides() {
  if (state.dimensionsGroup) {
    disposeObject(state.dimensionsGroup);
    scene.remove(state.dimensionsGroup);
    state.dimensionsGroup = null;
  }
  for (const item of state.dimensionLabels) {
    item.el.remove();
  }
  state.dimensionLabels = [];
}

function rebuildDimensionGuides() {
  clearDimensionGuides();
  if (!state.showDimensions || !state.modelBounds || state.modelBounds.isEmpty()) return;

  const min = state.modelBounds.min;
  const max = state.modelBounds.max;
  const size = state.modelBounds.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 10);
  const offset = Math.max(6, Math.min(18, maxDim * 0.16));
  const tickLen = Math.max(1.2, Math.min(3.0, maxDim * 0.03));

  const group = new THREE.Group();
  group.name = '__dimensions_group__';

  const boxHelper = new THREE.Box3Helper(state.modelBounds, 0x64748b);
  boxHelper.material.transparent = true;
  boxHelper.material.opacity = 0.28;
  group.add(boxHelper);

  const bboxMeta = state.currentMeta?.validation?.brep?.bbox_mm;
  const dimX = bboxMeta ? bboxMeta.x : Number(size.x.toFixed(1));
  const dimY = bboxMeta ? bboxMeta.y : Number(size.z.toFixed(1));
  const dimZ = bboxMeta ? bboxMeta.z : Number(size.y.toFixed(1));

  // CAD X (Width) along Three.js X at front-bottom edge
  const xStart = new THREE.Vector3(min.x, min.y, max.z + offset);
  const xEnd = new THREE.Vector3(max.x, min.y, max.z + offset);
  group.add(
    makeAxisDimensionSegments(
      xStart,
      xEnd,
      new THREE.Vector3(min.x, min.y, max.z),
      new THREE.Vector3(max.x, min.y, max.z),
      new THREE.Vector3(0, 0, tickLen),
      0xf87171
    )
  );

  // CAD Y (Depth) along Three.js Z at right-bottom edge
  const yStart = new THREE.Vector3(max.x + offset, min.y, min.z);
  const yEnd = new THREE.Vector3(max.x + offset, min.y, max.z);
  group.add(
    makeAxisDimensionSegments(
      yStart,
      yEnd,
      new THREE.Vector3(max.x, min.y, min.z),
      new THREE.Vector3(max.x, min.y, max.z),
      new THREE.Vector3(tickLen, 0, 0),
      0x4ade80
    )
  );

  // CAD Z (Height) along Three.js Y at front-right edge so it stays cleanly inside the viewport
  const zStart = new THREE.Vector3(max.x + offset, min.y, max.z);
  const zEnd = new THREE.Vector3(max.x + offset, max.y, max.z);
  group.add(
    makeAxisDimensionSegments(
      zStart,
      zEnd,
      new THREE.Vector3(max.x, min.y, max.z),
      new THREE.Vector3(max.x, max.y, max.z),
      new THREE.Vector3(tickLen, 0, 0),
      0x60a5fa
    )
  );

  scene.add(group);
  state.dimensionsGroup = group;

  const entries = [
    { text: `X: ${dimX} mm`, cls: 'dim-x', pos: xStart.clone().lerp(xEnd, 0.5) },
    { text: `Y: ${dimY} mm`, cls: 'dim-y', pos: yStart.clone().lerp(yEnd, 0.5) },
    { text: `Z: ${dimZ} mm`, cls: 'dim-z', pos: zStart.clone().lerp(zEnd, 0.5) },
  ];
  for (const entry of entries) {
    const el = document.createElement('div');
    el.className = `dim-label ${entry.cls}`;
    el.textContent = entry.text;
    labelsOverlay.appendChild(el);
    state.dimensionLabels.push({ el, pos: entry.pos });
  }
}

function setShowDimensions(enabled) {
  state.showDimensions = Boolean(enabled);
  btnToggleDims.classList.toggle('active', state.showDimensions);
  if (state.showDimensions) {
    rebuildDimensionGuides();
  } else {
    clearDimensionGuides();
  }
}

function getMarkerRadius() {
  if (!state.modelBounds || state.modelBounds.isEmpty()) return 0.9;
  const size = state.modelBounds.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 10);
  return Math.max(0.55, Math.min(1.8, maxDim * 0.018));
}

function getPickableMeshes() {
  const meshes = [];
  if (!state.modelGroup) return meshes;
  const activeName = state.currentMode === 'overhang' ? '__overhang_overlay__' : '__base_model__';
  const target = state.modelGroup.getObjectByName(activeName);
  if (!target) return meshes;
  target.traverse((obj) => {
    if (obj.isMesh && !obj.userData.isEdgeLine && obj.visible) {
      meshes.push(obj);
    }
  });
  return meshes;
}

function pickPointOnModel(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(getPickableMeshes(), false);
  const clipActive = clipEnabled.checked;

  let hit = null;
  for (const candidate of hits) {
    if (clipActive && clipPlane.distanceToPoint(candidate.point) < -0.05) {
      continue;
    }
    hit = candidate;
    break;
  }
  if (!hit) return null;

  let point = hit.point.clone();
  let snapped = false;

  if (measureSnap.checked && hit.face && hit.object.geometry?.attributes?.position) {
    const posAttr = hit.object.geometry.attributes.position;
    const size = state.modelBounds ? state.modelBounds.getSize(new THREE.Vector3()) : new THREE.Vector3(40, 40, 40);
    const maxDim = Math.max(size.x, size.y, size.z, 10);
    const snapRadius = Math.max(1.5, Math.min(4.0, maxDim * 0.055));

    let bestDist = snapRadius;
    const vWorld = new THREE.Vector3();
    for (const idx of [hit.face.a, hit.face.b, hit.face.c]) {
      vWorld.fromBufferAttribute(posAttr, idx).applyMatrix4(hit.object.matrixWorld);
      const dist = vWorld.distanceTo(hit.point);
      if (dist < bestDist) {
        bestDist = dist;
        point.copy(vWorld);
        snapped = true;
      }
    }
  }
  return { point, snapped };
}

function fitCircle2D(pts2D) {
  const n = pts2D.length;
  if (n < 4) return null;
  let mx = 0;
  let my = 0;
  for (const p of pts2D) {
    mx += p.x;
    my += p.y;
  }
  mx /= n;
  my /= n;

  let suu = 0;
  let suv = 0;
  let svv = 0;
  let suuu = 0;
  let suvv = 0;
  let svvv = 0;
  let svuu = 0;
  for (const p of pts2D) {
    const u = p.x - mx;
    const v = p.y - my;
    const uu = u * u;
    const vv = v * v;
    suu += uu;
    svv += vv;
    suv += u * v;
    suuu += uu * u;
    svvv += vv * v;
    suvv += u * vv;
    svuu += v * uu;
  }

  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-9) return null;
  const rhs1 = 0.5 * (suuu + suvv);
  const rhs2 = 0.5 * (svvv + svuu);
  const uc = (rhs1 * svv - rhs2 * suv) / det;
  const vc = (suu * rhs2 - suv * rhs1) / det;
  const r = Math.hypot(uc, vc) > 1e6 ? 0 : Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
  if (!Number.isFinite(r) || r <= 0) return null;

  let sumSq = 0;
  for (const p of pts2D) {
    const d = Math.hypot(p.x - (mx + uc), p.y - (my + vc)) - r;
    sumSq += d * d;
  }
  return { cx: mx + uc, cy: my + vc, radius: r, rms: Math.sqrt(sumSq / n) };
}

function getMeshTopology(mesh) {
  if (state.topologyCache.has(mesh)) {
    return state.topologyCache.get(mesh);
  }
  mesh.updateMatrixWorld(true);
  const geom = mesh.geometry;
  const posAttr = geom.attributes.position;
  const idxAttr = geom.index;
  const triCount = idxAttr ? Math.floor(idxAttr.count / 3) : Math.floor(posAttr.count / 3);

  const weldMap = new Map();
  const weldPositions = [];
  const getWeldId = (v) => {
    const k = `${Math.round(v.x * 1000)}_${Math.round(v.y * 1000)}_${Math.round(v.z * 1000)}`;
    let id = weldMap.get(k);
    if (id === undefined) {
      id = weldPositions.length;
      weldMap.set(k, id);
      weldPositions.push(v.clone());
    }
    return id;
  };

  const triVerts = new Array(triCount);
  const triWeldIds = new Array(triCount);
  const triNormals = new Array(triCount);
  const triAreas = new Array(triCount);
  const triCentroids = new Array(triCount);
  const edgeMap = new Map();
  const triEdges = new Array(triCount);

  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const cross = new THREE.Vector3();

  for (let t = 0; t < triCount; t++) {
    const i0 = idxAttr ? idxAttr.getX(t * 3) : t * 3;
    const i1 = idxAttr ? idxAttr.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idxAttr ? idxAttr.getX(t * 3 + 2) : t * 3 + 2;

    const v0 = new THREE.Vector3().fromBufferAttribute(posAttr, i0).applyMatrix4(mesh.matrixWorld);
    const v1 = new THREE.Vector3().fromBufferAttribute(posAttr, i1).applyMatrix4(mesh.matrixWorld);
    const v2 = new THREE.Vector3().fromBufferAttribute(posAttr, i2).applyMatrix4(mesh.matrixWorld);

    const w0 = getWeldId(v0);
    const w1 = getWeldId(v1);
    const w2 = getWeldId(v2);

    triVerts[t] = [v0, v1, v2];
    triWeldIds[t] = [w0, w1, w2];

    ab.subVectors(v1, v0);
    ac.subVectors(v2, v0);
    cross.crossVectors(ab, ac);
    const area = 0.5 * cross.length();
    triAreas[t] = area;
    triNormals[t] = area > 1e-10 ? cross.clone().normalize() : new THREE.Vector3(0, 1, 0);
    triCentroids[t] = new THREE.Vector3().add(v0).add(v1).add(v2).divideScalar(3);

    const pairs = [
      [w0, w1],
      [w1, w2],
      [w2, w0],
    ];
    const keys = [];
    for (const [wa, wb] of pairs) {
      if (wa === wb) continue;
      const eKey = wa < wb ? `${wa}_${wb}` : `${wb}_${wa}`;
      keys.push(eKey);
      let entry = edgeMap.get(eKey);
      if (!entry) {
        entry = { key: eKey, wa: Math.min(wa, wb), wb: Math.max(wa, wb), tris: [] };
        edgeMap.set(eKey, entry);
      }
      entry.tris.push(t);
    }
    triEdges[t] = keys;
  }

  // Extract sharp edges (boundary or dihedral > 22 deg)
  const sharpCos = Math.cos((22 * Math.PI) / 180);
  const sharpEdges = [];
  const sharpMap = new Map();
  const adjSharp = new Map();

  for (const edge of edgeMap.values()) {
    let isSharp = edge.tris.length === 1;
    if (!isSharp && edge.tris.length >= 2) {
      const n0 = triNormals[edge.tris[0]];
      for (let i = 1; i < edge.tris.length; i++) {
        if (n0.dot(triNormals[edge.tris[i]]) < sharpCos) {
          isSharp = true;
          break;
        }
      }
    }
    if (!isSharp) continue;
    const pA = weldPositions[edge.wa];
    const pB = weldPositions[edge.wb];
    const len = pA.distanceTo(pB);
    if (len < 1e-4) continue;
    const idx = sharpEdges.length;
    sharpEdges.push({
      idx,
      wa: edge.wa,
      wb: edge.wb,
      pA,
      pB,
      dir: pB.clone().sub(pA).normalize(),
      len,
    });
    sharpMap.set(edge.key, idx);
    if (!adjSharp.has(edge.wa)) adjSharp.set(edge.wa, []);
    if (!adjSharp.has(edge.wb)) adjSharp.set(edge.wb, []);
    adjSharp.get(edge.wa).push(idx);
    adjSharp.get(edge.wb).push(idx);
  }

  // Group collinear segments and detect circular/arc sharp chains
  const used = new Uint8Array(sharpEdges.length);
  const edgeChains = [];

  const extendCollinear = (startIdx) => {
    const e0 = sharpEdges[startIdx];
    const dir0 = e0.dir;
    const walkDir = (startNode, prevDir) => {
      const nodes = [];
      let curNode = startNode;
      let curDir = prevDir;
      while (true) {
        const cands = (adjSharp.get(curNode) || []).filter((ei) => !used[ei]);
        let best = -1;
        for (const ei of cands) {
          const e = sharpEdges[ei];
          const nextNode = e.wa === curNode ? e.wb : e.wa;
          const stepDir = weldPositions[nextNode].clone().sub(weldPositions[curNode]).normalize();
          if (stepDir.dot(curDir) > 0.9985) {
            best = ei;
            curDir = stepDir;
            break;
          }
        }
        if (best === -1) break;
        used[best] = 1;
        const e = sharpEdges[best];
        curNode = e.wa === curNode ? e.wb : e.wa;
        nodes.push(curNode);
      }
      return nodes;
    };

    const fwd = walkDir(e0.wb, dir0);
    const bwd = walkDir(e0.wa, dir0.clone().negate());
    const orderedIds = [...bwd.reverse(), e0.wa, e0.wb, ...fwd];
    const pts = orderedIds.map((id) => weldPositions[id]);
    const p1 = pts[0];
    const p2 = pts[pts.length - 1];
    let totalLen = 0;
    for (let i = 1; i < pts.length; i++) totalLen += pts[i - 1].distanceTo(pts[i]);

    return {
      kind: 'line',
      points: pts,
      p1,
      p2,
      length: totalLen,
      dx: Math.abs(p2.x - p1.x),
      dy: Math.abs(p2.z - p1.z),
      dz: Math.abs(p2.y - p1.y),
      labelPos: p1.clone().lerp(p2, 0.5),
    };
  };

  for (let i = 0; i < sharpEdges.length; i++) {
    if (used[i]) continue;
    // Check if edge belongs to a smooth curved sharp chain (e.g. hole circle / arc)
    const e0 = sharpEdges[i];
    const hasSmoothCurveNeighbor = (node, refDir) => {
      const cands = adjSharp.get(node) || [];
      return cands.some((ei) => {
        if (ei === i || used[ei]) return false;
        const d = Math.abs(sharpEdges[ei].dir.dot(refDir));
        return d < 0.9985 && d > 0.85;
      });
    };

    if (hasSmoothCurveNeighbor(e0.wa, e0.dir) || hasSmoothCurveNeighbor(e0.wb, e0.dir)) {
      used[i] = 1;
      const walkCurve = (startNode, prevDir) => {
        const list = [];
        let curNode = startNode;
        let curDir = prevDir;
        while (true) {
          const cands = (adjSharp.get(curNode) || []).filter((ei) => !used[ei]);
          let best = -1;
          let bestDot = 0.82;
          let bestDir = null;
          for (const ei of cands) {
            const e = sharpEdges[ei];
            const nextNode = e.wa === curNode ? e.wb : e.wa;
            const stepDir = weldPositions[nextNode].clone().sub(weldPositions[curNode]).normalize();
            const dot = stepDir.dot(curDir);
            if (dot > bestDot) {
              bestDot = dot;
              best = ei;
              bestDir = stepDir;
            }
          }
          if (best === -1) break;
          used[best] = 1;
          const e = sharpEdges[best];
          curNode = e.wa === curNode ? e.wb : e.wa;
          list.push(curNode);
          curDir = bestDir;
        }
        return list;
      };

      const fwd = walkCurve(e0.wb, e0.dir);
      const bwd = walkCurve(e0.wa, e0.dir.clone().negate());
      const orderedIds = [...bwd.reverse(), e0.wa, e0.wb, ...fwd];
      const pts = orderedIds.map((id) => weldPositions[id]);
      const isClosed = orderedIds.length >= 6 && orderedIds[0] === orderedIds[orderedIds.length - 1];

      let fittedCircle = null;
      if (pts.length >= 7) {
        const pOrigin = pts[0];
        const v1 = pts[Math.floor(pts.length / 3)].clone().sub(pOrigin);
        const v2 = pts[Math.floor((2 * pts.length) / 3)].clone().sub(pOrigin);
        const planeN = new THREE.Vector3().crossVectors(v1, v2);
        if (planeN.lengthSq() > 1e-6) {
          planeN.normalize();
          let maxPlaneErr = 0;
          for (const p of pts) {
            const err = Math.abs(p.clone().sub(pOrigin).dot(planeN));
            if (err > maxPlaneErr) maxPlaneErr = err;
          }
          if (maxPlaneErr < 0.2) {
            const uAxis = v1.clone().normalize();
            const vAxis = new THREE.Vector3().crossVectors(planeN, uAxis).normalize();
            const pts2D = pts.slice(0, isClosed ? -1 : pts.length).map((p) => {
              const rel = p.clone().sub(pOrigin);
              return { x: rel.dot(uAxis), y: rel.dot(vAxis) };
            });
            const fit = fitCircle2D(pts2D);
            if (fit && fit.rms < 0.28 && fit.radius >= 0.4) {
              const center3D = pOrigin
                .clone()
                .addScaledVector(uAxis, fit.cx)
                .addScaledVector(vAxis, fit.cy);
              let arcLen = 0;
              for (let k = 1; k < pts.length; k++) arcLen += pts[k - 1].distanceTo(pts[k]);
              fittedCircle = {
                kind: isClosed ? 'circle' : 'arc',
                points: pts,
                center: center3D,
                radius: fit.radius,
                diameter: fit.radius * 2,
                length: arcLen,
                labelPos: isClosed ? center3D : pts[Math.floor(pts.length / 2)],
              };
            }
          }
        }
      }

      if (fittedCircle) {
        edgeChains.push(fittedCircle);
      } else {
        // Fallback: split or record as polyline
        let arcLen = 0;
        for (let k = 1; k < pts.length; k++) arcLen += pts[k - 1].distanceTo(pts[k]);
        const p1 = pts[0];
        const p2 = pts[pts.length - 1];
        edgeChains.push({
          kind: 'line',
          points: pts,
          p1,
          p2,
          length: arcLen,
          dx: Math.abs(p2.x - p1.x),
          dy: Math.abs(p2.z - p1.z),
          dz: Math.abs(p2.y - p1.y),
          labelPos: pts[Math.floor(pts.length / 2)],
        });
      }
      continue;
    }

    used[i] = 1;
    edgeChains.push(extendCollinear(i));
  }

  const topo = {
    triCount,
    triVerts,
    triNormals,
    triAreas,
    triCentroids,
    triEdges,
    edgeMap,
    sharpMap,
    edgeChains,
    weldPositions,
  };
  state.topologyCache.set(mesh, topo);
  return topo;
}

function extractLogicalFace(topo, seedTri) {
  const n0 = topo.triNormals[seedTri];
  const planarCos = Math.cos((2.5 * Math.PI) / 180);
  const visited = new Set([seedTri]);
  const queue = [seedTri];

  while (queue.length > 0) {
    const t = queue.pop();
    for (const eKey of topo.triEdges[t]) {
      const edge = topo.edgeMap.get(eKey);
      if (!edge) continue;
      for (const nt of edge.tris) {
        if (visited.has(nt)) continue;
        if (topo.triNormals[nt].dot(n0) >= planarCos) {
          visited.add(nt);
          queue.push(nt);
        }
      }
    }
  }

  let tris = Array.from(visited);
  let isCurved = false;

  // Detect cylindrical/smooth curved faces when planar patch is small
  if (tris.length <= 10) {
    const smoothMinCos = Math.cos((28 * Math.PI) / 180);
    const hasSmoothNeighbor = tris.some((t) =>
      topo.triEdges[t].some((eKey) => {
        if (topo.sharpMap.has(eKey)) return false;
        const edge = topo.edgeMap.get(eKey);
        return edge?.tris.some((nt) => !visited.has(nt) && topo.triNormals[nt].dot(topo.triNormals[t]) >= smoothMinCos);
      })
    );
    if (hasSmoothNeighbor) {
      const cVisited = new Set([seedTri]);
      const cQueue = [seedTri];
      while (cQueue.length > 0) {
        const t = cQueue.pop();
        for (const eKey of topo.triEdges[t]) {
          if (topo.sharpMap.has(eKey)) continue;
          const edge = topo.edgeMap.get(eKey);
          if (!edge) continue;
          for (const nt of edge.tris) {
            if (cVisited.has(nt)) continue;
            if (topo.triNormals[nt].dot(topo.triNormals[t]) >= smoothMinCos) {
              cVisited.add(nt);
              cQueue.push(nt);
            }
          }
        }
      }
      if (cVisited.size > tris.length) {
        tris = Array.from(cVisited);
        isCurved = true;
      }
    }
  }

  let area = 0;
  const centroid = new THREE.Vector3();
  const triSet = new Set(tris);
  const box = new THREE.Box3();
  const vertices = [];

  for (const t of tris) {
    const a = topo.triAreas[t];
    area += a;
    centroid.addScaledVector(topo.triCentroids[t], a);
    for (const v of topo.triVerts[t]) {
      box.expandByPoint(v);
      vertices.push(v);
    }
  }
  if (area > 0) centroid.divideScalar(area);

  const bSize = box.getSize(new THREE.Vector3());
  const dx = bSize.x;
  const dy = bSize.z;
  const dz = bSize.y;

  if (isCurved) {
    // Fit cylinder axis from mean cross-product of adjacent face normals
    const axisSum = new THREE.Vector3();
    for (const t of tris) {
      const na = topo.triNormals[t];
      for (const eKey of topo.triEdges[t]) {
        const edge = topo.edgeMap.get(eKey);
        if (!edge) continue;
        for (const nt of edge.tris) {
          if (nt <= t || !triSet.has(nt)) continue;
          const cp = new THREE.Vector3().crossVectors(na, topo.triNormals[nt]);
          if (cp.lengthSq() > 1e-8) {
            if (axisSum.lengthSq() > 0 && cp.dot(axisSum) < 0) cp.negate();
            axisSum.add(cp);
          }
        }
      }
    }
    if (axisSum.lengthSq() > 1e-6) {
      const axis = axisSum.normalize();
      const ref = Math.abs(axis.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const u = new THREE.Vector3().crossVectors(axis, ref).normalize();
      const v = new THREE.Vector3().crossVectors(axis, u).normalize();
      const pts2D = [];
      let minT = Infinity;
      let maxT = -Infinity;
      for (const p of vertices) {
        pts2D.push({ x: p.dot(u), y: p.dot(v) });
        const tVal = p.dot(axis);
        if (tVal < minT) minT = tVal;
        if (tVal > maxT) maxT = tVal;
      }
      const fit = fitCircle2D(pts2D);
      if (fit && fit.rms < 0.35 && fit.radius >= 0.4) {
        const cylLen = maxT - minT;
        const centerOnAxis = u
          .clone()
          .multiplyScalar(fit.cx)
          .addScaledVector(v, fit.cy)
          .addScaledVector(axis, (minT + maxT) * 0.5);
        return {
          kind: 'cylinder',
          tris,
          area,
          centroid: centerOnAxis,
          radius: fit.radius,
          diameter: fit.radius * 2,
          length: cylLen,
          dx,
          dy,
          dz,
        };
      }
    }
  }

  // Planar face: find longest boundary edge to orient 2D bounding box (Width x Height)
  let bestDir = null;
  let bestLen = -1;
  for (const t of tris) {
    for (const eKey of topo.triEdges[t]) {
      const edge = topo.edgeMap.get(eKey);
      if (!edge) continue;
      const insideCount = edge.tris.filter((nt) => triSet.has(nt)).length;
      if (insideCount === 1) {
        const pA = topo.weldPositions[edge.wa];
        const pB = topo.weldPositions[edge.wb];
        const len = pA.distanceTo(pB);
        if (len > bestLen) {
          bestLen = len;
          bestDir = pB.clone().sub(pA).normalize();
        }
      }
    }
  }
  const uAxis = bestDir || (Math.abs(n0.x) < 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).cross(n0).normalize();
  const vAxis = new THREE.Vector3().crossVectors(n0, uAxis).normalize();

  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (const p of vertices) {
    const pu = p.dot(uAxis);
    const pv = p.dot(vAxis);
    if (pu < minU) minU = pu;
    if (pu > maxU) maxU = pu;
    if (pv < minV) minV = pv;
    if (pv > maxV) maxV = pv;
  }
  const spanU = maxU - minU;
  const spanV = maxV - minV;

  return {
    kind: 'planar',
    tris,
    area,
    centroid,
    widthMm: Math.max(spanU, spanV),
    heightMm: Math.min(spanU, spanV),
    dx,
    dy,
    dz,
  };
}

function buildFaceOverlayMesh(topo, tris, colorHex, opacity) {
  const positions = new Float32Array(tris.length * 9);
  for (let i = 0; i < tris.length; i++) {
    const [v0, v1, v2] = topo.triVerts[tris[i]];
    const base = i * 9;
    positions[base] = v0.x;
    positions[base + 1] = v0.y;
    positions[base + 2] = v0.z;
    positions[base + 3] = v1.x;
    positions[base + 4] = v1.y;
    positions[base + 5] = v1.z;
    positions[base + 6] = v2.x;
    positions[base + 7] = v2.y;
    positions[base + 8] = v2.z;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.computeVertexNormals();
  const mat = new THREE.MeshBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity,
    side: THREE.DoubleSide,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const overlay = new THREE.Mesh(geom, mat);
  overlay.renderOrder = 995;
  return overlay;
}

function buildEdgeOverlayLine(chain, colorHex) {
  const geom = new THREE.BufferGeometry().setFromPoints(chain.points);
  const mat = new THREE.LineBasicMaterial({ color: colorHex, depthTest: false });
  const line = new THREE.Line(geom, mat);
  line.renderOrder = 999;
  return line;
}

function pickRaycastHit(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(getPickableMeshes(), false);
  const clipActive = clipEnabled.checked;
  for (const candidate of hits) {
    if (clipActive && clipPlane.distanceToPoint(candidate.point) < -0.05) {
      continue;
    }
    return candidate;
  }
  return null;
}

function pickEdgeChain(clientX, clientY) {
  const rect = renderer.domElement.getBoundingClientRect();
  const px = clientX - rect.left;
  const py = clientY - rect.top;
  const hit = pickRaycastHit(clientX, clientY);
  const meshes = hit ? [hit.object] : getPickableMeshes();

  let bestChain = null;
  let bestScore = 18; // max screen px distance
  const pA2 = new THREE.Vector2();
  const pB2 = new THREE.Vector2();
  const proj = new THREE.Vector3();

  const toScreen = (worldPt, out2) => {
    proj.copy(worldPt).project(camera);
    if (proj.z > 1 || proj.z < -1) return false;
    out2.set((proj.x * 0.5 + 0.5) * rect.width, (-proj.y * 0.5 + 0.5) * rect.height);
    return true;
  };

  for (const mesh of meshes) {
    const topo = getMeshTopology(mesh);
    for (const chain of topo.edgeChains) {
      for (let i = 1; i < chain.points.length; i++) {
        const a = chain.points[i - 1];
        const b = chain.points[i];
        if (!toScreen(a, pA2) || !toScreen(b, pB2)) continue;
        const abx = pB2.x - pA2.x;
        const aby = pB2.y - pA2.y;
        const len2 = abx * abx + aby * aby;
        let t = len2 > 1e-6 ? ((px - pA2.x) * abx + (py - pA2.y) * aby) / len2 : 0;
        t = Math.max(0, Math.min(1, t));
        const cx = pA2.x + t * abx;
        const cy = pA2.y + t * aby;
        const distPx = Math.hypot(px - cx, py - cy);
        if (distPx < bestScore) {
          if (hit) {
            const worldOnSeg = a.clone().lerp(b, t);
            const bSize = state.modelBounds ? state.modelBounds.getSize(new THREE.Vector3()) : new THREE.Vector3(40, 40, 40);
            const maxDim = Math.max(bSize.x, bSize.y, bSize.z, 10);
            if (worldOnSeg.distanceTo(camera.position) > hit.distance + Math.max(6, maxDim * 0.05)) {
              continue;
            }
          }
          bestScore = distPx;
          bestChain = chain;
        }
      }
    }
  }
  return bestChain;
}

function pickLogicalFace(clientX, clientY) {
  const hit = pickRaycastHit(clientX, clientY);
  if (!hit || hit.faceIndex == null) return null;
  const topo = getMeshTopology(hit.object);
  const face = extractLogicalFace(topo, hit.faceIndex);
  return { topo, face };
}

function updateMeasurePanelVisibility() {
  const show = state.measureMode || state.measurements.length > 0;
  measurePanel.classList.toggle('hidden', !show);
  measureSnapRow.classList.toggle('hidden', state.measureType !== 'point');
  document.querySelectorAll('.measure-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.measureType === state.measureType);
  });

  if (!state.measureMode) {
    measureStatus.textContent = t('measure.statusDone');
  } else if (state.measureType === 'edge') {
    measureStatus.textContent = t('measure.statusEdge');
  } else if (state.measureType === 'face') {
    measureStatus.textContent = t('measure.statusFace');
  } else if (state.pendingPoint) {
    measureStatus.textContent = t('measure.statusPoint2');
  } else {
    measureStatus.textContent = t('measure.statusPoint1');
  }
}

function renderMeasureList() {
  const removeTitle = t('measure.removeTitle');
  measureList.innerHTML = state.measurements
    .map((m, idx) => {
      const titleVars = { ...m.titleVars };
      if (m.tagKey) titleVars.tag = t(m.tagKey);
      const titleStr = t(m.titleKey, titleVars);
      const detailStr = t(m.detailKey, m.detailVars);
      return `<div class="measure-row">
        <div>
          <div class="measure-dist">#${idx + 1} ${titleStr}</div>
          <div class="measure-deltas">${detailStr}</div>
        </div>
        <button type="button" class="measure-del-btn" data-id="${m.id}" title="${removeTitle}">&times;</button>
      </div>`;
    })
    .join('');

  measureList.querySelectorAll('.measure-del-btn').forEach((btn) => {
    btn.addEventListener('click', () => removeMeasurement(Number(btn.dataset.id)));
  });
}

function registerMeasurementRecord({ titleKey, titleVars, detailKey, detailVars, tagKey = null, pillText, group, labelPos }) {
  scene.add(group);
  const labelEl = document.createElement('div');
  labelEl.className = 'dim-label dim-measure';
  labelEl.textContent = pillText;
  labelsOverlay.appendChild(labelEl);

  const id = state.nextMeasureId++;
  state.measurements.push({
    id,
    titleKey,
    titleVars,
    detailKey,
    detailVars,
    tagKey,
    group,
    labelEl,
    labelPos,
  });
  renderMeasureList();
  updateMeasurePanelVisibility();
}

function addMeasurement(p1, p2) {
  const a = p1.clone();
  const b = p2.clone();
  const distanceMm = a.distanceTo(b);
  const dx = Math.abs(b.x - a.x);
  const dy = Math.abs(b.z - a.z);
  const dz = Math.abs(b.y - a.y);

  const group = new THREE.Group();
  const r = getMarkerRadius();
  const sphereGeom = new THREE.SphereGeometry(r, 16, 16);
  const sphereMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, depthTest: false });

  const m1 = new THREE.Mesh(sphereGeom, sphereMat);
  m1.position.copy(a);
  m1.renderOrder = 1000;
  const m2 = new THREE.Mesh(sphereGeom, sphereMat);
  m2.position.copy(b);
  m2.renderOrder = 1000;

  const lineGeom = new THREE.BufferGeometry().setFromPoints([a, b]);
  const lineMat = new THREE.LineBasicMaterial({ color: 0xfbbf24, depthTest: false });
  const line = new THREE.Line(lineGeom, lineMat);
  line.renderOrder = 999;

  group.add(m1, m2, line);
  registerMeasurementRecord({
    titleKey: 'measure.pointTitle',
    titleVars: { dist: distanceMm.toFixed(2) },
    detailKey: 'measure.pointDetail',
    detailVars: { dx: dx.toFixed(2), dy: dy.toFixed(2), dz: dz.toFixed(2) },
    pillText: `${distanceMm.toFixed(2)} mm`,
    group,
    labelPos: a.clone().lerp(b, 0.5),
  });
}

function addEdgeMeasurement(chain) {
  const group = new THREE.Group();
  group.add(buildEdgeOverlayLine(chain, 0xfbbf24));

  if (chain.kind === 'circle' || chain.kind === 'arc') {
    const tagKey = chain.kind === 'circle' ? 'measure.circleLabel' : 'measure.arcLabel';
    registerMeasurementRecord({
      tagKey,
      titleKey: 'measure.circleTitle',
      titleVars: { dia: chain.diameter.toFixed(2) },
      detailKey: 'measure.circleDetail',
      detailVars: { rad: chain.radius.toFixed(2), len: chain.length.toFixed(2) },
      pillText: `Ø ${chain.diameter.toFixed(2)} mm`,
      group,
      labelPos: chain.labelPos.clone(),
    });
  } else {
    const r = getMarkerRadius();
    const sGeom = new THREE.SphereGeometry(r * 0.85, 14, 14);
    const sMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24, depthTest: false });
    const m1 = new THREE.Mesh(sGeom, sMat);
    m1.position.copy(chain.p1);
    const m2 = new THREE.Mesh(sGeom, sMat);
    m2.position.copy(chain.p2);
    group.add(m1, m2);
    registerMeasurementRecord({
      titleKey: 'measure.edgeTitle',
      titleVars: { len: chain.length.toFixed(2) },
      detailKey: 'measure.edgeDetail',
      detailVars: { dx: chain.dx.toFixed(2), dy: chain.dy.toFixed(2), dz: chain.dz.toFixed(2) },
      pillText: `${chain.length.toFixed(2)} mm`,
      group,
      labelPos: chain.labelPos.clone(),
    });
  }
}

function addFaceMeasurement(topo, face) {
  const group = new THREE.Group();
  group.add(buildFaceOverlayMesh(topo, face.tris, 0xfbbf24, 0.48));
  if (face.kind === 'cylinder') {
    registerMeasurementRecord({
      titleKey: 'measure.cylinderTitle',
      titleVars: { dia: face.diameter.toFixed(2), len: face.length.toFixed(1) },
      detailKey: 'measure.cylinderDetail',
      detailVars: { rad: face.radius.toFixed(2), area: face.area.toFixed(1) },
      pillText: t('measure.cylinderPill', { dia: face.diameter.toFixed(2), len: face.length.toFixed(1) }),
      group,
      labelPos: face.centroid.clone(),
    });
  } else {
    registerMeasurementRecord({
      titleKey: 'measure.faceTitle',
      titleVars: { w: face.widthMm.toFixed(1), h: face.heightMm.toFixed(1) },
      detailKey: 'measure.faceDetail',
      detailVars: {
        area: face.area.toFixed(1),
        dx: face.dx.toFixed(1),
        dy: face.dy.toFixed(1),
        dz: face.dz.toFixed(1),
      },
      pillText: `${face.widthMm.toFixed(1)} × ${face.heightMm.toFixed(1)} mm`,
      group,
      labelPos: face.centroid.clone(),
    });
  }
}

function clearHoverPreview() {
  hoverMarker.visible = false;
  clearHoverOverlay();
  if (!state.pendingPoint) {
    previewLine.visible = false;
    previewLabelEl.classList.add('hidden');
    previewLabelPos = null;
  }
}

function setMeasureType(type) {
  state.measureType = type;
  clearPendingMeasurement();
  clearHoverPreview();
  updateMeasurePanelVisibility();
}

function setMeasureMode(enabled) {
  state.measureMode = Boolean(enabled);
  btnToggleMeasure.classList.toggle('active', state.measureMode);
  viewportWrap.classList.toggle('measuring', state.measureMode);
  if (!state.measureMode) {
    clearPendingMeasurement();
    clearHoverPreview();
  }
  updateMeasurePanelVisibility();
}

function removeMeasurement(id) {
  const idx = state.measurements.findIndex((m) => m.id === id);
  if (idx === -1) return;
  const [item] = state.measurements.splice(idx, 1);
  disposeObject(item.group);
  scene.remove(item.group);
  item.labelEl.remove();
  renderMeasureList();
  updateMeasurePanelVisibility();
}

function clearPendingMeasurement() {
  state.pendingPoint = null;
  pendingMarker.visible = false;
  previewLine.visible = false;
  previewLabelEl.classList.add('hidden');
  previewLabelPos = null;
  updateMeasurePanelVisibility();
}

function clearMeasurements() {
  clearPendingMeasurement();
  while (state.measurements.length > 0) {
    const item = state.measurements.pop();
    disposeObject(item.group);
    scene.remove(item.group);
    item.labelEl.remove();
  }
  renderMeasureList();
  updateMeasurePanelVisibility();
}

function projectToViewport(worldPos, el) {
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (w <= 0 || h <= 0) return;
  const projected = worldPos.clone().project(camera);
  if (projected.z > 1 || projected.z < -1) {
    el.style.display = 'none';
    return;
  }
  const x = (projected.x * 0.5 + 0.5) * w;
  const y = (-projected.y * 0.5 + 0.5) * h;
  el.style.display = '';
  el.style.left = `${x.toFixed(1)}px`;
  el.style.top = `${y.toFixed(1)}px`;
}

function updateProjectedLabels() {
  for (const item of state.dimensionLabels) {
    projectToViewport(item.pos, item.el);
  }
  for (const m of state.measurements) {
    projectToViewport(m.labelPos, m.labelEl);
  }
  if (previewLabelPos && !previewLabelEl.classList.contains('hidden')) {
    projectToViewport(previewLabelPos, previewLabelEl);
  }
}

modelSelect.addEventListener('change', () => selectModel(modelSelect.value));
if (langSelect) {
  langSelect.addEventListener('change', () => loadLocale(langSelect.value, true));
}
btnRebuild.addEventListener('click', () => rebuildCurrentModel(true));
btnReset.addEventListener('click', () => {
  if (!state.currentSchema) return;
  renderParamsForm(state.currentSchema, state.currentSchema.defaults);
  rebuildCurrentModel(true);
});

btnVariantPrint.addEventListener('click', () => switchVariant('print'));
btnVariantAssembly.addEventListener('click', () => switchVariant('assembly'));
btnToggleDims.addEventListener('click', () => setShowDimensions(!state.showDimensions));
btnToggleMeasure.addEventListener('click', () => setMeasureMode(!state.measureMode));
btnClearMeasure.addEventListener('click', clearMeasurements);
document.querySelectorAll('.measure-tab').forEach((btn) => {
  btn.addEventListener('click', () => setMeasureType(btn.dataset.measureType));
});

renderer.domElement.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  pointerDownPos.x = e.clientX;
  pointerDownPos.y = e.clientY;
  pointerDownPos.active = true;
});

renderer.domElement.addEventListener('pointermove', (e) => {
  if (!state.measureMode) return;

  if (state.measureType === 'edge') {
    hoverMarker.visible = false;
    clearHoverOverlay();
    const chain = pickEdgeChain(e.clientX, e.clientY);
    if (!chain) {
      previewLabelEl.classList.add('hidden');
      previewLabelPos = null;
      return;
    }
    hoverOverlayGroup.add(buildEdgeOverlayLine(chain, 0x22d3ee));
    previewLabelEl.textContent =
      chain.kind === 'circle' || chain.kind === 'arc'
        ? `Ø ${chain.diameter.toFixed(2)} mm`
        : `${chain.length.toFixed(2)} mm`;
    previewLabelEl.classList.remove('hidden');
    previewLabelPos = chain.labelPos.clone();
    return;
  }

  if (state.measureType === 'face') {
    hoverMarker.visible = false;
    clearHoverOverlay();
    const picked = pickLogicalFace(e.clientX, e.clientY);
    if (!picked) {
      previewLabelEl.classList.add('hidden');
      previewLabelPos = null;
      return;
    }
    const { topo, face } = picked;
    hoverOverlayGroup.add(buildFaceOverlayMesh(topo, face.tris, 0x22d3ee, 0.42));
    previewLabelEl.textContent =
      face.kind === 'cylinder'
        ? t('measure.cylinderPill', { dia: face.diameter.toFixed(2), len: face.length.toFixed(1) })
        : `${face.widthMm.toFixed(1)} × ${face.heightMm.toFixed(1)} mm`;
    previewLabelEl.classList.remove('hidden');
    previewLabelPos = face.centroid.clone();
    return;
  }

  clearHoverOverlay();
  const picked = pickPointOnModel(e.clientX, e.clientY);
  if (!picked) {
    hoverMarker.visible = false;
    previewLine.visible = false;
    previewLabelEl.classList.add('hidden');
    previewLabelPos = null;
    return;
  }

  const r = getMarkerRadius();
  hoverMarker.scale.setScalar(r);
  hoverMarker.position.copy(picked.point);
  hoverMarker.material.color.setHex(picked.snapped ? 0x22d3ee : 0xfacc15);
  hoverMarker.visible = true;

  if (state.pendingPoint) {
    previewLine.geometry.setFromPoints([state.pendingPoint, picked.point]);
    previewLine.visible = true;
    const dist = state.pendingPoint.distanceTo(picked.point);
    previewLabelEl.textContent = `${dist.toFixed(2)} mm`;
    previewLabelEl.classList.remove('hidden');
    previewLabelPos = state.pendingPoint.clone().lerp(picked.point, 0.5);
  } else {
    previewLine.visible = false;
    previewLabelEl.classList.add('hidden');
    previewLabelPos = null;
  }
});

renderer.domElement.addEventListener('pointerup', (e) => {
  if (!pointerDownPos.active) return;
  pointerDownPos.active = false;
  if (!state.measureMode || e.button !== 0) return;
  const moved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (moved >= 5) return;

  if (state.measureType === 'edge') {
    const chain = pickEdgeChain(e.clientX, e.clientY);
    if (chain) addEdgeMeasurement(chain);
    return;
  }

  if (state.measureType === 'face') {
    const picked = pickLogicalFace(e.clientX, e.clientY);
    if (picked) addFaceMeasurement(picked.topo, picked.face);
    return;
  }

  const picked = pickPointOnModel(e.clientX, e.clientY);
  if (!picked) return;

  if (!state.pendingPoint) {
    state.pendingPoint = picked.point.clone();
    pendingMarker.scale.setScalar(getMarkerRadius());
    pendingMarker.position.copy(state.pendingPoint);
    pendingMarker.visible = true;
    updateMeasurePanelVisibility();
  } else {
    addMeasurement(state.pendingPoint, picked.point);
    clearPendingMeasurement();
  }
});

window.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (e.key === 'm' || e.key === 'M') {
    setMeasureMode(!state.measureMode);
  } else if (e.key === 'Escape' && state.measureMode) {
    if (state.pendingPoint) {
      clearPendingMeasurement();
    } else {
      setMeasureMode(false);
    }
  }
});

document.querySelectorAll('.pill[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (state.modelGroup) fitCameraToObject(state.modelGroup, btn.dataset.view);
  });
});

document.querySelectorAll('.mode-btn[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => applyDisplayMode(btn.dataset.mode));
});

clipEnabled.addEventListener('change', updateClippingPlane);
clipAxis.addEventListener('change', () => configureClipSliderForBounds(state.modelBounds));
clipSlider.addEventListener('input', updateClippingPlane);

window.addEventListener('resize', () => {
  const w = container.clientWidth;
  const h = Math.max(1, container.clientHeight);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
});

function animate() {
  requestAnimationFrame(animate);
  controls.update();
  renderer.render(scene, camera);
  updateProjectedLabels();
}
animate();

window.__CAD_VIEWER__ = {
  setView: (preset) => state.modelGroup && fitCameraToObject(state.modelGroup, preset),
  setMode: (mode) => applyDisplayMode(mode),
  loadModel: (name) => selectModel(name),
  setVariant: (variant) => switchVariant(variant),
  setShowDimensions,
  setMeasureMode,
  setMeasureType,
  setLanguage: (code) => loadLocale(code, true),
  getLanguage: () => i18n.lang,
  addMeasurement: (p1Arr, p2Arr) =>
    addMeasurement(
      new THREE.Vector3(p1Arr[0], p1Arr[1], p1Arr[2]),
      new THREE.Vector3(p2Arr[0], p2Arr[1], p2Arr[2])
    ),
  clearMeasurements,
  getState: () => {
    let meshCount = 0;
    if (state.modelGroup) {
      state.modelGroup.traverse((o) => { if (o.isMesh) meshCount++; });
    }
    return {
      currentModel: state.currentModel,
      viewVariant: state.viewVariant,
      mode: state.currentMode,
      bboxMm: state.currentMeta?.validation?.brep?.bbox_mm || null,
      validationStatus: state.currentMeta?.validation?.status || null,
      meshCount,
      hasError: state.hasError,
      showDimensions: state.showDimensions,
      measureMode: state.measureMode,
      measureType: state.measureType,
      measurementsCount: state.measurements.length,
    };
  },
};

init().catch((err) => {
  hideProgress();
  showFeedback(t('initError', { msg: err.message }), true);
});
