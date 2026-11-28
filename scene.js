// Cena 3D do editor: renderer, câmera, luzes, materiais e redesenho das peças.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as Shared from '../shared.js';
import { S } from './state.js';

export const FINISHES = Shared.FINISHES || {
  espresso: { name: 'Nogueira Escura', baseColor: '#3B2416', grainColor: '#22130A', roughness: 0.48, metalness: 0.04 },
  oat:      { name: 'Freijó / Aveia',  baseColor: '#C89B6E', grainColor: '#9E7144', roughness: 0.52, metalness: 0.03 },
  sage:     { name: 'Verde Sálvia',    baseColor: '#4B6352', grainColor: '#394D3F', roughness: 0.45, metalness: 0.02 }
};

export const PAINT_BUCKETS = Shared.PAINT_BUCKETS || [
  { id: 'offwhite', name: 'Laca Off-White', baseColor: '#F3EFE6', grainColor: '#E5DFD2', roughness: 0.36, metalness: 0.02 },
  { id: 'carvalho', name: 'Carvalho Mel',   baseColor: '#B57C4A', grainColor: '#8B592E', roughness: 0.50, metalness: 0.03 },
  { id: 'grafite',  name: 'Laca Grafite',   baseColor: '#3A3D40', grainColor: '#2B2D30', roughness: 0.40, metalness: 0.06 }
];

const ACC_KEYS = new Set([
  'glass', 'glass-dark', 'glass-frosted', 'mirror', 'led', 'chrome',
  'brass', 'copper', 'inox', 'aluminum', 'fabric', 'leather', 'rubber', 'acrylic'
]);

export function isAcc(c) {
  if (typeof Shared.isAcc === 'function') return Shared.isAcc(c);
  return typeof c === 'string' && (ACC_KEYS.has(c) || /^(glass|mirror|led|chrome|brass|copper|inox|fabric)/.test(c));
}

export function rotRad(r) {
  if (typeof Shared.rotRad === 'function') return Shared.rotRad(r);
  const d = Math.PI / 180;
  return Array.isArray(r) ? [r[0] * d, r[1] * d, r[2] * d] : [0, 0, 0];
}

function fallbackPartGeometry(q) {
  const w = Math.max(0.2, Number(q.w) || 1) / 100;
  const h = Math.max(0.2, Number(q.h) || 1) / 100;
  const d = Math.max(0.2, Number(q.d) || 1) / 100;
  if (q.s === 'c') return new THREE.CylinderGeometry(w / 2, w / 2, h, 24);
  if (typeof Shared.boxGeo === 'function') return Shared.boxGeo(w, h, d);
  return new THREE.BoxGeometry(w, h, d);
}

function partGeometry(q) {
  if (typeof Shared.partGeometry === 'function') return Shared.partGeometry(q);
  return fallbackPartGeometry(q);
}

function fallbackWoodTextures(cfg) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = cfg.baseColor || '#5C3A21';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = cfg.grainColor || 'rgba(0,0,0,0.16)';
  ctx.globalAlpha = 0.25;
  for (let i = 0; i < 64; i++) {
    ctx.lineWidth = 1 + (i % 3);
    ctx.beginPath();
    const x = (i * 4) % 256;
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 4, 85, x - 4, 170, x, 256);
    ctx.stroke();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  const bumpMap = new THREE.CanvasTexture(canvas);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

const accMatCache = new Map();
function fallbackAccMaterial(c) {
  if (accMatCache.has(c)) return accMatCache.get(c);
  let mat;
  if (/^glass/.test(c)) {
    mat = new THREE.MeshPhysicalMaterial({
      color: c === 'glass-dark' ? 0x2c3539 : 0xdff2f5,
      transparent: true,
      opacity: c === 'glass-frosted' ? 0.65 : 0.35,
      roughness: c === 'glass-frosted' ? 0.45 : 0.08,
      metalness: 0.05
    });
  } else if (c === 'mirror') {
    mat = new THREE.MeshStandardMaterial({ color: 0xe6edf2, roughness: 0.06, metalness: 0.95 });
  } else if (c === 'led') {
    mat = new THREE.MeshStandardMaterial({ color: 0xfff0d4, emissive: 0xffb85c, emissiveIntensity: 1.4, roughness: 0.2 });
  } else if (c === 'brass' || c === 'copper') {
    mat = new THREE.MeshStandardMaterial({ color: c === 'copper' ? 0xb86b43 : 0xc9a252, roughness: 0.28, metalness: 0.88 });
  } else if (c === 'fabric' || c === 'leather') {
    mat = new THREE.MeshStandardMaterial({ color: 0x8a8178, roughness: 0.88, metalness: 0.02 });
  } else {
    mat = new THREE.MeshStandardMaterial({ color: 0xcbd0d6, roughness: 0.25, metalness: 0.85 });
  }
  accMatCache.set(c, mat);
  return mat;
}

export const stage = document.getElementById('edStage');
export const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
stage.appendChild(renderer.domElement);

export const scene = new THREE.Scene();
try {
  scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.7;
} catch (e) {
  /* fallback sem PMREM em GPUs móveis antigas */
}

