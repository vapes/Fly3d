// 3D-модели рулетки «Двойное дно»: верхнее колесо (чаша + ротор с лунками и люками),
// нижнее колесо множителей, постамент, шарик, фон зала.
import * as THREE from 'three';
import { WHEEL, colorOf, LOWER } from './game.js';

import { DIM, surfaceY } from './dims.js';
export { DIM, surfaceY };
export const PW = (Math.PI * 2) / 37;        // угол одной лунки
export const SW = (Math.PI * 2) / LOWER.length; // угол сектора нижнего колеса
// Точка в локальных координатах колеса по углу (против часовой, если смотреть сверху)
export const polar = (r, a, y, out = new THREE.Vector3()) => out.set(r * Math.cos(a), y, -r * Math.sin(a));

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
  if (MAT.wood) return MAT;
  Object.assign(MAT, {
    wood: new THREE.MeshStandardMaterial({ color: 0x4a1d10, roughness: 0.32, metalness: 0.05 }),
    woodDark: new THREE.MeshStandardMaterial({ color: 0x2a0f08, roughness: 0.4 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xffc35a, metalness: 1, roughness: 0.22 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe8e2d6, metalness: 1, roughness: 0.15 }),
    leather: new THREE.MeshStandardMaterial({ color: 0x5a0d12, roughness: 0.55 }),
    ball: new THREE.MeshPhysicalMaterial({ color: 0xfffaf0, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
    red: new THREE.MeshStandardMaterial({ color: 0xb3121b, roughness: 0.35 }),
    black: new THREE.MeshStandardMaterial({ color: 0x141010, roughness: 0.35 }),
    green: new THREE.MeshStandardMaterial({ color: 0x0f7a4a, roughness: 0.35 }),
    neon: new THREE.MeshBasicMaterial({ color: 0xff3a2a, toneMapped: false }),
  });
  return MAT;
}

// Кольцо-полоса вокруг оси Y с текстурой по углу: u = 1 − angle/2π (так надписи читаются слева направо)
function bandGeometry(rIn, rOut, yIn, yOut, seg, uOffset = 0) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2;
    const c = Math.cos(a), s = -Math.sin(a);
    pos.push(rIn * c, yIn, rIn * s, rOut * c, yOut, rOut * s);
    const u = 1 - i / seg + uOffset;
    uv.push(u, 0, u, 1);
    if (i < seg) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Сектор кольца (для дна лунки): угол a0..a1, толщина t
function sectorGeometry(rIn, rOut, a0, a1, t, seg = 4) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= seg; i++) { const a = a0 + ((a1 - a0) * i) / seg; i ? shape.lineTo(rOut * Math.cos(a), rOut * Math.sin(a)) : shape.moveTo(rOut * Math.cos(a), rOut * Math.sin(a)); }
  for (let i = seg; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / seg; shape.lineTo(rIn * Math.cos(a), rIn * Math.sin(a)); }
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); // плоскость XY → XZ; угол a по-прежнему против часовой сверху
  return g;
}

const lathe = (pts, seg, mat) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg), mat);

