// Волна в системе отсчёта серфера: форма почти неподвижна, вода «течёт» сквозь неё в шейдере.
// Гребень идёт вдоль X (серфер едет в +X), волна катится на камеру (+Z). Сечение (z, y) задано
// контрольными точками для нескольких стадий: пологое плечо → крутая стенка → козырёк → труба → пена.
import * as THREE from 'three';
import { SKY, SKY_GLSL, SUN } from './sky.js';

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

// Тайловая карта воды, печётся на видеокарте один раз: RG — уклон ряби, B — высота, A — структура пены
function waterTexture(renderer, n) {
  const rt = new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, anisotropy: 8 });
  const mat = new THREE.ShaderMaterial({
    depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */`precision highp float; varying vec2 vU;
uvec2 pcg(uvec2 v){ v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
vec2 h2(ivec2 p, int per, int s){ p = ((p % per) + per) % per; return vec2(pcg(uvec2(p + s * 131))) / 4294967295.0; }
float gn(vec2 p, int per, int s){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f*f*f*(f*(f*6.0-15.0)+10.0); float r[4];
  for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); float a = h2(i + o, per, s).x * 6.2831853; r[k] = dot(vec2(cos(a), sin(a)), f - vec2(o)); }
  return mix(mix(r[0], r[1], u.x), mix(r[2], r[3], u.x), u.y) * 1.5; }
float height(vec2 u){ // острые гребешки, широкие ложбины
  vec2 w = u + 0.018 * vec2(gn(u * 5.0, 5, 11), gn(u * 5.0, 5, 12)); float s = 0.0, a = 0.5, t = 0.0; int p = 4;
  for (int o = 0; o < 6; o++) { float q = gn(w * float(p), p, o); s += a * (o < 4 ? 1.0 - 1.7 * sqrt(q * q + 0.012) : 0.5 + q); t += a; a *= 0.53; p *= 2; }
  return s / t; }
vec2 wor(vec2 p, int per, int s){ ivec2 i = ivec2(floor(p)); vec2 f = fract(p); float a = 9.0, b = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 d = vec2(x, y) + h2(i + ivec2(x, y), per, s) - f; float q = dot(d, d); if (q < a) { b = a; a = q; } else b = min(b, q); }
  return sqrt(vec2(a, b)); }
float foam(vec2 u){ // рваная сеть: перемычки между пузырями нескольких размеров
  vec2 w = u + 0.03 * vec2(gn(u * 6.0, 6, 31), gn(u * 6.0, 6, 32)) + 0.010 * vec2(gn(u * 22.0, 22, 33), gn(u * 22.0, 22, 34));
  float r = 0.0, a = 0.46; int p = 7;
  for (int o = 0; o < 4; o++) { vec2 q = wor(w * float(p), p, 50 + o); r += a * (1.0 - smoothstep(0.0, 0.55, q.y - q.x)); a *= 0.62; p = p * 2 + 1; }
  float big = 0.5 + gn(u * 5.0, 5, 71) + 0.5 * gn(u * 11.0, 11, 72);
  return clamp(r * 0.62 + big * 0.42, 0.0, 1.0); }
void main(){ float e = 1.0 / ${n}.0, h = height(vU);
  gl_FragColor = vec4((height(vU + vec2(e, 0.0)) - h) / e, (height(vU + vec2(0.0, e)) - h) / e, h, foam(vU)); }` });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sc = new THREE.Scene(), q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  q.frustumCulled = false; sc.add(q); renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.setRenderTarget(null); mat.dispose();
  return rt.texture;
}

const VERT = /* glsl */`
attribute float aS, aFoam, aThin, aRise, aShade, aLip;
uniform sampler2D uTex; uniform vec2 uFlow; uniform float uTime;
varying vec3 vW, vN; varying vec2 vUv; varying float vFoam, vThin, vRise, vShade, vLip;
void main() {
  vUv = vec2(position.x, aS) - uFlow;
  vFoam = aFoam; vThin = aThin; vRise = aRise; vShade = aShade; vLip = aLip;
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.0);
  float k = textureLod(uTex, vUv * 0.045, 2.0).b - 0.55;
  float k2 = textureLod(uTex, vUv * 0.16 + uTime * 0.03, 2.0).b - 0.55;
  w.xyz += n * ((k * 2.4 + k2 * 1.5) * aFoam * aFoam * smoothstep(0.0, 0.35, aRise) * (1.0 - 0.93 * smoothstep(0.05, 0.4, aLip + aThin * 0.35)) + k * 0.24 * (1.0 - aLip) + k2 * 0.05);
  float far = smoothstep(8.0, 40.0, abs(w.z));
  w.y += (sin(w.x * 0.11 + uTime * 0.7) + sin(w.z * 0.16 - w.x * 0.05 + uTime) + 0.6 * sin(w.x * 0.31 + w.z * 0.22 - uTime * 1.3)) * 0.17 * far;
  vW = w.xyz; vN = n;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const FRAG = /* glsl */`
