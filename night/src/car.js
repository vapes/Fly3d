import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { canvasTex, FONT } from '../../oval/src/models.js';

import { PAINTS, LIGHTS, RIMS, GLOWS } from './config.js';
import { buildMuscle } from './bodies.js';

export const WHEEL_R = 0.384, DROP = 0.055;      // кузов опущен относительно колёс
export async function loadCar() {
  const L = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder), [a, b] = await Promise.all([new URL('../model/car.glb', import.meta.url), new URL('../model/goblin.glb', import.meta.url)].map((u) => L.loadAsync(u.href)));
  b.scene.userData = GOBLIN;
  return { scene: a.scene, bodies: [buildMuscle(), b.scene] };
}

// ---------- раскраска: рисунки для вида сбоку и сверху накладываются проекцией в координатах машины
const DARK = '#08090b';
// Где у модели что находится, в метрах от центра: начало и длина рисунка, номер на двери [вдоль, сверху, кегль], фары, фонари, сдвиг обвеса
const LOOK0 = { z0: -2, len: 4.4, num: [0.54, 0.6, 235], head: [0.66, 0.61, 2.24], tail: [0.5, 0.92, -1.98], wing: [0, 0], duck: [0, 0], split: [0, 0] };
// track — сдвиг передних и задних колёс наружу, glass — плотность стекла, lamp — сила фар, side — наклон, с которого начинается рисунок борта
const GOBLIN = { z0: -2.35, len: 4.9, num: [0.53, 0.52, 185], head: [0.59, 0.56, 2.34], tail: [0.66, 0.86, -2.02], wing: [0, -0.3], duck: [0, -0.3], split: [-0.01, 0.13], lines: 'goblin', track: [-0.085, 0.03], glass: 0.82, lamp: 0.8, side: [0.22, 0.36] };
// Щели дверей, капота и крышек: [z, y] сбоку и [x, z] сверху
const LINES = {
  muscle: { side: [[[0.72, 0.2], [0.78, 0.5], [0.72, 0.93]], [[-0.62, 0.3], [-0.6, 0.62], [-0.68, 0.97]], [[0.72, 0.24], [-0.6, 0.24]]], top: [[[0.86, 2.2], [0.88, 1.6], [0.84, 0.94]], [[0.72, -2.08], [0.76, -2.36]]], cap: [-1.72, 0.8] },
};
function drawLines(g, w, h, L, look, flip) {
  const X = (z) => { const u = (z - look.z0) / look.len; return w * (flip ? 1 - u : u); }, Y = (y) => h * (1 - y / 1.2);
  const run = (col, lw, dx) => { g.strokeStyle = col; g.lineWidth = lw; g.lineJoin = g.lineCap = 'round'; for (const p of L.side) { g.beginPath(); p.forEach(([z, y], i) => g[i ? 'lineTo' : 'moveTo'](X(z) + dx, Y(y) + dx * 0.4)); g.stroke(); } if (L.cap) { g.beginPath(); g.arc(X(L.cap[0]) + dx, Y(L.cap[1]) + dx * 0.4, 26, 0, 7); g.stroke(); } };
  run('#020203', 4, 0);
}
function drawSide(g, w, h, c, flip, look) {            // x: корма → нос, y: 0…1.2 м; у левого борта рисунок зеркальный, а надписи — нет
  const light = LIGHTS[c.light][1], X = (x) => w * (flip ? 1 - x : x);
  g.clearRect(0, 0, w, h);
  g.save(); if (flip) { g.translate(w, 0); g.scale(-1, 1); }
  const poly = (col, p) => { g.fillStyle = col; g.beginPath(); p.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x * w, y * h)); g.fill(); };
  if (c.livery === 1) {
    poly(DARK, [[0, 1], [0, 0.44], [0.29, 0.47], [0.4, 1]]);
    for (const [x, b] of [[0.41, 0.014], [0.432, 0.006]]) poly(light, [[x - 0.11, 0.47], [x - 0.11 + b, 0.47], [x + b, 1], [x, 1]]);
  } else if (c.livery === 2) {
    poly(light, [[0, 0.79], [1, 0.72], [1, 0.755], [0, 0.85]]); poly(light, [[0, 0.88], [1, 0.775], [1, 0.785], [0, 0.905]]);
  } else if (c.livery === 3) {
    poly(DARK, [[0, 0.4], [0.2, 0.42], [0.12, 0.6], [0.34, 0.55], [0.22, 0.75], [0.42, 0.78], [0.3, 1], [0, 1]]);
    poly(light, [[0.2, 0.44], [0.3, 0.45], [0.36, 0.55], [0.17, 0.585]]); poly(light, [[0.36, 0.58], [0.4, 0.6], [0.455, 0.76], [0.27, 0.735]]);
    poly(light, [[0.72, 0.9], [0.8, 0.6], [0.83, 0.6], [0.78, 0.9]]); poly(DARK, [[0.8, 0.9], [0.86, 0.6], [0.93, 0.6], [0.9, 0.9]]);
  }
  g.restore();
  g.font = `italic 700 ${look.num[2]}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 16; g.lineJoin = 'round';
  g.strokeStyle = light === '#0b0c0f' ? 'rgba(255,255,255,.0)' : 'rgba(6,7,9,.55)'; g.strokeText(c.num, X(look.num[0]), h * look.num[1]); g.fillStyle = light; g.fillText(c.num, X(look.num[0]), h * look.num[1]);
  if (!look.lines && (c.livery === 1 || c.livery === 3)) { g.fillStyle = c.livery === 1 && light === '#0b0c0f' ? '#d9dce1' : light; g.font = `italic 700 50px ${FONT}`; g.fillText('ТУРБОКВАС', X(c.livery === 1 ? 0.17 : 0.13), h * (c.livery === 1 ? 0.6 : 0.9)); }
  if (LINES[look.lines]) drawLines(g, w, h, LINES[look.lines], look, flip);
}
function drawTop(g, w, h, c, look) {                         // y: нос сверху
  const light = LIGHTS[c.light][1];
  g.clearRect(0, 0, w, h); g.fillStyle = light;
  if (c.livery === 1) { g.fillRect(w * 0.655, 0, w * 0.045, h); g.fillRect(w * 0.715, 0, w * 0.014, h); }
  if (c.livery === 2) for (const x of [0.36, 0.54]) g.fillRect(w * x, 0, w * 0.1, h);
  if (c.livery === 3) { for (const [x, y, k] of [[0.12, 0.02, 1], [0.88, 0.02, -1]]) { g.fillStyle = DARK; g.beginPath(); g.moveTo(w * x, h * y); g.lineTo(w * (x + 0.24 * k), h * 0.03); g.lineTo(w * (x + 0.06 * k), h * 0.3); g.fill(); g.fillStyle = light; g.beginPath(); g.moveTo(w * (x + 0.27 * k), h * 0.03); g.lineTo(w * (x + 0.31 * k), h * 0.03); g.lineTo(w * (x + 0.1 * k), h * 0.3); g.lineTo(w * (x + 0.08 * k), h * 0.3); g.fill(); } }
  if (LINES[look.lines]) for (const k of [-1, 1]) for (const p of LINES[look.lines].top) { g.strokeStyle = '#020203'; g.lineWidth = 4; g.beginPath(); p.forEach(([x, z], i) => g[i ? 'lineTo' : 'moveTo'](w * ((x * k) / 2.2 + 0.5), h * (1 - (z - look.z0) / look.len))); g.stroke(); }
}

// Помятый кузов после аварии: вершины сдвигаются в координатах машины, u — сила удара
function crushable(m, nodeM, U, extra) {
  const inv = nodeM.clone().invert();
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uN: { value: nodeM }, uNi: { value: inv }, uCrush: U });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        uniform mat4 uN, uNi; uniform vec2 uCrush; varying vec3 vC, vCN;
        vec3 dent(vec3 p) { float k = uCrush.x, q = uCrush.y; if (k <= 0.) return vec3(0.);
          vec3 d = vec3(sin(p.z * 5.1 + q) * sin(p.y * 7.3 + q * 2.), sin(p.x * 4.7 + q * 3.) * sin(p.z * 4.3 + q), sin(p.x * 6.1 + p.y * 5. + q)) * .085;
          d += vec3(sin(p.z * 17. + p.y * 13. + q), sin(p.x * 15. + p.z * 11.), sin(p.y * 19. + p.x * 12.)) * .018;
          d.z -= smoothstep(1.1, 2.4, p.z) * .42; d.z += smoothstep(-1.2, -1.95, p.z) * .22; d.y -= smoothstep(.8, 1.15, p.y) * .16; d.x -= sign(p.x) * smoothstep(.7, 1.1, abs(p.x)) * .13;
          return d * k * smoothstep(.1, .4, p.y); }`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 cP = (uN * vec4(position, 1.)).xyz, cD = dent(cP); vCN = mat3(uN) * normal; if (uCrush.x > 0.) objectNormal = normalize(objectNormal + mat3(uNi) * cD * length(uN[0].xyz) * 3.5);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvC = cP; if (uCrush.x > 0.) transformed = (uNi * vec4(cP + cD, 1.)).xyz;');
    extra?.(s);
  };
  m.customProgramCacheKey = () => 'night-crush' + (extra ? '-paint' : '');
  return m;
}
const decals = (tex, look) => (s) => {
  Object.assign(s.uniforms, { tS: { value: tex[0] }, tL: { value: tex[1] }, tT: { value: tex[2] }, uZ: { value: new THREE.Vector4(look.z0, look.len, ...(look.side ?? [0.5, 0.62])) } });
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tS, tL, tT; uniform vec4 uZ; varying vec3 vC, vCN; float vDecal = 0.;')
    .replace('#include <map_fragment>', `
      vec3 cn = normalize(vCN + vec3(0., 1e-5, 0.)); vec2 su = vec2((vC.z - uZ.x) / uZ.y, vC.y / 1.2);
      vec4 ds = vC.x > 0. ? texture2D(tL, vec2(1. - su.x, su.y)) : texture2D(tS, su), dt = texture2D(tT, vec2(vC.x / 2.2 + .5, su.x));
      vec4 d = mix(dt, ds, smoothstep(uZ.z, uZ.w, abs(cn.x)));
      diffuseColor.rgb = mix(diffuseColor.rgb, d.rgb, d.a); vDecal = d.a;`)
    .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - .75 * vDecal;');
};

