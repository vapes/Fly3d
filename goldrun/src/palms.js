// Пальмы: геометрия с цветами вершин (одна на вид — для InstancedMesh) и материал с покачиванием на ветру.
//  coconut — кокосовая: изогнутый ствол с кольцами, пышная крона из перистых листьев, кокосы;
//  fan     — вашингтония: высокий тонкий ствол, плотная веерная крона и «юбка» из сухих листьев;
//  young   — молодая: короткий толстый ствол, крона почти от земли.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const C = (h) => new THREE.Color(h);
function rng(seed) {
  let s = seed % 2147483647 || 1;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

// Сборщик треугольников с цветами
class Builder {
  constructor() { this.pos = []; this.col = []; }
  tri(a, b, c, ca, cb = ca, cc = cb) {
    this.pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    this.col.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  }
  quad(a, b, c, d, ca, cb = ca, cc = cb, cd = cc) { this.tri(a, b, c, ca, cb, cc); this.tri(a, c, d, ca, cc, cd); }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

// ---------- ствол ----------
// curve — CatmullRom; радиус сужается кверху, у земли «пятка»; кольца — полосы цвета.
function trunk(b, curve, { r0, r1, rings, colA, colB, radial = 7, rnd }) {
  const n = rings * 2;
  const frames = curve.computeFrenetFrames(n, false);
  const ringPts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const c = curve.getPointAt(t);
    let r = r0 + (r1 - r0) * Math.pow(t, 0.8);
    if (t < 0.06) r *= 1 + (0.06 - t) * 9;           // расширение у корня
    if (i % 2 === 1) r *= 1.07;                       // рубцы от старых листьев
    const N = frames.normals[i], B = frames.binormals[i];
    const ring = [];
    for (let k = 0; k < radial; k++) {
      const a = (k / radial) * Math.PI * 2;
      const rr = r * (1 + (rnd() - 0.5) * 0.06);
      ring.push(new THREE.Vector3().copy(c).addScaledVector(N, Math.cos(a) * rr).addScaledVector(B, Math.sin(a) * rr));
    }
    ringPts.push(ring);
  }
  for (let i = 0; i < n; i++) {
    const ca = i % 2 ? colA : colB;
    const cb = (i + 1) % 2 ? colA : colB;
    for (let k = 0; k < radial; k++) {
      const k2 = (k + 1) % radial;
      b.quad(ringPts[i][k], ringPts[i][k2], ringPts[i + 1][k2], ringPts[i + 1][k], ca, ca, cb, cb);
    }
  }
}

// ---------- перистый лист (кокосовая пальма) ----------
// Черешок дугой уходит наружу и вниз, по бокам — листочки, сложенные «галочкой» вниз.
function pinnateFrond(b, top, { az, elev, len, droop, width, leaflets, colBase, colTip, dead = false, rnd }) {
  const dir = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));       // горизонтальное направление
  const side = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));       // поперёк листа
  const up = new THREE.Vector3(0, 1, 0);
  const P = (t) => new THREE.Vector3().copy(top)
    .addScaledVector(dir, Math.cos(elev) * len * t)
    .addScaledVector(up, Math.sin(elev) * len * t - droop * len * t * t);
  const T = (t) => new THREE.Vector3().copy(dir).multiplyScalar(Math.cos(elev)).addScaledVector(up, Math.sin(elev) - 2 * droop * t).normalize();
  const fold = dead ? 1.0 : 0.45 + rnd() * 0.2;  // насколько листочки опущены
  const step = 1 / leaflets;
  // черешок
  for (let i = 0; i < leaflets; i++) {
    const t0 = i * step, t1 = (i + 1) * step;
    const w = 0.07 * (1 - t0 * 0.8);
    const a = P(t0), c = P(t1);
    b.quad(a.clone().addScaledVector(side, -w), a.clone().addScaledVector(side, w), c.clone().addScaledVector(side, w * 0.8), c.clone().addScaledVector(side, -w * 0.8), colBase, colBase, colBase);
  }
  for (let i = 1; i < leaflets; i++) {
    const t = i * step;
    if (t < 0.12) continue;                                  // у основания листа нет
    const base = P(t), base2 = P(Math.min(1, t + step * 0.9)), tg = T(t);
    const shape = Math.sin(Math.PI * Math.min(1, (t - 0.08) / 0.95)) ** 0.6; // шире всего в середине
    const ll = width * shape * (0.85 + rnd() * 0.3);
    const tint = colBase.clone().lerp(colTip, t * 0.9 + rnd() * 0.15);
    const tipTint = tint.clone().lerp(colTip, 0.5);
    for (const s of [1, -1]) {
      // листочек отходит вбок, вперёд по черешку и вниз
      const d = new THREE.Vector3().copy(side).multiplyScalar(s * Math.cos(fold)).addScaledVector(up, -Math.sin(fold)).addScaledVector(tg, 0.55).normalize();
      const mid = base.clone().addScaledVector(d, ll * 0.5);
      const tip = base.clone().addScaledVector(d, ll).addScaledVector(up, -ll * 0.18);
      // два треугольника: листочек слегка изгибается вниз
      b.tri(base, base2, mid, tint, tint, tint);
      b.tri(mid, base2, tip, tint, tint, tipTint);
    }
  }
}

