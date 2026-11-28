import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  boxGeo,
  FINISHES,
  PAINT_BUCKETS,
  createWoodTexturesFromConfig,
  accMaterial,
  isAcc,
  partGeometry,
  rotRad
} from './shared.js';
import { FURN, makeFurniture } from './furniture.js';
import { ACC } from './accessories.js';
import { CATALOG, specFromItem, detectCustom, parseDna, thumbSvg } from './catalog.js';
import { computeBOM, countScrews } from './bom.js';
import { initARAnd360 } from './ar-and-360.js';

/* ==========================================================================
   2. CENA 3D, ILUMINAÇÃO DE ESTÚDIO E CONTROLES DE CÂMERA
   ========================================================================== */
const IS_MOBILE = matchMedia('(max-width: 820px)').matches || /Android|iPhone|iPad/i.test(navigator.userAgent);
const container = document.getElementById('canvasContainer');
const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  38,
  Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
  0.1,
  60
);
camera.position.set(2.35, 1.55, 2.85);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  alpha: true,
  powerPreference: 'high-performance'
});
renderer.setSize(container.clientWidth, container.clientHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, IS_MOBILE ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
container.appendChild(renderer.domElement);

const pmremGenerator = new THREE.PMREMGenerator(renderer);
const envRT = pmremGenerator.fromScene(new RoomEnvironment(), 0.04);
scene.environment = envRT.texture;
scene.environmentIntensity = 0.72;

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.minDistance = 0.9;
controls.maxDistance = 9.5;
controls.maxPolarAngle = Math.PI * 0.49;
controls.target.set(0, 0.55, 0);

const hemiLight = new THREE.HemisphereLight(0xfff5e8, 0x8a7560, 0.85);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff1de, 1.85);
keyLight.position.set(3.4, 5.2, 3.6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(IS_MOBILE ? 1024 : 2048, IS_MOBILE ? 1024 : 2048);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 18;
keyLight.shadow.camera.left = -3.4;
keyLight.shadow.camera.right = 3.4;
keyLight.shadow.camera.top = 3.8;
keyLight.shadow.camera.bottom = -1.5;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0xffd9c2, 0.6);
rimLight.position.set(-3.0, 2.5, -2.5);
scene.add(rimLight);

const shadowFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(16, 16),
  new THREE.ShadowMaterial({ opacity: 0.34 })
);
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.position.y = 0;
shadowFloor.receiveShadow = true;
scene.add(shadowFloor);

const plinthGeo = new THREE.CylinderGeometry(1.55, 1.6, 0.025, 64);
const plinthMat = new THREE.MeshStandardMaterial({
  color: 0xe4dac8,
  roughness: 0.85,
  metalness: 0.05
});
const plinth = new THREE.Mesh(plinthGeo, plinthMat);
plinth.position.y = -0.013;
plinth.receiveShadow = true;
scene.add(plinth);

/* ==========================================================================
   3. MATERIAIS POR PEÇA (PARA PERMITIR PINTURA INDIVIDUAL & ACESSÓRIOS)
   ========================================================================== */
let currentFinish = 'espresso';
const partMaterials = [];

function applyGrainRotation(tex, rotateGrain) {
  if (!tex) return;
  if (rotateGrain) {
    tex.center.set(0.5, 0.5);
    tex.rotation = Math.PI / 2;
  } else {
    tex.center.set(0.5, 0.5);
    tex.rotation = 0;
  }
  tex.needsUpdate = true;
}

function createPartWoodMaterial(rotateGrain = false, customCfg = null) {
  const cfg = customCfg || FINISHES[currentFinish] || Object.values(FINISHES)[0];
  const { map, bumpMap } = createWoodTexturesFromConfig(cfg);
  applyGrainRotation(map, rotateGrain);
  applyGrainRotation(bumpMap, rotateGrain);

  const mat = new THREE.MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: 0.008,
    roughness: cfg.roughness,
    metalness: cfg.metalness
  });
  mat.userData.rotateGrain = rotateGrain;
  mat.userData.customPaintName = customCfg ? customCfg.short : null;
  partMaterials.push(mat);
  return mat;
}