const carbonTex = canvasTex(64, 64, (g) => {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { const u = (i + j) % 4 < 2; const gr = g.createLinearGradient(i * 16, j * 16, i * 16 + (u ? 16 : 0), j * 16 + (u ? 0 : 16)); gr.addColorStop(0, '#0c0d0f'); gr.addColorStop(0.5, '#2b2e33'); gr.addColorStop(1, '#0c0d0f'); g.fillStyle = gr; g.fillRect(i * 16, j * 16, 16, 16); }
}, { repeat: true });

// ---------- обвес: антикрыло на стойках и сплиттер
function kit(U) {
  const M = new THREE.MeshPhysicalMaterial({ map: carbonTex, roughness: 0.4, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.06 });
  const g = new THREE.Group(), wing = new THREE.Group(), duck = new THREE.Group(), split = new THREE.Group(); let to = wing; g.add(wing, duck, split);
  const add = (geo, x, y, z) => { const m = new THREE.Mesh(geo, M); m.position.set(x, y, z); m.castShadow = true; to.add(m); return m; };
  const uv = (geo, k) => { const p = geo.attributes.position, u = geo.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) + p.getY(i)) * k, (p.getZ(i) + p.getY(i)) * k); return geo; };
  const foil = (chord, thick, camber, span) => {
    const sh = new THREE.Shape(), n = 18, y = (t, s) => -camber * Math.sin(Math.PI * t) + s * thick * (1.48 * Math.sqrt(t) - 0.63 * t - 1.76 * t * t + 1.42 * t ** 3 - 0.51 * t ** 4) * 2.4;
    for (let i = 0; i <= n; i++) { const t = (i / n) ** 1.5; sh[i ? 'lineTo' : 'moveTo'](t * chord, y(t, 1)); }
    for (let i = n; i > 0; i--) { const t = (i / n) ** 1.5; sh.lineTo(t * chord, y(t, -1)); }
    return uv(new THREE.ExtrudeGeometry(sh, { depth: span, bevelEnabled: false, curveSegments: 1 }).translate(0, 0, -span / 2).rotateY(Math.PI / 2), 9);
  };
  const w = add(foil(0.36, 0.035, 0.03, 1.86), 0, 1.3, -1.52); w.rotation.x = 0.13;
  const f = add(foil(0.13, 0.014, 0.012, 1.86), 0, 1.352, -1.875); f.rotation.x = 0.5;
  for (const k of [-1, 1]) {
    const e = new THREE.Shape(); e.moveTo(0, 0); e.lineTo(0.5, 0.03); e.lineTo(0.53, 0.25); e.lineTo(0.36, 0.26); e.lineTo(0.02, 0.15);
    add(uv(new THREE.ExtrudeGeometry(e, { depth: 0.012, bevelEnabled: false }).rotateY(Math.PI / 2), 9), k * 0.935 - 0.006, 1.15, -1.47);
    const p = new THREE.Shape(); p.moveTo(0, 0); p.lineTo(0.2, 0); p.quadraticCurveTo(0.2, 0.22, 0.3, 0.4); p.lineTo(0.17, 0.42); p.quadraticCurveTo(0.05, 0.25, 0, 0);
    add(uv(new THREE.ExtrudeGeometry(p, { depth: 0.018, bevelEnabled: false }).rotateY(Math.PI / 2), 9), k * 0.48, 0.9, -1.4);
  }
  to = duck;                                          // низкий спойлер на крышке багажника
  const dk = add(foil(0.26, 0.03, 0.03, 1.36), 0, 1.0, -1.72); dk.rotation.x = 0.42; dk.position.y = 0.985;
  for (const k of [-0.45, 0, 0.45]) add(uv(new THREE.BoxGeometry(0.014, 0.12, 0.2), 9), k, 0.95, -1.8);
  to = split;
  const s = new THREE.Shape(); s.moveTo(-0.98, 0); s.quadraticCurveTo(-0.86, 0.5, -0.4, 0.62); s.lineTo(0.4, 0.62); s.quadraticCurveTo(0.86, 0.5, 0.98, 0); s.lineTo(-0.98, 0);
  add(uv(new THREE.ExtrudeGeometry(s, { depth: 0.022, bevelEnabled: false }).rotateX(Math.PI / 2), 9), 0, 0.135, 1.9);
  const flat = M.clone(); flat.roughness = 0.75; flat.clearcoat = 0.15; flat.clearcoatRoughness = 0.5; split.children.forEach((m) => { m.material = flat; });   // широкая горизонтальная полка иначе слепит
  return { g, wing, duck, split };
}

