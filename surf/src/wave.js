// Волна в системе отсчёта серфера: форма почти неподвижна, вода «течёт» сквозь неё в шейдере.
// Гребень идёт вдоль X (серфер едет в +X), волна катится на камеру (+Z). Сечение (z, y) задано
// контрольными точками для нескольких стадий: пологое плечо → крутая стенка → козырёк → труба → пена.
import * as THREE from 'three';
import { SKY_GLSL } from './sky.js';

export const H0 = 3;            // высота, для которой построена сетка; дальше — масштаб по Y и Z
const TROUGH = 3, TOP = 8;      // между этими точками сечения ездит серфер
export const TIP = 10;

//        0        1       2      3 подошва    4          5          6          7          8 верх     9 козырёк   10 кромка   11         12 гребень  13         14        15      16
const ST = [
  { x: 60, f: 0, p: [[130, 0], [14, 0], [6, 0], [3.6, .02], [2.7, .06], [1.9, .13], [1.3, .21], [.8, .28], [.4, .32], [.2, .335], [0, .34], [-.2, .335], [-.6, .31], [-1.7, .2], [-4, .05], [-14, 0], [-130, 0]] },
  { x: 24, f: 0, p: [[130, 0], [13, 0], [5, 0], [3.1, .02], [2.2, .1], [1.5, .22], [.95, .38], [.55, .52], [.28, .6], [.14, .63], [0, .64], [-.15, .635], [-.5, .58], [-1.5, .36], [-3.8, .07], [-14, 0], [-130, 0]] },
  { x: 5, f: .0, p: [[130, 0], [12, 0], [4, -.01], [2.3, -.03], [1.5, .05], [.92, .22], [.56, .45], [.34, .69], [.22, .87], [.17, .95], [.1, 1], [0, 1.015], [-.3, .98], [-1.2, .65], [-3.4, .13], [-14, 0], [-130, 0]] },
  { x: -1, f: .1, p: [[130, 0], [12, 0], [4, -.01], [2.3, -.05], [1.35, .01], [.74, .17], [.4, .4], [.27, .66], [.32, .88], [.5, .985], [.74, .96], [.6, 1.055], [.15, 1.09], [-1, .74], [-3.2, .15], [-14, 0], [-130, 0]] },
  { x: -5, f: .25, p: [[130, 0], [12, 0], [4, -.01], [2.5, -.05], [1.35, -.02], [.62, .12], [.24, .37], [.15, .67], [.42, .96], [1.05, .95], [1.55, .5], [1.42, .86], [.55, 1.14], [-.9, .78], [-3, .16], [-14, 0], [-130, 0]] },
  { x: -8.5, f: .7, p: [[130, 0], [12, 0], [4.4, -.01], [2.7, -.04], [1.4, -.02], [.62, .1], [.24, .34], [.2, .62], [.55, .9], [1.3, .75], [1.9, .02], [1.75, .6], [.7, 1.05], [-.8, .74], [-2.9, .17], [-14, 0], [-130, 0]] },
  { x: -18, f: 1, p: [[130, 0], [12, 0], [5, 0], [3.5, .03], [3.1, .2], [2.8, .36], [2.4, .48], [2, .55], [1.6, .6], [1.3, .63], [1, .65], [.7, .66], [.2, .64], [-1, .5], [-3, .15], [-14, 0], [-130, 0]] },
  { x: -70, f: .8, p: [[130, 0], [12, 0], [6, 0], [4.4, .02], [4, .1], [3.6, .18], [3.2, .24], [2.8, .27], [2.3, .3], [1.9, .31], [1.4, .31], [1, .31], [.4, .29], [-1, .2], [-3.4, .08], [-14, 0], [-130, 0]] },
];
const N_PT = ST[0].p.length;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