function createStonePartMaterial() {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xefe7da,
    roughness: 0.22,
    metalness: 0.04
  });
  mat.userData.isStone = true;
  mat.userData.rotateGrain = true;
  mat.userData.customPaintName = null;
  partMaterials.push(mat);
  return mat;
}

const inoxMat = new THREE.MeshStandardMaterial({
  color: 0xd8dde2,
  roughness: 0.22,
  metalness: 0.88
});

const chromeMat = new THREE.MeshStandardMaterial({
  color: 0xe6e8ea,
  roughness: 0.16,
  metalness: 0.92
});

const cavityMat = new THREE.MeshStandardMaterial({
  color: 0x231711,
  roughness: 0.8
});

const ledStripMat = new THREE.MeshStandardMaterial({
  color: 0xffd27d,
  emissive: 0xffaa2b,
  emissiveIntensity: 0.0,
  roughness: 0.2
});

const metalMat = new THREE.MeshStandardMaterial({
  color: 0x1c1d20,
  roughness: 0.45,
  metalness: 0.8
});

/* ==========================================================================
   4. PINCEL 3D INTERATIVO & GOTAS DE TINTA (MODO PINTOR)
   ========================================================================== */
const brush3D = new THREE.Group();
brush3D.visible = false;

const handleMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(0.011, 0.016, 0.19, 16),
  new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.45 })
);
handleMesh.position.y = 0.16;
brush3D.add(handleMesh);

const ferruleMesh = new THREE.Mesh(
  new THREE.CylinderGeometry(0.018, 0.016, 0.032, 16),
  chromeMat
);
ferruleMesh.position.y = 0.055;
brush3D.add(ferruleMesh);

const bristleMat = new THREE.MeshStandardMaterial({
  color: 0x8fa37b,
  roughness: 0.6
});
const bristleMesh = new THREE.Mesh(
  boxGeo(0.044, 0.048, 0.016),
  bristleMat
);
bristleMesh.position.y = 0.024;
brush3D.add(bristleMesh);

brush3D.rotation.z = -0.45;
brush3D.rotation.x = 0.35;
scene.add(brush3D);

let brushSweepTimer = 0;
const paintSplashes = [];
const splashGeo = new THREE.SphereGeometry(0.012, 8, 8);

function spawnPaintSplash(point, hexColor) {
  const splashMat = new THREE.MeshBasicMaterial({ color: hexColor });
  for (let i = 0; i < 8; i++) {
    const drop = new THREE.Mesh(splashGeo, splashMat);
    drop.position.copy(point);
    const vel = new THREE.Vector3(
      (Math.random() - 0.5) * 0.9,
      0.25 + Math.random() * 0.65,
      (Math.random() - 0.5) * 0.9
    );
    scene.add(drop);
    paintSplashes.push({ mesh: drop, mat: splashMat, vel, life: 0.45 });
  }
}

/* ==========================================================================
   5. CONSTRUTORES PROCEDURAIS DE MÓVEIS + REGISTRO DE PEÇAS E MEDIDAS
   ========================================================================== */
const furnitureRoot = new THREE.Group();
scene.add(furnitureRoot);

let animatedParts = [];
let paintableParts = [];
let interactiveOpenables = [];
const dimensionLinesGroup = new THREE.Group();
scene.add(dimensionLinesGroup);

let ledLight = null;
let doorsOpen = false;
let hasLedFeature = false;
let currentSpec = null;

function formatCmAndM(cmVal) {
  const cmRounded = Math.round(cmVal * 10) / 10;
  const mStr = (cmRounded / 100).toFixed(2).replace('.', ',');
  const cmStr = Number.isInteger(cmRounded) ? `${cmRounded}` : cmRounded.toFixed(1).replace('.', ',');
  return `${cmStr} cm (${mStr} m)`;
}

function formatDimsShort(dimsCm) {
  const f = (n) => {
    const r = Math.round(n * 10) / 10;
    return Number.isInteger(r) ? `${r}` : r.toFixed(1).replace('.', ',');
  };
  return `${f(dimsCm.w)} × ${f(dimsCm.h)} × ${f(dimsCm.d)} cm`;
}

