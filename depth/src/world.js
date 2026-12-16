// Подводный мир «Глубины»: цвет воды и свет по глубине, поверхность, лучи солнца, морской снег,
// скальная стена и обитатели, которые появляются по зонам глубины.
import * as THREE from 'three';
import {
  createJelly, animateJelly, createAngler, createSiphonophore, animateSiphonophore,
  createWreck, createWhaleBones, createVent, createCoral, rockGeometry, fishGeometry,
  createShark, animateShark, createSquid, animateSquid,
  createDolphin, createOrca, createSpermWhale, animateCetacean,
} from './models.js';
import { depthAt, INTRO, K } from './game.js';

export const S = 0.2;          // единиц сцены на метр глубины
export const WALL_Z = -17;     // скальная стена за подлодкой
const SLOT = 22;               // высота «этажа» с декором, в единицах (110 м)
const CHUNK = 50;              // высота куска стены

// ---------- шум ----------
function hash(i, j = 0, k = 0) {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1, y * 2.1) * 0.28 + vnoise(x * 4.3, y * 4.3) * 0.17;

// ---------- цвет воды и свет по глубине (метры) ----------
const ENV = [
  { d: 0, water: 0x3ab6dd, fog: 0.016, hemi: 1.15, sun: 1.5 },
  { d: 60, water: 0x1a90c4, fog: 0.018, hemi: 0.95, sun: 1.1 },
  { d: 200, water: 0x0b5686, fog: 0.022, hemi: 0.6, sun: 0.4 },
  { d: 500, water: 0x05304f, fog: 0.025, hemi: 0.25, sun: 0 },
  { d: 1000, water: 0x02162a, fog: 0.028, hemi: 0.1, sun: 0 },
  { d: 2000, water: 0x010812, fog: 0.03, hemi: 0.05, sun: 0 },
  { d: 3200, water: 0x000306, fog: 0.032, hemi: 0.035, sun: 0 },
];
const _ca = new THREE.Color(), _cb = new THREE.Color();
function envAt(d, out) {
  let i = 0;
  while (i < ENV.length - 2 && d > ENV[i + 1].d) i++;
  const a = ENV[i], b = ENV[i + 1];
  const k = Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d)));
  out.water.copy(_ca.setHex(a.water)).lerp(_cb.setHex(b.water), k);
  out.fog = a.fog + (b.fog - a.fog) * k;
  out.hemi = a.hemi + (b.hemi - a.hemi) * k;
  out.sun = a.sun + (b.sun - a.sun) * k;
  return out;
}