function stageAt(x) {
  if (x >= ST[0].x) return [0, 0, 0];
  for (let i = 1; i < ST.length; i++) {
    if (x >= ST[i].x) {
      const k = (ST[i - 1].x - x) / (ST[i - 1].x - ST[i].x);
      return [i - 1, i, k * k * (3 - 2 * k)];
    }
  }
  return [ST.length - 1, ST.length - 1, 0];
}
const cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
// Точка сечения в долях высоты: x — вдоль волны от начала трубы, u ∈ [0, 16]
export function section(x, u, out = [0, 0]) {
  const [a, b, k] = stageAt(x);
  const i = clamp(Math.floor(u), 0, N_PT - 2), t = u - i;
  const A = ST[a].p, B = ST[b].p;
  for (let c = 0; c < 2; c++) {
    const g = (j) => { j = clamp(j, 0, N_PT - 1); return A[j][c] + (B[j][c] - A[j][c]) * k; };
    // далеко от волны шаг точек резко растёт — там сплайн выбрасывает, берём прямую
    out[c] = i < 2 || i > 13 ? g(i) + (g(i + 1) - g(i)) * t : cr(g(i - 1), g(i), g(i + 1), g(i + 2), t);
  }
  return out;
}
const foamAt = (x) => { const [a, b, k] = stageAt(x); return ST[a].f + (ST[b].f - ST[a].f) * k; };