// ---------- веерный лист (вашингтония) ----------
function fanFrond(b, top, { az, elev, len, spread, rays, colBase, colTip, rnd }) {
  const dir = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az));
  const side = new THREE.Vector3(Math.sin(az), 0, Math.cos(az));
  const up = new THREE.Vector3(0, 1, 0);
  // черешок
  const pet = len * 0.45;
  const hub = new THREE.Vector3().copy(top).addScaledVector(dir, Math.cos(elev) * pet).addScaledVector(up, Math.sin(elev) * pet);
  b.quad(top.clone().addScaledVector(side, -0.06), top.clone().addScaledVector(side, 0.06), hub.clone().addScaledVector(side, 0.05), hub.clone().addScaledVector(side, -0.05), colBase);
  // лучи веера в плоскости, наклонённой вдоль черешка
  const fwd = new THREE.Vector3().copy(dir).multiplyScalar(Math.cos(elev * 0.6)).addScaledVector(up, Math.sin(elev * 0.6)).normalize();
  const R = len * 0.6;
  let prev = null;
  for (let i = 0; i <= rays; i++) {
    const a = -spread / 2 + (spread * i) / rays;
    const d = new THREE.Vector3().copy(fwd).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)).normalize();
    const mid = hub.clone().addScaledVector(d, R * 0.55).addScaledVector(up, R * 0.05);
    const tip = hub.clone().addScaledVector(d, R * (0.9 + rnd() * 0.2)).addScaledVector(up, -R * (0.25 + rnd() * 0.25)); // кончики свисают
    if (prev) {
      const cA = colBase.clone().lerp(colTip, 0.3 + rnd() * 0.2);
      const cT = colTip.clone().lerp(colBase, rnd() * 0.3);
      b.tri(hub, prev.mid, mid, colBase, cA, cA);
      b.tri(prev.mid, prev.tip, mid, cA, cT, cA);
      b.tri(mid, prev.tip, tip, cA, cT, cT);
    }
    prev = { mid, tip };
  }
}

// «Юбка» из сухих листьев под кроной вашингтонии: много узких свисающих полос в два слоя
function skirt(b, top, { h, r, rnd, strips = 34 }) {
  const up = new THREE.Vector3(0, 1, 0);
  for (let layer = 0; layer < 2; layer++) {
    for (let i = 0; i < strips; i++) {
      const a = (i / strips) * Math.PI * 2 + layer * 0.09 + rnd() * 0.1;
      const out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
      const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      const len = h * (0.7 + rnd() * 0.5) * (layer ? 0.8 : 1);
      const root = new THREE.Vector3().copy(top).addScaledVector(out, r * 0.35).addScaledVector(up, -layer * 0.5);
      const mid = root.clone().addScaledVector(out, r * (0.45 + rnd() * 0.2)).addScaledVector(up, -len * 0.45);
      const tip = root.clone().addScaledVector(out, r * (0.55 + rnd() * 0.35)).addScaledVector(up, -len);
      const w = 0.2 + rnd() * 0.12;
      const c0 = C(0x6e5638).offsetHSL(0, -0.05, (rnd() - 0.5) * 0.08), c1 = C(0x9a8462).offsetHSL(0, -0.1, (rnd() - 0.5) * 0.1);
      b.quad(root.clone().addScaledVector(side, -w), root.clone().addScaledVector(side, w), mid.clone().addScaledVector(side, w * 0.9), mid.clone().addScaledVector(side, -w * 0.9), c0, c0, c1, c1);
      b.tri(mid.clone().addScaledVector(side, -w * 0.9), mid.clone().addScaledVector(side, w * 0.9), tip, c1, c1, c1.clone().multiplyScalar(0.85));
    }
  }
}

function coconuts(b, top, rnd, col) {
  for (let i = 0; i < 4 + Math.floor(rnd() * 3); i++) {
    const a = rnd() * Math.PI * 2;
    const c = new THREE.Vector3(top.x + Math.cos(a) * 0.38, top.y - 0.35 - rnd() * 0.3, top.z + Math.sin(a) * 0.38);
    const g = new THREE.IcosahedronGeometry(0.24, 0).translate(c.x, c.y, c.z).toNonIndexed();
    const p = g.attributes.position.array;
    for (let k = 0; k < p.length; k += 9) b.tri(new THREE.Vector3(p[k], p[k + 1], p[k + 2]), new THREE.Vector3(p[k + 3], p[k + 4], p[k + 5]), new THREE.Vector3(p[k + 6], p[k + 7], p[k + 8]), col);
  }
}