// ---------- Верхнее колесо ----------
// Возвращает { group, stator, rotor, doors[37] } — rotor вращается, doors[i] — дно лунки WHEEL[i]
export function createWheel({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const m = mats();
  const seg = hi ? 112 : 64;
  const group = new THREE.Group();
  group.position.y = DIM.y0;

  // --- статор: чаша с бортом, дорожкой и наклонным скатом. Под лунками чаша открыта.
  const stator = new THREE.Group();
  const shell = lathe([[4.0, 0.12], [4.55, 0.33], [4.8, 0.35], [4.82, 0.6], [5.05, 0.66], [5.4, 0.6], [5.5, 0.35], [5.35, -0.3], [4.9, -0.45], [4.1, -0.3], [3.98, -0.05], [4.0, 0.12]].reverse(), seg, m.wood);
  shell.castShadow = true; shell.receiveShadow = true;
  stator.add(shell);
  // кожаный скат и золотой борт
  stator.add(lathe([[4.55, 0.335], [4.02, 0.125]], seg, m.leather));
  stator.add(new THREE.Mesh(new THREE.TorusGeometry(5.1, 0.07, 8, seg).rotateX(Math.PI / 2).translate(0, 0.66, 0), m.gold));
  // ромбы-отбойники на скате
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0).scale(1.6, 0.45, 0.7), m.gold);
    polar(4.3, a, 0.27, d.position);
    d.rotation.y = a; d.rotation.z = -0.38;
    d.castShadow = true;
    stator.add(d);
  }
  // неоновое кольцо снизу — подсвечивает нижнее колесо
  stator.add(new THREE.Mesh(new THREE.TorusGeometry(4.7, 0.05, 6, seg).rotateX(Math.PI / 2).translate(0, -0.44, 0), m.neon));
  group.add(stator);

  // --- ротор
  const rotor = new THREE.Group();
  // кольцо с номерами
  const numTex = canvasTex(37 * 64, 64, (g, w, h) => {
    for (let i = 0; i < 37; i++) {
      const n = WHEEL[i], x = (36 - i) * 64;
      g.fillStyle = { red: '#b3121b', black: '#161212', green: '#0f7a4a' }[colorOf(n)];
      g.fillRect(x, 0, 64, h);
      g.fillStyle = '#ffd27a'; g.fillRect(x, 0, 2, h);
      g.fillStyle = '#fff6e0';
      g.font = '800 34px "Segoe UI", Roboto, Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(n), x + 32, h / 2 + 2);
    }
  });
  numTex.wrapS = THREE.RepeatWrapping;
  const numRing = new THREE.Mesh(bandGeometry(DIM.ringMid, DIM.ringOut, 0.11, 0.12, 37 * (hi ? 4 : 2), 0.5 / 37), new THREE.MeshStandardMaterial({ map: numTex, roughness: 0.3, side: THREE.DoubleSide }));
  numRing.receiveShadow = true;
  rotor.add(numRing);
  // внешняя стенка лунок, бортик номерного кольца снизу
  rotor.add(lathe([[DIM.ringOut, 0.11], [DIM.ringOut - 0.02, 0.0], [DIM.ringMid, 0.0], [DIM.ringMid, 0.11]], seg, m.woodDark));
  // конус в центре и шпиндель
  const cone = lathe([[0.01, 1.0], [0.55, 0.92], [0.75, 0.7], [2.2, 0.42], [DIM.ringIn, 0.3], [DIM.ringIn, -0.08], [2.5, -0.3], [0.5, -0.55], [0.01, -0.6]], seg, m.wood);
  cone.castShadow = true; cone.receiveShadow = true;
  rotor.add(cone);
  rotor.add(lathe([[DIM.ringIn + 0.01, 0.3], [DIM.ringIn + 0.01, -0.08]], seg, m.gold));
  const spindle = new THREE.Group();
  spindle.add(lathe([[0.01, 1.85], [0.13, 1.8], [0.12, 1.5], [0.2, 1.3], [0.14, 1.1], [0.32, 1.0], [0.01, 0.98]], hi ? 32 : 16, m.gold));
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.3, 10).rotateZ(Math.PI / 2).translate(0.65, 1.3, 0), m.gold);
    arm.rotation.y = (i * Math.PI) / 2;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8).translate(1.3, 1.3, 0), m.gold);
    knob.rotation.y = arm.rotation.y;
    spindle.add(arm, knob);
  }
  spindle.traverse((o) => (o.castShadow = true));
  rotor.add(spindle);
  // перегородки лунок
  const fretGeo = new THREE.BoxGeometry(DIM.ringMid - DIM.ringIn, DIM.fretTop + 0.07, 0.035);
  for (let i = 0; i < 37; i++) {
    const a = (i + 0.5) * PW;
    const f = new THREE.Mesh(fretGeo, m.chrome);
    polar((DIM.ringIn + DIM.ringMid) / 2, a, (DIM.fretTop - 0.07) / 2, f.position);
    f.rotation.y = a;
    f.castShadow = true;
    rotor.add(f);
  }
  // донышки лунок — отдельные «люки» на петле у внешнего края
  const doors = [];
  // сектор строится в координатах колеса и сдвигается так, чтобы петля (внешний край) была в нуле
  const dGeo = sectorGeometry(DIM.ringIn + 0.01, DIM.ringMid - 0.01, -PW / 2 + 0.004, PW / 2 - 0.004, 0.1);
  dGeo.translate(-DIM.ringMid, -0.1, 0);
  for (let i = 0; i < 37; i++) {
    const a = i * PW;
    const hinge = new THREE.Group();          // петля на радиусе ringMid
    polar(DIM.ringMid, a, -0.05, hinge.position);
    hinge.rotation.y = a;
    // в координатах петли радиальное направление — +X; люк открывается поворотом door.rotation.z
    const mat = m[colorOf(WHEEL[i])].clone();
    const door = new THREE.Mesh(dGeo, mat);
    door.receiveShadow = true;
    hinge.add(door);
    hinge.userData = { mat, door, base: mat.color.clone(), open: 0 };
    rotor.add(hinge);
    doors.push(hinge);
  }
  group.add(rotor);
  return { group, stator, rotor, doors };
}