uniform sampler2D uTex; uniform float uTime; uniform vec4 uRider;
varying vec3 vW, vN; varying vec2 vUv; varying float vFoam, vThin, vRise, vShade, vLip;
${SKY_GLSL}
void main() {
  vec3 toCam = cameraPosition - vW; float dist = length(toCam); vec3 V = toCam / dist;
  // кромка козырька рвётся на нити
  vec4 thread = texture2D(uTex, vUv * vec2(0.42, 0.10));
  if (vLip * 0.95 + (thread.b - 0.55) * 0.9 + (thread.a - 0.5) * 0.5 > 0.98) discard;

  vec3 N = normalize(vN); if (dot(N, V) < 0.0) N = -N;
  vec3 T = normalize(vec3(1.0, 0.0, 0.0) - N * N.x), S = cross(N, T);
  vec4 a = texture2D(uTex, vUv * vec2(0.055, 0.075)), b = texture2D(uTex, vUv.yx * 0.021 + uTime * 0.005),
       c = texture2D(uTex, vUv * vec2(0.23, 0.29) + uTime * 0.016), d = texture2D(uTex, vUv.yx * 0.83 - uTime * 0.05);
  float up = clamp(vRise, 0.0, 1.0), calm = mix(1.0, 0.55, smoothstep(0.1, 0.6, up));
  vec2 g = (b.rg * 0.026 + a.rg * 0.030 * calm + c.rg * 0.017 * calm + d.gr * 0.007 * calm) * mix(1.0, 0.5, smoothstep(15.0, 120.0, dist));

  // ---- пена ----
  vec2 fu = mix(vUv * vec2(0.075, 0.085), vUv * vec2(0.10, 0.042), smoothstep(0.05, 0.35, up));
  float f1 = texture2D(uTex, fu).a, f2 = texture2D(uTex, vUv * vec2(0.27, 0.21) + 0.37).a, f3 = texture2D(uTex, vUv * 0.9 + 0.11).a;
  float ft = f1 * 0.55 + f2 * 0.28 + f3 * 0.17;
  float near = 1.0 - smoothstep(-6.0, 14.0, vW.x);
  float cov = max(vFoam * 0.92, (0.10 + 0.25 * near) * smoothstep(0.02, 0.4, up) + 0.14 * smoothstep(0.45, 0.8, b.b));
  float foam = smoothstep(0.93 - cov, 1.10 - cov * 0.92, ft);
  float veil = smoothstep(0.70 - cov, 1.25 - cov, ft) * 0.75;     // пузырьки под поверхностью
  foam *= mix(1.0, 0.6, smoothstep(60.0, 250.0, dist));

  vec3 Nw = normalize(N - (T * g.x + S * g.y) * mix(1.0, 0.6, foam));
  vec3 Nf = normalize(N - (T * (c.r * 0.075 + d.g * 0.03 + a.r * 0.10 * vFoam) + S * (c.g * 0.075 + d.r * 0.03 + a.g * 0.10 * vFoam)));

  // ---- тень волны на себе и тень серфера ----
  vec3 q = vW - uRider.xyz; float along = dot(q, SUN); vec3 perp = q - SUN * along;
  float rs = uRider.w * (1.0 - smoothstep(-0.2, 0.3, along)) * (1.0 - smoothstep(0.12, 0.62, length(perp * vec3(0.75, 1.0, 1.0))));
  float shade = vShade * (1.0 - 0.75 * rs);

  // ---- вода ----
  // рябь под скользящим углом не должна отворачиваться от камеры: мягко прижимаем нормаль, иначе пятна
  float nv0 = dot(Nw, V), nv1 = 0.5 * (nv0 + sqrt(nv0 * nv0 + 0.03)); Nw = normalize(Nw + V * (nv1 - nv0));
  float NV = max(dot(Nw, V), 0.0), fr = 0.02 + 0.80 * pow(1.0 - NV, 5.0);
  vec3 R = reflect(-V, Nw); float below = 1.0 - smoothstep(-0.45, 0.05, R.y);
  R.y = sqrt(R.y * R.y + 0.045); R = normalize(R);              // мелкая рябь отражает не горизонт, а небо над ним
  float ld = 5.0 + 1.0 * smoothstep(10.0, 100.0, dist);
  vec3 refl = 0.25 * (sampleSky(normalize(R + vec3(0.12, 0.05, 0.05)), ld) + sampleSky(normalize(R + vec3(-0.12, 0.12, 0.04)), ld) + sampleSky(normalize(R + vec3(0.05, 0.22, -0.12)), ld) + sampleSky(normalize(R + vec3(-0.05, 0.0, -0.05)), ld));
  refl = mix(refl, vec3(0.03, 0.12, 0.13), max(below * 0.8, (1.0 - vShade) * 0.55));
  float sunIn = 0.35 + 0.65 * shade * max(dot(N, SUN) * 0.6 + 0.4, 0.0);
  vec3 body = mix(vec3(0.004, 0.030, 0.045), vec3(0.014, 0.118, 0.128), smoothstep(-0.05, 0.75, up + (b.b - 0.55) * 0.3)) * (0.5 + 1.1 * sunIn);
  float glow = vThin * (0.55 + 0.45 * vShade) * (0.6 + 0.8 * a.b);
  body += vec3(0.022, 0.160, 0.155) * glow * (0.55 + 0.9 * pow(1.0 - NV, 1.5));
  body = mix(body, vec3(0.13, 0.36, 0.36) * (0.45 + 0.75 * sunIn), veil);
  vec3 col = mix(body, refl, fr * (1.0 - 0.6 * veil));
  vec3 Hv = normalize(V + SUN); float r2 = mix(0.012, 0.05, smoothstep(10.0, 120.0, dist)), nh = max(dot(Nw, Hv), 0.0), dn = nh * nh * (r2 - 1.0) + 1.0;
  col += SUN_COL * shade * min(r2 / (3.1416 * dn * dn), 60.0) * (0.02 + 0.98 * pow(1.0 - max(dot(V, Hv), 0.0), 5.0)) * 0.35 * max(dot(Nw, SUN), 0.0);

  // ---- освещение пены ----
  float cav = 0.62 + 0.38 * smoothstep(0.35, 0.75, c.b * 0.6 + a.b * 0.4);
  vec3 fc = 0.62 * cav * (SUN_COL * 0.62 * shade * (max(dot(Nf, SUN), 0.0) * 0.8 + 0.2) + sampleSky(normalize(Nf + vec3(0.0, 0.6, 0.0)), 7.0) * vec3(1.25, 1.1, 0.92) * 1.05);
  col = mix(col, fc, foam);

  vec3 hz = sampleSky(normalize(vec3(-V.x, 0.02, -V.z)), 4.0);
  col = mix(col, hz, 1.0 - exp(-pow(dist / 330.0, 1.6)));
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Wave {
  constructor(low, renderer) {
    const xs = [], cols = low ? 170 : 360, sub = low ? 9 : 18;
    for (let i = 0; i <= cols; i++) { const k = (i / cols) * 2 - 1; xs.push(Math.sign(k) * (Math.abs(k) * 22 + Math.abs(k) ** 5 * 380) - 3); }
    const us = [];
    for (let i = 0; i < N_PT - 1; i++) {
      const n = i === 0 || i === N_PT - 2 ? 12 : i >= 3 && i <= 13 ? sub : 5;
      for (let j = 0; j < n; j++) { const t = j / n; us.push(i + (i === 0 ? 1 - (1 - t) ** 2.4 : i === N_PT - 2 ? t ** 2.4 : t)); }
    }
    us.push(N_PT - 1);
    const W = us.length, pos = [], aS = [], aF = [], aT = [], aR = [], aL = [], aSh = [], idx = [], q = [0, 0];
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
        const inside = u > 4.5 && u < 9.5 && x > -17 ? 0.35 : 1;     // внутри трубы чище
        aF.push(clamp(Math.max(foam * Math.min(1, bump * 2.2) * inside, lip * 0.95, land), 0, 1));
        aT.push(clamp(Math.exp(-((u - 9.3) ** 2) / 4.5) * clamp((26 - x) / 22, 0.12, 1), 0, 1));
        aR.push(q[1]);
        aL.push(Math.exp(-((u - TIP) ** 2) / 0.42) * near);
      });
      // самозатенение: луч к солнцу в плоскости сечения упирается в козырёк или гребень
      const o = pos.length / 3 - W, k = us.findIndex((u) => u >= 2), e = us.findIndex((u) => u >= 15);
      for (let j = 0; j < W; j++) {
        const z = pos[(o + j) * 3 + 2], y = pos[(o + j) * 3 + 1]; let lit = 0;
        for (let t = -2; t <= 2; t++) {
          const dz = SUN.z + t * 0.05, dy = SUN.y - Math.abs(t) * 0.02; let hit = false;
          for (let i = k; i < e && !hit; i += 2) {
            if (Math.abs(i - j) < 5) continue;
            const z1 = pos[(o + i) * 3 + 2] - z, y1 = pos[(o + i) * 3 + 1] - y, z2 = pos[(o + i + 2) * 3 + 2] - z, y2 = pos[(o + i + 2) * 3 + 1] - y;
            const c1 = dz * y1 - dy * z1, c2 = dz * y2 - dy * z2;
            if (c1 * c2 < 0) { const m = c1 / (c1 - c2); if ((z1 + (z2 - z1) * m) * dz + (y1 + (y2 - y1) * m) * dy > 0.12) hit = true; }
          }
          lit += hit ? 0.12 : 1;
        }
        aSh.push(lit / 5);
      }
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
    g.setAttribute('aShade', new THREE.Float32BufferAttribute(aSh, 1));
    g.setAttribute('aLip', new THREE.Float32BufferAttribute(aL, 1));
    g.setIndex(idx); g.computeVertexNormals();
    this.uniforms = { ...SKY, uTex: { value: waterTexture(renderer, low ? 512 : 1024) }, uRider: { value: new THREE.Vector4(0, -99, 0, 0) }, uFlow: { value: new THREE.Vector2() }, uTime: { value: 0 } };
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
