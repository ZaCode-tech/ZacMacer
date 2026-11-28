// Estado global do editor, histórico desfazer/refazer e persistência local.
let _seq = 1;
export const uid = () => `p_${Date.now().toString(36)}_${(_seq++).toString(36)}`;
export const r1 = (v) => Math.round((Number(v) || 0) * 10) / 10;
export const norm = (s) =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

export const S = {
  project: { name: 'Meu móvel', finish: 'espresso', joints: [], parts: [] },
  sel: -1,
  step: 1,
  color: 'espresso',
  mode: 'select',       // 'select' | 'brush' | 'join'
  plane: 'front',       // 'front' | 'side' | 'top'
  planePos: 0,
  brushTpl: null,
  joinFirst: null,
  joinKind: 'auto',
  showJoints: true,
  gravity: false,
  undo: [],
  redo: [],
  api: {
    toast: () => {},
    rebuild: () => {},
    ui: () => {}
  }
};

export const snap = () => JSON.stringify(S.project);
export const isLocked = (i) => Boolean(S.project.parts[i] && S.project.parts[i].lk);

export function ensureIds() {
  if (!Array.isArray(S.project.parts)) S.project.parts = [];
  if (!Array.isArray(S.project.joints)) S.project.joints = [];
  S.project.parts.forEach((p) => {
    if (!p.id) p.id = uid();
    if (!p.c) p.c = S.project.finish || 'espresso';
  });
}

export function commit() {
  S.undo.push(snap());
  if (S.undo.length > 80) S.undo.shift();
  S.redo.length = 0;
}

export function change(fn) {
  commit();
  fn();
  ensureIds();
  S.api.rebuild();
}

export function load() {
  try {
    const raw = JSON.parse(localStorage.getItem('zf_project') || 'null');
    if (raw && Array.isArray(raw.parts) && raw.parts.length) {
      S.project = {
        name: raw.name || 'Meu móvel',
        finish: raw.finish || 'espresso',
        joints: Array.isArray(raw.joints) ? raw.joints : [],
        parts: raw.parts
      };
    }
  } catch (e) {
    /* storage indisponível */
  }

  if (!S.project.parts.length) {
    const f = S.project.finish || 'espresso';
    S.project.name = 'Caixa simples';
    S.project.joints = [];
    S.project.parts = [
      { id: uid(), t: 'painel', n: 'Parede Lateral Esquerda', w: 2.2, h: 80, d: 50, x: -39, y: 40, z: 0, c: f },
      { id: uid(), t: 'painel', n: 'Parede Lateral Direita',  w: 2.2, h: 80, d: 50, x: 39,  y: 40, z: 0, c: f },
      { id: uid(), t: 'painel', n: 'Base Inferior',           w: 76,  h: 2.2, d: 50, x: 0,  y: 1.1, z: 0, c: f },
      { id: uid(), t: 'painel', n: 'Tampo Superior',          w: 80,  h: 2.2, d: 50, x: 0,  y: 81.1, z: 0, c: f }
    ];
  }

  ensureIds();
  S.color = S.project.finish || 'espresso';
  S.sel = -1;
}
