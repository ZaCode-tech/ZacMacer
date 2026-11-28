import * as THREE from 'three';
import { S, load } from './editor/state.js';
import { scene, camera, controls, group, rebuild, resize } from './editor/scene.js';
import { applyMode } from './editor/interact.js';
import './editor/ui.js';

function frameEditorCamera() {
  if (!group.children.length) return;
  const box = new THREE.Box3().setFromObject(group);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.65);
  const dist = THREE.MathUtils.clamp(maxDim * 1.9, 1.6, 8.5);
  controls.target.copy(center);
  camera.position.set(center.x + dist * 0.72, center.y + dist * 0.45, center.z + dist * 0.88);
  controls.update();
}

try {
  load();
  applyMode();
  rebuild();
  resize();
  frameEditorCamera();
} catch (err) {
  console.error('Erro ao iniciar o Modo Editor:', err);
  const stage = document.getElementById('edStage');
  if (stage) {
    const box = document.createElement('div');
    box.className = 'ed-error';
    box.textContent = `Não foi possível iniciar o estúdio 3D do editor: ${err.message || err}`;
    stage.appendChild(box);
  }
}
