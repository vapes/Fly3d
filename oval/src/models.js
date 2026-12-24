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
// Локальные оси: +Z — нос, +Y — вверх, +X — левый борт. Длина 5.1, ширина 2.0.
// Кузов — лофт по сечениям: [z, полуширина, низ, плечо (бок), верх капота]
const ST = [
  [-2.55, 0.86, 0.42, 0.86, 0.93], [-2.45, 0.93, 0.28, 0.93, 1.0], [-2.1, 0.97, 0.22, 0.95, 1.03], [-1.75, 0.985, 0.2, 0.95, 1.03],
  [-1.35, 0.99, 0.2, 0.93, 1.01], [-0.95, 0.985, 0.19, 0.91, 0.99], [-0.5, 0.98, 0.18, 0.9, 0.97], [0, 0.98, 0.18, 0.89, 0.95],
  [0.4, 0.98, 0.18, 0.88, 0.94], [0.8, 0.985, 0.18, 0.86, 0.93], [1.15, 0.99, 0.18, 0.83, 0.9], [1.5, 0.99, 0.18, 0.79, 0.86],
  [1.85, 0.98, 0.17, 0.74, 0.8], [2.15, 0.95, 0.15, 0.68, 0.73], [2.4, 0.86, 0.14, 0.59, 0.63], [2.52, 0.74, 0.14, 0.48, 0.51],
];
const Z0 = -2.55, Z1 = 2.52;

// развёртка ливреи: левый борт, правый борт, вид сверху
const sideV = (y, k) => 1 - (k + 1 - Math.min(1, Math.max(0, y / 1.12))) * 0.25;
function liveryUV(p, n) {
  const u = (p.z - Z0) / (Z1 - Z0);
  if (Math.abs(n.x) > 0.62) return n.x > 0 ? [1 - u, sideV(p.y, 0)] : [u, sideV(p.y, 1)];
  return [u, 0.25 + (p.x / 2.1) * 0.5];
}

function polyGeo(faces, uvOf) {
  const pos = [], uv = [], a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const f of faces) for (let i = 2; i < f.length; i++) {
    const tri = [f[0], f[i - 1], f[i]];
    a.subVectors(tri[1], tri[0]); b.subVectors(tri[2], tri[0]); a.cross(b).normalize();
    for (const p of tri) { pos.push(p.x, p.y, p.z); uv.push(...(uvOf ? uvOf(p, a) : [0, 0])); }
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
  const key = (i) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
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
function bodyGeo() {
  const rings = ST.map(([z, w, y0, y1, y2]) => [
    V3(w * 0.93, y0, z), V3(w, y0 + 0.16, z), V3(w, (y0 + y1) / 2, z), V3(w * 0.985, y1 - 0.08, z), V3(w * 0.9, y1 + 0.01, z), V3(w * 0.5, y2, z), V3(0, y2 + 0.015, z),
    V3(-w * 0.5, y2, z), V3(-w * 0.9, y1 + 0.01, z), V3(-w * 0.985, y1 - 0.08, z), V3(-w, (y0 + y1) / 2, z), V3(-w, y0 + 0.16, z), V3(-w * 0.93, y0, z),
  ]);
  const faces = [];
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j + 1 < rings[i].length; j++)
    faces.push([rings[i][j], rings[i][j + 1], rings[i + 1][j + 1], rings[i + 1][j]]);
  faces.push([...rings[0]].reverse());
  faces.push([...rings[rings.length - 1]]);
  const floor = [];
  for (let i = 0; i + 1 < rings.length; i++) floor.push([rings[i][12], rings[i][0], rings[i + 1][0], rings[i + 1][12]]);
  return { shell: creaseNormals(polyGeo(faces, liveryUV)), floor: creaseNormals(polyGeo(floor)) };
}