export const camera = new THREE.PerspectiveCamera(38, 1.33, 0.05, 60);
camera.position.set(1.8, 1.5, 2.8);
export const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0.45, 0);

scene.add(new THREE.HemisphereLight(0xfff5e8, 0x8a7560, 0.85));
const key = new THREE.DirectionalLight(0xfff1de, 1.8);
key.position.set(2.5, 4, 3);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 });
scene.add(key);

const floor = new THREE.Mesh(
  new THREE.CircleGeometry(3.2, 64),
  new THREE.MeshStandardMaterial({ color: 0xe4dac8, roughness: 0.95 })
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const grid = new THREE.GridHelper(6, 60, 0xc86d51, 0xd7ccb8);
grid.position.y = 0.001;
scene.add(grid);

export const group = new THREE.Group();
scene.add(group);
export const marks = new THREE.Group();
scene.add(marks);

const metalMat = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.45, metalness: 0.8 });
const stoneMat = new THREE.MeshStandardMaterial({ color: 0xefe7da, roughness: 0.3 });
const jointMat = new THREE.MeshBasicMaterial({ color: 0xc86d51, depthTest: false });
const lockMat = new THREE.LineBasicMaterial({ color: 0x3d5245 });
const matCache = new Map();

export function cfgFor(c) {
  return (
    FINISHES[c] ||
    PAINT_BUCKETS.find((b) => b.id === c) ||
    FINISHES[S.project.finish] ||
    FINISHES.espresso
  );
}

export function matFor(c, rotate) {
  if (c === 'metal') return metalMat;
  if (isAcc(c)) return typeof Shared.accMaterial === 'function' ? Shared.accMaterial(c) : fallbackAccMaterial(c);
  if (c === 'stone') return stoneMat;
  const k = `${c}|${rotate}`;
  if (!matCache.has(k)) {
    const cfg = cfgFor(c);
    const texFn = typeof Shared.createWoodTexturesFromConfig === 'function'
      ? Shared.createWoodTexturesFromConfig
      : fallbackWoodTextures;
    const { map, bumpMap } = texFn(cfg);
    if (rotate && map && bumpMap) {
      map.center.set(0.5, 0.5);
      map.rotation = Math.PI / 2;
      bumpMap.center.set(0.5, 0.5);
      bumpMap.rotation = Math.PI / 2;
    }
    matCache.set(
      k,
      new THREE.MeshStandardMaterial({
        map,
        bumpMap,
        bumpScale: 0.008,
        roughness: cfg.roughness ?? 0.5,
        metalness: cfg.metalness ?? 0.04
      })
    );
  }
  return matCache.get(k);
}

const clearGroup = (g, disposeGeo = false) => {
  while (g.children.length) {
    const c = g.children[0];
    g.remove(c);
    if (disposeGeo && c.geometry) c.geometry.dispose();
  }
};

export function rebuild() {
  clearGroup(group, false);
  S.project.parts.forEach((q, i) => {
    const m = new THREE.Mesh(partGeometry(q), matFor(q.c, q.h < q.w && q.h < q.d));
    m.position.set((Number(q.x) || 0) / 100, (Number(q.y) || 0) / 100, (Number(q.z) || 0) / 100);
    if (q.r) m.rotation.set(...rotRad(q.r));
    m.castShadow = m.receiveShadow = !/^glass/.test(q.c || '');
    m.userData.i = i;
    if (q.lk) {
      m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), lockMat));
    }
    group.add(m);
  });
  drawMarks();
  S.api.ui();
}

export function drawMarks() {
  clearGroup(marks, true);
  const P = S.project.parts;
  [S.sel, P.findIndex((q) => q.id === S.joinFirst)].forEach((i, k) => {
    if (i >= 0 && group.children[i]) {
      marks.add(new THREE.BoxHelper(group.children[i], k ? 0x3d5245 : 0xc86d51));
    }
  });
  if (S.showJoints && !S.gravity) {
    S.project.joints.forEach((j) => {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 10), jointMat);
      s.position.set(j.x / 100, j.y / 100, j.z / 100);
      s.renderOrder = 10;
      marks.add(s);
    });
  }
  if (S.mode === 'brush') {
    const pm = new THREE.Mesh(
      new THREE.PlaneGeometry(4, 4),
      new THREE.MeshBasicMaterial({ color: 0xc86d51, transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false })
    );
    const p = S.planePos / 100;
    if (S.plane === 'front') pm.position.set(0, 1.2, p);
    else if (S.plane === 'side') {
      pm.rotation.y = Math.PI / 2;
      pm.position.set(p, 1.2, 0);
    } else {
      pm.rotation.x = Math.PI / 2;
      pm.position.set(0, p, 0);
    }
    marks.add(pm);
  }
}

export function resize() {
  const w = Math.max(stage.clientWidth, 260);
  const h = Math.max(stage.clientHeight, 300);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);

const ticks = [];
export const onTick = (fn) => ticks.push(fn);
(function loop(now) {
  requestAnimationFrame(loop);
  if (document.hidden) return;
  ticks.forEach((f) => f(now));
  controls.update();
  renderer.render(scene, camera);
})(0);