export function createWorld(scene, { low = false } = {}) {
  const env = { water: new THREE.Color(), fog: 0, hemi: 0, sun: 0 };
  scene.background = new THREE.Color(0x1a90c4);
  scene.fog = new THREE.FogExp2(0x1a90c4, 0.018);

  const hemi = new THREE.HemisphereLight(0x9fe8ff, 0x0a2030, 1.5);
  const sun = new THREE.DirectionalLight(0xfff2d0, 2);
  sun.position.set(10, 60, 20);
  scene.add(hemi, sun, sun.target);

  // фиксированный набор точечных светильников для светящихся обитателей
  // (число источников света не меняется — шейдеры не перекомпилируются)
  const lightPool = [];
  for (let i = 0; i < 3; i++) {
    const l = new THREE.PointLight(0xffffff, 0, 14, 1.6);
    scene.add(l);
    lightPool.push(l);
  }

  // ---------- поверхность (вид снизу) ----------
  const surfMat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uCam: { value: new THREE.Vector3() } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `
      uniform float uTime; uniform vec3 uCam; varying vec3 vW;
      float h(vec2 p){ return sin(p.x*0.35+uTime*1.3)*cos(p.y*0.41-uTime*1.1) + sin((p.x+p.y)*0.23+uTime*0.7)*0.6; }
      void main(){
        vec2 p = vW.xz;
        float c = h(p) + h(p*2.3+7.0)*0.5;
        float caust = pow(1.0 - abs(sin(c*2.2)), 6.0);
        float dist = length(vW - uCam);
        float fade = exp(-dist * 0.012);
        vec3 base = mix(vec3(0.35,0.8,0.95), vec3(0.9,1.0,1.0), caust);
        // окно Снелла: прямо над камерой — ярко, к горизонту — отражение толщи
        float up = clamp((vW.y - uCam.y) / max(dist, 0.001), 0.0, 1.0);
        vec3 col = mix(vec3(0.1,0.45,0.65), base, smoothstep(0.45, 0.8, up));
        gl_FragColor = vec4(col * 1.6, fade);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false,
  });
  const surface = new THREE.Mesh(new THREE.PlaneGeometry(600, 600, 1, 1), surfMat);
  surface.rotation.x = Math.PI / 2;
  surface.position.y = 0;
  scene.add(surface);

  // ---------- лучи солнца ----------
  const rayMat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0.5 }, uTime: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `
      uniform float uOpacity; uniform float uTime; varying vec2 vUv;
      void main(){
        float edge = sin(vUv.x * 3.14159);
        float flick = 0.75 + 0.25 * sin(uTime * 0.9 + vUv.x * 9.0);
        float a = uOpacity * pow(edge, 3.0) * pow(vUv.y, 2.2) * flick;
        gl_FragColor = vec4(vec3(0.75, 0.95, 1.0) * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const rays = [];
  const rayGeo = new THREE.PlaneGeometry(1, 1);
  rayGeo.translate(0, -0.5, 0);
  for (let i = 0; i < (low ? 7 : 12); i++) {
    const r = new THREE.Mesh(rayGeo, rayMat);
    const w = 2 + hash(i, 5) * 5, h = 60 + hash(i, 6) * 50;
    r.scale.set(w, h, 1);
    r.userData = { x: -40 + hash(i, 7) * 80, z: -14 + hash(i, 8) * 16, tilt: 0.25 + hash(i, 9) * 0.1, ph: hash(i, 10) * 6 };
    r.renderOrder = 4;
    scene.add(r);
    rays.push(r);
  }

  // ---------- морской снег ----------
  const SNOW_N = low ? 900 : 2200, BOX = 60;
  const sp = new Float32Array(SNOW_N * 3), ss = new Float32Array(SNOW_N), tw = new Float32Array(SNOW_N);
  for (let i = 0; i < SNOW_N; i++) {
    sp[i * 3] = Math.random() * BOX; sp[i * 3 + 1] = Math.random() * BOX; sp[i * 3 + 2] = Math.random() * BOX;
    ss[i] = 0.4 + Math.random();
    tw[i] = Math.random() < 0.12 ? 1 + Math.random() * 6 : 0; // светящийся планктон
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  snowGeo.setAttribute('size', new THREE.BufferAttribute(ss, 1));
  snowGeo.setAttribute('tw', new THREE.BufferAttribute(tw, 1));
  const snowMat = new THREE.ShaderMaterial({
    uniforms: { uCam: { value: new THREE.Vector3() }, uBox: { value: BOX }, uColor: { value: new THREE.Color(0xcfe8f0) }, uOpacity: { value: 0.7 }, uScale: { value: 300 }, uStretch: { value: 0 }, uDeep: { value: 0 }, uTime: { value: 0 } },
    vertexShader: `
      attribute float size; attribute float tw; uniform vec3 uCam; uniform float uBox; uniform float uScale; uniform float uStretch;
      uniform float uDeep; uniform float uTime;
      varying float vA; varying float vG;
      void main(){
        vec3 p = mod(position - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vA = clamp(1.0 - d / (uBox * 0.55), 0.0, 1.0) * smoothstep(2.0, 7.0, d);
        vG = tw > 0.0 ? uDeep * pow(0.5 + 0.5 * sin(uTime * (0.8 + tw * 0.4) + tw * 7.0), 3.0) : 0.0;
        gl_PointSize = min(9.0, size * uScale / max(d, 0.5)) * (1.0 + uStretch) * (1.0 + vG * 1.5);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity; varying float vA; varying float vG;
      void main(){
        vec2 c = gl_PointCoord - 0.5;
        float a = smoothstep(0.5, 0.1, length(c)) * vA * (uOpacity + vG * 2.0);
        vec3 col = mix(uColor, vec3(0.3, 1.0, 0.85), clamp(vG * 2.0, 0.0, 1.0));
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const snow = new THREE.Points(snowGeo, snowMat);
  snow.frustumCulled = false;
  scene.add(snow);

  // ---------- скальная стена ----------
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.0, flatShading: true });
  const SX = low ? 46 : 70, SY = low ? 18 : 28, W = 160;
  const chunks = [];
  // стена идёт наискосок: слева близко, справа уходит в синеву; рёбра вытянуты по вертикали
  // у поверхности стена развёрнута сильнее (уходит вглубь кадра), к ~150 м выравнивается
  const wallTurn = (y) => 0.32 + 1.35 * (1 - THREE.MathUtils.smoothstep(-y / S, 30, 190));
  const wallZ = (x, y) => WALL_Z - (x + 10) * wallTurn(y) + (fbm(x * 0.08, y * 0.03) - 0.5) * 11 + (fbm(x * 0.25 + 40, y * 0.12) - 0.5) * 3;
  const rockCol = (y, n) => {
    const d = -y / S;
    const c = new THREE.Color();
    if (d < 150) c.setRGB(0.4 + n * 0.16, 0.36 + n * 0.12, 0.28 + n * 0.08);          // песчаник
    else if (d < 1000) c.setRGB(0.26 + n * 0.12, 0.27 + n * 0.12, 0.29 + n * 0.12);  // серая скала
    else c.setRGB(0.16 + n * 0.1, 0.15 + n * 0.08, 0.15 + n * 0.08);                // базальт
    // белые бактериальные пятна и ржавые потёки
    if (d > 600 && n > 0.78) c.setRGB(0.75, 0.75, 0.7);
    if (d < 150 && n > 0.8) c.setRGB(0.85, 0.45, 0.4);
    return c;
  };
  function buildChunk(mesh, k) {
    const y0 = -k * CHUNK;
    const pos = mesh.geometry.attributes.position;
    const col = mesh.geometry.attributes.color;
    for (let j = 0; j <= SY; j++) {
      for (let i = 0; i <= SX; i++) {
        const idx = j * (SX + 1) + i;
        const x = -W / 2 + (i / SX) * W;
        const y = y0 - (j / SY) * CHUNK;
        pos.setXYZ(idx, x, y, wallZ(x, y));
        const n = fbm(x * 0.3 + 11, y * 0.3);
        const c = rockCol(y, n);
        col.setXYZ(idx, c.r, c.g, c.b);
      }
    }
    pos.needsUpdate = true; col.needsUpdate = true;
    mesh.geometry.computeVertexNormals();
    mesh.geometry.computeBoundingSphere();
    mesh.userData.k = k;
  }
  for (let c = 0; c < 4; c++) {
    const g = new THREE.PlaneGeometry(W, CHUNK, SX, SY);
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    const m = new THREE.Mesh(g, wallMat);
    m.userData.k = -999;
    scene.add(m);
    chunks.push(m);
  }

  // ---------- декор по «этажам» ----------
  const fishGeo = fishGeometry();
  const fishMat = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b6258, roughness: 1, flatShading: true });
  const rockGeos = [1, 2, 3, 4].map((s) => rockGeometry(s * 977));
  const slots = new Map();
  let salt = 1;

  function makeSchool(rnd, d) {
    const n = low ? 40 : 70;
    const im = new THREE.InstancedMesh(fishGeo, fishMat, n);
    const cols = d < 120 ? [0xffd34d, 0x6fd3ff, 0xffffff] : [0xa8c8d8, 0xd0e4ee];
    const c = new THREE.Color(cols[Math.floor(rnd() * cols.length)]);
    for (let i = 0; i < n; i++) im.setColorAt(i, c.clone().offsetHSL(0, 0, (rnd() - 0.5) * 0.15));
    im.frustumCulled = false;
    const seeds = Array.from({ length: n }, () => [rnd() * 6.28, 0.7 + rnd() * 0.6, (rnd() - 0.5) * 2, (rnd() - 0.5) * 2]);
    const R = 5 + rnd() * 4, sp = (rnd() < 0.5 ? 1 : -1) * (0.25 + rnd() * 0.2);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(0.9, 0.9, 0.9);
    return {
      obj: im,
      update(t) {
        for (let i = 0; i < n; i++) {
          const [a0, r, dy, dz] = seeds[i];
          const a = a0 * 0.15 + t * sp + i * 0.09;
          p.set(Math.cos(a) * R * r, Math.sin(a * 2 + a0) * 1.4 + dy, Math.sin(a) * R * 0.45 * r + dz);
          e.set(0, sp > 0 ? -a - Math.PI / 2 : -a + Math.PI / 2, Math.sin(t * 8 + i) * 0.15);
          q.setFromEuler(e);
          m4.compose(p, q, sc);
          im.setMatrixAt(i, m4);
        }
        im.instanceMatrix.needsUpdate = true;
      },
    };
  }
  function makeLedge(rnd, d, wide = 1) {
    const g = new THREE.Group();
    const n = 4 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      const r = new THREE.Mesh(rockGeos[Math.floor(rnd() * 4)], rockMat);
      const s = (1.5 + rnd() * 2.5) * wide;
      r.scale.set(s * 1.4, s * 0.8, s);
      r.position.set((rnd() - 0.5) * 12 * wide, -s * 0.3, (rnd() - 0.5) * 3);
      r.rotation.y = rnd() * 6;
      g.add(r);
    }
    return g;
  }
  // акула кружит вокруг оси спуска на своей глубине
  function addShark(add, rnd, yc, d) {
    const blue = d > 220;
    const sh = createShark({ tint: blue ? 0x355a86 : 0x56616b, scale: blue ? 1.1 + rnd() * 0.3 : 0.55 + rnd() * 0.2 }); // на мелководье — небольшие акулы
    const R = (blue ? 7.5 : 6) + rnd() * 3, w = (rnd() < 0.5 ? 1 : -1) * (0.32 + rnd() * 0.12), a0 = rnd() * 6.28, cz = -1.5;
    add(sh, 0, yc, 0, (t, o) => {
      const a = a0 + t * w;
      o.position.set(Math.cos(a) * R, yc + Math.sin(a * 0.8) * 1.2, cz + Math.sin(a) * R);
      // направление движения — касательная к кругу
      const dx = -Math.sin(a) * w, dz = Math.cos(a) * w;
      o.rotation.set(0, Math.atan2(-dz, dx), Math.cos(a * 0.8) * 0.12);
      animateShark(o, t, 1);
    });
  }
  // гигантский кальмар бродит рывками у своей точки
  // escort — первый кальмар: когда подлодка до него доходит, он несколько секунд ныряет рядом с ней
  function addSquid(add, rnd, y, escort = false) {
    const sq = createSquid(1.3 + rnd() * 0.6);
    const side = rnd() < 0.5 ? -1 : 1;
    let cx = side * (10 + rnd() * 4), cy = y + rnd() * 5, cz = -4 - rnd() * 3;
    const st = { x: cx, y: cy, z: cz, hd: rnd() * 6.28, pitch: 0, last: null, cyc: rnd(), chase: escort ? -1 : 99 };
    add(sq, cx, cy, cz, (t, o) => {
      const dt = st.last === null ? 0 : Math.min(0.1, t - st.last);
      st.last = t;
      if (st.chase === -1 && subY !== null && subY < cy + 12) st.chase = 0;
      if (st.chase >= 0 && st.chase < 9 && subY !== null && subY < st.y + 15) {
        st.chase += dt;
        const tx = side * 7.5, ty = subY + 1.5 + Math.sin(t * 0.8) * 1.2, tz = -2.5;
        const k = Math.min(1, dt * (st.chase < 1.5 ? 1.5 : 2.6));
        st.x += (tx - st.x) * k; st.y += (ty - st.y) * k; st.z += (tz - st.z) * k;
        o.position.set(st.x, st.y, st.z);
        // ныряет мантией вниз, щупальца тянутся вверх
        o.rotation.y += (0 - o.rotation.y) * Math.min(1, dt * 2);
        o.rotation.z += (-1.25 - o.rotation.z) * Math.min(1, dt * 2);
        const c = (t * 0.7) % 1;
        animateSquid(o, t, c < 0.2 ? Math.sin((c / 0.2) * Math.PI) : 0);
        if (st.chase >= 9 || !(subY < st.y + 15)) { cx = st.x; cy = st.y; cz = st.z; st.pitch = o.rotation.z; st.hd = o.rotation.y; }
        return;
      }
      if (st.chase >= 0 && st.chase < 99) { st.chase = 99; cx = st.x; cy = st.y; cz = st.z; st.pitch = 0; }
      const prev = st.cyc;
      st.cyc = (st.cyc + dt * 0.3) % 1;
      if (st.cyc < prev) {
        // новый рывок — в сторону случайной точки рядом с «домом»
        const tx = cx + (Math.random() - 0.5) * 10, ty = cy + (Math.random() - 0.5) * 4, tz = cz + (Math.random() - 0.5) * 4;
        st.hd = Math.atan2(-(tz - st.z), tx - st.x);
        st.pitch = Math.atan2(ty - st.y, Math.hypot(tx - st.x, tz - st.z)) * 0.6;
      }
      const c = st.cyc;
      const pulse = c < 0.18 ? Math.sin((c / 0.18) * Math.PI) : 0;
      const v = c < 0.45 ? 4.5 * Math.pow(1 - c / 0.45, 2) : 0.15;
      st.x += Math.cos(st.hd) * Math.cos(st.pitch) * v * dt;
      st.z -= Math.sin(st.hd) * Math.cos(st.pitch) * v * dt;
      st.y += Math.sin(st.pitch) * v * dt;
      o.position.set(st.x, st.y, st.z);
      const TAU = Math.PI * 2;
      const diff = ((((st.hd - o.rotation.y + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
      o.rotation.y += diff * Math.min(1, dt * 2.5);
      o.rotation.z += (st.pitch - o.rotation.z) * Math.min(1, dt * 2.5);
      animateSquid(o, t, pulse);
    });
  }
  // что живёт на этаже k
  function fillSlot(k) {
    const rnd = (() => { let i = 0; return () => hash(k, salt, i++); })();
    const y = -k * SLOT - 6 - rnd() * 10;
    const d = -y / S;
    const items = [];
    const add = (obj, x, yy, z, update = null, light = null) => {
      obj.position.set(x, yy, z);
      scene.add(obj);
      items.push({ obj, update, light });
    };
    const ledgeX = (rnd() < 0.5 ? -1 : 1) * (10 + rnd() * 22);
    const wz = wallZ(ledgeX, y);
    // уступ на стене
    if (rnd() < 0.85) {
      const L = makeLedge(rnd, d);
      add(L, ledgeX, y, wz + 3.5);
      if (d < 180) {
        const c = createCoral(Math.floor(rnd() * 1e6) + 1);
        add(c, ledgeX, y + 0.6, wz + 3.5);
      }
    }
    // у поверхности подлодку сторожит акула-сопровождающая (см. escorts), здесь — только фоновые
    if (k > 0 && d < 900 && rnd() < (d < 220 ? 0.2 : 0.4)) addShark(add, rnd, y + 4, d);
    // кальмары с ~600 м (x4): на «этаже» 580–630 м кальмар есть всегда и ныряет рядом с подлодкой
    if (k === 5) addSquid(add, rnd, y, true);
    else if (d > 600 && rnd() < 0.35) addSquid(add, rnd, y);
    if (d < 260) {
      if (rnd() < 0.75) { const s = makeSchool(rnd, d); add(s.obj, -6 + rnd() * 18, y + rnd() * 8, -7 + rnd() * 3, s.update); }
    } else if (d < 1000) {
      const jn = rnd() < 0.7 ? 1 + Math.floor(rnd() * 3) : 0;
      for (let i = 0; i < jn; i++) {
        const j = createJelly(0.5 + rnd() * 0.15, 0.8 + rnd() * 1.2);
        add(j, -20 + rnd() * 40, y + rnd() * 12, -12 + rnd() * 10, (t, o) => { animateJelly(o, t); o.position.y += Math.sin(t * 2.2 + o.userData.phase) * 0.004; });
      }
      if (rnd() < 0.3) { const s = makeSchool(rnd, d); add(s.obj, -10 + rnd() * 20, y + rnd() * 6, -8 + rnd() * 3, s.update); }
      if (k === wreckSlot) {
        const w = createWreck();
        add(w, ledgeX * 0.6, y - 2, wallZ(ledgeX * 0.6, y) + 6);
      }
    } else {
      const r = rnd();
      if (r < 0.36) {
        const a = createAngler();
        const side = rnd() < 0.5 ? -1 : 1;
        a.scale.setScalar(0.9 + rnd() * 0.6);
        a.rotation.y = side > 0 ? Math.PI : 0;
        add(a, side * (6.5 + rnd() * 4), y + rnd() * 6, -3 - rnd() * 3, (t, o) => {
          o.userData.tail.rotation.y = Math.sin(t * 3) * 0.3;
          o.position.x += Math.sin(t * 0.5) * 0.004;
        }, { color: 0x7dffe0, intensity: 7, at: a.userData.lure });
      } else if (r < 0.7) {
        const s = createSiphonophore(20 + Math.floor(rnd() * 16), 0.75 + rnd() * 0.2);
        add(s, -20 + rnd() * 22, y + rnd() * 8, -6 - rnd() * 5, (t, o) => animateSiphonophore(o, t));
      } else if (r < 0.95) {
        const j = createJelly(0.9 + rnd() * 0.12, 0.6 + rnd());
        add(j, -14 + rnd() * 28, y + rnd() * 10, -10 + rnd() * 7, (t, o) => animateJelly(o, t));
      }
      if (d > 1800 && rnd() < 0.45) {
        const v = createVent();
        add(v, ledgeX, y + 0.5, wz + 3.5, null, { color: 0xff7a2a, intensity: 12, at: v, offset: new THREE.Vector3(0, 7.5, 0), smoke: v.userData.chimneys });
      } else if (d > 1200 && rnd() < 0.2) {
        const b = createWhaleBones();
        b.rotation.y = rnd() * 0.6 - 0.3;
        add(b, ledgeX, y + 0.8, wz + 4);
      }
    }
    slots.set(k, items);
  }
  function clearSlot(k) {
    for (const it of slots.get(k) || []) {
      scene.remove(it.obj);
      it.obj.traverse((o) => {
        if (o.isMesh || o.isLine) {
          if (!rockGeos.includes(o.geometry) && o.geometry !== fishGeo) o.geometry.dispose();
        }
      });
    }
    slots.delete(k);
  }
  let wreckSlot = 5;
  let subY = null; // высота подлодки во время погружения (для кальмара-сопровождающего), иначе null

  // ---------- сопровождающие: плывут рядом с подлодкой по спирали несколько секунд ----------
  // акула — у поверхности и в начале спуска, дельфины — на x1.5, касатка — на x2, кашалот — на x3
  const atMult = (m) => depthAt(INTRO + Math.log(m) / K) + 25; // мировая глубина (м) для множителя
  const ESCORTS = [
    { kind: 'dolphin', at: atMult(1.5) },
    { kind: 'orca', at: atMult(2) },
    { kind: 'whale', at: atMult(3) },
  ];
  const escorts = [];
  let escortDone = new Set();
  let shark = null;
  function member(obj, o) {
    obj.position.set(0, -1e4, 0);
    scene.add(obj);
    const m = {
      obj, phase: 'come', t: 0, vel: new THREE.Vector3(0, -1, 0), prev: null,
      R: 6, w: 0.5, a: 0, dy: -2, cz: -1, dur: 6, out: 6, maxP: 1, anim: 1, until: Infinity, ...o,
    };
    escorts.push(m);
    return m;
  }
  function spawnEscort(kind, sy) {
    const side = Math.random() < 0.5 ? 1 : -1, a0 = Math.random() * 6.28;
    const spin = side * 1;
    if (kind === 'dolphin') {
      for (let i = 0; i < 3; i++) {
        const m = member(createDolphin(0.95 + i * 0.08), {
          kind, R: 4.6 + i * 1.3, w: spin * (0.62 - i * 0.06), a: a0 - i * 0.55, dy: -2 - i * 1.3, dur: 4.6 + i * 0.4, out: 8, maxP: 0.7, anim: 1.6,
        });
        m.obj.position.set(Math.cos(a0) * 20, sy - 16 - i * 2, Math.sin(a0) * 12);
      }
    } else if (kind === 'orca') {
      const m = member(createOrca(1.6), { kind, R: 6.8, w: spin * 0.42, a: a0, dy: -4.5, cz: -1.5, dur: 5.5, out: 6, maxP: 0.55, anim: 1.1 });
      m.obj.position.set(Math.cos(a0) * 22, sy - 20, Math.sin(a0) * 12);
    } else if (kind === 'whale') {
      const m = member(createSpermWhale(1.35), { kind, R: 8, w: spin * 0.16, a: a0, dy: -4.5, cz: -2.5, dur: 7, out: 3, maxP: 0.35, anim: 0.55 });
      m.obj.position.set(Math.cos(a0) * 16, sy - 30, -6);
    }
  }
  function disposeObj(obj) {
    scene.remove(obj);
    obj.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose?.(); } });
  }
  const _t = new THREE.Vector3(), _d = new THREE.Vector3();
  function updateEscorts(dt, depth, sub, diving, camera) {
    // акула у поверхности: кружит вокруг подлодки и уходит, когда та нырнула глубже ~175 м
    if (shark && shark.phase !== 'go' && depth > 175) { shark.phase = 'go'; shark.t = 0; }
    if (diving && sub !== null) {
      for (const e of ESCORTS) if (!escortDone.has(e.kind) && depth >= e.at - 35) { escortDone.add(e.kind); spawnEscort(e.kind, sub); }
    }
    for (let i = escorts.length - 1; i >= 0; i--) {
      const m = escorts[i], o = m.obj;
      m.t += dt;
      if (m.phase !== 'go' && (sub === null || (m.kind !== 'shark' && !diving) || m.t > m.dur)) { m.phase = 'go'; m.t = 0; }
      if (m.phase === 'come' && m.t > 2) m.phase = 'stay';
      if (m.phase === 'go') {
        // уплывает от оси наружу, понемногу отставая
        _d.set(o.position.x, 0, o.position.z - m.cz);
        if (_d.lengthSq() < 0.01) _d.set(1, 0, 0);
        _d.normalize().multiplyScalar(m.out);
        m.vel.lerp(_t.set(_d.x, m.vel.y * 0.98, _d.z), Math.min(1, dt * 1.5));
        o.position.addScaledVector(m.vel, dt);
        if (m.t > 14 || o.position.distanceTo(camera.position) > 85) {
          disposeObj(o);
          escorts.splice(i, 1);
          if (m === shark) shark = null;
          continue;
        }
      } else {
        m.a += m.w * dt;
        const tx = Math.cos(m.a) * m.R, tz = m.cz + Math.sin(m.a) * m.R;
        const ty = sub + m.dy + Math.sin(m.t * 0.9 + m.R) * 0.6;
        const k = Math.min(1, dt * (m.phase === 'come' ? 1.3 : 2.6));
        _t.set(tx, ty, tz).sub(o.position).multiplyScalar(k);
        if (dt > 0) m.vel.lerp(_d.copy(_t).divideScalar(dt), Math.min(1, dt * 4));
        o.position.add(_t);
      }
      // нос — по направлению движения
      const hs = Math.hypot(m.vel.x, m.vel.z);
      if (hs > 0.05) o.rotation.y = Math.atan2(-m.vel.z, m.vel.x);
      const p = Math.atan2(m.vel.y, Math.max(hs, 0.001));
      o.rotation.z += (THREE.MathUtils.clamp(p, -m.maxP, m.maxP) - o.rotation.z) * Math.min(1, dt * 3);
      const sp = m.anim * (1 + Math.min(1, m.vel.length() / 10) * 0.6);
      if (m.kind === 'shark') animateShark(o, time, sp); else animateCetacean(o, time, sp);
    }
  }

  const _v = new THREE.Vector3();
  let time = 0;
  const emitters = [];

  return {
    S,
    wallZ,
    // новый «мир» на рейс: другой набор обитателей
    reseed(seed) {
      salt = (seed % 100000) + 1;
      wreckSlot = 3 + Math.floor(hash(salt, 99) * 5);
      for (const k of [...slots.keys()]) clearSlot(k);
      for (const m of escorts) disposeObj(m.obj);
      escorts.length = 0;
      escortDone = new Set();
      shark = member(createShark({ tint: 0x4a5560, scale: 0.7 }), {
        kind: 'shark', phase: 'stay', R: 6.5, w: (hash(salt, 7) < 0.5 ? 1 : -1) * 0.42, a: hash(salt, 8) * 6.28, dy: -1.2, cz: -1.5, out: 5, maxP: 0.6, anim: 0.9, dur: Infinity,
      });
      shark.obj.position.set(Math.cos(shark.a) * 6.5, -6, -1.5 + Math.sin(shark.a) * 6.5);
    },
    // depth — метры (для цвета и света); sub — высота подлодки в сцене; diving — идёт погружение
    update(dt, depth, camera, { speed = 0, sub = null, diving = false } = {}) {
      subY = diving ? sub : null;
      time += dt;
      updateEscorts(dt, depth, sub, diving, camera);
      envAt(depth, env);
      scene.background.copy(env.water);
      scene.fog.color.copy(env.water);
      scene.fog.density = env.fog;
      hemi.intensity = env.hemi;
      hemi.color.copy(env.water).lerp(_ca.setHex(0xffffff), 0.4);
      sun.intensity = env.sun;
      sun.position.set(camera.position.x + 10, camera.position.y + 60, 20);
      sun.target.position.set(camera.position.x, camera.position.y, 0);

      surfMat.uniforms.uTime.value = time;
      surfMat.uniforms.uCam.value.copy(camera.position);
      surface.visible = depth < 260;
      surface.position.x = camera.position.x;
      surface.position.z = camera.position.z;

      const rayK = Math.max(0, 1 - depth / 230);
      rayMat.uniforms.uOpacity.value = 0.42 * rayK;
      rayMat.uniforms.uTime.value = time;
      for (const r of rays) {
        r.visible = rayK > 0.01;
        const u = r.userData;
        r.position.set(camera.position.x + u.x + Math.sin(time * 0.15 + u.ph) * 2, 0, u.z);
        r.rotation.set(0, Math.atan2(camera.position.x - r.position.x, camera.position.z - r.position.z), u.tilt * Math.sin(u.ph + 1));
      }

      snowMat.uniforms.uCam.value.copy(camera.position);
      snowMat.uniforms.uColor.value.copy(depth < 300 ? _ca.setHex(0xd8f2ff) : _ca.setHex(0xbcd6e0));
      snowMat.uniforms.uOpacity.value = 0.3 + Math.min(0.25, depth / 2500);
      snowMat.uniforms.uStretch.value = Math.min(1.5, Math.abs(speed) / 60);
      snowMat.uniforms.uDeep.value = Math.min(1, Math.max(0, (depth - 400) / 600));
      snowMat.uniforms.uTime.value = time;

      // стена
      const cy = camera.position.y;
      const k0 = Math.floor(-cy / CHUNK) - 1;
      const need = [k0, k0 + 1, k0 + 2, k0 + 3];
      const free = chunks.filter((c) => !need.includes(c.userData.k));
      for (const k of need) {
        if (k < 0) continue;
        if (!chunks.some((c) => c.userData.k === k)) { const c = free.pop(); if (c) buildChunk(c, k); }
      }
      for (const c of chunks) c.visible = c.userData.k >= 0 && need.includes(c.userData.k);

      // декор: этажи в пределах видимости
      const ks = Math.max(0, Math.floor(-cy / SLOT) - 3), ke = Math.floor(-cy / SLOT) + 4;
      for (const k of [...slots.keys()]) if (k < ks || k > ke) clearSlot(k);
      for (let k = ks; k <= ke; k++) if (!slots.has(k)) fillSlot(k);

      emitters.length = 0;
      for (const items of slots.values()) {
        for (const it of items) {
          if (it.update) it.update(time, it.obj);
          if (it.light) {
            if (it.light.at === it.obj) _v.copy(it.light.offset || _v.set(0, 0, 0)).applyMatrix4(it.obj.matrixWorld);
            else it.light.at.getWorldPosition(_v);
            emitters.push({ p: _v.clone(), l: it.light, d: _v.distanceToSquared(camera.position) });
          }
        }
      }
      emitters.sort((a, b) => a.d - b.d);
      lightPool.forEach((l, i) => {
        const e = emitters[i];
        if (e) { l.position.copy(e.p); l.color.setHex(e.l.color); l.intensity = e.l.intensity * (0.85 + 0.15 * Math.sin(time * 6 + i)); }
        else l.intensity = 0;
      });
    },
    // точки дыма над чёрными курильщиками (для частиц в main)
    smokePoints() {
      const out = [];
      for (const items of slots.values()) for (const it of items) if (it.light?.smoke) {
        for (const c of it.light.smoke) out.push(c.clone().applyMatrix4(it.obj.matrixWorld));
      }
      return out;
    },
    // позиции обитателей для сонара
    blips() {
      const out = [];
      for (const items of slots.values()) for (const it of items) if (it.update || it.light) out.push(it.obj.position);
      for (const m of escorts) out.push(m.obj.position);
      return out;
    },
    envAt: (d) => envAt(d, { water: new THREE.Color(), fog: 0, hemi: 0, sun: 0 }),
  };
}
