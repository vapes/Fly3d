// 3D-модели классической рулетки: колесо (чаша, ротор с лунками, турель), стол с сукном и раскладкой,
// фишки, маркер выигрышного числа, фон зала. Текстуры дерева, сукна и фишек рисуются на canvas.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { WHEEL, colorOf } from './game.js';
import { DIM, surfaceY, LAYOUT, cellRect } from './dims.js';

export { DIM, surfaceY };
export const PW = (Math.PI * 2) / 37;
// Точка по углу (против часовой, если смотреть сверху)
export const polar = (r, a, y, out = new THREE.Vector3()) => out.set(r * Math.cos(a), y, -r * Math.sin(a));

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
const FONT = '"Segoe UI", Roboto, Arial, sans-serif';

// Древесина: волокна идут вдоль u (по кругу у токарных деталей)
function woodTex(hi, base, dark) {
  const t = canvasTex(hi ? 1024 : 512, hi ? 256 : 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < (hi ? 260 : 140); i++) {
      const y0 = Math.random() * h, amp = 1 + Math.random() * 5, f = 0.002 + Math.random() * 0.01, ph = Math.random() * 6;
      g.strokeStyle = Math.random() < 0.6 ? dark : 'rgba(255,190,140,0.10)';
      g.globalAlpha = 0.08 + Math.random() * 0.22;
      g.lineWidth = 0.6 + Math.random() * 2.2;
      g.beginPath();
      for (let x = 0; x <= w; x += 8) { const y = y0 + Math.sin(x * f * Math.PI * 2 + ph) * amp + Math.sin(x * 0.031 + ph) * 0.8; x ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
    }
    g.globalAlpha = 1;
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export const MAT = {};
function mats(hi = true) {
  if (MAT.wood) return MAT;
  const wood = woodTex(hi, '#5c2412', 'rgba(30,8,2,0.9)');
  const woodDark = woodTex(hi, '#3a160a', 'rgba(12,3,0,0.9)');
  Object.assign(MAT, {
    wood: new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.38, clearcoat: 1, clearcoatRoughness: 0.08 }),
    woodDark: new THREE.MeshPhysicalMaterial({ map: woodDark, roughness: 0.42, clearcoat: 0.8, clearcoatRoughness: 0.12 }),
    woodMatte: new THREE.MeshStandardMaterial({ map: woodDark, roughness: 0.7 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xffc35a, metalness: 1, roughness: 0.2 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xd8a24a, metalness: 1, roughness: 0.32 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xf2eee8, metalness: 1, roughness: 0.1 }),
    leather: new THREE.MeshPhysicalMaterial({ color: 0x3a0d0c, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.4 }),
    ball: new THREE.MeshPhysicalMaterial({ color: 0xfffaf0, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.03 }),
    red: new THREE.MeshPhysicalMaterial({ color: 0xa80f18, roughness: 0.3, clearcoat: 0.6 }),
    black: new THREE.MeshPhysicalMaterial({ color: 0x141011, roughness: 0.3, clearcoat: 0.6 }),
    green: new THREE.MeshPhysicalMaterial({ color: 0x0d7a46, roughness: 0.3, clearcoat: 0.6 }),
    pocketWall: new THREE.MeshStandardMaterial({ color: 0x1a0c08, roughness: 0.5 }),
  });
  return MAT;
}

// Кольцо-полоса вокруг оси Y с текстурой по углу: u = 1 − angle/2π (надписи читаются слева направо)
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

// Сектор кольца толщиной t (дно лунки); угол a0..a1 против часовой сверху
function sectorGeometry(rIn, rOut, a0, a1, t, seg = 4) {
  const shape = new THREE.Shape();
  for (let i = 0; i <= seg; i++) { const a = a0 + ((a1 - a0) * i) / seg; i ? shape.lineTo(rOut * Math.cos(a), rOut * Math.sin(a)) : shape.moveTo(rOut * Math.cos(a), rOut * Math.sin(a)); }
  for (let i = seg; i >= 0; i--) { const a = a0 + ((a1 - a0) * i) / seg; shape.lineTo(rIn * Math.cos(a), rIn * Math.sin(a)); }
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  return g;
}

