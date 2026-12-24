import * as THREE from 'three';
import { mergeStatic } from './merge.js';

export const FONT = 'Oswald, "Arial Narrow", Arial, sans-serif';

export function canvasTex(w, h, draw, { repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ================= Машина =================
// Локальные оси: +Z — нос, +Y — вверх, +X — левый борт. Длина 5.15, ширина 2.0, высота 1.3.
// Кузов и кабина — гладкие лофты по сечениям. Арки и окна вырезаны альфой ливреи: снаружи краска, под ней — стекло и шасси.
const Z0 = -2.55, Z1 = 2.6, AX_F = 1.5, AX_R = -1.42, WR = 0.345;
const KN = [
  // z, полуширина, низ, плечо, середина
  [-2.5, 0.93, 0.32, 0.87, 0.965], [-2.3, 0.965, 0.25, 0.895, 0.985], [-1.9, 0.99, 0.19, 0.91, 1.0], [-1.42, 1.0, 0.17, 0.915, 0.995], [-0.8, 0.982, 0.16, 0.895, 0.975],
  [0, 0.975, 0.155, 0.875, 0.95], [0.6, 0.982, 0.155, 0.862, 0.94], [1.0, 0.992, 0.155, 0.85, 0.925], [1.5, 1.0, 0.155, 0.815, 0.875], [2.0, 0.982, 0.145, 0.735, 0.785], [2.3, 0.95, 0.135, 0.65, 0.695], [2.5, 0.905, 0.13, 0.56, 0.6],
];
const sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
// Catmull-Rom по неравномерным узлам
function spline(K, z, c) {
  let i = 0;
  while (i < K.length - 2 && z > K[i + 1][0]) i++;
  const p = (j) => K[Math.min(K.length - 1, Math.max(0, j))], a = p(i), b = p(i + 1), h = b[0] - a[0], u = Math.min(1, Math.max(0, (z - a[0]) / h));
  const m0 = i ? (b[c] - p(i - 1)[c]) / (b[0] - p(i - 1)[0]) : (b[c] - a[c]) / h, m1 = i < K.length - 2 ? (p(i + 2)[c] - a[c]) / (p(i + 2)[0] - a[0]) : (b[c] - a[c]) / h;
  const u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * a[c] + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * b[c] + (u3 - u2) * h * m1;
}

// развёртка ливреи (доли холста сверху вниз): левый борт 0–¼, правый ¼–½, верх ½–⅞, перед и зад ⅞–1
const SIDE_H = 1.5;
function liveryUV(p, n) {
  const u = (p.z - Z0) / (Z1 - Z0);
  if (n.z > 0.66 && p.z > 2.1) return [(0.5 + p.x / 2.2) * 0.5, 1 - (0.875 + (1 - p.y / 1.1) * 0.125)];
  if (n.z < -0.66 && p.z < -2.1) return [0.5 + (0.5 - p.x / 2.2) * 0.5, 1 - (0.875 + (1 - p.y / 1.1) * 0.125)];
  if (Math.abs(n.x) > 0.6) { const y = Math.max(0.002, p.y / SIDE_H); return n.x > 0 ? [1 - u, 0.75 + y * 0.25] : [u, 0.5 + y * 0.25]; }
  return [u, 0.3125 + (p.x / 2.2) * 0.375];
}

function polyGeo(faces, uvOf) {
  const pos = [], uv = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3();
  for (const f of faces) {
    a.subVectors(f[2], f[0]); b.subVectors(f[3] || f[1], f[1]);
    if (f.length > 3) n.crossVectors(a, b).normalize(); else n.crossVectors(b.subVectors(f[1], f[0]), a).normalize();
    for (let i = 2; i < f.length; i++) for (const p of [f[0], f[i - 1], f[i]]) { pos.push(p.x, p.y, p.z); uv.push(...(uvOf ? uvOf(p, n) : [0, 0])); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}

// сглаженные нормали: усредняются только грани с близким направлением, рёбра остаются чёткими
function creaseNormals(g, cos = 0.72) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, map = new Map(), src = n.array.slice();
  const key = (i) => `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i); map.has(k) ? map.get(k).push(i) : map.set(k, [i]); }
  for (const ids of map.values()) for (const i of ids) {
    let x = 0, y = 0, z = 0;
    for (const j of ids) if (src[i * 3] * src[j * 3] + src[i * 3 + 1] * src[j * 3 + 1] + src[i * 3 + 2] * src[j * 3 + 2] > cos) { x += src[j * 3]; y += src[j * 3 + 1]; z += src[j * 3 + 2]; }
    const l = Math.hypot(x, y, z) || 1;
    n.setXYZ(i, x / l, y / l, z / l);
  }
  return g;
}

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// полусечения (низ → середина верха) превращаются в замкнутую оболочку
function loft(halves, uvOf, cos) {
  const rings = halves.map((h) => [...h.map((p) => p.clone()), ...h.slice(0, -1).reverse().map((p) => V3(-p.x, p.y, p.z))]);
  const faces = [];
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j + 1 < rings[i].length; j++) faces.push([rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]]);
  return creaseNormals(polyGeo(faces, uvOf), cos);
}

function bodyGeo(step) {
  const halves = [];
  const half = (z, kx = 1, ky = 1, zz = z) => {
    const w = spline(KN, z, 1), y0 = spline(KN, z, 2), yt = spline(KN, z, 4), bulge = 0.03 * (Math.exp(-(((z - AX_F) / 0.42) ** 2)) + Math.exp(-(((z - AX_R) / 0.42) ** 2)));
    const ys = spline(KN, z, 3) + bulge, m = (a) => ys + (Math.max(yt, ys) - ys) * a, yc = 0.4;
    const pts = [[0.9, y0], [0.975, y0 + 0.045], [0.99, y0 + 0.17], [1 + bulge * 0.3, (y0 + ys) / 2], [1 + bulge * 0.35, ys - 0.17], [0.988, ys - 0.085], [0.965, ys - 0.035], [0.925, ys - 0.004], [0.86, m(0.18) - bulge * 0.1], [0.74, m(0.45) - bulge * 0.5], [0.52, m(0.75) - bulge * 0.4], [0.27, m(0.94)], [0, m(1)]];
    return pts.map(([x, y]) => {
      const X = x * w * kx;
      return V3(X, yc + (y - yc) * ky, zz - 0.2 * X * X * sm((z - 1.6) / 0.9) + 0.07 * X * X * sm((-1.9 - z) / 0.6));   // нос и корма скруглены в плане
    });
  };
  for (const [z, kx, ky] of [[-2.55, 0, 0], [-2.55, 0.5, 0.5], [-2.548, 0.9, 0.9], [-2.53, 0.975, 0.97]]) halves.push(half(-2.5, kx, ky, z));
  for (let z = -2.5; z < 2.5 - 1e-6; z += step) halves.push(half(z));
  for (const [z, kx, ky] of [[2.5, 1, 1], [2.55, 0.97, 0.95], [2.585, 0.9, 0.84], [2.6, 0.76, 0.66], [2.602, 0.4, 0.33], [2.602, 0, 0]]) halves.push(half(2.5, kx, ky, z));
  return loft(halves, liveryUV, 0.7);
}

// кабина: высота по длине, борта завалены внутрь
const CK = [[-1.95, 0.965], [-1.6, 1.06], [-1.2, 1.165], [-0.8, 1.262], [-0.35, 1.3], [0, 1.288], [0.22, 1.25], [0.5, 1.158], [0.8, 1.045], [1.14, 0.9]];
const edgeX = (y) => 0.86 - 0.55 * (y - 0.92);
function cabinGeo(step, inset, uvOf) {
  const halves = [], yb = 0.84;
  for (let z = -1.95; z <= 1.1401; z += step) {
    const h = spline(CK, z, 1) - inset, e = edgeX(h) - inset;
    const pts = [0, 0.4, 0.75, 0.9].map((k) => { const y = yb + (h - yb) * k; return [edgeX(y) - inset, y]; });
    pts.push([e * 0.955, h - (h - yb) * 0.02], [e * 0.86, h + 0.006], [e * 0.6, h + 0.016], [e * 0.3, h + 0.022], [0, h + 0.024]);
    halves.push(pts.map(([x, y]) => V3(x, y, z - 0.2 * x * x * sm((z + 0.2) / 0.8) + 0.12 * x * x * sm((-0.7 - z) / 0.8))));
  }
  return loft(halves, uvOf, 0.62);
}

const SPONSORS = ['ТУРБОКВАС', 'ШИНЫ «ЁЖ»', 'МАСЛО 5W', 'БОРЩ-КОЛА', 'РЕССОРА', 'ГАЙКА+'];

function drawLivery(g, W, H, car) {
  const main = '#' + car.hex.toString(16).padStart(6, '0');
  g.fillStyle = main; g.fillRect(0, 0, W, H);
  const q = H / 4;
  const text = (s, x, y, size, fill, stroke, italic = true, rot = 0) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.font = `${italic ? 'italic ' : ''}700 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (stroke) { g.lineWidth = size * 0.12; g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(s, 0, 0); }
    g.fillStyle = fill; g.fillText(s, 0, 0); g.restore();
  };
  const poly = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
  const hole = (pts, r) => { g.save(); g.globalCompositeOperation = 'destination-out'; g.lineJoin = 'round'; g.lineWidth = r; poly(pts); g.fill(); g.stroke(); g.restore(); };
  const seam = 'rgba(0,0,0,.55)';

  // ----- борта: k=0 — левый (нос слева на холсте), k=1 — правый (нос справа)
  for (const k of [0, 1]) {
    g.save();
    g.beginPath(); g.rect(0, k * q, W, q); g.clip();
    g.translate(0, k * q);
    const X = (z) => { const u = (z - Z0) / (Z1 - Z0); return (k ? u : 1 - u) * W; }, Y = (y) => q * (1 - y / SIDE_H), px = W / (Z1 - Z0);
    g.fillStyle = car.dark;
    poly([[X(-2.6), Y(0)], [X(-2.6), Y(1.0)], [X(-1.7), Y(1.0)], [X(-0.55), Y(0.36)], [X(2.7), Y(0.26)], [X(2.7), Y(0)]]); g.fill();
    g.fillStyle = '#f4f4f2';
    poly([[X(-1.7), Y(1.0)], [X(-1.56), Y(1.0)], [X(-0.47), Y(0.4)], [X(2.7), Y(0.3)], [X(2.7), Y(0.26)], [X(-0.55), Y(0.36)]]); g.fill();
    text(car.num, X(-0.18), Y(0.615), 0.5 * px, '#fff', '#101010');
    text(SPONSORS[car.id * 2], X(0.86), Y(0.5), 0.13 * px, car.ink, null);
    text(SPONSORS[car.id * 2 + 1], X(-2.02), Y(0.7), 0.115 * px, '#fff', null);
    // наклейки технических партнёров
    [['#fff', '#c81e17', 'ЁЖ'], ['#ffd21f', '#111', '5W'], ['#0d4fd6', '#fff', 'ОВАЛ'], ['#111', '#ffd21f', 'ГАЙКА'], ['#fff', '#0f8a4b', 'РОСТ'], ['#c81e17', '#fff', 'БК']].forEach(([bg, fg, s], i) => {
      const x = X(1.04 - (i % 3) * 0.155), y = Y(0.75 - Math.floor(i / 3) * 0.07);
      g.fillStyle = bg; g.fillRect(x - 0.068 * px, y - 0.026 * px, 0.136 * px, 0.052 * px); text(s, x, y + 1, 0.042 * px, fg, null, false);
    });
    // швы дверей, порог, крышка бака
    g.strokeStyle = seam; g.lineWidth = 2.2;
    g.beginPath(); g.moveTo(X(0.55), Y(0.88)); g.lineTo(X(0.6), Y(0.27)); g.moveTo(X(-0.62), Y(0.9)); g.lineTo(X(-0.7), Y(0.27)); g.moveTo(X(2.1), Y(0.72)); g.lineTo(X(2.16), Y(0.14)); g.moveTo(X(-2.12), Y(0.95)); g.lineTo(X(-2.16), Y(0.2)); g.moveTo(X(0.95), Y(0.25)); g.lineTo(X(-0.95), Y(0.25)); g.stroke();
    if (!k) { g.beginPath(); g.arc(X(-1.72), Y(0.8), 0.07 * px, 0, 7); g.stroke(); }
    // фара-наклейка и задний фонарь заходят на борт
    g.fillStyle = '#e9edf2'; poly([[X(2.52), Y(0.52)], [X(2.2), Y(0.62)], [X(2.12), Y(0.6)], [X(2.4), Y(0.46)]]); g.fill();
    g.fillStyle = '#b10f0f'; poly([[X(-2.6), Y(0.84)], [X(-2.3), Y(0.84)], [X(-2.36), Y(0.72)], [X(-2.6), Y(0.7)]]); g.fill();
    // пыль и тень к порогу
    const gr = g.createLinearGradient(0, Y(0.5), 0, Y(0.13)); gr.addColorStop(0, 'rgba(38,32,26,0)'); gr.addColorStop(1, 'rgba(38,32,26,.6)'); g.fillStyle = gr; g.fillRect(0, 0, W, q);
    for (const z of [AX_F, AX_R]) {
      const d = g.createRadialGradient(X(z), Y(0.37), 0.4 * px, X(z - 0.12), Y(0.37), 0.72 * px); d.addColorStop(0, 'rgba(30,26,22,.55)'); d.addColorStop(1, 'rgba(30,26,22,0)'); g.fillStyle = d; g.fillRect(0, 0, W, q);
      g.fillStyle = '#0c0c0d'; g.beginPath(); g.ellipse(X(z), Y(0.375), 0.44 * px, (0.44 / SIDE_H) * q, 0, 0, 7); g.fill();
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.ellipse(X(z), Y(0.375), 0.415 * px, (0.415 / SIDE_H) * q, 0, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over';
    }
    // окна
    const w1 = [[X(0.72), Y(0.955)], [X(0.3), Y(1.155)], [X(-0.22), Y(1.2)], [X(-0.24), Y(0.95)]], w2 = [[X(-0.38), Y(0.95)], [X(-0.36), Y(1.2)], [X(-0.7), Y(1.17)], [X(-1.12), Y(1.045)], [X(-1.28), Y(0.96)]];
    hole(w1, 8); hole(w2, 8);
    if (!k) {                                       // сетка в окне водителя
      g.save(); poly(w1); g.clip(); g.strokeStyle = '#141414'; g.lineWidth = 5;
      g.beginPath(); for (let z = -0.24; z < 0.5; z += 0.055) { g.moveTo(X(z), Y(0.93)); g.lineTo(X(z), Y(1.25)); } for (let y = 0.95; y < 1.22; y += 0.045) { g.moveTo(X(-0.26), Y(y)); g.lineTo(X(0.46), Y(y)); } g.stroke(); g.restore();
    }
    g.restore();
  }

  // ----- верх: нос справа, левый борт сверху
  g.save();
  const h = H * 0.375;
  g.translate(0, H / 2); g.beginPath(); g.rect(0, 0, W, h); g.clip();
  const X = (z) => ((z - Z0) / (Z1 - Z0)) * W, Y = (x) => (0.5 - x / 2.2) * h, px = W / (Z1 - Z0);
  g.fillStyle = car.dark; poly([[0, 0], [X(-1.6), 0], [X(-2.0), h / 2], [X(-1.6), h], [0, h]]); g.fill();
  g.fillStyle = '#f4f4f2'; poly([[X(-1.6), 0], [X(-1.46), 0], [X(-1.86), h / 2], [X(-1.46), h], [X(-1.6), h], [X(-2.0), h / 2]]); g.fill();
  for (const s of [-1, 1]) { g.fillStyle = '#f4f4f2'; g.fillRect(X(1.02), Y(s * 0.13) - 0.035 * px, W, 0.07 * px); }
  g.fillStyle = main; g.fillRect(X(1.12), Y(0.62), 0.52 * px, Y(-0.62) - Y(0.62));
  text(car.name.toUpperCase(), X(1.38), h / 2, 0.36 * px, car.ink, null, true, Math.PI / 2);
  text(car.num, X(-0.33), h / 2, 0.62 * px, '#fff', '#101010', false, 0);
  text(SPONSORS[car.id * 2], X(-2.17), h / 2, 0.17 * px, '#fff', null, true, -Math.PI / 2);
  g.strokeStyle = seam; g.lineWidth = 2.2;
  g.strokeRect(X(1.0), Y(0.72), X(2.2) - X(1.0), Y(-0.72) - Y(0.72));
  g.beginPath(); g.moveTo(X(-1.95), Y(0.72)); g.lineTo(X(-2.42), Y(0.72)); g.lineTo(X(-2.42), Y(-0.72)); g.lineTo(X(-1.95), Y(-0.72)); g.stroke();
  g.fillStyle = '#c9ccd0'; for (const z of [1.08, 2.12]) for (const x of [0.6, -0.6]) { g.beginPath(); g.arc(X(z), Y(x), 6, 0, 7); g.fill(); }       // замки капота
  g.fillStyle = '#0c0c0d'; for (const x of [0.42, -0.42]) { g.save(); g.translate(X(1.84), Y(x)); for (let i = 0; i < 4; i++) g.fillRect(i * 13, -0.13 * px, 7, 0.26 * px); g.restore(); }   // жабры
  g.fillStyle = 'rgba(0,0,0,.8)'; g.fillRect(X(0.86), Y(0.64), 0.06 * px, Y(-0.64) - Y(0.64));                                                   // щель у лобового стекла
  hole([[X(0.86), Y(0.66)], [X(0.18), Y(0.555)], [X(0.18), Y(-0.555)], [X(0.86), Y(-0.66)]], 10);
  hole([[X(-0.86), Y(0.55)], [X(-1.68), Y(0.63)], [X(-1.68), Y(-0.63)], [X(-0.86), Y(-0.55)]], 10);
  g.fillStyle = car.dark; g.fillRect(X(0.13), Y(0.56), 0.1 * px, Y(-0.56) - Y(0.56)); text(car.name.toUpperCase(), X(0.18), h / 2, 0.075 * px, '#fff', null, false, Math.PI / 2);   // козырёк
  g.restore();

  // ----- перед и зад
  const fy = H * 0.875, fh = H * 0.125, FX = (x, r) => (r ? 0.5 + (0.5 - x / 2.2) * 0.5 : (0.5 + x / 2.2) * 0.5) * W, FY = (y) => fy + (1 - y / 1.1) * fh;
  g.fillStyle = car.dark; g.fillRect(W / 2, fy, W / 2, fh);
  const rect = (r, x0, x1, y0, y1, c) => { g.fillStyle = c; const a = FX(x0, r), b = FX(x1, r); g.fillRect(Math.min(a, b), FY(y1), Math.abs(b - a), FY(y0) - FY(y1)); };
  rect(0, -0.62, 0.62, 0.17, 0.33, '#0b0b0c'); rect(0, -0.36, 0.36, 0.395, 0.45, '#0b0b0c');
  g.strokeStyle = '#3a3c40'; g.lineWidth = 1.5; g.beginPath(); for (let x = -0.6; x < 0.62; x += 0.035) { g.moveTo(FX(x), FY(0.17)); g.lineTo(FX(x), FY(0.33)); } for (let y = 0.19; y < 0.33; y += 0.03) { g.moveTo(FX(-0.62), FY(y)); g.lineTo(FX(0.62), FY(y)); } g.stroke();
  for (const s of [1, -1]) {
    g.fillStyle = '#15171a'; poly([[FX(s * 0.44), FY(0.42)], [FX(s * 0.86), FY(0.45)], [FX(s * 0.9), FY(0.56)], [FX(s * 0.5), FY(0.52)]]); g.fill();
    for (const x of [0.58, 0.72]) { const X0 = FX(s * x), Y0 = FY(0.475 + x * 0.02), gr = g.createRadialGradient(X0, Y0, 1, X0, Y0, 0.055 * W / 4.4); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.35, '#b9c3cc'); gr.addColorStop(0.7, '#4c535a'); gr.addColorStop(1, '#15171a'); g.fillStyle = gr; g.beginPath(); g.ellipse(X0, Y0, 0.055 * W / 4.4, 0.036 * fh / 1.1, 0, 0, 7); g.fill(); }
    g.strokeStyle = '#eef3f8'; g.lineWidth = 3.5; g.beginPath(); g.moveTo(FX(s * 0.48), FY(0.508)); g.lineTo(FX(s * 0.88), FY(0.545)); g.stroke();
    rect(1, s * 0.46, s * 0.92, 0.7, 0.83, '#b10f0f'); rect(1, s * 0.5, s * 0.72, 0.735, 0.795, '#ff4a35');
  }
  text(car.num, FX(-0.02, 1), FY(0.77), 0.17 * W / 4.4, '#fff', null); rect(1, -0.8, 0.8, 0.3, 0.42, '#0c0c0d');
  text('ОВАЛ', FX(0, 1), FY(0.56), 0.13 * W / 4.4, '#fff', null);
}

let shared = null;
function carMats(env) {
  if (shared) return shared;
  const S = (o, k = 1) => new THREE.MeshStandardMaterial({ envMap: env, envMapIntensity: k, ...o });
  // колесо: шина с надписью, штампованный диск, гайка; вторая карта — смазанная вращением
  const draw = (g, w) => {
    const c = w / 2, R = (r) => (r / 0.36) * c;
    g.fillStyle = '#141415'; g.fillRect(0, 0, w, w);
    const disc = (r, col) => { g.fillStyle = col; g.beginPath(); g.arc(c, c, R(r), 0, 7); g.fill(); };
    disc(0.34, '#1d1d1f'); disc(0.262, '#0d0d0e'); disc(0.25, '#8b8f95'); disc(0.236, '#4b4e53');
    const gr = g.createRadialGradient(c, c, R(0.03), c, c, R(0.235)); gr.addColorStop(0, '#74777c'); gr.addColorStop(0.45, '#33363a'); gr.addColorStop(1, '#5d6166'); g.fillStyle = gr; g.beginPath(); g.arc(c, c, R(0.228), 0, 7); g.fill();
    for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; g.fillStyle = '#0b0b0c'; g.beginPath(); g.ellipse(c + Math.cos(a) * R(0.165), c + Math.sin(a) * R(0.165), R(0.042), R(0.026), a, 0, 7); g.fill(); }
    disc(0.075, '#56595e'); disc(0.055, '#c02018'); disc(0.03, '#2a2a2c');
    g.fillStyle = '#ffce1f'; g.font = `700 ${R(0.052)}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [s, a0] of [['ШИНЫ ЁЖ', 0], ['ОВАЛ 1', Math.PI]]) [...s].forEach((ch, i) => { g.save(); g.translate(c, c); g.rotate(a0 + (i - s.length / 2 + 0.5) * 0.17); g.fillText(ch, 0, -R(0.298)); g.restore(); });
  };
  const wt = canvasTex(512, 512, (g, w) => draw(g, w)), src = wt.image;
  const wb = canvasTex(256, 256, (g, w) => { for (let i = 0; i < 48; i++) { g.globalAlpha = 1 / (i + 1); g.save(); g.translate(w / 2, w / 2); g.rotate((i / 48) * Math.PI * 2); g.drawImage(src, -w / 2, -w / 2, w, w); g.restore(); } });
  return (shared = {
    glass: S({ color: 0x07090b, roughness: 0.04, metalness: 0 }, 1.5),
    black: S({ color: 0x0e0f11, roughness: 0.62 }, 0.7),
    wheel: S({ map: wt, roughness: 0.6, metalness: 0.15 }, 0.8), wheelBlur: S({ map: wb, roughness: 0.6, metalness: 0.15 }, 0.8),
    pipe: S({ color: 0x8d8478, roughness: 0.35, metalness: 1 }),
  });
}

let wheelG = null;
function wheelMesh(M, low) {
  if (!wheelG) {
    const pr = [[0, -0.15], [0.3, -0.15], [0.33, -0.135], [WR, -0.1], [WR, 0.1], [0.333, 0.132], [0.305, 0.15], [0.262, 0.146], [0.25, 0.142], [0.236, 0.1], [0.2, 0.05], [0.09, 0.075], [0.06, 0.1], [0, 0.1]];
    wheelG = new THREE.LatheGeometry(pr.map(([r, x]) => new THREE.Vector2(r, x)), low ? 26 : 36).rotateZ(-Math.PI / 2).toNonIndexed();
    const p = wheelG.attributes.position, uv = wheelG.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 - p.getZ(i) / 0.72, 0.5 + p.getY(i) / 0.72);
    creaseNormals(wheelG, 0.8);
  }
  return new THREE.Mesh(wheelG, M.wheel);
}

// Возвращает { group, body, wheels, crumple(k), repair() }
export function createCar(car, { low = false, env = null } = {}) {
  const M = carMats(env), S = low ? 1536 : 2048;
  const tex = canvasTex(S, S, (g, w, h) => drawLivery(g, w, h, car));
  const paint = new THREE.MeshPhysicalMaterial({ map: tex, alphaTest: 0.5, roughness: 0.55, metalness: 0, specularIntensity: 0.4, clearcoat: 1, clearcoatRoughness: 0.03, envMap: env, envMapIntensity: 0.9 });
  const plain = new THREE.MeshStandardMaterial({ color: car.hex, roughness: 0.35, envMap: env });
  const group = new THREE.Group(), pivot = new THREE.Group(), body = new THREE.Group();
  group.add(pivot); pivot.add(body); body.position.y = -0.7;
  const st = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); st.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const step = low ? 0.125 : 0.1;
  add(bodyGeo(step), paint); add(cabinGeo(0.103, 0, liveryUV), paint); add(cabinGeo(0.206, 0.012), M.glass);
  // шасси закрывает просветы арок, пол
  add(box(1.36, 0.42, 4.1), M.black, 0, 0.4, -0.1); add(box(1.72, 0.05, 1.95), M.black, 0, 0.19, 0.04);
  add(box(1.8, 0.03, 0.4), M.black, 0, 0.105, 2.42);                             // сплиттер
  for (const s of [1, -1]) {
    add(box(0.03, 0.09, 1.95), M.black, s * 0.965, 0.13, 0.04);                    // юбки
    add(box(0.012, 0.035, 1.0), M.black, s * 0.5, 1.315, -0.45);                   // рейки на крыше
    add(box(0.02, 0.2, 0.17), M.black, s * 0.84, 1.06, -2.42);
  }
  add(new THREE.CylinderGeometry(0.045, 0.045, 0.24, 10).rotateZ(Math.PI / 2), M.pipe, -0.93, 0.17, -0.72);
  const sp = add(box(1.68, 0.2, 0.014), M.black, 0, 1.07, -2.45); sp.rotation.x = -0.32;   // спойлер
  mergeStatic(st);
  body.add(st);
  const wheels = [];
  for (const [x, z] of [[1, AX_F], [-1, AX_F], [1, AX_R], [-1, AX_R]]) {
    const steer = new THREE.Group(), w = wheelMesh(M, low);
    steer.position.set(x * 0.845, WR, z);
    steer.rotation.y = x > 0 ? 0 : Math.PI;
    steer.add(w); body.add(steer);
    wheels.push({ steer, w, side: x, front: z > 0 });
  }
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = !low; } });
  st.traverse((o) => { if (o.isMesh && o.material !== paint) o.castShadow = o.material === M.black; });

  // мягкая контактная тень под машиной
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.9, 6.1).rotateX(-Math.PI / 2), blobMat());
  blob.renderOrder = 1; group.add(blob);

  // --- мятый кузов: вершины смещаются шумом от своего положения, стыки не расходятся
  const parts = [];
  st.traverse((o) => { if (o.isMesh) parts.push({ g: o.geometry, p: o.geometry.attributes.position.array.slice(), n: o.geometry.attributes.normal.array.slice() }); });
  const N3 = (x, y, z, k) => Math.sin(x * 5.1 + k) * Math.sin(y * 6.3 + k * 2.1) + Math.sin(z * 3.7 + k * 1.3) * Math.cos(x * 3.3 - z * 2.9 + k);
  let bent = false;
  const gloss = () => { paint.color.set(0xffffff); paint.roughness = 0.55; paint.clearcoat = 1; paint.clearcoatRoughness = 0.03; };
  return {
    group, pivot, body, wheels, paint, plain, car, blob,
    spin(fast) { for (const w of wheels) w.w.material = fast ? M.wheelBlur : M.wheel; },
    crumple(seed) {
      bent = true;
      for (const { g, p } of parts) {
        const a = g.attributes.position;
        for (let i = 0; i < a.count; i++) {
          const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
          const nose = Math.max(0, z - 0.7) / 1.8, top = Math.max(0, y - 0.95) / 0.35, f = Math.sin(x * 13 + seed) * Math.sin(z * 11 + seed * 2) * 0.018;
          a.setXYZ(i,
            x * (1 - 0.07 * nose) + N3(x, y, z, seed) * (0.045 + 0.06 * nose) + 0.08 * top * Math.sin(seed),
            y - 0.13 * top + 0.12 * nose * Math.sin(x * 2 + seed) + N3(z, x, y, seed + 2) * 0.045 + f * (1 + nose * 2),
            z - 0.42 * nose * nose - 0.16 * nose * N3(x, y, z, seed + 4) + N3(y, z, x, seed + 1) * 0.03);
        }
        a.needsUpdate = true;
        g.computeVertexNormals(); creaseNormals(g, 0.86);
      }
      paint.color.set(0x8f8a84); paint.roughness = 0.62; paint.clearcoat = 0.35; paint.clearcoatRoughness = 0.4;
    },
    repair() {
      if (!bent) return;
      bent = false;
      for (const { g, p, n } of parts) {
        g.attributes.position.array.set(p); g.attributes.normal.array.set(n);
        g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
      }
      gloss();
      wheels.forEach((w) => { w.steer.visible = true; w.steer.rotation.z = 0; });
    },
  };
}
let blobTex = null;
function blobMat() {
  blobTex ??= canvasTex(64, 128, (g, w, h) => {
    const d = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const dx = Math.max(0, Math.abs((x + 0.5) / w - 0.5) * 2.9 - 0.72) / 0.7, dy = Math.max(0, Math.abs((y + 0.5) / h - 0.5) * 6.1 - 2.2) / 0.8;
      d.data[(y * w + x) * 4 + 3] = 215 * (1 - sm(Math.hypot(dx, dy)));
    }
    g.putImageData(d, 0, 0);
  });
  return new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
}

// Летящие обломки: колесо, капот, куски кузова
export function createDebris(car, env) {
  const M = carMats(env), out = [];
  const mat = new THREE.MeshStandardMaterial({ color: car.hex, roughness: 0.4, envMap: env, side: THREE.DoubleSide });
  const w = wheelMesh(M, true); out.push({ o: w, r: 0.345, wheel: true });
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 1.1), mat); out.push({ o: hood, r: 0.05 });
  for (let i = 0; i < 6; i++) out.push({ o: new THREE.Mesh(new THREE.BoxGeometry(0.2 + (i % 3) * 0.16, 0.05, 0.3 + (i % 2) * 0.3), i % 3 ? mat : M.black), r: 0.05 });
  for (const d of out) { d.o.traverse((m) => { m.castShadow = true; }); d.o.visible = false; d.v = new THREE.Vector3(); d.w = new THREE.Vector3(); }
  return out;
}

// ================= Дым, огонь, искры, конфетти =================
// kind частицы: 0..3 — клуб дыма из атласа, −1 — круглая искра
export function createPuffs(max, tex, { additive = false } = {}) {
  const g = new THREE.BufferGeometry();
  const P = new Float32Array(max * 3), C = new Float32Array(max * 4), Z = new Float32Array(max * 3);
  g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('col', new THREE.BufferAttribute(C, 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('size', new THREE.BufferAttribute(Z, 3).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { k: { value: 600 }, map: { value: tex } },
    vertexShader: `attribute vec4 col; attribute vec3 size; varying vec4 c; varying vec4 r; uniform float k;
      void main(){ c = col; vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * p; gl_PointSize = min(400., size.x * k / -p.z);
        r = vec4(cos(size.y), sin(size.y), mod(size.z, 2.) * .5, floor(size.z * .5) * .5); if (size.z < 0.) r.z = -1.; }`,
    fragmentShader: `varying vec4 c; varying vec4 r; uniform sampler2D map;
      void main(){ vec2 q = gl_PointCoord - .5; vec4 t;
        if (r.z < -.5) t = vec4(1., 1., 1., smoothstep(.5, .1, length(q)));
        else { q = vec2(q.x * r.x - q.y * r.y, q.x * r.y + q.y * r.x); if (max(abs(q.x), abs(q.y)) > .49) discard; t = texture2D(map, (q + .5) * .5 + r.zw); }
        float a = c.a * t.a; if (a < .008) discard;
        gl_FragColor = vec4(c.rgb * t.rgb, a);
      #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false; points.renderOrder = additive ? 6 : 5;
  const list = [], col = new THREE.Color();
  return {
    points, mat, list,
    clear() { list.length = 0; },
    add(p, v, { color = 0xffffff, size = 1, grow = 1, life = 1, alpha = 0.6, g: grav = 0, drag = 1, floor = -1, spark = false, flame = false } = {}) {
      if (list.length >= max) list.shift();
      col.set(color);
      list.push({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, r: col.r, g: col.g, b: col.b, size, grow, life, max: life, alpha, grav, drag, floor, flame, kind: spark ? -1 : Math.floor(Math.random() * 4), rot: Math.random() * 6.28, w: (Math.random() - 0.5) * 1.2 });
    },
    update(dt) {
      let n = 0;
      for (const q of list) {
        q.life -= dt;
        if (q.life <= 0) continue;
        const k = Math.exp(-q.drag * dt);
        q.vx *= k; q.vz *= k; q.vy = q.vy * k - q.grav * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.size += q.grow * dt; q.rot += q.w * dt;
        if (q.y < q.floor) { q.y = q.floor; q.vy *= -0.4; }
        const u = q.life / q.max;
        // пламя остывает: жёлтое → оранжевое → тёмно-красное
        if (q.flame) { q.r = 1; q.g = 0.75 * u * u + 0.04; q.b = 0.28 * u ** 5; }
        P[n * 3] = q.x; P[n * 3 + 1] = q.y; P[n * 3 + 2] = q.z;
        C[n * 4] = q.r; C[n * 4 + 1] = q.g; C[n * 4 + 2] = q.b; C[n * 4 + 3] = q.alpha * Math.min(1, u * 1.6) * Math.min(1, (1 - u) * 12 + 0.2);
        Z[n * 3] = q.size; Z[n * 3 + 1] = q.rot; Z[n * 3 + 2] = q.kind;
        list[n++] = q;
      }
      list.length = n;
      points.visible = n > 0;
      g.setDrawRange(0, n);
      if (n) for (const a of Object.values(g.attributes)) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    },
  };
}