// Тайловая текстура: RG — уклон ряби, B — шум, A — пенная сетка
function waterTexture(n = 256) {
  const lattice = (per, s) => {
    const v = new Float32Array(per * per);
    let a = s;
    for (let i = 0; i < v.length; i++) { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; v[i] = a / 2 ** 32; }
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const g = (i, j) => v[(((j % per) + per) % per) * per + (((i % per) + per) % per)];
      const p = g(xi, yi) + (g(xi + 1, yi) - g(xi, yi)) * sx, q = g(xi, yi + 1) + (g(xi + 1, yi + 1) - g(xi, yi + 1)) * sx;
      return p + (q - p) * sy;
    };
  };
  const oct = [4, 8, 16, 32, 64].map((p, i) => [p, lattice(p, 77 + i * 991), 0.5 ** i]);
  const h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    let s = 0, w = 0;
    for (const [p, f, a] of oct) { s += f(x / n * p, y / n * p) * a; w += a; }
    h[y * n + x] = s / w;
  }
  // пена: границы ячеек Вороного двух масштабов
  const cells = (per, s) => {
    const pts = []; let a = s;
    const rnd = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 2 ** 32; };
    for (let i = 0; i < per * per; i++) pts.push([rnd(), rnd()]);
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y); let d1 = 9, d2 = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const c = pts[((yi + j + per) % per) * per + ((xi + i + per) % per)];
        const d = Math.hypot(xi + i + c[0] - x, yi + j + c[1] - y);
        if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
      }
      return d2 - d1;
    };
  };
  const c1 = cells(9, 5), c2 = cells(21, 9);
  const data = new Uint8Array(n * n * 4);
  const at = (x, y) => h[((y + n) % n) * n + ((x + n) % n)];
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4, wob = (at(x, y) - 0.5) * 1.6;
    const px = x / n + wob * 0.05, py = y / n + (at(y, x) - 0.5) * 0.08;
    const w = Math.min(c1(px * 9, py * 9), 0.35 + c2(px * 21, py * 21) * 0.8);
    data[o] = clamp(128 + (at(x + 1, y) - at(x - 1, y)) * 1500, 0, 255);
    data[o + 1] = clamp(128 + (at(x, y + 1) - at(x, y - 1)) * 1500, 0, 255);
    data[o + 2] = clamp((at(x, y) - 0.2) / 0.6 * 255, 0, 255);
    data[o + 3] = clamp((1 - w * 1.7) * 255, 0, 255);
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */`
attribute float aS, aFoam, aThin, aRise;
uniform sampler2D uTex; uniform vec2 uFlow; uniform float uTime;
varying vec3 vW, vN; varying vec2 vUv; varying float vFoam, vThin, vRise;
void main() {
  vUv = vec2(position.x, aS) - uFlow;
  vFoam = aFoam; vThin = aThin; vRise = aRise;
  vec3 n = normalize(normalMatrix2 * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  float k = texture2D(uTex, vUv * 0.045).b + 0.6 * texture2D(uTex, vUv * 0.13 + uTime * 0.03).b - 0.8;
  w.xyz += n * k * (aFoam * aFoam * 1.5 * aRise + 0.12);
  w.y += (sin(w.x * 0.11 + uTime * 0.7) + sin(w.z * 0.16 - w.x * 0.05 + uTime)) * 0.16 * smoothstep(8.0, 40.0, abs(w.z));
  vW = w.xyz; vN = n;
  gl_Position = projectionMatrix * viewMatrix * w;
}`.replace('normalMatrix2', 'mat3(modelMatrix)');
const FRAG = /* glsl */`
uniform sampler2D uTex; uniform float uTime;
varying vec3 vW, vN; varying vec2 vUv; varying float vFoam, vThin, vRise;
${SKY_GLSL}
void main() {
  vec3 V = normalize(cameraPosition - vW);
  float dist = length(cameraPosition - vW);
  vec3 N = normalize(vN);
  if (dot(N, V) < 0.0) N = -N;
  vec3 T = normalize(vec3(1.0, 0.0, 0.0) - N * N.x), S = cross(N, T);
  vec4 a = texture2D(uTex, vUv * vec2(0.16, 0.11)), b = texture2D(uTex, vUv.yx * 0.041 + uTime * 0.008), c = texture2D(uTex, vUv * 0.55 + uTime * 0.02);
  vec2 g = (a.rg - 0.5) * 0.9 + (b.rg - 0.5) * 1.0 + (c.rg - 0.5) * 0.45;
  g *= mix(1.0, 0.35, smoothstep(20.0, 160.0, dist));
  vec3 Nb = normalize(N - T * g.x * 0.55 - S * g.y * 0.55);

  float up = clamp(vRise, 0.0, 1.0);
  float fr = 0.02 + 0.98 * pow(1.0 - max(dot(Nb, V), 0.0), 5.0);
  vec3 R = reflect(-V, Nb); R.y = abs(R.y);
  vec3 refl = skyColor(R, 0.0);

  // толща: тёмная у подошвы, бирюзовая вверху, светится там, где тонко и солнце за волной
  vec3 body = mix(vec3(0.004, 0.065, 0.10), vec3(0.008, 0.27, 0.29), smoothstep(0.0, 0.85, up + (b.b - 0.5) * 0.25));
  float back = pow(max(dot(-V, SUN), 0.0), 2.0);
  body += vec3(0.05, 0.62, 0.46) * vThin * (0.28 + 0.9 * back) * (0.75 + 0.5 * a.b);
  body += vec3(0.02, 0.10, 0.09) * max(dot(Nb, SUN), 0.0);
  vec3 col = mix(body, refl, fr * 0.85);
  col += vec3(1.0, 0.82, 0.55) * pow(max(dot(R, SUN), 0.0), 260.0) * 5.0;

  // пена: прожилки, которые утягивает вверх по стенке, и сплошная белая вода у трубы
  float web = texture2D(uTex, vUv * vec2(0.21, 0.075)).a;
  float web2 = texture2D(uTex, vUv * vec2(0.52, 0.27) + 0.37).a;
  float lace = smoothstep(0.62, 1.0, web * 0.72 + web2 * 0.36) * (0.16 + 0.5 * up) * mix(1.0, 0.3, smoothstep(-3.0, 9.0, vW.x)) * smoothstep(0.3, 0.75, b.b + up * 0.15);
  float solid = smoothstep(0.35, 0.8, vFoam * 1.15 + (web2 - 0.45) * 0.45 + (a.b - 0.5) * 0.5);
  float foam = clamp(max(lace, solid) * mix(1.0, 0.5, smoothstep(50.0, 200.0, dist)), 0.0, 1.0);
  float lit = 0.55 + 0.35 * Nb.y + 0.35 * max(dot(Nb, SUN), 0.0) + (c.b - 0.5) * 0.35 + (a.b - 0.5) * 0.3;
  vec3 fc = mix(vec3(0.34, 0.55, 0.66), vec3(1.0, 0.94, 0.86), clamp(lit, 0.0, 1.0));
  col = mix(col, fc, foam);

  vec3 dir = normalize(vec3(-V.x, 0.015, -V.z));
  col = mix(col, skyColor(dir, 0.0), 1.0 - exp(-pow(dist / 210.0, 2.0)));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Wave {
  constructor(low) {
    const xs = [], cols = low ? 120 : 200, sub = low ? 6 : 10;
    for (let i = 0; i <= cols; i++) { const k = (i / cols) * 2 - 1; xs.push(Math.sign(k) * (Math.abs(k) * 22 + Math.abs(k) ** 5 * 380) - 3); }
    const us = [];
    for (let i = 0; i < N_PT - 1; i++) {
      const n = i === 0 || i === N_PT - 2 ? 12 : i >= 3 && i <= 13 ? sub : 5;
      for (let j = 0; j < n; j++) { const t = j / n; us.push(i + (i === 0 ? 1 - (1 - t) ** 2.4 : i === N_PT - 2 ? t ** 2.4 : t)); }
    }
    us.push(N_PT - 1);
    const W = us.length, pos = [], aS = [], aF = [], aT = [], aR = [], idx = [], q = [0, 0];
    for (const x of xs) {
      let s = 0, pz = 0, py = 0;
      const row = [];
      const foam = foamAt(x);
      us.forEach((u, j) => {
        section(x, u, q);
        const z = q[0] * H0, y = q[1] * H0;
        if (j) s += Math.hypot(z - pz, y - py);
        pz = z; py = y; row.push(s);
        pos.push(x, y, z);
        const bump = Math.max(0, 1 - Math.abs(u - 8.5) / 6.5);
        // пена: кромка козырька, верх гребня рядом с трубой, место падения козырька
        const near = clamp((4 - x) / 5, 0, 1);
        const lip = Math.exp(-((u - 10.3) ** 2) / 0.35) * near;
        const land = u < 5 && u > 1.5 ? clamp((-5.5 - x) / 5, 0, 1) * Math.exp(-((u - 3.4) ** 2) / 1.6) : 0;
        const inside = u > 4.5 && u < 9.5 && x > -17 ? 0.25 : 1;     // внутри трубы чисто
        aF.push(clamp(Math.max(foam * Math.min(1, bump * 2.2) * inside, lip * 0.95, land), 0, 1));
        aT.push(clamp(Math.exp(-((u - 9.3) ** 2) / 4.5) * clamp((26 - x) / 22, 0.12, 1), 0, 1));
        aR.push(q[1]);
      });
      // нормируем длину дуги, чтобы текстура совпадала у подошвы во всех столбцах
      const base = row[us.findIndex((u) => u >= 3)];
      for (const v of row) aS.push(v - base);
    }
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < W - 1; j++) {
      const a = i * W + j, b = a + W;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 1));
    g.setAttribute('aFoam', new THREE.Float32BufferAttribute(aF, 1));
    g.setAttribute('aThin', new THREE.Float32BufferAttribute(aT, 1));
    g.setAttribute('aRise', new THREE.Float32BufferAttribute(aR, 1));
    g.setIndex(idx); g.computeVertexNormals();
    this.uniforms = { uTex: { value: waterTexture() }, uFlow: { value: new THREE.Vector2() }, uTime: { value: 0 } };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, side: THREE.DoubleSide }));
    this.mesh.frustumCulled = false;
    this.H = H0; this.bx = 0;       // высота волны, м; сдвиг трубы вперёд, м
  }
  update(dt, speed) {
    const f = this.uniforms.uFlow.value;
    // в шейдере шум берётся в масштабах, кратных 0.001, — период 1000 м не даёт скачка
    f.x = (f.x - speed * dt) % 1000; f.y = (f.y + 3.2 * dt) % 1000;
    this.uniforms.uTime.value = (this.uniforms.uTime.value + dt) % 1000;
    this.mesh.scale.set(1, this.H / H0, this.H / H0);
    this.mesh.position.x = this.bx;
  }
  // Точка поверхности в мире: x и u
  at(x, u, out) { const q = section(x - this.bx, u, this._q ??= [0, 0]); return out.set(x, q[1] * this.H, q[0] * this.H); }
  // Где серфер: v = 0 подошва, 1 верх стенки
  face(x, v, out) { return this.at(x, TROUGH + (TOP - TROUGH) * v, out); }
  frame(x, v, P, S, N) {
    const a = this._a ??= new THREE.Vector3(), b = this._b ??= new THREE.Vector3();
    this.face(x, v, P);
    this.face(x, Math.min(1.1, v + 0.03), a); this.face(x, v - 0.03, b);
    S.subVectors(a, b).normalize();
    this.face(x + 0.3, v, a); this.face(x - 0.3, v, b);
    a.sub(b); N.crossVectors(a, S);
    N.y = Math.max(N.y, 0.18 * N.z); N.normalize();          // под козырьком доска не опрокидывается
  }
  // Высота воды перед стенкой — для падения
  heightAt(x, z) {
    const q = this._h ??= [0, 0];
    let pz = 1e9, py = 0; const t = z / this.H;
    for (let u = 1; u <= TOP; u += 0.5) {
      section(x - this.bx, u, q);
      if (q[0] <= t) return (pz > 1e8 ? q[1] : py + (q[1] - py) * (pz - t) / (pz - q[0] || 1)) * this.H;
      pz = q[0]; py = q[1];
    }
    return py * this.H;
  }
}