// Токарная деталь; uv по профилю растягиваем, чтобы волокна дерева шли кольцами
function lathe(pts, seg, mat, vRepeat = 1) {
  const g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  if (vRepeat !== 1) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) * vRepeat); }
  return new THREE.Mesh(g, mat);
}
const torus = (r, tube, y, mat, seg) => new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, seg).rotateX(Math.PI / 2).translate(0, y, 0), mat);

// ---------- Колесо ----------
// { group, stator, rotor } — rotor вращается
export function createWheel({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const m = mats(hi);
  const seg = hi ? 148 : 74;
  const group = new THREE.Group();
  group.position.y = DIM.y0;

  // --- статор: полированная чаша с дорожкой шарика, наклонный скат с отбойниками
  const stator = new THREE.Group();
  const bowl = lathe([[3.98, -0.1], [4.0, 0.12], [4.55, 0.33], [4.8, 0.35], [4.81, 0.58], [4.86, 0.64], [5.15, 0.66], [5.4, 0.62], [5.55, 0.55], [5.6, 0.3], [5.5, -0.3], [4.2, -0.3]], seg, m.wood, 3);
  bowl.castShadow = true; bowl.receiveShadow = true;
  stator.add(bowl);
  stator.add(torus(4.84, 0.035, 0.62, m.chrome, seg));       // кромка дорожки
  stator.add(torus(5.42, 0.05, 0.62, m.gold, seg));          // внешняя золотая бусина
  stator.add(torus(4.01, 0.025, 0.12, m.brass, seg));        // край ската
  // ромбы-отбойники: через один вертикальные и горизонтальные
  const dGeo = new THREE.OctahedronGeometry(0.17, 0);
  const slope = Math.atan2(0.21, 0.55);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const d = new THREE.Mesh(dGeo, m.chrome);
    d.rotation.order = 'YZX';
    d.rotation.y = a;
    d.rotation.z = slope;     // лежит на скате
    if (i % 2) { d.scale.set(0.5, 1.05, 0.5); polar(4.3, a, surfaceY(4.3) + 0.12, d.position); }   // вертикальный столбик
    else { d.scale.set(0.7, 0.42, 1.7); polar(4.3, a, surfaceY(4.3) + 0.04, d.position); }       // плоский ромб вдоль борта
    d.castShadow = true;
    stator.add(d);
  }
  group.add(stator);

  // --- ротор
  const rotor = new THREE.Group();
  // кольцо с номерами: цифры «верхом» к центру — так их читает игрок с внешней стороны колеса
  const numTex = canvasTex(37 * (hi ? 96 : 64), hi ? 96 : 64, (g, w, h) => {
    const sw = w / 37;
    for (let i = 0; i < 37; i++) {
      const n = WHEEL[i], x = (36 - i) * sw;
      const c = { red: ['#c4141d', '#8e0c12'], black: ['#221c1c', '#0c0909'], green: ['#139a5a', '#0a6a3c'] }[colorOf(n)];
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, c[0]); gr.addColorStop(1, c[1]);
      g.fillStyle = gr; g.fillRect(x, 0, sw, h);
      g.fillStyle = '#e9c172'; g.fillRect(x, 0, Math.max(1.5, sw * 0.03), h);
      g.save(); g.translate(x + sw / 2, h / 2); g.rotate(Math.PI);
      g.fillStyle = '#fff4dc';
      g.font = `700 ${Math.round(h * 0.52)}px ${FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(n), 0, h * 0.04);
      g.restore();
    }
    g.fillStyle = '#e9c172'; g.fillRect(0, 0, w, h * 0.06); g.fillRect(0, h * 0.94, w, h * 0.06);
  });
  numTex.wrapS = THREE.RepeatWrapping;
  const numRing = new THREE.Mesh(bandGeometry(DIM.ringMid, DIM.ringOut - 0.02, 0.105, 0.125, 37 * (hi ? 4 : 2), 0.5 / 37), new THREE.MeshPhysicalMaterial({ map: numTex, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05, side: THREE.DoubleSide }));
  numRing.receiveShadow = true;
  rotor.add(numRing);
  rotor.add(torus(DIM.ringOut - 0.02, 0.022, 0.125, m.gold, seg));
  // стенки лунок
  rotor.add(lathe([[DIM.ringOut, 0.1], [DIM.ringOut - 0.03, -0.12], [DIM.ringMid, -0.12], [DIM.ringMid, 0.105]], seg, m.pocketWall));
  rotor.add(lathe([[DIM.ringIn, -0.12], [DIM.ringIn, 0.3]], seg, m.brass));
  // донышки лунок цвета числа
  const byColor = { red: [], black: [], green: [] };
  for (let i = 0; i < 37; i++) {
    const g = sectorGeometry(DIM.ringIn, DIM.ringMid, i * PW - PW / 2, i * PW + PW / 2, 0.06, 3);
    g.translate(0, -0.11, 0);
    byColor[colorOf(WHEEL[i])].push(new THREE.Mesh(g));
  }
  for (const [c, list] of Object.entries(byColor)) for (const mesh of list) { mesh.material = m[c]; mesh.receiveShadow = true; rotor.add(mesh); }
  // перегородки: хромированные, со скруглённым верхом, чуть выше у внутреннего края
  const fretGeo = new RoundedBoxGeometry(DIM.ringMid - DIM.ringIn + 0.02, DIM.fretTop + 0.12, 0.05, 2, 0.02);
  for (let i = 0; i < 37; i++) {
    const a = (i + 0.5) * PW;
    const f = new THREE.Mesh(fretGeo, m.chrome);
    polar((DIM.ringIn + DIM.ringMid) / 2, a, (DIM.fretTop - 0.12) / 2 + 0.005, f.position);
    f.rotation.y = a;
    f.castShadow = true;
    rotor.add(f);
  }
  // конус: полированное дерево с латунными спицами-инкрустацией
  const cone = lathe([[0.01, 1.02], [0.5, 0.98], [0.62, 0.9], [0.78, 0.72], [1.5, 0.56], [2.25, 0.42], [DIM.ringIn - 0.02, 0.32], [DIM.ringIn - 0.02, -0.12], [0.01, -0.12]], seg, m.wood, 2);
  cone.castShadow = true; cone.receiveShadow = true;
  rotor.add(cone);
  rotor.add(torus(0.8, 0.03, 0.71, m.brass, seg));
  rotor.add(torus(DIM.ringIn - 0.05, 0.035, 0.31, m.gold, seg));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + PW / 2;
    const len = 2.0, slope = Math.atan2(0.72 - 0.33, DIM.ringIn - 0.85);
    const sp = new THREE.Mesh(new THREE.BoxGeometry(len, 0.02, 0.07), m.brass);
    polar(0.85 + len / 2, a, 0.535, sp.position);
    sp.rotation.order = 'YZX'; sp.rotation.y = a; sp.rotation.z = -slope;
    rotor.add(sp);
  }
  // турель: основание, шейка, крестовина с шарами, навершие
  const turret = new THREE.Group();
  turret.add(lathe([[0.01, 1.0], [0.46, 1.0], [0.48, 1.04], [0.36, 1.1], [0.2, 1.16], [0.12, 1.3], [0.1, 1.55], [0.16, 1.62], [0.18, 1.7], [0.1, 1.76], [0.08, 1.95], [0.13, 2.02], [0.09, 2.12], [0.01, 2.2]], hi ? 40 : 20, m.chrome));
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14).scale(1, 0.7, 1).translate(0, 1.66, 0), m.gold);
  turret.add(hub);
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group();
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.055, 1.15, 12).rotateZ(Math.PI / 2).translate(0.68, 1.66, 0), m.chrome);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12).translate(1.3, 1.66, 0), i % 2 ? m.gold : m.chrome);
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 12).rotateZ(Math.PI / 2).translate(1.2, 1.66, 0), m.gold);
    arm.add(rod, knob, cuff);
    arm.rotation.y = (i * Math.PI) / 2 + PW / 2;
    turret.add(arm);
  }
  turret.traverse((o) => (o.castShadow = true));
  rotor.add(turret);
  group.add(rotor);
  return { group, stator, rotor };
}

// ---------- Стол ----------
export const TABLE = { x0: -6.9, x1: 22.4, z0: -6.4, z1: 6.4, r: 1.8 };
function roundedRect(x0, z0, x1, z1, r) {
  // в плоскости XY с y = −z (после поворота на −90° по X ляжет на стол)
  const s = new THREE.Shape();
  s.moveTo(x0 + r, -z0); s.lineTo(x1 - r, -z0); s.quadraticCurveTo(x1, -z0, x1, -z0 - r);
  s.lineTo(x1, -z1 + r); s.quadraticCurveTo(x1, -z1, x1 - r, -z1);
  s.lineTo(x0 + r, -z1); s.quadraticCurveTo(x0, -z1, x0, -z1 + r);
  s.lineTo(x0, -z0 - r); s.quadraticCurveTo(x0, -z0, x0 + r, -z0);
  return s;
}

function feltTexture(hi) {
  const T = TABLE, W = hi ? 2560 : 1280, sc = W / (T.x1 - T.x0), H = Math.round((T.z1 - T.z0) * sc);
  const px = (x) => (x - T.x0) * sc, pz = (z) => (z - T.z0) * sc;
  return canvasTex(W, H, (g) => {
    const r = g.createRadialGradient(px(8), pz(0), H * 0.1, px(8), pz(0), W * 0.7);
    r.addColorStop(0, '#11714f'); r.addColorStop(1, '#063a2a');
    g.fillStyle = r; g.fillRect(0, 0, W, H);
    const img = g.getImageData(0, 0, W, H);
    for (let i = 0; i < img.data.length; i += 4) { const n = (Math.random() - 0.5) * 12; img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n; }
    g.putImageData(img, 0, 0);
    const line = 'rgba(240,220,170,0.85)';
    // поля раскладки
    const text = (s, x, z, size, color = '#f4ead2', weight = 800) => {
      g.fillStyle = color; g.font = `${weight} ${Math.round(size * sc)}px ${FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, px(x), pz(z));
    };
    const cell = (key, fill) => {
      const [x, z, w, d] = cellRect(key);
      if (fill) { g.fillStyle = fill; g.fillRect(px(x), pz(z), w * sc, d * sc); }
      g.strokeStyle = line; g.lineWidth = sc * 0.045; g.strokeRect(px(x), pz(z), w * sc, d * sc);
      return [x + w / 2, z + d / 2, w, d];
    };
    { const [cx, cz] = cell('n0', 'rgba(19,140,80,0.55)'); text('0', cx, cz, 0.62); }
    for (let n = 1; n <= 36; n++) {
      const [cx, cz] = cell('n' + n, colorOf(n) === 'red' ? 'rgba(170,16,24,0.75)' : 'rgba(18,12,12,0.7)');
      text(String(n), cx, cz, 0.5);
    }
    for (const k of ['c1', 'c2', 'c3']) { const [cx, cz] = cell(k); text('2:1', cx, cz, 0.36); }
    [['d1', '1–12'], ['d2', '13–24'], ['d3', '25–36']].forEach(([k, s]) => { const [cx, cz] = cell(k); text(s, cx, cz, 0.42); });
    [['low', '1–18'], ['even', 'ЧЁТ'], ['red'], ['black'], ['odd', 'НЕЧЁТ'], ['high', '19–36']].forEach(([k, s]) => {
      const [cx, cz] = cell(k);
      if (s) { text(s, cx, cz, 0.36); return; }
      g.save(); g.translate(px(cx), pz(cz)); g.rotate(Math.PI / 4);
      const a = 0.26 * sc; g.fillStyle = k === 'red' ? '#b3121b' : '#151010'; g.fillRect(-a, -a, 2 * a, 2 * a);
      g.strokeStyle = line; g.lineWidth = sc * 0.03; g.strokeRect(-a, -a, 2 * a, 2 * a); g.restore();
    });
    // внешняя рамка раскладки и надписи
    const L = LAYOUT, gx1 = L.x0 + L.zw + 12 * L.cw + L.colW, gz1 = L.z0 + 3 * L.ch + 2 * L.rowH;
    g.strokeStyle = 'rgba(240,210,140,0.9)'; g.lineWidth = sc * 0.08;
    g.strokeRect(px(L.x0 - 0.12), pz(L.z0 - 0.12), (gx1 - L.x0 + 0.24) * sc, (gz1 - L.z0 + 0.24) * sc);
    text('РУЛЕТКА', (L.x0 + gx1) / 2, L.z0 - 0.75, 0.55, 'rgba(255,215,140,0.55)', 900);
    text('ЕВРОПЕЙСКАЯ · ОДНО ЗЕРО · ЧИСЛО ПЛАТИТ 35 К 1', (L.x0 + gx1) / 2, gz1 + 0.6, 0.26, 'rgba(255,215,140,0.45)', 700);
    // кольцо вокруг колеса
    g.strokeStyle = 'rgba(240,210,140,0.5)'; g.lineWidth = sc * 0.05;
    g.beginPath(); g.arc(px(0), pz(0), 6.25 * sc, 0, Math.PI * 2); g.stroke();
  });
}