export function createCar(model) {
  const group = new THREE.Group(), body = new THREE.Group(), src = model.scene.clone(true), wheels = [], cache = new Map(), U = { value: new THREE.Vector2(0, 0) };
  const cv = (w, h) => { const t = canvasTex(w, h, () => {}); t.anisotropy = 8; return t; }, tex = [cv(2048, 512), cv(2048, 512), cv(1024, 2048)], ctx = tex.map((t) => t.image.getContext('2d'));
  const K = kit(), paints = [], accents = [], rims = [], lampsF = [], lampsR = [];
  group.add(src); src.updateMatrixWorld(true);
  const wheelMat = (m) => {
    if (cache.has(m)) return cache.get(m);
    const r = m.clone();
    if (m.name === 'Rim1') { r.metalness = 0.9; r.roughness = 0.24; rims.push(r); }
    if (m.name === 'Tireside') { r.map = r.emissiveMap = null; r.color.set(0x15161a); r.roughness = 0.8; }      // на рисунке остался чужой логотип
    if (m.name === 'Rim2') { r.color.set(0xb9bfc8); r.roughness = 0.14; }
    cache.set(m, r); return r;
  };
  const bodyMat = (m, o, look = LOOK0) => {
    const n = m.name, M = o.matrixWorld.clone(); let r = m.clone();
    if (/^Paint 1/.test(n)) { r.clearcoat = 1; r.normalScale?.setScalar(0.22); paints.push(r); return crushable(r, M, U, decals(tex, look)); }
    if (/^Paint 2/.test(n)) { r.color.set(0x0a0b0d); r.metalness = 0.2; r.roughness = 0.32; r.clearcoat = 1; r.clearcoatRoughness = 0.06; r.normalScale?.setScalar(0.22); }
    else if (n === 'Glass') r = new THREE.MeshPhysicalMaterial({ name: n, color: 0x05080c, roughness: 0.02, metalness: 0, transparent: true, opacity: look.glass ?? 0.6, envMapIntensity: 1.3, side: THREE.DoubleSide, depthWrite: false });
    else if (n === 'Cover') r = new THREE.MeshPhysicalMaterial({ name: n, color: 0x0a0c10, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.12, depthWrite: false });
    else if (n === 'Headlight') { r.emissive.set(0xdfeaff); r.userData.k = look.lamp ?? 1; lampsF.push(r); }
    else if (n === 'Brakelight') { r.emissive.set(0xff0a04); lampsR.push(r); }
    else if (n === 'Signallight') r.emissiveIntensity = 0.4;
    else if (n === 'License') { r.color.set(0x111317); r.map = null; }
    else if (/Interior 3/.test(n)) accents.push(r);
    return crushable(r, M, U);
  };
  const B = src.getObjectByName('Body');
  src.traverse((o) => { if (!o.isMesh) return; let p = o, w = false; while (p) { if (/^Wheel/.test(p.name)) w = true; p = p.parent; } o.material = w ? wheelMat(o.material) : bodyMat(o.material, o); o.castShadow = o.material.transparent !== true; o.receiveShadow = true; });
  for (const n of ['WheelFrontL', 'WheelFrontR', 'WheelRearL', 'WheelRearR']) wheels.push(src.getObjectByName(n));
  const shells = [B, ...model.bodies.map((b) => {
    const g = b.clone(true), done = new Map(); g.updateMatrixWorld(true); g.visible = false;
    g.traverse((o) => { if (!o.isMesh) return; const m = o.material; if (!done.has(m)) done.set(m, bodyMat(m, o, b.userData)); o.material = done.get(m); o.castShadow = o.material.transparent !== true; o.receiveShadow = true; }); return g;
  })], looks = [LOOK0, ...model.bodies.map((b) => b.userData)];
  body.add(B, K.g, ...shells.slice(1)); body.position.y = -DROP; group.add(body);
  for (const w of wheels) w.position.y -= 0.012;       // шина чуть продавлена
  const wx = wheels.map((w) => w.position.x), car = {
    group, body, wheels, glow: new THREE.Color(0, 0, 0), cfg: null, look: LOOK0, wrecked: false,
    apply(c) {
      this.cfg = c; const paint = PAINTS[c.paint][1], look = this.look = looks[c.model];
      wheels.forEach((w, i) => { w.position.x = wx[i] + Math.sign(wx[i]) * (look.track?.[i >> 1] ?? 0); });
      shells.forEach((s, i) => { s.visible = i === c.model; }); for (const k of ['wing', 'duck', 'split']) K[k].position.set(0, look[k][0], look[k][1]);
      drawSide(ctx[0], 2048, 512, c, false, look); drawSide(ctx[1], 2048, 512, c, true, look); drawTop(ctx[2], 1024, 2048, c, look); tex.forEach((t) => { t.needsUpdate = true; });
      for (const m of paints) { m.color.set(paint); m.metalness = [0.1, 0.62, 0.25][c.finish]; m.roughness = [0.42, 0.34, 0.5][c.finish]; m.clearcoat = c.finish === 2 ? 0.25 : 1; m.clearcoatRoughness = c.finish === 2 ? 0.5 : 0.045; }
      for (const m of accents) m.color.set(paint).multiplyScalar(0.5);
      for (const m of rims) m.color.set(RIMS[c.rim][1] ?? paint);
      if (GLOWS[c.glow][1]) this.glow.set(GLOWS[c.glow][1]).multiplyScalar(5); else this.glow.set(0, 0, 0);
      this.repair();
    },
    repair() { this.wrecked = this.dented = false; U.value.set(0, 0); const c = this.cfg; K.wing.visible = c.wing === 2; K.duck.visible = c.wing === 1; K.split.visible = c.splitter; wheels.forEach((w) => { w.visible = true; }); this.lamps(1, 0.5); },
    crumple(seed) { this.wrecked = true; U.value.set(1, seed % 6.28); K.wing.visible = K.duck.visible = K.split.visible = false; this.lamps(0, 0); },
    // помята, но едет: кузов смят слабее, одна фара разбита, крылья на месте
    dent(seed) { this.dented = true; U.value.set(0.85, seed % 6.28); K.split.visible = false; },
    head: 1, dimHead(v) { for (const m of lampsF) m.emissiveIntensity = v ? 0.6 * this.head : 55 * this.head * m.userData.k; },   // на время зеркального кадра
    lamps(front, rear) { this.head = front; for (const m of lampsF) m.emissiveIntensity = 55 * front * m.userData.k; for (const m of lampsR) m.emissiveIntensity = 30 * rear; },
    setEnv(t) { group.traverse((o) => { if (o.isMesh) o.material.envMap = t; }); },
  };
  return car;
}
