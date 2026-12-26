import { STAGGER } from './race.js';
import * as THREE from 'three';
import { trackAt, LAP, IN, OUT, APRON, R, HALF, LINE_X } from './track.js';
import { canvasTex, FONT } from './models.js';
import { mergeStatic } from './merge.js';
import { rng } from './game.js';

// Солнце стоит там же, где на панораме неба: 34° над горизонтом, светит из-за спины камер на внутреннем поле
export const SUN = new THREE.Vector3(45, 45.4, -50).normalize();
const SKY_ROT = 0.5999 - (Math.atan2(SUN.z, SUN.x) / (2 * Math.PI) + 0.5);

// ---------- фотографические текстуры
const V = new URL(import.meta.url).search;
export async function loadTextures() {
  const L = new THREE.TextureLoader(), out = {};
  const get = async (key, file, srgb, wrap) => {
    const t = await L.loadAsync(new URL('../tex/' + file + V, import.meta.url).href);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (wrap) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; }
    out[key] = t;
  };
  await Promise.all([get('sky', 'sky.jpg', true), get('trees', 'trees.webp', true, true), get('grass', 'grass.jpg', true, true), get('asphalt', 'asphalt.jpg', false, true),
    get('asphaltN', 'asphalt_n.jpg', false, true), get('concrete', 'concrete.jpg', true, true), get('puff', 'puff.webp', false)]);
  out.sky.wrapS = THREE.RepeatWrapping; out.sky.generateMipmaps = false; out.sky.minFilter = THREE.LinearFilter;
  out.trees.wrapS = THREE.MirroredRepeatWrapping; out.trees.wrapT = THREE.ClampToEdgeWrapping; out.trees.anisotropy = 2;
  return out;
}

// Лента вдоль трассы. prof(s) → [[lat, y-добавка, v], …] — поперечный профиль слева направо.
function strip(prof, mat, { s0 = 0, s1 = LAP, step = 3, tile = 20 } = {}) {
  const n = Math.ceil((s1 - s0) / step), pos = [], uv = [], idx = [], t = {};
  let m = 0;
  for (let i = 0; i <= n; i++) {
    const s = s0 + ((s1 - s0) * i) / n, p = prof(s);
    m = p.length;
    for (const [lat, dy, v, abs] of p) {
      trackAt(s, lat, t);
      pos.push(t.x, abs != null ? abs : t.y + dy, t.z); uv.push((s - s0) / tile, v);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j + 1 < m; j++) { const a = i * m + j; idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1); }
  // порядок обхода: лента «сверху» видна, если профиль идёт от внутреннего края к наружному
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const o = new THREE.Mesh(g, mat);
  o.receiveShadow = true;
  return o;
}