export function createTable({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const m = mats(hi);
  const T = TABLE, y = DIM.tableY;
  const g = new THREE.Group();
  // сукно с отверстием под колесо
  const shape = roundedRect(T.x0, T.z0, T.x1, T.z1, T.r);
  const hole = new THREE.Path(); hole.absarc(0, 0, 5.75, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const fg = new THREE.ShapeGeometry(shape, hi ? 24 : 12).rotateX(-Math.PI / 2);
  const p = fg.attributes.position, uv = fg.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - T.x0) / (T.x1 - T.x0), 1 - (p.getZ(i) - T.z0) / (T.z1 - T.z0));
  const felt = new THREE.Mesh(fg, new THREE.MeshStandardMaterial({ map: feltTexture(hi), roughness: 0.95 }));
  felt.position.y = y;
  felt.receiveShadow = true;
  g.add(felt);
  // деревянная оправа колеса
  const seg = hi ? 128 : 64;
  const surround = lathe([[5.5, -0.2], [5.55, 0.6], [5.65, 0.7], [5.85, 0.7], [5.95, 0.64], [5.95, y - 0.02], [5.8, -0.2]], seg, m.woodDark, 2);
  surround.receiveShadow = true; surround.castShadow = true;
  g.add(surround);
  g.add(torus(5.78, 0.04, 0.71, m.gold, seg));
  // мягкий кожаный борт по периметру и деревянная царга
  const outer = roundedRect(T.x0 - 0.9, T.z0 - 0.9, T.x1 + 0.9, T.z1 + 0.9, T.r + 0.9);
  const inner = roundedRect(T.x0 + 0.05, T.z0 + 0.05, T.x1 - 0.05, T.z1 - 0.05, T.r);
  const railShape = outer.clone(); railShape.holes = [new THREE.Path(inner.getPoints(hi ? 24 : 12).reverse())];
  const rail = new THREE.Mesh(new THREE.ExtrudeGeometry(railShape, { depth: 0.2, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.3, bevelSegments: hi ? 6 : 3, curveSegments: hi ? 24 : 12 }).rotateX(-Math.PI / 2), m.leather);
  rail.position.y = y + 0.2;
  rail.castShadow = true; rail.receiveShadow = true;
  g.add(rail);
  const apronShape = roundedRect(T.x0 - 1.05, T.z0 - 1.05, T.x1 + 1.05, T.z1 + 1.05, T.r + 1.05);
  apronShape.holes = [new THREE.Path(roundedRect(T.x0 - 0.2, T.z0 - 0.2, T.x1 + 0.2, T.z1 + 0.2, T.r).getPoints(hi ? 24 : 12).reverse())]; // кольцо: внутри пусто, колесо видно
  const apron = new THREE.Mesh(new THREE.ExtrudeGeometry(apronShape, { depth: 1.2, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelSegments: 2, curveSegments: hi ? 24 : 12 }).rotateX(-Math.PI / 2), m.woodDark);
  apron.position.y = y - 1.56;   // верх царги чуть ниже кожаного борта
  apron.receiveShadow = true;
  g.add(apron);
  // латунная полоса по царге
  const trimPts = roundedRect(T.x0 - 1.12, T.z0 - 1.12, T.x1 + 1.12, T.z1 + 1.12, T.r + 1.12).getPoints(hi ? 24 : 12).map((v) => new THREE.Vector3(v.x, y - 0.5, -v.y));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trimPts, true), hi ? 400 : 200, 0.035, 6, true), m.brass));
  // массивные ножки
  for (const [x, z] of [[T.x0 + 1, T.z0 + 1], [T.x0 + 1, T.z1 - 1], [T.x1 - 1, T.z0 + 1], [T.x1 - 1, T.z1 - 1], [(T.x0 + T.x1) / 2, T.z0 + 1], [(T.x0 + T.x1) / 2, T.z1 - 1]]) {
    const leg = lathe([[0.01, -4.0], [0.5, -4.0], [0.55, -3.8], [0.32, -3.4], [0.38, -2.2], [0.28, -1.6], [0.5, -0.4], [0.01, -0.4]], hi ? 24 : 12, m.woodDark);
    leg.position.set(x, 0, z);
    g.add(leg);
  }
  return g;
}