function registerPart(obj, explodeOffset, meta = {}) {
  const partInfo = {
    id: `part_${animatedParts.length + 1}`,
    rawId: meta.rawId || null,
    partType: meta.partType || 'painel',
    shape: meta.shape || 'b',
    rotDeg: meta.rotDeg || null,
    locked: Boolean(meta.locked),
    accId: meta.accId || null,
    rawColor: meta.rawColor || null,
    obj,
    name: meta.name || `Peça ${animatedParts.length + 1}`,
    dimsCm: meta.dimsCm || null,
    paintable: meta.paintable !== false,
    paintedColorName: null,
    paintedBucketId: null,
    targetPos: obj.position.clone(),
    explodeOffset: new THREE.Vector3(explodeOffset.x, explodeOffset.y, explodeOffset.z),
    targetRot: obj.rotation.clone(),
    explodeRot: meta.explodeRot || { x: 0, y: 0, z: 0 },
    openable: null,
    calloutEl: null
  };

  obj.traverse((child) => {
    if (child.isMesh) {
      const isGlass = Boolean(child.material && child.material.transparent && child.material.opacity < 0.92);
      child.castShadow = !isGlass;
      child.receiveShadow = !isGlass;
      if (partInfo.paintable && !child.userData.nonPaintable) {
        child.userData.partRef = partInfo;
      }
    }
  });

  animatedParts.push(partInfo);
  if (partInfo.paintable) {
    paintableParts.push(partInfo);
  }
  furnitureRoot.add(obj);
  return partInfo;
}

function registerOpenable(partInfo, config) {
  const openableData = {
    partInfo,
    obj: partInfo.obj,
    closedOffset: new THREE.Vector3(0, 0, 0),
    openOffset: config.openOffset || new THREE.Vector3(0, 0, 0),
    closedRotY: 0,
    openRotY: config.openRotY || 0,
    openRotX: config.openRotX || 0,
    currentProgress: 0,
    targetProgress: 0
  };
  partInfo.openable = openableData;

  partInfo.obj.traverse((child) => {
    if (child.isMesh) {
      child.userData.openableRef = openableData;
    }
  });

  interactiveOpenables.push(openableData);
}

function clearFurniture() {
  clearHardwareMarks();

  while (furnitureRoot.children.length > 0) {
    furnitureRoot.remove(furnitureRoot.children[0]);
  }
  partMaterials.forEach((m) => {
    if (m.map) m.map.dispose();
    if (m.bumpMap) m.bumpMap.dispose();
    m.dispose();
  });
  partMaterials.length = 0;

  animatedParts = [];
  paintableParts = [];
  interactiveOpenables = [];
  hoveredPaintPart = null;
  ledLight = null;
  hasLedFeature = false;
  ledStripMat.emissiveIntensity = 0;

  const dimOverlay = document.getElementById('dimensionOverlay');
  if (dimOverlay) dimOverlay.innerHTML = '';
  clearDimensionLines3D();
}

/* Reconhece qualquer um dos 110 móveis de FURN (furniture.js) */
const normStr = (s) => (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const FURN_INDEX = (Array.isArray(FURN) ? FURN : []).map((f) => {
  const cleanName = normStr(f.name).replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim();
  const tokens = cleanName
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !['para', 'com', 'sem', 'por', 'das', 'dos', 'uma', 'que', 'tipo'].includes(w));
  return { item: f, fullNorm: normStr(f.name), cleanName, tokens };
});