// kind: coconut | fan | young
export function palmGeometry(kind, seed = 1, { low = false } = {}) {
  const rnd = rng(seed * 7919 + 13);
  const b = new Builder();
  const green = C(0x2f6a2c), greenTip = C(0x9fbf45), dry = C(0x8a6a3c), dryTip = C(0xc9a46a);
  const leafl = low ? 12 : 20;
  if (kind === 'coconut') {
    const h = 8.5 + rnd() * 2.5;
    const lean = 1.4 + rnd() * 1.6;
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      // изгиб: сначала в сторону, к верху выпрямляется
      pts.push(new THREE.Vector3(lean * Math.sin(t * Math.PI * 0.55), t * h, lean * 0.15 * Math.sin(t * 3.0)));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    trunk(b, curve, { r0: 0.26, r1: 0.16, rings: low ? 8 : 14, colA: C(0x8a8174), colB: C(0x6a6158), rnd });
    const top = curve.getPointAt(1);
    const n = low ? 10 : 15;
    for (let i = 0; i < n; i++) {
      const upper = i < n * 0.4;
      pinnateFrond(b, top, {
        az: (i / n) * Math.PI * 2 * 2.618 + rnd() * 0.3,               // золотой угол — без рядов
        elev: upper ? 0.55 + rnd() * 0.35 : -0.05 + rnd() * 0.35,
        len: 3.6 + rnd() * 1.3, droop: upper ? 0.55 : 0.75 + rnd() * 0.3,
        width: 1.2 + rnd() * 0.35, leaflets: leafl,
        colBase: green.clone().offsetHSL((rnd() - 0.5) * 0.04, 0, (rnd() - 0.5) * 0.06), colTip: greenTip, rnd,
      });
    }
    for (let i = 0; i < 2; i++) {
      pinnateFrond(b, top.clone().add(new THREE.Vector3(0, -0.2, 0)), { az: rnd() * 6.28, elev: -1.0 - rnd() * 0.3, len: 2.8, droop: 0.2, width: 0.7, leaflets: leafl >> 1, colBase: dry, colTip: dryTip, dead: true, rnd });
    }
    coconuts(b, top, rnd, C(0x5b4a22));
  } else if (kind === 'fan') {
    const h = 14 + rnd() * 5;
    const pts = [];
    const sway = (rnd() - 0.5) * 0.8;
    for (let i = 0; i <= 5; i++) { const t = i / 5; pts.push(new THREE.Vector3(sway * t * t, t * h, sway * 0.3 * t)); }
    const curve = new THREE.CatmullRomCurve3(pts);
    trunk(b, curve, { r0: 0.3, r1: 0.2, rings: low ? 10 : 22, colA: C(0x8f8578), colB: C(0x77706a), radial: 6, rnd });
    const top = curve.getPointAt(1);
    skirt(b, top.clone().add(new THREE.Vector3(0, -0.35, 0)), { h: 3.0, r: 1.0, rnd, strips: low ? 20 : 34 });
    const n = low ? 8 : 12;
    for (let i = 0; i < n; i++) {
      const upper = i < n * 0.45;
      fanFrond(b, top, {
        az: (i / n) * Math.PI * 2 * 2.618 + rnd() * 0.3,
        elev: upper ? 0.95 + rnd() * 0.4 : 0.15 + rnd() * 0.35,
        len: 3.0 + rnd() * 0.6, spread: 2.5 + rnd() * 0.3, rays: low ? 9 : 14,
        colBase: C(0x4a7a34).offsetHSL(0, 0, (rnd() - 0.5) * 0.06), colTip: C(0xa6c45a), rnd,
      });
    }
  } else {
    // молодая пальма: короткий толстый ствол
    const h = 2.2 + rnd() * 1.2;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.1, h * 0.5, 0), new THREE.Vector3(0.25, h, 0.05)]);
    trunk(b, curve, { r0: 0.4, r1: 0.32, rings: 5, colA: C(0x7c7264), colB: C(0x5f574d), rnd });
    const top = curve.getPointAt(1);
    const n = low ? 9 : 13;
    for (let i = 0; i < n; i++) {
      pinnateFrond(b, top, {
        az: (i / n) * Math.PI * 2 * 2.618 + rnd() * 0.3,
        elev: 0.75 + rnd() * 0.55, len: 2.6 + rnd() * 0.9, droop: 0.6 + rnd() * 0.3,
        width: 0.95, leaflets: leafl - 4, colBase: C(0x346f2c), colTip: C(0xa8c84a), rnd,
      });
    }
  }
  return b.geometry();
}

// Материал с покачиванием: смещение растёт с квадратом высоты, фаза — от позиции экземпляра.
export function palmMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  const uTime = { value: 0 };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        float hh = max(transformed.y - 1.5, 0.0);
        vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float ph = ip.x * 0.07 + ip.z * 0.13;
        float w = sin(uTime * 1.1 + ph) + 0.35 * sin(uTime * 2.9 + ph * 1.7);
        float k = 0.0016 * hh * hh;
        transformed.x += w * k;
        transformed.z += w * k * 0.5;
        // листья трепещут сильнее ствола
        float leaf = smoothstep(1.2, 3.0, length(transformed.xz));
        transformed.y += sin(uTime * 4.3 + ph * 3.0 + transformed.x * 1.7) * 0.04 * leaf;
      }`);
  };
  mat.userData.uTime = uTime;
  return mat;
}

export function mergePalm(geos) { return mergeGeometries(geos, false); }
