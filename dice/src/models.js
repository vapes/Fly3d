// 3D-модели игры «Три кости»: кость, стакан, стол, фон зала.
// Кость собирается один раз и клонируется (общая геометрия и материалы).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FACE_NORMALS, TABLE } from './physics.js';

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export const MAT = {};
function mats() {
  if (MAT.ivory) return MAT;
  Object.assign(MAT, {
    ivory: new THREE.MeshPhysicalMaterial({ color: 0xfbf6ea, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.15 }),
    pipBlack: new THREE.MeshStandardMaterial({ color: 0x15110e, roughness: 0.35 }),
    pipRed: new THREE.MeshStandardMaterial({ color: 0xc81d25, roughness: 0.3 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xffc35a, metalness: 1, roughness: 0.25 }),
    wood: new THREE.MeshStandardMaterial({ color: 0x4a1d10, roughness: 0.35, metalness: 0.05 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x5a0d12, roughness: 0.55 }),
    lacquer: new THREE.MeshStandardMaterial({ color: 0x9e1219, roughness: 0.25, metalness: 0.1 }),
    cupInside: new THREE.MeshStandardMaterial({ color: 0x1a0a08, roughness: 0.8, side: THREE.BackSide }),
  });
  return MAT;
}

// ---------- Кость ----------
// Расположение точек на грани (в долях от центра)
const PIPS = {
  1: [[0, 0]],
  2: [[-1, -1], [1, 1]],
  3: [[-1, -1], [0, 0], [1, 1]],
  4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]],
  6: [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]],
};

const dieTpl = {};
export function createDie({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  if (!dieTpl[lod]) {
    const m = mats();
    const g = new THREE.Group();
    const body = new THREE.Mesh(new RoundedBoxGeometry(1, 1, 1, hi ? 5 : 2, 0.13), m.ivory);
    body.castShadow = true;
    g.add(body);
    // точки: сплюснутые полусферы, утопленные в грань — одна склейка на цвет
    const black = [], red = [];
    const seg = hi ? 14 : 8;
    for (let v = 1; v <= 6; v++) {
      const n = FACE_NORMALS[v];
      const t1 = Math.abs(n.y) > 0.5 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
      const t2 = new THREE.Vector3().crossVectors(n, t1);
      const r = v === 1 ? 0.15 : 0.085;
      for (const [a, b] of PIPS[v]) {
        const geo = new THREE.SphereGeometry(r, seg, seg / 2).scale(1, 1, 0.32);
        // ось Z сферы — вдоль нормали грани
        const basis = new THREE.Matrix4().makeBasis(t1, t2, n);
        const pos = n.clone().multiplyScalar(0.5 - r * 0.18).addScaledVector(t1, a * 0.26).addScaledVector(t2, b * 0.26);
        geo.applyMatrix4(basis).translate(pos.x, pos.y, pos.z);
        (v === 1 || v === 4 ? red : black).push(geo.toNonIndexed());
      }
    }
    const pb = new THREE.Mesh(mergeGeometries(black), m.pipBlack);
    const pr = new THREE.Mesh(mergeGeometries(red), m.pipRed);
    g.add(pb, pr);
    dieTpl[lod] = g;
  }
  // внешняя группа — положение физического тела, внутренняя (face) — подмена граней
  const outer = new THREE.Group();
  const face = dieTpl[lod].clone();
  outer.add(face);
  outer.userData.face = face;
  return outer;
}

// ---------- Стакан для костей ----------
export function createCup({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const m = mats();
  const seg = hi ? 40 : 20;
  const g = new THREE.Group();
  // профиль: дно сверху (стакан перевёрнут), открытый край снизу
  const outer = [[1.25, 0], [1.3, 0.12], [1.2, 0.4], [1.05, 1.6], [1.0, 2.2], [0.9, 2.45], [0.5, 2.6], [0, 2.62]].map(([x, y]) => new THREE.Vector2(x, y));
  const shell = new THREE.Mesh(new THREE.LatheGeometry(outer, seg), m.lacquer);
  shell.castShadow = true;
  g.add(shell);
  const inner = new THREE.Mesh(new THREE.LatheGeometry([[1.15, 0.02], [1.0, 1.6], [0.95, 2.3], [0, 2.45]].map(([x, y]) => new THREE.Vector2(x, y)), seg), m.cupInside);
  g.add(inner);
  // золотые кольца
  for (const [y, r] of [[0.08, 1.29], [0.5, 1.19], [2.15, 1.01]]) g.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.05, 8, seg).rotateX(Math.PI / 2).translate(0, y, 0), m.gold));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 10).translate(0, 2.72, 0), m.gold));
  return g;
}

