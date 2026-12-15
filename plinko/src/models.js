// 3D-модели «Фонарей удачи»: всё строится из примитивов и текстур, нарисованных на canvas.
// Каждая фигурка собирается один раз, неподвижные детали склеиваются по материалам,
// а на сцену ставятся клоны с общей геометрией — так iPhone рисует сцену малым числом вызовов.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mergeStatic } from './merge.js';

export const PEG_R = 0.1;      // радиус штырька
export const LANTERN_R = 0.37;   // радиус фонарика (по горизонтали)
export const LANTERN_SY = 1.2;   // фонарик вытянут по вертикали (по высоте места между рядами больше)

const CJK = '"Noto Serif SC","Songti SC","STSong","SimSun","PingFang SC","Hiragino Sans GB","WenQuanYi Zen Hei",serif';

// ---------- Материалы (общие) ----------
let M = null;
export function mats() {
  if (M) return M;
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
  M = {
    gold: std(0xffc14d, { metalness: 1, roughness: 0.26 }),
    goldDark: std(0xc98f2a, { metalness: 1, roughness: 0.42 }),
    red: std(0xc8161d, { roughness: 0.42 }),
    lacquer: std(0x8e0f14, { roughness: 0.3, metalness: 0.1 }),
    wood: std(0x3a140e, { roughness: 0.6 }),
    tile: std(0x1d5a4c, { roughness: 0.5, metalness: 0.15 }),
    white: std(0xfbf7ee, { roughness: 0.38 }),
    black: std(0x161210, { roughness: 0.3 }),
    pink: std(0xff9fb0, { roughness: 0.5 }),
    jade: std(0x37b37f, { roughness: 0.2, metalness: 0.1 }),
  };
  return M;
}