// кабина: пояс (низ стёкол) и крыша
const CAB = { b: { zf: 1.0, zr: -1.75, w: 0.87, yf: 0.9, yr: 1.0 }, t: { zf: 0.12, zr: -0.95, w: 0.66, yf: 1.4, yr: 1.4 } };
function cabin() {
  const { b, t } = CAB;
  const B = [V3(b.w * 0.92, b.yf, b.zf), V3(b.w, b.yr, b.zr), V3(-b.w, b.yr, b.zr), V3(-b.w * 0.92, b.yf, b.zf)];
  const T = [V3(t.w * 0.96, t.yf, t.zf), V3(t.w, t.yr, t.zr), V3(-t.w, t.yr, t.zr), V3(-t.w * 0.96, t.yf, t.zf)];
  const glass = creaseNormals(polyGeo([[B[1], B[0], T[0], T[1]], [B[2], B[1], T[1], T[2]], [B[3], B[2], T[2], T[3]], [B[0], B[3], T[3], T[0]]]), 0.9);
  const up = (v, d) => v.clone().setY(v.y + d);
  const mid = V3(0, 1.45, 0.05), mid2 = V3(0, 1.45, -0.9);
  const roof = creaseNormals(polyGeo([[up(T[0], 0.012), mid, mid2, up(T[1], 0.012)].reverse(), [mid, up(T[3], 0.012), up(T[2], 0.012), mid2].reverse()], liveryUV), 0.5);
  const pillars = [];
  const bar = (p, q, r) => {
    const g = new THREE.BoxGeometry(r, r * 0.6, p.distanceTo(q) + r * 0.5);
    const m = new THREE.Matrix4().lookAt(q, p, V3(0, 1, 0)).setPosition(p.clone().add(q).multiplyScalar(0.5));
    pillars.push(g.applyMatrix4(m));
  };
  for (let i = 0; i < 4; i++) { bar(B[i], T[i], i === 1 || i === 2 ? 0.2 : 0.1); bar(T[i], T[(i + 1) % 4], 0.08); }
  bar(V3(b.w, 0.95, -0.42), V3(t.w, 1.4, -0.42), 0.08); bar(V3(-b.w, 0.95, -0.42), V3(-t.w, 1.4, -0.42), 0.08);
  return { glass, roof, pillars };
}

const SPONSORS = ['ТУРБОКВАС', 'ШИНЫ «ЁЖ»', 'МАСЛО 5W', 'БОРЩ-КОЛА', 'РЕССОРА', 'ГАЙКА+'];