// ---------- Нижнее колесо множителей ----------
export function createLowerWheel({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const m = mats();
  const seg = hi ? 96 : 48;
  const N = LOWER.length;
  const group = new THREE.Group();
  // неподвижная чаша вокруг
  const bowl = lathe([[4.9, -0.3], [4.95, 0.3], [4.75, 0.36], [DIM.lowerOut + 0.05, 0.32], [DIM.lowerOut + 0.05, 0.1], [4.9, -0.3]].reverse(), seg, m.woodDark);
  bowl.receiveShadow = true;
  group.add(bowl);
  group.add(new THREE.Mesh(new THREE.TorusGeometry(4.85, 0.05, 6, seg).rotateX(Math.PI / 2).translate(0, 0.35, 0), m.gold));
  const rotor = new THREE.Group();
  const SEG_PX = 256;
  const tex = canvasTex(N * SEG_PX, 160, (g, w, h) => {
    for (let i = 0; i < N; i++) {
      const v = LOWER[i], x = (N - 1 - i) * SEG_PX;
      const top = v >= 150 ? ['#ffe08a', '#c8861c'] : v >= 75 ? ['#ff6a4a', '#8a1010'] : v >= 50 ? ['#5a2a8a', '#2a0f4a'] : ['#1a5a8a', '#0a2a4a'];
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, top[0]); gr.addColorStop(1, top[1]);
      g.fillStyle = gr; g.fillRect(x, 0, SEG_PX, h);
      g.fillStyle = '#ffd27a'; g.fillRect(x, 0, 4, h);
      g.fillStyle = v >= 150 ? '#3a1600' : '#fff6e0';
      g.font = `900 ${v >= 100 ? 76 : 84}px "Segoe UI", Roboto, Arial, sans-serif`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      // надпись повёрнута «верхом» к центру — так её читает зритель, глядящий из-под верхнего колеса
      g.save(); g.translate(x + SEG_PX / 2, h * 0.5); g.rotate(Math.PI);
      g.fillText('x' + v, 0, 4);
      g.restore();
    }
  });
  tex.wrapS = THREE.RepeatWrapping;
  const floor = new THREE.Mesh(bandGeometry(DIM.lowerIn, DIM.lowerOut, 0, 0, N * (hi ? 8 : 4), 0.5 / N), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25, side: THREE.DoubleSide }));
  floor.receiveShadow = true;
  rotor.add(floor);
  rotor.add(lathe([[DIM.lowerOut, 0.0], [DIM.lowerOut, 0.3]], seg, m.gold));
  const hub = lathe([[0.6, 0.75], [1.1, 0.6], [DIM.lowerIn, 0.25], [DIM.lowerIn, 0.0], [DIM.lowerIn - 0.1, -0.2], [0.6, -0.2]].reverse(), seg, m.wood);
  hub.receiveShadow = true; hub.castShadow = true;
  rotor.add(hub);
  rotor.add(lathe([[DIM.lowerIn + 0.005, 0.25], [DIM.lowerIn + 0.005, 0.0]], seg, m.gold));
  const div = new THREE.BoxGeometry(DIM.lowerOut - DIM.lowerIn, 0.2, 0.05);
  for (let i = 0; i < N; i++) {
    const d = new THREE.Mesh(div, m.chrome);
    polar((DIM.lowerIn + DIM.lowerOut) / 2, (i + 0.5) * SW, 0.1, d.position);
    d.rotation.y = (i + 0.5) * SW;
    d.castShadow = true;
    rotor.add(d);
  }
  group.add(rotor);
  group.position.y = DIM.lowerY;
  return { group, rotor };
}