// человек на трибуне: x — центр, y — уровень лавки, s — рост сидящего в пикселях
function person(g, r, x, y, s) {
  const TOP = ['#e9e8e4', '#d8d9dc', '#f3f1ec', '#2b303a', '#20242c', '#5b6472', '#8d939c', '#1e3f86', '#3868b8', '#a3201d', '#c33a2f', '#d8a21d', '#3e5f41', '#7b2f4a', '#b86a35', '#5a86a8', '#c9b18f'];
  const SKIN = ['#e0ac8a', '#d49a76', '#c58a64', '#a86f4c', '#7c4f35', '#e8b996'], HAIR = ['#2a1d15', '#3f2a1b', '#6b4a2c', '#15120f', '#a98a5c', '#8c8c8c'];
  const P = (a) => a[Math.floor(r() * a.length)], top = P(TOP), skin = P(SKIN), w = s * (0.36 + r() * 0.07), h = s * (0.86 + r() * 0.14), lean = (r() - 0.5) * s * 0.06;
  const hy = y - h + s * 0.1, hr = s * 0.095;
  g.fillStyle = P(['#262d3c', '#33415c', '#1b1c20', '#4d463c']); g.fillRect(x - w * 0.46, y - s * 0.3, w * 0.4, s * 0.3); g.fillRect(x + w * 0.06, y - s * 0.3, w * 0.4, s * 0.3);
  // руки: опущены, подняты, хлопают
  const arm = r();
  g.strokeStyle = top; g.lineWidth = s * 0.1; g.lineCap = 'round';
  const sh = y - h * 0.74, hand = (hx, hy2) => { g.fillStyle = skin; g.beginPath(); g.arc(hx, hy2, s * 0.042, 0, 7); g.fill(); };
  for (const k of [-1, 1]) {
    const up = arm < 0.13 || (arm < 0.24 && k > 0), hx = x + k * w * (up ? 0.62 : arm < 0.5 ? 0.12 : 0.52), hy2 = up ? y - h * 1.08 : arm < 0.5 ? y - h * 0.5 : y - h * 0.32;
    g.beginPath(); g.moveTo(x + k * w * 0.42 + lean, sh); g.lineTo(x + k * w * 0.62, (sh + hy2) / 2 + s * 0.05); g.lineTo(hx, hy2); g.stroke(); hand(hx, hy2);
  }
  g.fillStyle = top; g.beginPath(); g.moveTo(x - w * 0.46, y - s * 0.2); g.quadraticCurveTo(x - w * 0.56 + lean, sh - s * 0.02, x - w * 0.24 + lean, sh - s * 0.07); g.lineTo(x + w * 0.24 + lean, sh - s * 0.07); g.quadraticCurveTo(x + w * 0.56 + lean, sh - s * 0.02, x + w * 0.46, y - s * 0.2); g.fill();
  if (r() < 0.3) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x - w * 0.22 + lean, sh + s * 0.08, w * 0.44, s * 0.07); }
  g.fillStyle = 'rgba(0,0,0,.2)'; g.fillRect(x + w * 0.1 + lean * 0.5, sh, w * 0.36, h * 0.5);
  g.fillStyle = skin; g.fillRect(x - hr * 0.45 + lean, hy + hr * 0.5, hr * 0.9, hr * 1.1);
  g.beginPath(); g.ellipse(x + lean, hy, hr * 0.86, hr * 1.08, 0, 0, 7); g.fill();
  g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(x + lean + hr * 0.4, hy + hr * 0.15, hr * 0.46, hr * 0.95, 0, 0, 7); g.fill();
  const cap = r();
  g.fillStyle = cap < 0.42 ? P(TOP) : P(HAIR);
  g.beginPath(); g.ellipse(x + lean, hy - hr * 0.3, hr * 0.95, hr * 0.92, 0, Math.PI, 7); g.fill();
  if (cap < 0.42) g.fillRect(x + lean - hr * 1.05, hy - hr * 0.42, hr * 2.1, hr * 0.26);
  else if (cap > 0.75) { g.fillRect(x + lean - hr * 0.95, hy - hr * 0.35, hr * 0.38, hr * 1.5); g.fillRect(x + lean + hr * 0.58, hy - hr * 0.35, hr * 0.38, hr * 1.5); }
  if (r() < 0.35) { g.fillStyle = '#14161a'; g.fillRect(x + lean - hr * 0.65, hy - hr * 0.15, hr * 1.3, hr * 0.3); }
}