// ---------- Стол ----------
function feltTexture(hi) {
  const W = hi ? 1024 : 512, H = Math.round(W * (TABLE.hd / TABLE.hw));
  return canvasTex(W, H, (g, w, h) => {
    const r = g.createRadialGradient(w / 2, h / 2, h * 0.1, w / 2, h / 2, w * 0.65);
    r.addColorStop(0, '#0f6b55');
    r.addColorStop(1, '#063a2f');
    g.fillStyle = r; g.fillRect(0, 0, w, h);
    // ворс сукна
    const img = g.getImageData(0, 0, w, h);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (Math.random() - 0.5) * 14;
      img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
    }
    g.putImageData(img, 0, 0);
    // золотые линии
    g.strokeStyle = 'rgba(255,205,110,0.75)';
    g.lineWidth = w / 300;
    g.strokeRect(w * 0.03, h * 0.045, w * 0.94, h * 0.91);
    g.lineWidth = w / 900;
    g.strokeRect(w * 0.045, h * 0.07, w * 0.91, h * 0.86);
    // эмблема в центре
    g.save();
    g.translate(w / 2, h / 2);
    g.strokeStyle = 'rgba(255,205,110,0.35)';
    g.lineWidth = w / 500;
    g.beginPath(); g.arc(0, 0, h * 0.2, 0, Math.PI * 2); g.stroke();
    g.beginPath(); g.arc(0, 0, h * 0.17, 0, Math.PI * 2); g.stroke();
    g.fillStyle = 'rgba(255,215,130,0.38)';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${Math.round(h * 0.075)}px "Segoe UI", Roboto, Arial, sans-serif`;
    g.fillText('ТРИ КОСТИ', 0, -h * 0.02);
    g.font = `600 ${Math.round(h * 0.03)}px "Segoe UI", Roboto, Arial, sans-serif`;
    g.fillText('МАЛОЕ  ·  БОЛЬШОЕ  ·  ТРИПЛЕТ', 0, h * 0.06);
    g.restore();
  });
}

export function createTable({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const m = mats();
  const g = new THREE.Group();
  const { hw, hd } = TABLE;
  const felt = new THREE.Mesh(new THREE.PlaneGeometry(hw * 2, hd * 2), new THREE.MeshStandardMaterial({ map: feltTexture(hi), roughness: 0.95 }));
  felt.rotation.x = -Math.PI / 2;
  felt.receiveShadow = true;
  g.add(felt);
  // борта: внутренняя стенка (кожа) и деревянный бортик с золотой кромкой
  const RH = 1.1, RW = 0.7; // высота и ширина борта
  const rail = (len, x, z, ry) => {
    const grp = new THREE.Group();
    const wall = new THREE.Mesh(new RoundedBoxGeometry(len + RW * 2, RH, RW, hi ? 3 : 1, 0.18), m.wood);
    wall.position.y = RH / 2 - 0.05;
    wall.castShadow = true; wall.receiveShadow = true;
    grp.add(wall);
    const pad = new THREE.Mesh(new THREE.BoxGeometry(len, RH * 0.8, 0.12), m.leather);
    pad.position.set(0, RH * 0.4, -RW / 2 + 0.02);
    pad.receiveShadow = true;
    grp.add(pad);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(len + RW * 2, 0.06, 0.1), m.gold);
    trim.position.set(0, RH - 0.06, -RW / 2 + 0.06);
    grp.add(trim);
    grp.position.set(x, 0, z);
    grp.rotation.y = ry;
    g.add(grp);
  };
  // поворот выбран так, чтобы кожаная стенка (локальная −Z) смотрела к центру стола
  rail(hw * 2, 0, hd + RW / 2, 0);
  rail(hw * 2, 0, -hd - RW / 2, Math.PI);
  rail(hd * 2, hw + RW / 2, 0, Math.PI / 2);
  rail(hd * 2, -hw - RW / 2, 0, -Math.PI / 2);
  // золотые набалдашники по углам
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const k = new THREE.Mesh(new THREE.SphereGeometry(0.28, 16, 10), m.gold);
    k.position.set(sx * (hw + RW / 2), RH + 0.1, sz * (hd + RW / 2));
    g.add(k);
  }
  // массивное основание стола
  const base = new THREE.Mesh(new RoundedBoxGeometry(hw * 2 + RW * 2 + 0.6, 1.2, hd * 2 + RW * 2 + 0.6, 2, 0.3), m.wood);
  base.position.y = -0.62;
  base.receiveShadow = true;
  g.add(base);
  return g;
}

// ---------- Зал: тёмный фон с тёплыми огнями вдали ----------
export function createRoom({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshStandardMaterial({ color: 0x1a0d0a, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.25;
  floor.receiveShadow = true;
  g.add(floor);
  // размытые огни зала (боке) — одни Points
  const N = hi ? 90 : 50;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const palette = [new THREE.Color(0xffb04a), new THREE.Color(0xff6a3a), new THREE.Color(0xffe0a0), new THREE.Color(0xc04aff)];
  for (let i = 0; i < N; i++) {
    const a = Math.PI * (0.05 + Math.random() * 0.9) + Math.PI; // позади стола
    const r = 25 + Math.random() * 20;
    pos.set([Math.cos(a) * r * 1.4, 1 + Math.random() * 14, Math.sin(a) * r], i * 3);
    palette[Math.floor(Math.random() * palette.length)].toArray(col, i * 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const tex = canvasTex(64, 64, (c, w) => {
    const r = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,0.9)'); r.addColorStop(0.5, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = r; c.fillRect(0, 0, w, w);
  });
  const pts = new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, size: 3.2, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending }));
  g.add(pts);
  return g;
}