function drawLivery(g, W, H, car) {
  const main = '#' + car.hex.toString(16).padStart(6, '0');
  g.fillStyle = main; g.fillRect(0, 0, W, H);
  const q = H / 4;
  const text = (s, x, y, size, fill, stroke, italic = true, rot = 0) => {
    g.save(); g.translate(x, y); g.rotate(rot);
    g.font = `${italic ? 'italic ' : ''}700 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    if (stroke) { g.lineWidth = size * 0.13; g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(s, 0, 0); }
    g.fillStyle = fill; g.fillText(s, 0, 0); g.restore();
  };
  // борта: k=0 — левый (нос слева на холсте), k=1 — правый (нос справа)
  for (const k of [0, 1]) {
    g.save();
    g.beginPath(); g.rect(0, k * q, W, q); g.clip();
    g.translate(0, k * q);
    const X = (u) => (k ? u : 1 - u) * W;
    g.fillStyle = car.dark;
    g.beginPath(); g.moveTo(X(0), q); g.lineTo(X(0), q * 0.12); g.lineTo(X(0.22), q * 0.12); g.lineTo(X(0.42), q * 0.78); g.lineTo(X(1), q * 0.86); g.lineTo(X(1), q); g.fill();
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(X(0.22), q * 0.12); g.lineTo(X(0.25), q * 0.12); g.lineTo(X(0.44), q * 0.73); g.lineTo(X(1), q * 0.81); g.lineTo(X(1), q * 0.86); g.lineTo(X(0.42), q * 0.78); g.fill();
    text(car.num, X(0.47), q * 0.47, q * 0.66, '#fff', '#111');
    text(SPONSORS[car.id * 2], X(0.66), q * 0.6, q * 0.15, car.ink, null);
    text(SPONSORS[car.id * 2 + 1], X(0.08), q * 0.38, q * 0.13, '#fff', null);
    g.restore();
  }
  // верх: u вдоль машины (нос справа), левый борт сверху
  g.save();
  g.translate(0, 2 * q);
  const h = 2 * q;
  g.fillStyle = car.dark;
  g.beginPath(); g.moveTo(0, h * 0.03); g.lineTo(W * 0.3, h * 0.03); g.lineTo(W * 0.2, h * 0.5); g.lineTo(W * 0.3, h * 0.97); g.lineTo(0, h * 0.97); g.fill();
  g.fillStyle = '#fff'; g.fillRect(W * 0.66, h * 0.44, W * 0.34, h * 0.04); g.fillRect(W * 0.66, h * 0.52, W * 0.34, h * 0.04);
  g.fillStyle = main; g.fillRect(W * 0.7, h * 0.3, W * 0.17, h * 0.4);
  text(car.name.toUpperCase(), W * 0.79, h * 0.5, h * 0.15, car.ink, null, true, Math.PI / 2);
  text(car.num, W * 0.41, h * 0.5, h * 0.4, '#fff', '#111', false, Math.PI / 2);
  text(SPONSORS[car.id * 2], W * 0.09, h * 0.5, h * 0.09, '#fff', null, true, Math.PI / 2);
  g.restore();
}

let shared = null;
function carMats() {
  return (shared ??= {
    glass: new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.12, metalness: 0.6, side: THREE.DoubleSide }),
    black: new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.8 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.92 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xd8dbe0, roughness: 0.3, metalness: 0.8 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfdf8e4, emissive: 0xfff2c0, emissiveIntensity: 0.5, roughness: 0.3 }),
    tail: new THREE.MeshStandardMaterial({ color: 0xa30d0d, emissive: 0xff1a10, emissiveIntensity: 0.5, roughness: 0.4 }),
    yellow: new THREE.MeshStandardMaterial({ color: 0xffd400, roughness: 0.8 }),
  });
}

function wheelMesh(M) {
  const g = new THREE.Group();
  const cyl = (r, w, m, x = 0, seg = 22) => { const o = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, seg).rotateZ(Math.PI / 2), m); o.position.x = x; g.add(o); return o; };
  cyl(0.37, 0.3, M.tire);
  cyl(0.25, 0.012, M.rim, 0.152);
  for (let i = 0; i < 5; i++) {                  // прорези штампованного диска
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.01, 10).rotateZ(Math.PI / 2), M.black);
    const a = (i / 5) * Math.PI * 2;
    h.position.set(0.16, Math.cos(a) * 0.15, Math.sin(a) * 0.15); g.add(h);
  }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.29, 0.325, 26, 1, 0, 4.2).rotateY(Math.PI / 2), M.yellow);
  ring.position.x = 0.153; g.add(ring);
  mergeStatic(g);
  return g;
}

// Возвращает { group, body, wheels, crumple(k), repair(), setWheels(n) }
export function createCar(car, { low = false } = {}) {
  const M = carMats();
  const tex = canvasTex(low ? 1024 : 2048, low ? 1024 : 2048, (g, w, h) => drawLivery(g, w, h, car));
  const paint = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.32, metalness: 0.1, clearcoat: low ? 0 : 0.9, clearcoatRoughness: 0.12, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16 });
  const plain = new THREE.MeshStandardMaterial({ color: car.hex, roughness: 0.35, metalness: 0.1 });
  const group = new THREE.Group(), pivot = new THREE.Group(), body = new THREE.Group();
  group.add(pivot); pivot.add(body); body.position.y = -0.7;
  const st = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); st.add(m); return m; };
  const bg = bodyGeo();
  add(bg.shell, paint); add(bg.floor, M.black);
  const cab = cabin();
  add(cab.glass, M.glass); add(cab.roof, paint);
  for (const p of cab.pillars) add(p, plain);
  // сетка в окне водителя, арки, решётка, фары
  for (const s of [1, -1]) {
    for (const z of [1.5, -1.42]) {
      const arch = add(new THREE.CircleGeometry(0.47, 24, 0, Math.PI * 2).rotateY((s * Math.PI) / 2), M.black, s * 0.996, 0.42, z);
      arch.scale.y = 0.98;
    }
    const lamp = add(new THREE.BoxGeometry(0.34, 0.12, 0.05), M.lamp, s * 0.6, 0.5, 2.44); lamp.rotation.set(-0.5, s * 0.42, 0);
    const tail = add(new THREE.BoxGeometry(0.46, 0.14, 0.04), M.tail, s * 0.55, 0.78, -2.555); tail.rotation.x = 0.1;
    add(new THREE.BoxGeometry(0.05, 0.09, 1.7), M.black, s * 0.97, 0.19, 0);
  }
  add(new THREE.BoxGeometry(0.72, 0.16, 0.05), M.black, 0, 0.32, 2.52);
  add(new THREE.BoxGeometry(1.66, 0.04, 0.42), M.black, 0, 0.12, 2.42);        // сплиттер
  add(new THREE.BoxGeometry(1.5, 0.2, 0.06), M.black, 0, 0.42, -2.53);
  const sp = add(new THREE.BoxGeometry(1.74, 0.26, 0.035), M.black, 0, 1.12, -2.5); sp.rotation.x = -0.3;   // спойлер
  mergeStatic(st);
  body.add(st);
  const wheels = [];
  for (const [x, z] of [[1, 1.5], [-1, 1.5], [1, -1.42], [-1, -1.42]]) {
    const steer = new THREE.Group(), w = wheelMesh(M);
    steer.position.set(x * 0.87, 0.37, z);
    steer.rotation.y = x > 0 ? 0 : Math.PI;
    steer.add(w); body.add(steer);
    wheels.push({ steer, w, side: x, front: z > 0 });
  }
  group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // --- мятый кузов: вершины смещаются шумом от своего положения, стыки не расходятся
  const parts = [];
  st.traverse((o) => { if (o.isMesh) parts.push({ g: o.geometry, p: o.geometry.attributes.position.array.slice(), n: o.geometry.attributes.normal.array.slice() }); });
  const N3 = (x, y, z, k) => Math.sin(x * 5.1 + k) * Math.sin(y * 6.3 + k * 2.1) + Math.sin(z * 3.7 + k * 1.3) * Math.cos(x * 3.3 - z * 2.9 + k);
  let bent = false;
  return {
    group, pivot, body, wheels, paint, plain, car,
    crumple(seed) {
      bent = true;
      for (const { g, p } of parts) {
        const a = g.attributes.position;
        for (let i = 0; i < a.count; i++) {
          const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
          const nose = Math.max(0, z - 0.7) / 1.8, top = Math.max(0, y - 0.95) / 0.45;
          a.setXYZ(i,
            x * (1 - 0.07 * nose) + N3(x, y, z, seed) * (0.05 + 0.07 * nose) + 0.1 * top * Math.sin(seed),
            y - 0.2 * top + 0.1 * nose * Math.sin(x * 2 + seed) + N3(z, x, y, seed + 2) * 0.05,
            z - 0.42 * nose * nose - 0.16 * nose * N3(x, y, z, seed + 4) + N3(y, z, x, seed + 1) * 0.03);
        }
        a.needsUpdate = true;
        g.computeVertexNormals();
      }
      paint.color.set(0x9a9a9a); plain.color.multiplyScalar(0.6); paint.roughness = 0.7; paint.clearcoat = 0; paint.emissiveIntensity = 0;
    },
    repair() {
      if (!bent) return;
      bent = false;
      for (const { g, p, n } of parts) {
        g.attributes.position.array.set(p); g.attributes.normal.array.set(n);
        g.attributes.position.needsUpdate = g.attributes.normal.needsUpdate = true;
      }
      paint.color.set(0xffffff); plain.color.set(car.hex); paint.roughness = 0.32; paint.clearcoat = low ? 0 : 0.9; paint.emissiveIntensity = 0.16;
      wheels.forEach((w) => { w.steer.visible = true; w.steer.rotation.z = 0; });
    },
  };
}

// Летящие обломки: колесо, капот, куски кузова
export function createDebris(car) {
  const M = carMats(), out = [];
  const mat = new THREE.MeshStandardMaterial({ color: car.hex, roughness: 0.5, side: THREE.DoubleSide });
  const w = wheelMesh(M); out.push({ o: w, r: 0.37, wheel: true });
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.04, 1.1), mat); out.push({ o: hood, r: 0.05 });
  for (let i = 0; i < 6; i++) out.push({ o: new THREE.Mesh(new THREE.BoxGeometry(0.2 + (i % 3) * 0.16, 0.05, 0.3 + (i % 2) * 0.3), i % 3 ? mat : M.black), r: 0.05 });
  for (const d of out) { d.o.traverse((m) => { m.castShadow = true; }); d.o.visible = false; d.v = new THREE.Vector3(); d.w = new THREE.Vector3(); }
  return out;
}

// ================= Дым, огонь, искры, конфетти =================
export function createPuffs(max, { additive = false } = {}) {
  const g = new THREE.BufferGeometry();
  const P = new Float32Array(max * 3), C = new Float32Array(max * 4), Z = new Float32Array(max);
  g.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('col', new THREE.BufferAttribute(C, 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('size', new THREE.BufferAttribute(Z, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { k: { value: 600 }, hard: { value: 0 } },
    vertexShader: `attribute vec4 col; attribute float size; varying vec4 c; uniform float k;
      void main(){ c = col; vec4 p = modelViewMatrix * vec4(position,1.); gl_Position = projectionMatrix * p; gl_PointSize = min(420., size * k / -p.z); }`,
    fragmentShader: `varying vec4 c;
      void main(){ float d = length(gl_PointCoord - .5) * 2.; float a = smoothstep(1., ${additive ? '.0' : '.25'}, d); if (a < .01) discard; gl_FragColor = vec4(c.rgb, c.a * a);
      #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(g, mat);
  points.frustumCulled = false;
  const list = [];
  const col = new THREE.Color();
  return {
    points, mat, list,
    clear() { list.length = 0; },
    add(p, v, { color = 0xffffff, size = 1, grow = 1, life = 1, alpha = 0.6, g: grav = 0, drag = 1, floor = -1 } = {}) {
      if (list.length >= max) list.shift();
      col.set(color);
      list.push({ x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, r: col.r, g: col.g, b: col.b, size, grow, life, max: life, alpha, grav, drag, floor });
    },
    update(dt) {
      let n = 0;
      for (const q of list) {
        q.life -= dt;
        if (q.life <= 0) continue;
        const k = Math.exp(-q.drag * dt);
        q.vx *= k; q.vz *= k; q.vy = q.vy * k - q.grav * dt;
        q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.size += q.grow * dt;
        if (q.y < q.floor) { q.y = q.floor; q.vy *= -0.4; }
        const u = q.life / q.max;
        P[n * 3] = q.x; P[n * 3 + 1] = q.y; P[n * 3 + 2] = q.z;
        C[n * 4] = q.r; C[n * 4 + 1] = q.g; C[n * 4 + 2] = q.b; C[n * 4 + 3] = q.alpha * Math.min(1, u * 1.6) * Math.min(1, (1 - u) * 12 + 0.2);
        Z[n] = q.size;
        list[n++] = q;
      }
      list.length = n;
      g.setDrawRange(0, n);
      for (const a of Object.values(g.attributes)) a.needsUpdate = true;
    },
  };
}