// ---------- Фишки ----------
export const CHIP_STYLE = { 1: ['#e8e4dc', '#2a2a2a'], 5: ['#c8202a', '#ffffff'], 10: ['#1f5fc4', '#ffffff'], 50: ['#13844a', '#ffffff'], 100: ['#151515', '#f0c76a'] };
export const CHIP_R = 0.34, CHIP_H = 0.075;
export function createChipMaterials(hi = true) {
  const out = {};
  for (const [v, [base, ink]] of Object.entries(CHIP_STYLE)) {
    const S = hi ? 256 : 128;
    const top = canvasTex(S, S, (g, w) => {
      g.fillStyle = base; g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff';
      for (let i = 0; i < 8; i++) { g.save(); g.translate(w / 2, w / 2); g.rotate((i / 8) * Math.PI * 2); g.fillRect(-w * 0.05, -w * 0.5, w * 0.1, w * 0.14); g.restore(); }
      g.strokeStyle = ink; g.globalAlpha = 0.8; g.lineWidth = w * 0.025; g.setLineDash([w * 0.04, w * 0.03]);
      g.beginPath(); g.arc(w / 2, w / 2, w * 0.3, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
      g.fillStyle = ink; g.font = `900 ${Math.round(w * (v >= 100 ? 0.26 : 0.3))}px ${FONT}`;
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(v, w / 2, w / 2 + w * 0.01);
    });
    const side = canvasTex(256, 16, (g, w, h) => {
      g.fillStyle = base; g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff'; for (let i = 0; i < 8; i++) g.fillRect((i / 8) * w, 0, w / 32, h);
    });
    out[v] = [
      new THREE.MeshStandardMaterial({ map: side, roughness: 0.5 }),
      new THREE.MeshStandardMaterial({ map: top, roughness: 0.45 }),
      new THREE.MeshStandardMaterial({ color: base, roughness: 0.6 }),
    ];
  }
  return out;
}

// маркер выигрышного числа («долли»): латунное основание и хрустальный верх
export function createDolly() {
  const m = mats();
  const g = new THREE.Group();
  g.add(lathe([[0.01, 0], [0.32, 0], [0.34, 0.05], [0.22, 0.1], [0.14, 0.14], [0.01, 0.14]], 32, m.gold));
  const crystal = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.55, 8).translate(0, 0.42, 0), new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.02, metalness: 0, transmission: 0.0, transparent: true, opacity: 0.55, clearcoat: 1, envMapIntensity: 2 }));
  g.add(crystal);
  g.add(new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0).translate(0, 0.78, 0), m.gold));
  g.traverse((o) => (o.castShadow = true));
  return g;
}

export function createBall({ lod = 'high' } = {}) {
  const b = new THREE.Mesh(new THREE.SphereGeometry(DIM.ball, lod === 'low' ? 16 : 28, lod === 'low' ? 12 : 20), mats().ball);
  b.castShadow = true;
  return b;
}

// ---------- Зал: пол, тёплые огни вдали, абажуры над столом ----------
export function createRoom({ lod = 'high' } = {}) {
  const hi = lod !== 'low';
  const g = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.CircleGeometry(90, 48), new THREE.MeshStandardMaterial({ color: 0x1a0d0a, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -4;
  floor.receiveShadow = true;
  g.add(floor);
  const N = hi ? 120 : 60;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
  const palette = [new THREE.Color(0xffb04a), new THREE.Color(0xff6a3a), new THREE.Color(0xffe0a0), new THREE.Color(0xc04aff)];
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = 34 + Math.random() * 26;
    pos.set([8 + Math.cos(a) * r, -1 + Math.random() * 18, Math.sin(a) * r], i * 3);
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
  g.add(new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, size: 4, vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })));
  return g;
}