// ---------- Стол-постамент: круглый стол с сукном, центральная колонна, золотые стойки ----------
export function createStand({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const m = mats();
  const seg = hi ? 96 : 48;
  const g = new THREE.Group();
  const felt = new THREE.Mesh(new THREE.RingGeometry(4.9, 6.6, seg).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0c5a47, roughness: 0.95 }));
  felt.receiveShadow = true;
  g.add(felt);
  const base = lathe([[0.01, -1.3], [7.0, -1.3], [7.1, -0.3], [7.0, 0.08], [6.6, 0.12], [6.6, 0.0]], seg, m.wood);
  base.receiveShadow = true; base.castShadow = true;
  g.add(base);
  g.add(new THREE.Mesh(new THREE.TorusGeometry(6.85, 0.06, 6, seg).rotateX(Math.PI / 2).translate(0, 0.1, 0), m.gold));
  g.add(new THREE.Mesh(new THREE.CircleGeometry(4.9, seg).rotateX(-Math.PI / 2).translate(0, 0.01, 0), m.woodDark));
  // центральная колонна (через ступицу нижнего колеса) и стойки под чашей
  g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.4, DIM.y0 - 0.5, hi ? 24 : 12).translate(0, (DIM.y0 - 0.5) / 2, 0), m.gold));
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const col = lathe([[0.01, 0], [0.26, 0], [0.26, 0.12], [0.14, 0.25], [0.11, DIM.y0 - 0.6], [0.2, DIM.y0 - 0.45], [0.2, DIM.y0 - 0.38], [0.01, DIM.y0 - 0.38]], hi ? 20 : 10, m.gold);
    polar(5.15, a, 0.6, col.position);
    col.castShadow = true;
    g.add(col);
  }
  return g;
}

export function createBall({ lod = 'high' } = {}) {
  const b = new THREE.Mesh(new THREE.SphereGeometry(DIM.ball, lod === 'low' ? 16 : 28, lod === 'low' ? 12 : 20), mats().ball);
  b.castShadow = true;
  return b;
}

// ---------- Зал: тёмный фон с тёплыми огнями вдали ----------
export function createRoom({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(70, 48), new THREE.MeshStandardMaterial({ color: 0x1a0d0a, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.3;
  floor.receiveShadow = true;
  g.add(floor);
  const N = hi ? 110 : 60;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const palette = [new THREE.Color(0xffb04a), new THREE.Color(0xff6a3a), new THREE.Color(0xffe0a0), new THREE.Color(0xc04aff)];
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 26 + Math.random() * 22;
    pos.set([Math.cos(a) * r, 1 + Math.random() * 16, Math.sin(a) * r], i * 3);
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
  g.add(new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, size: 3.4, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })));
  return g;
}