function matchFurniture110(text) {
  if (!FURN_INDEX.length) return null;

  // 1) Busca por número explícito (#1..#110 ou "móvel 45")
  const numMatch = text.match(/(?:movel|modelo|#)\s*(\d{1,3})\b/);
  if (numMatch) {
    const id = parseInt(numMatch[1], 10);
    const byId = FURN.find((f) => f.id === id);
    if (byId) return byId;
  }

  // Preserva os 4 construtores clássicos ultra-detalhados quando o pedido é genérico deles
  const isGenericClassic =
    (/\barmario de pia\b/.test(text) && !/tanque/.test(text)) ||
    (/\barmario de cozinha\b/.test(text) && !/aereo|ilha|torre|paneleiro/.test(text)) ||
    (/\bbalcao ripado\b/.test(text) && !/painel/.test(text));
  if (isGenericClassic) return null;

  // 2) Correspondência exata ou por inclusão direta do nome do móvel
  let best = null;
  let bestScore = 0;

  for (const entry of FURN_INDEX) {
    let score = 0;
    if (text.includes(entry.cleanName) && entry.cleanName.length >= 5) {
      score = 100 + entry.cleanName.length;
    } else if (entry.tokens.length > 0) {
      let matched = 0;
      for (const tok of entry.tokens) {
        if (text.includes(tok)) matched++;
      }
      const ratio = matched / entry.tokens.length;
      if (matched >= 2 && ratio >= 0.65) {
        score = ratio * 60 + matched * 8;
      } else if (entry.tokens.length === 1 && matched === 1 && entry.tokens[0].length >= 5) {
        score = 55;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry.item;
    }
  }

  return bestScore >= 50 ? best : null;
}

/* Extrai tipo de móvel (incluindo os 110 móveis), medidas e detalhes */
function parseFurnitureRequest(rawText, manualDims = {}) {
  const text = normStr(rawText);

  let category = 'armario_pia';
  let displayTitle = 'Armário de Pia';

  const matched110 = matchFurniture110(text);
  const custom = matched110 ? null : detectCustom(text);

  if (matched110) {
    category = 'custom';
    displayTitle = matched110.name;
  } else if (custom) {
    category = custom.category;
    displayTitle = custom.title;
  } else if (text.includes('guarda-roupa') || text.includes('guarda roupa') || text.includes('roupeiro') || text.includes('closet')) {
    category = 'guarda_roupa';
    displayTitle = 'Guarda-Roupa Sob Medida';
  } else if (text.includes('cozinha') || text.includes('aereo') || text.includes('bancada')) {
    category = 'armario_cozinha';
    displayTitle = 'Armário de Cozinha';
  } else if (text.includes('pia') || text.includes('tanque') || text.includes('banheiro') || text.includes('lavabo') || text.includes('gabinete')) {
    category = 'armario_pia';
    displayTitle = 'Armário de Pia';
  } else if (text.includes('ripado') || text.includes('balcao') || text.includes('recepcao') || text.includes('aparador')) {
    category = 'balcao_ripado';
    displayTitle = 'Balcão Ripado LED';
  } else if (text.includes('estante') || text.includes('nicho') || text.includes('livreiro') || text.includes('prateleira')) {
    category = 'estante';
    displayTitle = 'Estante & Nichos';
  } else if (text.includes('armario') || text.includes('multiuso') || text.includes('dispensa') || text.includes('sapateira')) {
    category = 'armario';
    displayTitle = 'Armário Multiuso';
  }

  const defaults = {
    armario_pia:     { w: 120, h: 85,  d: 56 },
    guarda_roupa:    { w: 185, h: 215, d: 58 },
    armario_cozinha: { w: 200, h: 210, d: 56 },
    balcao_ripado:   { w: 175, h: 94,  d: 56 },
    estante:         { w: 135, h: 185, d: 38 },
    armario:         { w: 110, h: 165, d: 48 },
    metalon:         { w: 140, h: 76,  d: 60 },
    comoda:          { w: 110, h: 95,  d: 46 },
    modular:         { w: 160, h: 180, d: 50 }
  };

  let { w, h, d } = matched110
    ? { w: matched110.W, h: matched110.H, d: matched110.D }
    : custom && custom.dims
      ? custom.dims
      : defaults[category] || defaults.armario_pia;

  let isAutoImagined = true;

  const nxmMatch = text.match(/(\d+[.,]?\d*)\s*(?:m|cm)?\s*[x×]\s*(\d+[.,]?\d*)/);
  if (nxmMatch) {
    let v1 = parseFloat(nxmMatch[1].replace(',', '.'));
    let v2 = parseFloat(nxmMatch[2].replace(',', '.'));
    if (v1 <= 10) v1 = Math.round(v1 * 100);
    if (v2 <= 10) v2 = Math.round(v2 * 100);
    w = THREE.MathUtils.clamp(v1, 