function mesh(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}
const sc = (m, x, y = x, z = x) => (m.scale.set(x, y, z), m);

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// мягкое круглое свечение для спрайтов
let glowTex = null;
export function getGlowTexture() {
  return (glowTex ??= canvasTex(64, 64, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.25, 'rgba(255,220,150,0.55)');
    r.addColorStop(1, 'rgba(255,140,40,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  }));
}

// ---------- Фонарик ----------
function lanternTexture(hi) {
  const S = hi ? 256 : 128;
  return canvasTex(S, S, (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#7a0a0c');
    grad.addColorStop(0.5, '#ff4a1c');
    grad.addColorStop(1, '#7a0a0c');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    // рёбра каркаса
    g.strokeStyle = 'rgba(90,0,0,0.55)';
    g.lineWidth = w / 100;
    for (let i = 0; i < 12; i++) { const x = (i + 0.5) * (w / 12); g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
    // золотые пояски
    g.fillStyle = '#ffcf5a';
    g.fillRect(0, h * 0.14, w, h * 0.025);
    g.fillRect(0, h * 0.835, w, h * 0.025);
    // иероглиф 福 («счастье») с двух сторон; по горизонтали сжат, т.к. текстура обёрнута вокруг шара
    g.fillStyle = '#ffd86b';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${Math.round(h * 0.36)}px ${CJK}`;
    for (const u of [0.25, 0.75]) {
      g.save(); g.translate(w * u, h * 0.52); g.scale(0.55, 1);
      g.fillText('福', 0, 0);
      g.restore();
    }
  });
}

const lanternTpl = {};
export function createLantern({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  if (!lanternTpl[lod]) {
    const m = mats();
    const R = LANTERN_R, Y = R * LANTERN_SY; // Y — половина высоты корпуса
    const g = new THREE.Group();
    const tex = lanternTexture(hi);
    const bodyMat = new THREE.MeshStandardMaterial({ map: tex, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.9, roughness: 0.65 });
    g.add(sc(mesh(new THREE.SphereGeometry(R, hi ? 22 : 12, hi ? 14 : 9), bodyMat), 1, LANTERN_SY, 1));
    const capG = new THREE.CylinderGeometry(R * 0.5, R * 0.58, R * 0.2, hi ? 16 : 8);
    g.add(mesh(capG, m.gold, 0, Y * 0.96, 0));
    g.add(mesh(capG, m.gold, 0, -Y * 0.96, 0, Math.PI));
    g.add(mesh(new THREE.TorusGeometry(R * 0.13, R * 0.035, 6, hi ? 12 : 8), m.gold, 0, Y * 1.16, 0));
    // кисточка снизу
    g.add(mesh(new THREE.SphereGeometry(R * 0.08, 8, 6), m.gold, 0, -Y * 1.16, 0));
    g.add(mesh(new THREE.CylinderGeometry(R * 0.03, R * 0.03, R * 0.25, 5), m.red, 0, -Y * 1.3, 0));
    g.add(mesh(new THREE.ConeGeometry(R * 0.16, R * 0.55, hi ? 10 : 6, 1, true), m.red, 0, -Y * 1.6, 0));
    mergeStatic(g, new Set(), { castShadow: false, receiveShadow: false });
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0xff9a40, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.75 }));
    glow.scale.setScalar(R * 6);
    glow.name = 'glow';
    g.add(glow);
    lanternTpl[lod] = g;
  }
  const c = lanternTpl[lod].clone();
  c.userData.glow = c.getObjectByName('glow');
  return c;
}

// ---------- Штырьки: один InstancedMesh на все ----------
export function createPegs(max, { lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const shaft = new THREE.CylinderGeometry(PEG_R * 0.8, PEG_R * 0.8, 0.5, hi ? 10 : 6).rotateX(Math.PI / 2).translate(0, 0, -0.1);
  const head = new THREE.SphereGeometry(PEG_R, hi ? 12 : 8, hi ? 8 : 5).scale(1, 1, 0.8).translate(0, 0, 0.15);
  const geo = mergeGeometries([shaft.toNonIndexed(), head.toNonIndexed()]);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.25 });
  const im = new THREE.InstancedMesh(geo, mat, max);
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const gold = new THREE.Color(0xffc14d);
  for (let i = 0; i < max; i++) im.setColorAt(i, gold);
  im.count = 0;
  return im;
}

// ---------- Фигурки удачи ----------
// Золотой слиток юаньбао
function buildIngot(hi) {
  const m = mats();
  const g = new THREE.Group();
  const seg = hi ? 20 : 12;
  // «лодочка»: нижняя полусфера
  g.add(sc(mesh(new THREE.SphereGeometry(0.5, seg, hi ? 10 : 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.gold, 0, 0.3, 0), 1, 0.6, 0.62));
  // приподнятые края
  for (const s of [-1, 1]) g.add(sc(mesh(new THREE.SphereGeometry(0.2, seg, hi ? 10 : 6), m.gold, s * 0.36, 0.34, 0, 0, 0, -s * 0.5), 1.3, 0.75, 1.45));
  // купол в середине
  g.add(sc(mesh(new THREE.SphereGeometry(0.24, seg, hi ? 10 : 6), m.goldDark, 0, 0.33, 0), 1, 0.95, 1));
  // ободок
  g.add(sc(mesh(new THREE.TorusGeometry(0.42, 0.04, 6, seg), m.gold, 0, 0.3, 0, Math.PI / 2), 1, 0.62, 1));
  return g;
}

// Кошка удачи с машущей лапкой
function buildCat(hi) {
  const m = mats();
  const g = new THREE.Group();
  const seg = hi ? 18 : 10;
  const S = (r) => new THREE.SphereGeometry(r, seg, hi ? 12 : 7);
  // подушка
  g.add(mesh(new THREE.CylinderGeometry(0.42, 0.45, 0.1, seg), m.red, 0, 0.05, 0));
  g.add(mesh(new THREE.TorusGeometry(0.43, 0.025, 6, seg), m.gold, 0, 0.1, 0, Math.PI / 2));
  // тело и голова
  g.add(sc(mesh(S(0.3), m.white, 0, 0.38, 0), 1, 1.05, 0.9));
  g.add(sc(mesh(S(0.27), m.white, 0, 0.82, 0.02), 1.08, 0.95, 0.95));
  // уши
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.ConeGeometry(0.09, 0.17, 6), m.white, s * 0.16, 1.06, 0, 0, 0, -s * 0.25));
    g.add(mesh(new THREE.ConeGeometry(0.05, 0.1, 6), m.pink, s * 0.155, 1.05, 0.04, 0, 0, -s * 0.25));
  }
  // мордочка
  for (const s of [-1, 1]) g.add(sc(mesh(S(0.035), m.black, s * 0.1, 0.86, 0.245), 1.4, 0.5, 0.6));
  g.add(mesh(S(0.025), m.pink, 0, 0.79, 0.27));
  if (hi) for (const s of [-1, 1]) for (const dy of [-0.02, 0.02]) {
    g.add(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.16, 3), m.black, s * 0.19, 0.78 + dy, 0.22, 0, 0, Math.PI / 2 + s * dy * 4));
  }
  // ошейник с колокольчиком
  g.add(sc(mesh(new THREE.TorusGeometry(0.22, 0.035, 6, seg), m.red, 0, 0.6, 0.01, Math.PI / 2), 1, 0.9, 1));
  g.add(mesh(S(0.055), m.gold, 0, 0.54, 0.22));
  // монета в правой лапке
  g.add(mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.035, seg), m.gold, 0.06, 0.36, 0.27, Math.PI / 2 - 0.15));
  g.add(mesh(new THREE.BoxGeometry(0.06, 0.06, 0.04), m.goldDark, 0.06, 0.36, 0.29));
  g.add(mesh(S(0.08), m.white, 0.16, 0.36, 0.25));
  // лапки внизу
  for (const s of [-1, 1]) g.add(sc(mesh(S(0.08), m.white, s * 0.12, 0.13, 0.2), 1, 0.7, 1.2));
  // поднятая лапка — отдельно, машет
  const paw = new THREE.Group();
  paw.name = 'paw';
  paw.position.set(-0.24, 0.52, 0.05);
  paw.add(mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.3, seg / 2), m.white, -0.02, 0.15, 0, 0, 0, 0.12));
  paw.add(mesh(S(0.085), m.white, -0.04, 0.32, 0));
  paw.add(mesh(S(0.03), m.pink, -0.04, 0.32, 0.075));
  g.add(paw);
  return { g, keep: new Set([paw]) };
}

// Трёхлапая золотая жаба на монетах, с монетой во рту
function buildToad(hi) {
  const m = mats();
  const g = new THREE.Group();
  const seg = hi ? 18 : 10;
  const S = (r) => new THREE.SphereGeometry(r, seg, hi ? 12 : 7);
  // горка монет
  const coin = new THREE.CylinderGeometry(0.16, 0.16, 0.045, seg);
  [[-0.25, 0.02, 0.05, 0.1], [0.22, 0.02, 0.1, -0.2], [0, 0.02, -0.15, 0.3], [-0.1, 0.06, 0.12, 0.15], [0.12, 0.06, -0.05, -0.1], [0.3, 0.06, -0.2, 0.25]].forEach(([x, y, z, r]) => g.add(mesh(coin, m.goldDark, x, y, z, r, 0, r)));
  // тело и голова
  g.add(sc(mesh(S(0.36), m.gold, 0, 0.32, -0.04), 1.15, 0.72, 1));
  g.add(sc(mesh(S(0.26), m.gold, 0, 0.42, 0.22), 1.12, 0.72, 0.9));
  // бугорки на спине
  if (hi) [[-0.15, 0.53, -0.1], [0.12, 0.55, -0.05], [0, 0.56, -0.2], [-0.25, 0.45, -0.22], [0.25, 0.46, -0.2], [0.05, 0.5, 0.05]].forEach(([x, y, z]) => g.add(mesh(S(0.045), m.goldDark, x, y, z)));
  // глаза навыкате
  for (const s of [-1, 1]) {
    g.add(mesh(S(0.085), m.gold, s * 0.15, 0.56, 0.25));
    g.add(mesh(S(0.045), m.red, s * 0.155, 0.58, 0.315));
  }
  // монета во рту
  g.add(mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.03, seg), m.gold, 0, 0.36, 0.43, Math.PI / 2));
  g.add(mesh(new THREE.BoxGeometry(0.05, 0.05, 0.04), m.red, 0, 0.36, 0.45));
  // две передние лапы и одна задняя
  for (const s of [-1, 1]) g.add(sc(mesh(S(0.1), m.gold, s * 0.27, 0.13, 0.27), 1, 0.6, 1.4));
  g.add(sc(mesh(S(0.1), m.gold, 0, 0.12, -0.38), 1.3, 0.6, 1));
  return g;
}

const figureTpl = {};
// tier: 3 — слиток, 4 — кошка удачи, 5 — золотая жаба
export function createFigure(tier, { lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const key = `${tier}-${lod}`;
  if (!figureTpl[key]) {
    let g, keep = new Set();
    if (tier === 5) g = buildToad(hi);
    else if (tier === 4) ({ g, keep } = buildCat(hi));
    else g = buildIngot(hi);
    mergeStatic(g, keep, { castShadow: false, receiveShadow: false });
    figureTpl[key] = g;
  }
  const c = figureTpl[key].clone();
  c.userData.paw = c.getObjectByName('paw');
  return c;
}

// Чаша сокровищ — отсюда взлетают фонарики
export function createBowl({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const m = mats();
  const g = new THREE.Group();
  const seg = hi ? 28 : 14;
  const prof = [[0.35, 0], [0.5, 0.05], [0.55, 0.12], [0.62, 0.2], [0.95, 0.42], [1.1, 0.72], [1.15, 0.8], [1.08, 0.82]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(mesh(new THREE.LatheGeometry(prof, seg), m.gold));
  g.add(mesh(new THREE.TorusGeometry(0.98, 0.07, 8, seg), m.red, 0, 0.5, 0, Math.PI / 2));
  // горка золота внутри
  g.add(sc(mesh(new THREE.SphereGeometry(1, seg, hi ? 10 : 6, 0, Math.PI * 2, 0, Math.PI / 2), m.goldDark, 0, 0.7, 0), 1.0, 0.3, 1.0));
  const ing = buildIngot(hi);
  [[-0.45, 0.85, 0.2, 0.4], [0.4, 0.86, 0.15, -0.3], [0, 0.92, -0.25, 0.1]].forEach(([x, y, z, r]) => {
    const c = ing.clone(); c.position.set(x, y, z); c.rotation.y = r; c.scale.setScalar(0.55); g.add(c);
  });
  const coin = new THREE.CylinderGeometry(0.14, 0.14, 0.04, hi ? 14 : 8);
  [[0.7, 0.8, 0.35], [-0.75, 0.78, -0.2], [0.2, 0.95, 0.45], [-0.2, 0.93, 0.5]].forEach(([x, y, z], i) => g.add(mesh(coin, m.gold, x, y, z, 0.5 + i, 0, 0.3 * i)));
  mergeStatic(g, new Set(), { castShadow: false, receiveShadow: false });
  return g;
}

// ---------- Рама в китайском стиле ----------
function panelTexture(hi) {
  const S = hi ? 512 : 256;
  return canvasTex(S, S, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h * 0.45, w * 0.1, w / 2, h / 2, w * 0.75);
    r.addColorStop(0, '#5a0d14');
    r.addColorStop(1, '#1c0306');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
    // узор «благоприятных облаков»
    g.strokeStyle = 'rgba(255,190,80,0.10)';
    g.lineWidth = w / 220;
    const cloud = (x, y, s) => {
      g.beginPath(); g.arc(x, y, s, Math.PI * 0.2, Math.PI * 2); g.stroke();
      g.beginPath(); g.arc(x + s * 0.4, y, s * 0.45, Math.PI, Math.PI * 2.6); g.stroke();
      g.beginPath(); g.arc(x - s * 1.5, y + s * 0.4, s * 0.6, Math.PI * 1.1, Math.PI * 2.3); g.stroke();
    };
    for (let y = 0; y < 6; y++) for (let x = 0; x < 5; x++) cloud((x + (y % 2) * 0.5 + 0.3) * (w / 4.6), (y + 0.5) * (h / 6), w / 30);
    // рамка
    g.strokeStyle = 'rgba(255,200,90,0.55)';
    g.lineWidth = w / 120;
    g.strokeRect(w * 0.015, h * 0.015, w * 0.97, h * 0.97);
    g.lineWidth = w / 400;
    g.strokeRect(w * 0.03, h * 0.03, w * 0.94, h * 0.94);
  });
}

function plaqueTexture(hi) {
  const S = hi ? 256 : 128;
  return canvasTex(S, S, (g, w, h) => {
    g.fillStyle = '#c8161d'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#ffcf5a'; g.lineWidth = w * 0.05; g.strokeRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);
    g.lineWidth = w * 0.012; g.strokeRect(w * 0.13, h * 0.13, w * 0.74, h * 0.74);
    // ромб повёрнут на 45°, иероглиф поворачиваем обратно, чтобы стоял ровно
    g.translate(w / 2, h / 2); g.rotate(Math.PI / 4);
    g.fillStyle = '#ffd86b'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `bold ${Math.round(h * 0.55)}px ${CJK}`;
    g.fillText('福', 0, h * 0.03);
  });
}

let panelTex = null, plaqueTex = null;
// W — ширина поля штырьков, yBottom/yTop — низ и верх рамы
export function createFrame(W, yBottom, yTop, { lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const m = mats();
  const g = new THREE.Group();
  const H = yTop - yBottom;
  const cy = (yTop + yBottom) / 2;
  const seg = hi ? 16 : 8;
  // задняя лаковая панель
  panelTex ??= panelTexture(hi);
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(W + 1.6, H), new THREE.MeshStandardMaterial({ map: panelTex, roughness: 0.55, metalness: 0.1 }));
  panel.position.set(0, cy, -0.45);
  g.add(panel);
  // колонны
  const px = W / 2 + 1.05;
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.CylinderGeometry(0.32, 0.32, H, seg), m.lacquer, s * px, cy, 0));
    for (const y of [yBottom + 0.25, yBottom + 0.55, yTop - 0.35]) g.add(mesh(new THREE.CylinderGeometry(0.37, 0.37, 0.12, seg), m.gold, s * px, y, 0));
    g.add(mesh(new THREE.BoxGeometry(1, 0.35, 1), m.wood, s * px, yBottom + 0.05, 0));
  }
  // нижний брус
  g.add(mesh(new THREE.BoxGeometry(2 * px, 0.3, 0.9), m.wood, 0, yBottom + 0.05, 0));
  g.add(mesh(new THREE.BoxGeometry(2 * px, 0.06, 0.95), m.gold, 0, yBottom + 0.22, 0));
  // верхняя балка и крыша с загнутыми краями
  const beamY = yTop + 0.2;
  g.add(mesh(new THREE.BoxGeometry(2 * px + 1, 0.45, 0.9), m.lacquer, 0, beamY, 0));
  g.add(mesh(new THREE.BoxGeometry(2 * px + 1, 0.07, 0.95), m.gold, 0, beamY - 0.2, 0));
  g.add(mesh(new THREE.BoxGeometry(2 * px + 1, 0.07, 0.95), m.gold, 0, beamY + 0.2, 0));
  const roofY = beamY + 0.45;
  g.add(mesh(new THREE.BoxGeometry(2 * px + 2.2, 0.22, 1.5), m.tile, 0, roofY, 0.1));
  g.add(mesh(new THREE.BoxGeometry(2 * px + 1.4, 0.25, 1.1), m.tile, 0, roofY + 0.22, 0.05));
  g.add(mesh(new THREE.BoxGeometry(2 * px + 0.2, 0.2, 0.6), m.tile, 0, roofY + 0.43, 0));
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.ConeGeometry(0.16, 0.7, 6), m.tile, s * (px + 1.15), roofY + 0.25, 0.3, 0, 0, -s * 0.9));
    g.add(mesh(new THREE.SphereGeometry(0.12, 8, 6), m.gold, s * (px + 1.38), roofY + 0.45, 0.3));
  }
  // табличка 福 ромбом над крышей
  plaqueTex ??= plaqueTexture(hi);
  const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshStandardMaterial({ map: plaqueTex, roughness: 0.5, emissive: 0x330000 }));
  plaque.position.set(0, roofY + 1.35, 0.35);
  plaque.rotation.z = Math.PI / 4;
  g.add(plaque);
  mergeStatic(g, new Set([panel, plaque]), { castShadow: false, receiveShadow: false });
  g.userData.topY = roofY + 2.5;
  return g;
}

// ---------- Полоса ячеек с множителями наверху ----------
export const TIER_COLORS = [
  ['#8a7563', '#4d3b2e'], // < 1
  ['#3fd193', '#167a52'], // 1–2 монета
  ['#ffc24a', '#b06d12'], // 2–5 красный конверт
  ['#ff7a2a', '#a8320c'], // 5–20 слиток
  ['#ff3b3b', '#8a0a12'], // 20–100 кошка удачи
  ['#ffe680', '#c06a00'], // 100+ золотая жаба
];

export function fmtMult(v) {
  return v >= 100 ? String(v) : v >= 10 ? String(v) : v.toFixed(1).replace(/\.0$/, '');
}

export function createSlotStrip(table, tiers, { lod = 'high' } = {}) {
  const n = table.length;
  const PX = lod === 'low' ? 72 : 112, PY = Math.round(PX * 0.72);
  const tex = canvasTex(PX * n, PY, (g) => {
    g.clearRect(0, 0, PX * n, PY);
    table.forEach((v, k) => {
      const [c1, c2] = TIER_COLORS[tiers[k]];
      const x = k * PX + PX * 0.06, w = PX * 0.88, y = PY * 0.08, h = PY * 0.84, r = PX * 0.16;
      const grad = g.createLinearGradient(0, y, 0, y + h);
      grad.addColorStop(0, c1); grad.addColorStop(1, c2);
      g.fillStyle = grad;
      g.beginPath(); g.roundRect(x, y, w, h, r); g.fill();
      g.strokeStyle = 'rgba(255,230,160,0.8)'; g.lineWidth = PX * 0.03; g.stroke();
      const t = fmtMult(v);
      g.fillStyle = tiers[k] === 5 || tiers[k] === 2 ? '#3a1800' : '#fff';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      let fs = PY * 0.5;
      g.font = `900 ${fs}px "Segoe UI", Roboto, Arial, sans-serif`;
      while (g.measureText(t).width > w * 0.86 && fs > 8) { fs -= 1; g.font = `900 ${fs}px "Segoe UI", Roboto, Arial, sans-serif`; }
      g.fillText(t, x + w / 2, y + h * 0.54);
    });
  });
  const strip = new THREE.Mesh(new THREE.PlaneGeometry(n, n * (PY / (PX * n)) * 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false }));
  strip.userData.height = PY / PX;
  return strip;
}

// ---------- Ночное небо с мириадами фонариков вдали ----------
export function createSky({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const g = new THREE.Group();
  const tex = canvasTex(hi ? 512 : 256, hi ? 512 : 256, (c, w, h) => {
    const grad = c.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#07051a');
    grad.addColorStop(0.55, '#2a0a26');
    grad.addColorStop(0.85, '#6a1a14');
    grad.addColorStop(1, '#a8401a');
    c.fillStyle = grad; c.fillRect(0, 0, w, h);
    // звёзды
    for (let i = 0; i < 140; i++) {
      c.fillStyle = `rgba(255,240,220,${Math.random() * 0.7})`;
      c.fillRect(Math.random() * w, Math.random() * h * 0.55, w / 400 + Math.random() * w / 400, w / 400 + Math.random() * w / 400);
    }
    // горы и силуэты пагод
    const ridge = (base, amp, color, seed) => {
      c.fillStyle = color; c.beginPath(); c.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 40) c.lineTo(x, h * base - amp * h * (0.5 + 0.5 * Math.sin(x / w * 9 + seed) * Math.cos(x / w * 4 + seed * 2)));
      c.lineTo(w, h); c.fill();
    };
    ridge(0.86, 0.12, '#2a0d16', 1);
    ridge(0.93, 0.07, '#160509', 3);
    const pagoda = (x, base, s) => {
      c.fillStyle = '#0d0306';
      for (let i = 0; i < 4; i++) {
        const y = base - i * s * 0.9, ww = s * (2 - i * 0.35);
        c.fillRect(x - ww * 0.3, y - s * 0.6, ww * 0.6, s * 0.6);
        c.beginPath(); c.moveTo(x - ww * 0.65, y - s * 0.55); c.quadraticCurveTo(x, y - s * 1.0, x + ww * 0.65, y - s * 0.55); c.lineTo(x, y - s * 0.85); c.fill();
      }
      c.fillRect(x - s * 0.04, base - s * 4.2, s * 0.08, s * 0.8);
    };
    pagoda(w * 0.15, h * 0.93, w * 0.025);
    pagoda(w * 0.88, h * 0.95, w * 0.018);
  });
  const sky = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, depthWrite: false, toneMapped: false }));
  sky.name = 'skyPlane';
  g.add(sky);
  // луна — отдельный диск со свечением (в текстуре неба она бы расплывалась)
  const moon = new THREE.Group();
  moon.add(new THREE.Mesh(new THREE.CircleGeometry(1, hi ? 48 : 24), new THREE.MeshBasicMaterial({ color: 0xfff1cf, toneMapped: false, depthWrite: false })));
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: getGlowTexture(), color: 0xffd9a0, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.scale.setScalar(6);
  moon.add(halo);
  g.add(moon);

  // далёкие небесные фонарики — одни Points, одна отрисовка
  const N = hi ? 140 : 70;
  const pos = new Float32Array(N * 3);
  const speed = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    pos[i * 3] = (Math.random() - 0.5) * 70;
    pos[i * 3 + 1] = Math.random() * 60 - 20;
    pos[i * 3 + 2] = -6 - Math.random() * 24;
    speed[i] = 0.25 + Math.random() * 0.6;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const spriteTex = canvasTex(64, 64, (c, w) => {
    const r = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,220,140,1)'); r.addColorStop(0.18, 'rgba(255,140,50,0.9)'); r.addColorStop(0.45, 'rgba(255,90,30,0.25)'); r.addColorStop(1, 'rgba(255,60,20,0)');
    c.fillStyle = r; c.fillRect(0, 0, w, w);
  });
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: spriteTex, size: 1.1, sizeAttenuation: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  pts.frustumCulled = false;
  pts.userData.speed = speed;
  g.add(pts);
  g.userData = { sky, pts, moon };
  return g;
}