export function createWorld({ laps = 3, grid = STAGGER, low = false, tex }) {
  const root = new THREE.Group(), r = rng(12345), T = {};
  const st = new THREE.Group();      // неподвижное без теней, потом склеивается по материалам
  const cs = new THREE.Group();      // то же, но отбрасывает тень на полотно и поле
  root.add(st, cs);
  const add = (geo, mat, x, y, z, ry = 0, parent = st) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.y = ry; parent.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  // матовые материалы — самые дешёвые; карта бетона даёт потёртость, размер рисунка — в метрах (worldUV)
  const std = (color, o = {}) => { const m = new THREE.MeshLambertMaterial({ color, map: tex.concrete, ...o }); m.userData.world = true; return m; };

  // ---------- небо: фотопанорама
  const skyM = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false,
    uniforms: { map: { value: tex.sky }, rot: { value: SKY_ROT }, gain: { value: 1 }, sun: { value: 0 }, dir: { value: SUN } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: `precision highp float; varying vec3 d; uniform sampler2D map; uniform float rot, gain, sun; uniform vec3 dir;
      void main(){ vec3 v = normalize(d);
        vec2 uv = vec2(atan(v.z, v.x) * .15915494 + .5 + rot, clamp(asin(clamp(v.y, -1., 1.)) * .63661977, .002, .998));
        vec3 c = texture2D(map, uv).rgb * gain; c += vec3(1., .93, .8) * sun * pow(max(dot(v, dir), 0.), 400.);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 48, 24), skyM);
  sky.renderOrder = 2;               // после непрозрачного: закрашивается только видимая часть
  sky.frustumCulled = false;
  root.add(sky);

  // ---------- трава: одна фотография в двух масштабах, полосы от косилки
  const grassM = new THREE.MeshLambertMaterial({ map: tex.grass });
  grassM.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position, 1.)).xz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vW;').replace('#include <map_fragment>', `
      vec3 g1 = texture2D(map, vW * .29).rgb, g2 = texture2D(map, vW.yx * .043 + .3).rgb, g3 = texture2D(map, vW * .0071).rgb;
      float mow = smoothstep(-.12, .12, sin((vW.x + vW.y * .35) * .42));
      diffuseColor.rgb *= mix(g1, vec3(dot(g1, vec3(.35, .55, .1))) * vec3(1.02, 1.04, .66), .35) * (g2.g * 4.2 + .75) * (.8 + g3.g * 2.4) * mix(.86, 1.13, mow);`);
  };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1500, 1500).rotateX(-Math.PI / 2), grassM);
  ground.position.y = -0.06; ground.receiveShadow = true;
  root.add(ground);

  // ---------- полотно: крупный рисунок (накат, швы, следы) × зерно асфальта × карта нормалей
  const macro = canvasTex(2048, 512, (g, w, h) => {
    g.fillStyle = '#77787a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '40,40,44' : '190,186,178'},${r() * 0.07})`; g.fillRect(r() * w, r() * h, 80 + r() * 500, 4 + r() * 50); }
    for (const [y, a, s] of [[0.72, 0.5, 0.13], [0.45, 0.36, 0.11], [0.22, 0.2, 0.08]]) {
      const gr = g.createLinearGradient(0, (y - s) * h, 0, (y + s) * h);
      gr.addColorStop(0, 'rgba(20,20,22,0)'); gr.addColorStop(0.5, `rgba(20,20,22,${a})`); gr.addColorStop(1, 'rgba(20,20,22,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }
    g.lineCap = 'round';
    for (let i = 0; i < 18; i++) {                                       // следы шин парами
      const x = r() * w * 0.6, y = (0.15 + r() * 0.72) * h, l = 160 + r() * 620, d = r() * 26 - 13, a = 0.08 + r() * 0.2;
      for (const o of [0, 48]) for (const k of [0, 1, 2]) { g.strokeStyle = `rgba(12,12,13,${a / 2})`; g.lineWidth = 8 - k * 2.5; g.beginPath(); g.moveTo(x + k * 20, y + o); g.quadraticCurveTo(x + l / 2, y + o + d * 0.2, x + l - k * 30, y + o + d); g.stroke(); }
    }
    for (const y of [0.33, 0.585, 0.83]) { g.strokeStyle = 'rgba(18,18,20,.75)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(0, y * h); for (let x = 0; x <= w; x += 32) g.lineTo(x, y * h + (x % w ? (r() - 0.5) * 2 : 0)); g.stroke(); }
    for (let i = 0; i < 5; i++) {                                        // залитые битумом трещины
      let x = r() * w * 0.8, y = (0.1 + r() * 0.8) * h, dy = 0; g.strokeStyle = 'rgba(16,16,18,.45)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 40; k++) { x += 5 + r() * 5; dy = dy * 0.8 + (r() - 0.5) * 2.4; y += dy; g.lineTo(x, y); } g.stroke();
    }
    const paint = (y, hh, c) => { g.fillStyle = c; g.fillRect(0, y * h, w, hh); g.fillStyle = 'rgba(90,90,92,.5)'; for (let i = 0; i < 240; i++) g.fillRect(r() * w, y * h + r() * hh, 1 + r() * 9, 1); };
    paint(0.952, 7, '#d9a916'); paint(0.981, 7, '#d9a916'); paint(0.04, 6, '#dcdcd8');
  }, { repeat: true });
  const N1 = tex.asphaltN; N1.repeat.set(16, 6.8);
  const roadM = (o) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.82, normalMap: N1, normalScale: new THREE.Vector2(0.8, 0.8), envMapIntensity: 0.55, ...o });
    m.onBeforeCompile = (s) => {
      s.uniforms.grain = { value: tex.asphalt };
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D grain;')
        .replace('#include <map_fragment>', `#include <map_fragment>
          float gr = texture2D(grain, vNormalMapUv).r; diffuseColor.rgb *= .06 + gr * 1.55;`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor - .22 * (1. - smoothstep(.02, .2, diffuseColor.g)), .3, 1.);');
    };
    return m;
  };
  const road = roadM({ map: macro });
  const roadMesh = strip(() => [[IN, 0, 0], [-2, 0, 0.353], [4, 0, 0.706], [OUT, 0, 1]], road, { tile: 40 });
  root.add(roadMesh);
  const apronM = roadM({ color: 0x8b8a86 });
  const apronMesh = strip(() => [[APRON, 0, 0], [IN - 0.001, 0, 0.235]], apronM, { tile: 40 });
  root.add(apronMesh);

  // ---------- линия старта-финиша
  const chk = canvasTex(128, 512, (g, w, h) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 17; j++) { g.fillStyle = (i + j) % 2 ? '#1a1a1b' : '#d6d6d2'; g.fillRect((i * w) / 4, (j * h) / 17, w / 4 + 1, h / 17 + 1); } g.fillStyle = 'rgba(40,40,42,.35)'; for (let i = 0; i < 120; i++) g.fillRect(r() * w, r() * h, 20 + r() * 60, 1 + r() * 2); });
  const over = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  const flat = (o) => { const o2 = o; o2.receiveShadow = true; return o2; };
  root.add(flat(strip(() => [[IN, 0.015, 0], [OUT, 0.015, 1]], new THREE.MeshLambertMaterial({ map: chk, ...over }), { s0: -1.6, s1: 1.6, step: 1.6, tile: 3.2 })));
  const lineM = std(0xd9d9d4, over);
  for (const [s, l] of grid) st.add(strip(() => [[l - 1.5, 0.015, 0], [l + 1.5, 0.015, 1]], lineM, { s0: s + 3, s1: s + 3.2, step: 0.3 }));

  // ---------- стена с рекламой, сетка, внешний откос
  const ads = [['ТУРБОКВАС', '#d3141d', '#fff'], ['ШИНЫ «ЁЖ»', '#ffd21f', '#111'], ['БОРЩ-КОЛА', '#7c1146', '#ffd9e8'], ['ОВАЛ', '#ffffff', '#0d4fd6'], ['РЕССОРА', '#0d4fd6', '#fff'], ['МАСЛО 5W', '#0f8a4b', '#fff'], ['ГАЙКА+', '#f26a14', '#fff'], [laps + ' КРУГА', '#ffffff', '#d3141d']];
  const adTex = canvasTex(4096, 128, (g, w, h) => {
    ads.forEach(([s, bg, fg], i) => {
      const x = (i * w) / 8;
      g.fillStyle = bg; g.fillRect(x, 0, w / 8 + 1, h);
      g.fillStyle = fg; g.font = `italic 700 98px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, x + w / 16, h / 2 + 6);
    });
    for (let i = 0; i < 260; i++) { const y = h * (0.35 + r() * 0.65), l = 20 + r() ** 3 * 420; g.fillStyle = `rgba(22,22,24,${0.05 + r() * 0.3})`; g.fillRect(r() * w, y, l, 1 + r() * 5); }   // следы касаний
    const gr = g.createLinearGradient(0, h * 0.6, 0, h); gr.addColorStop(0, 'rgba(40,38,34,0)'); gr.addColorStop(1, 'rgba(40,38,34,.55)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, { repeat: true });
  adTex.repeat.x = -1;                      // стена видна изнутри овала
  const wall = strip(() => [[OUT, -0.1, 0], [OUT, 1.25, 1]], new THREE.MeshLambertMaterial({ map: adTex, side: THREE.DoubleSide }), { tile: LAP / 9 });
   root.add(wall);
  st.add(strip(() => [[OUT, 1.25, 0], [OUT + 0.6, 1.0, 1]], std(0xf3f4f6)));
  const net = canvasTex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(210,215,222,.75)'; g.lineWidth = 2; g.beginPath(); for (let i = 0; i <= 64; i += 32) { g.moveTo(i, 0); g.lineTo(i, 64); g.moveTo(0, i); g.lineTo(64, i); } g.stroke(); }, { repeat: true });
  net.repeat.set(2, 6);
  const fence = strip(() => [[OUT + 0.3, 1.1, 0], [OUT + 0.3, 4.4, 0.8], [OUT - 0.6, 5.2, 1]], new THREE.MeshBasicMaterial({ map: net, transparent: true, opacity: 0.38, side: THREE.DoubleSide, depthWrite: false }), { tile: 2 });
  fence.receiveShadow = false; root.add(fence);
  const bankOut = (s) => trackAt(s, OUT, T).y;
  st.add(strip((s) => [[OUT + 0.6, 1.0, 0], [OUT + 0.61, 0, 0.2, bankOut(s) - 0.3], [OUT + 4, 0, 0.5, bankOut(s) - 0.4], [OUT + 15, 0, 1, -0.1]], grassM));
  // столбы сетки
  const nPost = Math.floor(LAP / 8);
  const steelM = std(0xaab0b6);
  for (let i = 0; i < nPost; i++) { trackAt((i * LAP) / nPost, OUT + 0.35, T); add(box(0.12, 4.2, 0.12), steelM, T.x, T.y + 3.2, T.z, Math.atan2(T.nx, T.nz)); }
  for (const h of [2.0, 3.0, 4.0]) st.add(strip(() => [[OUT + 0.28, h, 0], [OUT + 0.28, h + 0.035, 1]], std(0x8c9298, { side: THREE.DoubleSide }), { step: 6 }));

  // ---------- трибуны: каждый ряд — лента с нарисованными людьми
  const conc = std(0xc4c3bf), steel = std(0xe4e7ea), dark = std(0x33373d), blue = std(0x1c4fa8), std1 = std(0xb92a25);
  const seat = [std(0x27508f), std(0xa33a33)];
  const CW = 2048, CH = 1024, STR = 8;
  const crowdT = canvasTex(CW, CH, (g) => {
    g.clearRect(0, 0, CW, CH);
    for (let k = 0; k < STR; k++) for (let i = 0; i < 40; i++) if (r() > 0.09) person(g, r, (i + 0.5) * (CW / 40) + (r() - 0.5) * 9, (k + 1) * (CH / STR), 104);
  });
  crowdT.wrapS = THREE.RepeatWrapping;
  const crowdM = new THREE.MeshLambertMaterial({ map: crowdT, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: crowdT, emissiveIntensity: 0.22 });
  const cPos = [], cUv = [], cNor = [];
  function people(x0, x1, y, z, dir, hgt = 1.42) {
    const k = Math.floor(r() * STR), u0 = r(), u1 = u0 + (x1 - x0) / 23, v0 = 1 - (k + 1) / STR + 0.002, v1 = 1 - k / STR - 0.004, lean = dir * 0.12;
    const q = [[x0, y, z, u0, v0], [x1, y, z, u1, v0], [x1, y + hgt, z + lean, u1, v1], [x0, y, z, u0, v0], [x1, y + hgt, z + lean, u1, v1], [x0, y + hgt, z + lean, u0, v1]];
    for (const [a, b, c, u, v] of q) { cPos.push(a, b, c); cUv.push(u, v); cNor.push(0, 0.55, -dir * 0.83); }
  }
  function stand(x0, x1, z, dir, rows, roof) {
    const base = 2.2, dz = 1.15, dy = 0.72, len = x1 - x0, cx = (x0 + x1) / 2, SEC = 27;
    for (let k = 0; k < rows; k++) {
      const y = base + k * dy, zz = z + dir * k * dz;
      add(box(len, dy + 0.35, dz + 0.02), conc, cx, y - dy / 2 - 0.17, zz);
      for (let x = x0; x < x1 - 1; x += SEC) {
        const a = x + 1.5, b = Math.min(x1, x + SEC);
        add(box(b - a, 0.42, 0.06), seat[Math.floor((x - x0) / SEC) % 2], (a + b) / 2, y + 0.42, zz + dir * 0.44);
        people(a, b, y, zz + dir * 0.12, dir);
      }
    }
    add(box(len, 2.4, 0.5), dark, cx, 1.0, z - dir * 0.7);
    add(box(len, 0.06, 0.06), steel, cx, 3.0, z - dir * 0.7);
    const back = z + dir * rows * dz, top = base + rows * dy;
    add(box(len, top + 1, 0.4), steel, cx, (top + 1) / 2, back);
    if (roof) {
      const rf = add(box(len + 4, 0.35, rows * dz * 0.85), steel, cx, top + 6.4, z + dir * rows * dz * 0.62); rf.rotation.x = dir * 0.07;
      add(box(len + 4, 1.1, 0.3), blue, cx, top + 6.1, z + dir * rows * dz * 0.19);
      for (let x = x0; x <= x1 + 0.1; x += len / 8) { add(box(0.4, 6.6, 0.4), steel, x, top + 3.4, back - dir * 0.8); add(box(0.25, 0.6, rows * dz * 0.8), dark, x, top + 5.9, z + dir * rows * dz * 0.62).rotation.x = dir * 0.07; }
      for (let x = x0 + 8; x < x1; x += 18) add(box(9, 3, 1), glassM, x, top + 2.3, back - dir * 0.3);          // ложи под крышей
      add(box(len, 0.5, 1.6), steel, cx, top + 4.1, back - dir * 0.5);
    }
  }
  const glassM = new THREE.MeshStandardMaterial({ color: 0x18232c, roughness: 0.08, metalness: 0.2 });
  stand(-116, 116, R + 21, 1, 17, true);
  stand(-70, 70, -(R + 21), -1, 9, false);

  // вывеска на главной трибуне
  const sign = canvasTex(2048, 128, (g, w, h) => { g.fillStyle = '#1552c4'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = `700 100px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('★  БОЛЬШОЙ ОВАЛ  ★  АВТОДРОМ  ★', w / 2, h / 2 + 6); });
  const rows = 17;
  const sg = new THREE.Mesh(new THREE.PlaneGeometry(64, 4), new THREE.MeshLambertMaterial({ map: sign }));
  sg.position.set(-30, 2.2 + rows * 0.72 + 7.6, R + 21 + rows * 1.15 * 0.19 - 0.4); sg.rotation.y = Math.PI; root.add(sg);

  // ---------- внутреннее поле: пит-лейн, боксы, газон с логотипом, пруд, автодома
  const pit = new THREE.Mesh(new THREE.PlaneGeometry(190, 9).rotateX(-Math.PI / 2), apronM);
  { const uv = pit.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4.75, uv.getY(i) * 0.53); }
  pit.position.set(-6, 0.0, 41); pit.receiveShadow = true; root.add(pit);
  add(box(150, 0.8, 0.35), std(0xe9e8e4), -6, 0.4, 46.2, 0, cs);
  for (let i = 0; i < 12; i++) add(box(0.14, 0.01, 6), lineM, -80 + i * 12.4 + 6, 0.02, 41.5);
  const pitM = [0xb92a25, 0x1c4fa8, 0xd9a21b, 0xd9dadb].map((c) => std(c));
  const door = new THREE.MeshLambertMaterial({ map: canvasTex(512, 256, (g, w, h) => {
    for (const [x, open] of [[10, 0], [262, 1]]) {
      if (open) { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0d0f12'); gr.addColorStop(0.7, '#1c2025'); gr.addColorStop(1, '#4a4c4e'); g.fillStyle = gr; g.fillRect(x, 0, 240, h);
        g.fillStyle = '#8c1f1b'; g.fillRect(x + 20, 120, 60, 90); g.fillStyle = '#c4c7cb'; for (let i = 0; i < 6; i++) g.fillRect(x + 24, 128 + i * 14, 52, 2); g.fillStyle = '#1a1b1d'; for (let i = 0; i < 4; i++) g.fillRect(x + 170, 226 - i * 24, 52, 21); g.fillStyle = '#e8eef5'; g.fillRect(x + 40, 22, 160, 5); }
      else { g.fillStyle = '#c9ccd0'; g.fillRect(x, 0, 240, h); for (let y = 0; y < h; y += 16) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(x, y, 240, 2); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(x, y + 2, 240, 2); } g.fillStyle = '#2c3238'; for (let i = 0; i < 4; i++) g.fillRect(x + 14 + i * 56, 68, 44, 26); }
    }
    g.fillStyle = '#e4e6e8'; g.fillRect(0, 0, 10, h); g.fillRect(250, 0, 12, h); g.fillRect(502, 0, 10, h);
  }) });
  for (let i = 0; i < 12; i++) {
    const x = -76 + i * 12.4;
    add(box(12.4, 4.4, 9), steel, x, 2.2, 30, 0, cs);
    add(new THREE.PlaneGeometry(11, 3.4), door, x, 1.72, 34.53);
    add(box(12.42, 0.9, 11), pitM[i % 4], x, 4.7, 31, 0, cs);
    if (i % 2) add(box(1.1, 0.9, 0.7), pitM[(i + 1) % 4], x + 3, 0.45, 44.8);
    people(x - 4 + r() * 3, x + r() * 4, 0.02, 45.2 + r() * 0.4, 1, 1.75);
  }
  people(-60, -30, 0, 36.6, 1, 1.75); people(10, 34, 0, 37.2, 1, 1.75);
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(cPos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(cUv, 2)); g.setAttribute('normal', new THREE.Float32BufferAttribute(cNor, 3)); root.add(new THREE.Mesh(g, crowdM)); }
  const logo = canvasTex(1024, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.font = `italic 700 150px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 20; g.strokeStyle = '#1552c4'; g.lineJoin = 'round'; g.strokeText('БОЛЬШОЙ ОВАЛ', w / 2, h / 2 + 10); g.fillStyle = '#fff'; g.fillText('БОЛЬШОЙ ОВАЛ', w / 2, h / 2 + 10);
  });
  const lg = new THREE.Mesh(new THREE.PlaneGeometry(92, 23).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: logo, transparent: true, opacity: 0.72, polygonOffset: true, polygonOffsetFactor: -3 }));
  lg.position.set(20, 0.03, -2); lg.receiveShadow = true; root.add(lg);
  const pond = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0b2a30, roughness: 0.06, metalness: 0 }));
  pond.scale.set(34, 1, 13); pond.position.set(-30, 0.02, -34); root.add(pond);
  add(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), std(0x8f8566), -30, -0.02, -34).scale.set(35, 1, 13.8);
  // автодома и шатры болельщиков
  const rvM = new THREE.MeshLambertMaterial({ map: canvasTex(512, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#f4f3ef'); gr.addColorStop(1, '#c6c4be'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#7d8794'; g.beginPath(); g.moveTo(0, 150); g.bezierCurveTo(160, 130, 300, 200, w, 140); g.lineTo(w, 165); g.bezierCurveTo(300, 225, 160, 155, 0, 172); g.fill();
    g.fillStyle = '#8c2a25'; g.beginPath(); g.moveTo(0, 176); g.bezierCurveTo(160, 160, 300, 228, w, 170); g.lineTo(w, 178); g.bezierCurveTo(300, 236, 160, 168, 0, 186); g.fill();
    g.fillStyle = '#1c242b'; for (const [x, ww] of [[30, 90], [150, 60], [330, 70], [430, 60]]) { g.fillRect(x, 52, ww, 52); } g.fillStyle = 'rgba(160,190,210,.35)'; for (const x of [30, 150, 330, 430]) g.fillRect(x, 52, 40, 22);
    g.strokeStyle = '#8d8c88'; g.lineWidth = 3; g.strokeRect(238, 44, 56, 190); g.fillStyle = '#17181a'; for (const x of [90, 400, 450]) { g.beginPath(); g.arc(x, 250, 24, Math.PI, 0); g.fill(); }
  }) });
  for (let i = 0; i < 26; i++) {
    const a = r() * 6.28, q = 6 + r() * 27, side = i % 2 ? 1 : -1;
    const x = side * (HALF + 6) + Math.cos(a) * q * 0.8, z = Math.sin(a) * q, ry = r() * 3;
    if (i % 4) { add(box(7.5, 2.9, 2.4), rvM, x, 1.75, z, ry, cs); add(box(7, 0.4, 2.2), dark, x, 0.25, z, ry); add(box(1.2, 0.3, 0.9), steel, x, 3.3, z, ry); }
    else { add(new THREE.ConeGeometry(2.5, 1.1, 4), pitM[(i >> 2) % 4], x, 2.9, z, ry, cs); for (const [u, v] of [[1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) add(box(0.07, 2.4, 0.07), steel, x + Math.cos(ry) * u + Math.sin(ry) * v, 1.2, z - Math.sin(ry) * u + Math.cos(ry) * v); }
  }

  // ---------- мачты освещения
  for (let i = 0; i < 12; i++) {
    trackAt((i + 0.5) * (LAP / 12), 0, T);
    const x = T.x - T.nx * 24, z = T.z - T.nz * 24, ry = Math.atan2(T.nx, T.nz);
    if (Math.abs(z - 41) < 8 && Math.abs(x) < 95) continue;
    add(new THREE.CylinderGeometry(0.22, 0.4, 24, 8), steel, x, 12, z, 0, cs);
    add(box(5.2, 2.6, 0.4), dark, x, 24.6, z, ry, cs);
    add(box(4.8, 2.2, 0.1), lampM, x + T.nx * 0.26, 24.6, z + T.nz * 0.26, ry, st);
  }

  // ---------- вышка с местами: живое табло
  const pyC = document.createElement('canvas'); pyC.width = 256; pyC.height = 1024;
  const pyT = new THREE.CanvasTexture(pyC); pyT.colorSpace = THREE.SRGBColorSpace;
  const pyM = new THREE.MeshBasicMaterial({ map: pyT, toneMapped: false });
  const py = new THREE.Mesh(box(6, 24, 6), [pyM, pyM, dark, dark, pyM, pyM]);
  py.position.set(LINE_X + 26, 15, 47); root.add(py);
  add(box(3, 4, 3), steel, LINE_X + 26, 1.5, 47, 0, st);
  const pylon = {
    draw(lap, list) {
      const g = pyC.getContext('2d');
      g.fillStyle = '#0a0d12'; g.fillRect(0, 0, 256, 1024);
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = '#1552c4'; g.fillRect(0, 0, 256, 120); g.fillStyle = '#fff'; g.font = `700 84px ${FONT}`; g.fillText('ОВАЛ', 128, 68);
      g.fillStyle = '#ffd21f'; g.font = `700 92px ${FONT}`; g.fillText(lap, 128, 190);
      list.forEach(({ css, ink, num, out }, i) => {
        const y = 260 + i * 250;
        g.globalAlpha = out ? 0.35 : 1;
        g.fillStyle = css; g.fillRect(12, y, 232, 230); g.fillStyle = ink; g.font = `700 200px ${FONT}`; g.fillText(num, 128, y + 128);
        g.globalAlpha = 1;
        if (out) { g.strokeStyle = '#ff3b30'; g.lineWidth = 18; g.beginPath(); g.moveTo(30, y + 20); g.lineTo(226, y + 210); g.moveTo(226, y + 20); g.lineTo(30, y + 210); g.stroke(); }
      });
      pyT.needsUpdate = true;
    },
  };

  // ---------- арка над стартом
  trackAt(0, OUT, T);
  const archZ0 = R + APRON - 2, archZ1 = R + OUT + 2;
  for (const z of [archZ0, archZ1]) add(box(0.8, 11, 0.8), steel, LINE_X, 5.5, z, 0, cs);
  add(box(0.9, 0.9, archZ1 - archZ0), steel, LINE_X, 10.8, (archZ0 + archZ1) / 2, 0, st);
  const arT = canvasTex(1024, 128, (g, w, h) => {
    g.fillStyle = '#d3141d'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(i * 32, j * 32, 32, 32); g.fillRect(w - 256 + i * 32, j * 32, 32, 32); }
    g.fillStyle = '#fff'; g.font = `italic 700 104px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ФИНИШ', w / 2, h / 2 + 6);
  });
  const arM = new THREE.MeshLambertMaterial({ map: arT });
  for (const s of [1, -1]) { const p = new THREE.Mesh(new THREE.PlaneGeometry(20, 2.5), arM); p.position.set(LINE_X + s * 0.5, 10.8, (archZ0 + archZ1) / 2); p.rotation.y = (s * Math.PI) / 2; root.add(p); }
  // стартовый светофор
  const lights = [];
  for (let i = 0; i < 3; i++) {
    add(box(0.7, 1.4, 1.4), dark, LINE_X, 8.6, R - 4 + i * 2, 0, st);
    const m = new THREE.MeshBasicMaterial({ color: 0x2a0b0b, toneMapped: false });
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10), m);
    l.position.set(LINE_X - 0.35, 8.6, R - 4 + i * 2); l.scale.x = 0.4; root.add(l); lights.push(m);
  }

  // ---------- лес: два кольца из фотопанорамы, между ними — дымка
  const forest = (ax, az, h, u0, tint, order) => {
    const n = 160, pos = [], uv = [], idx = []; let len = 0, px = 0, pz = 0;
    const at = (i) => { const a = (i / n) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), k = (c ** 4 + s ** 4) ** -0.25; return [ax * c * k, az * s * k]; };
    const per = (() => { let L = 0, p = at(0); for (let i = 1; i <= n; i++) { const q = at(i); L += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; } return L; })();
    const reps = 2 * Math.round(per / (h * 5.33) / 2);
    for (let i = 0; i <= n; i++) { const [x, z] = at(i); if (i) len += Math.hypot(x - px, z - pz); px = x; pz = z; const u = (len / per) * reps + u0; pos.push(x, -0.6, z, x, h - 0.6, z); uv.push(u, 0.004, u, 0.996); if (i) { const b = i * 2; idx.push(b - 2, b - 1, b, b, b - 1, b + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex.trees, color: tint, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.renderOrder = order; m.frustumCulled = false; root.add(m);
  };
  forest(345, 262, 40, 0.37, 0xb9c4c2, 3);
  forest(262, 178, 27, 0, 0xffffff, 4);

  // ---------- дирижабль
  const blimp = new THREE.Group();
  const bT = canvasTex(1024, 256, (g, w, h) => { g.fillStyle = '#f5f6f8'; g.fillRect(0, 0, w, h); g.fillStyle = '#d3141d'; g.fillRect(0, h * 0.62, w, h * 0.09); g.fillStyle = '#1552c4'; g.font = `italic 700 72px ${FONT}`; g.textAlign = 'center'; for (const x of [0.25, 0.75]) g.fillText('ТУРБОКВАС', w * x, h * 0.55); });
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), new THREE.MeshLambertMaterial({ map: bT })); hull.scale.set(15, 4.6, 4.6); blimp.add(hull);
  const bx = (w, h, d, x, y, z, m) => { const o = new THREE.Mesh(box(w, h, d), m); o.position.set(x, y, z); blimp.add(o); };
  bx(5, 1.3, 1.6, 1, -5, 0, dark); bx(4, 7.5, 0.3, -13, 0, 0, std1); bx(4, 0.3, 7.5, -13, 0, 0, std1);
  root.add(blimp);

  // ---------- склейка; рисунок бетона — в метрах, а не по граням коробок
  mergeStatic(st, new Set(), { castShadow: false }); mergeStatic(cs);
  for (const o of [...st.children, ...cs.children]) if (o.isMesh && o.material.userData.world) {
    const p = o.geometry.attributes.position, n = o.geometry.attributes.normal, uv = o.geometry.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const X = Math.abs(n.getX(i)), Y = Math.abs(n.getY(i)), Z = Math.abs(n.getZ(i)), x = p.getX(i) / 5, y = p.getY(i) / 5, z = p.getZ(i) / 5;
      if (Y > X && Y > Z) uv.setXY(i, x, z); else if (X > Z) uv.setXY(i, z, y); else uv.setXY(i, x, y);
    }
  }
  root.traverse((o) => { if (o.isMesh) { o.matrixAutoUpdate = o === hull || o.parent === blimp; o.updateMatrix(); } });

  // Отражения: один раз снимаем сам стадион (небо, трибуны, полотно) в кубическую карту
  function bakeEnv(renderer, scene) {
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), cam = new THREE.CubeCamera(0.5, 1500, rt);
    cam.position.set(LINE_X - 6, 1.6, R - 1); scene.add(cam);
    skyM.uniforms.gain.value = 1.5; skyM.uniforms.sun.value = 30;
    cam.update(renderer, scene);
    skyM.uniforms.gain.value = 1; skyM.uniforms.sun.value = 0;
    const pm = new THREE.PMREMGenerator(renderer), env = pm.fromCubemap(rt.texture).texture;
    pm.dispose(); rt.dispose(); scene.remove(cam);
    for (const m of [road, apronM, glassM, pond.material]) { m.envMap = env; m.needsUpdate = true; }
    return env;
  }
  return { root, pylon, blimp, lights, sky, bakeEnv, road: roadMesh, apron: apronMesh, pit, pond, crowdM, lampM };
}
const lampM = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xfff6d8, emissiveIntensity: 0.5 });
