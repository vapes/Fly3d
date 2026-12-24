import * as THREE from 'three';
import './safe.js';
import { trackAt, IN, OUT, R, LINE_X } from '../../oval/src/track.js';
import { createWorld, loadTextures } from '../../oval/src/world.js';
import { loadCar, createCar, WHEEL_R } from './car.js';
import { wetRoad, Mirror } from './road.js';
import { createPost } from './post.js';
import { createFx } from './fx.js';

// ?shot=0…3 — камера, ?t=1.2 — застывший кадр, ?clean — без кнопок, ?scale=1 — чёткость
const QS = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
const STILL = QS.has('t'), PHONE = QS.has('low') || /iPhone|iPad|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)), SCALE = Number(QS.get('scale')) || Math.min(devicePixelRatio, PHONE ? 1 : 1.5);
if (QS.has('clean')) document.body.classList.add('clean');
const fail = (e) => { $('loading').textContent = 'Не удалось загрузить сцену. Обновите страницу.'; throw e; };
const [tex, model] = await Promise.all([loadTextures(), loadCar(), ...['700 40px Oswald', 'italic 700 40px Oswald'].map((f) => document.fonts.load(f, 'ОВАЛ 7').catch(() => {}))]).catch(fail);

const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false;
// Сбой видеочипа показываем текстом, а не чёрным экраном
const report = (s) => { const e = $('fault'); e.hidden = false; e.textContent = s; };
renderer.debug.onShaderError = (gl, prog, vs, fs) => { const log = [gl.getProgramInfoLog(prog), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join(' ').slice(0, 400); console.error(log); report('Видеокарта не приняла шейдер. Пришлите снимок экрана: ' + log); };
renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); report('Видеокарте не хватило памяти на эту сцену. Обновите страницу или откройте на компьютере.'); });
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1, 0.12, 1400);
scene.fog = new THREE.FogExp2(0x141d30, 0.0042);

// ================= Стадион ночью =================
const world = createWorld({ low: false, tex }); scene.add(world.root);
world.blimp.visible = false; world.sky.visible = false;
world.pylon.draw('НОЧЬ', [{ css: '#c8102e', ink: '#fff', num: '7' }, { css: '#1552c4', ink: '#fff', num: '33' }, { css: '#ffd21f', ink: '#111', num: '88' }]);
world.root.traverse((o) => { if (o.isMesh && o.material.map === tex.trees) o.material.color.setRGB(0.016, 0.022, 0.04); });
world.root.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial && o.material.color.getHex() === 0x18232c) { o.material.emissive.set(0xffb878); o.material.emissiveIntensity = 0.5; } });   // в ложах горит свет
world.crowdM.emissiveIntensity = 0.16;
world.lampM.emissive.set(0xdce8ff); world.lampM.emissiveIntensity = 40;
const mirror = new Mirror(PHONE);
world.road.material = wetRoad(world.road.material, tex, mirror.U); world.apron.material = wetRoad(world.apron.material, tex, mirror.U); world.pit.material = world.apron.material;

// вечернее небо: полоса заката у горизонта, облака с дневной панорамы, подсвеченные снизу
const sky = new THREE.Mesh(new THREE.SphereGeometry(850, 48, 24), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { map: { value: tex.sky } },
  vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w * .99999; }',
  fragmentShader: `precision highp float; varying vec3 d; uniform sampler2D map;
    void main(){ vec3 v = normalize(d); float h = max(v.y, 0.), az = clamp(dot(v.xz / max(length(v.xz), 1e-4), vec2(-.8762, .4819)) * .5 + .5, 0., 1.);
      vec3 p = texture2D(map, vec2(atan(v.z, v.x) * .15915494 + .5, clamp(asin(h) * .63661977, .002, .998))).rgb; float cl = smoothstep(.35, .95, p.r);
      vec3 c = mix(vec3(.030, .050, .105), vec3(.004, .008, .022), smoothstep(0., .55, h));
      float g = exp(-h * 7.) * pow(az, 2.2);
      c += vec3(1.05, .33, .085) * g * .5 + vec3(.16, .08, .15) * exp(-h * 3.2) * pow(az, 1.6) * .22;
      c *= mix(1., .55 + 1.1 * g, cl * .75); c += cl * vec3(.55, .2, .1) * g * .22;
      gl_FragColor = vec4(c, 1.); }`,
}));
sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);

// прожекторы под козырьком главной трибуны
const RZ = R + 21 + 17 * 1.15 * 0.19 - 0.9, RY = 21.6, fixtures = [];
{
  const lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(46, 50, 58), fog: false }), body = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.5 });
  const L = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.62, 0.1), lamp, 200), B = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 1.7, 0.3), body, 25), m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.62, Math.PI, 0, 'YXZ')), one = new THREE.Vector3(1, 1, 1); let k = 0;
  q.setFromEuler(new THREE.Euler(0.62, Math.PI, 0, 'YXZ'));
  for (let i = 0; i < 25; i++) {
    const c = new THREE.Vector3(-114 + i * 9.5, RY, RZ); fixtures.push(c); B.setMatrixAt(i, m.compose(c, q, one));
    for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) L.setMatrixAt(k++, m.compose(new THREE.Vector3((a - 1.5) * 0.8, (b - 0.5) * 0.8, 0.2).applyQuaternion(q).add(c), q, one));
  }
  L.frustumCulled = B.frustumCulled = false; scene.add(L, B);
}

// ================= Свет =================
scene.add(new THREE.HemisphereLight(0x51689c, 0x1c1a1c, 0.55));
const spot = (color, I, ang, size) => { const l = new THREE.SpotLight(color, I, 0, ang, 0.7, 2); if (size) { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.camera.near = 6; l.shadow.camera.far = 110; l.shadow.bias = -0.0004; l.shadow.normalBias = 0.03; l.shadow.radius = 2.2; } scene.add(l, l.target); return l; };
const SM = PHONE ? 1024 : 4096;
const roofL = [spot(0xe6eeff, 3400, 0.85, SM), spot(0xe6eeff, 3400, 0.85, PHONE ? 0 : SM)], mast = spot(0xffdcae, 3800, 0.75, SM);
const head = spot(0xdce8ff, 320, 0.42, 0);

// ================= Машины =================
const TEAM = [
  { num: '7', paint: 0xb3060f, dark: '#08090b', light: '#f3f4f6', rim: 0x15161a, ds: 0, lat: -1.6, sparks: true },
  { num: '33', paint: 0x0a45c8, dark: '#060a16', light: '#f3f4f6', rim: 0xc9ced6, ds: -7.6, lat: 2.3 },
  { num: '88', paint: 0xf2a900, dark: '#0b0b0c', light: '#101113', rim: 0x15161a, ds: -13.4, lat: -0.9, sparks: true },
];
const cars = TEAM.map((c) => { const m = createCar(model, c); m.group.matrixAutoUpdate = false; scene.add(m.group); return m; });
const V = 62, X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), T = {};
const lat = (i, t) => TEAM[i].lat + Math.sin(t * 1.3 + i * 2.1) * 0.12;
const sAt = (i, t) => shot.s0 + V * t + TEAM[i].ds + (shot.ds?.[i] ?? 0) + Math.sin(t * 0.9 + i * 1.7) * 0.35;
function carMatrix(i, t, out) {
  trackAt(sAt(i, t), lat(i, t) + (shot.dl?.[i] ?? 0), T);
  const cb = Math.cos(T.bank), sb = Math.sin(T.bank);
  Z.set(T.fx, 0, T.fz); X.set(-T.nx * cb, -sb, -T.nz * cb); Y.crossVectors(Z, X);
  return out.makeBasis(X, Y, Z).setPosition(T.x, T.y + 0.004 * Math.sin(t * 37 + i), T.z);
}
const fxCars = TEAM.map((c, i) => ({ v: V, sparks: c.sparks, at(t) { trackAt(sAt(i, t), lat(i, t) + (shot.dl?.[i] ?? 0), T); return { p: new THREE.Vector3(T.x, T.y, T.z), f: new THREE.Vector3(T.fx, 0, T.fz), n: new THREE.Vector3(T.nx, 0, T.nz) }; } }));

// ================= Камеры =================
// eye и look заданы относительно красной машины: [вперёд, наружу к стене, вверх]
const SHOTS = [
  { name: 'Нос', s0: 60, eye: [6.3, -2.75, 0.62], look: [0.4, 0.55, 0.62], fov: 33, focus: 1.5, drift: [0.7, 0.5, 0.06], ds: [0, -1.6, 3.2], dl: [0, -4.5, 3.4] },
  { name: 'Бок', s0: 40, eye: [1.4, -6.6, 0.72], look: [-0.7, 0, 0.72], fov: 36, focus: -0.2, drift: [-1.4, 0.3, 0.1], dl: [0, 0, 1.6] },
  { name: 'Корма', s0: 20, eye: [-6.4, -1.9, 1.02], look: [1.2, 0.5, 0.62], fov: 37, focus: -1.2, drift: [0.5, 0.7, 0.1], ds: [0, 15.5, 34], dl: [0, 0.2, 0] },
  { name: 'Стена', s0: 30, eye: [9.5, 5.6, 2.1], look: [-3.5, 0.2, 0.3], fov: 34, focus: 1, drift: [-0.8, -0.5, 0.2] },
];
let si = Math.min(SHOTS.length - 1, Math.max(0, Number(QS.get('shot')) || 0)), shot = SHOTS[si];
const LEN = 2.35, SLOW = 0.3, SHUTTER = 1 / 210;      // секунд гонки в кадре, замедление, выдержка
const eye = new THREE.Vector3(), look = new THREE.Vector3();
function placeCamera(cam, t) {
  const k = t / LEN - 0.5, d = shot.drift, s = shot.s0 + V * t, l = TEAM[0].lat, wide = camera.aspect < 1 ? 2 : 1;
  const P = (a, o, m) => { trackAt(s + a[0] * m, l + a[1] * m, T); return o.set(T.x, T.y + a[2] * (m > 1 ? 1.2 : 1), T.z); };
  P(shot.eye.map((v, i) => v + d[i] * k), eye, wide); P(shot.look, look, 1);
  eye.y += Math.sin(t * 31) * 0.004 + Math.sin(t * 19) * 0.004;
  cam.position.copy(eye); cam.up.set(0, 1, 0); cam.lookAt(look); cam.fov = shot.fov * (wide > 1 ? 1.25 : 1); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
}

// ================= Кадр =================
const fx = createFx(tex, PHONE); scene.add(fx.group);
const post = createPost(cars.length, PHONE ? 2 : 4, PHONE), pcam = camera.clone(), M = new THREE.Matrix4(), N3 = new THREE.Vector3(), P3 = new THREE.Vector3(), HL = new THREE.Vector3();
post.uv.wheels.value = cars[0].wheels.map((w) => w.getWorldPosition(new THREE.Vector3()));
const cubeRT = new THREE.WebGLCubeRenderTarget(PHONE ? 128 : 512, { type: THREE.HalfFloatType }), cube = new THREE.CubeCamera(0.4, 900, cubeRT), pmrem = new THREE.PMREMGenerator(renderer);
scene.add(cube); let envRT = null, W = 0, H = 0, envShot = -1;

function bakeEnv() {                                     // отражения на лаке: стадион, лампы и соседи вокруг красной машины
  cars[0].group.visible = false; fx.group.visible = false;
  cars[0].group.matrix.decompose(cube.position, new THREE.Quaternion(), new THREE.Vector3()); cube.position.y += 0.85;
  const auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
  cube.update(renderer, scene); renderer.shadowMap.autoUpdate = auto;
  envRT = pmrem.fromCubemap(cubeRT.texture, envRT);
  for (const c of cars) c.group.traverse((o) => { if (o.isMesh) o.material.envMap = envRT.texture; });
  cars[0].group.visible = true; fx.group.visible = true;
}

function lights(t) {
  trackAt(shot.s0 + V * t, 0, T); const x = T.x, z = T.z, y = T.y;
  roofL[0].position.set(x + 15, RY, RZ); roofL[1].position.set(x - 17, RY, RZ); roofL[0].target.position.set(x + 2, y, z - 3); roofL[1].target.position.set(x - 4, y, z - 3);
  mast.position.set(x + 26, 25, z - 27); mast.target.position.set(x - 3, y, z);
  HL.set(0, 0.62, 2.3).applyMatrix4(cars[0].group.matrix); head.position.copy(HL); head.target.position.set(0, -0.2, 16).applyMatrix4(cars[0].group.matrix);
}

function halos() {
  const h = fx.halo; h.begin();
  for (const f of fixtures) h.add([f.x, f.y, f.z, 15], [0.2, 0.25, 0.36, 1], [0, 0, 0, 0]);
  cars.forEach((c, i) => { for (const k of [-1, 1]) {
    // ореол фары виден только спереди, стоп-сигнала — только сзади
    P3.set(k * 0.66, 0.66, 2.26).applyMatrix4(c.group.matrix); Z.setFromMatrixColumn(c.group.matrix, 2); const f = Z.dot(N3.subVectors(camera.position, P3).normalize());
    if (f > 0) h.add([P3.x, P3.y, P3.z, 1.5], [.4 * f, .5 * f, .68 * f, 1], [0, 0, 0, 0]);
    P3.set(k * 0.5, 0.97, -1.98).applyMatrix4(c.group.matrix); if (f < 0) h.add([P3.x, P3.y, P3.z, 0.9], [-1.5 * f, -0.06 * f, -0.03 * f, 1], [0, 0, 0, 0]);
  } });
  h.end();
}

function resize() {
  const w = Math.max(2, Math.round(innerWidth * SCALE)), h = Math.max(2, Math.round(innerHeight * SCALE)); if (w === W && h === H) return;
  W = w; H = h; renderer.setSize(W, H, false); post.setSize(W, H); mirror.rt.setSize(PHONE ? W / 3 | 0 : W >> 1, PHONE ? H / 3 | 0 : H >> 1); camera.aspect = pcam.aspect = W / H;
}

function frame(t) {
  resize(); renderer.info.reset();
  const spin = (V / WHEEL_R) * t;
  placeCamera(pcam, t - SHUTTER); placeCamera(camera, t);
  cars.forEach((c, i) => {
    carMatrix(i, t - SHUTTER, post.uv.prev.value[i]); carMatrix(i, t, c.group.matrix); c.group.matrixWorldNeedsUpdate = true;
    post.uv.inv.value[i].copy(c.group.matrix).invert(); mirror.U.uCar.value[i].copy(post.uv.inv.value[i]); c.wheels.forEach((w) => { w.rotation.x = spin; });
  });
  post.uv.spin.value = (V / WHEEL_R) * SHUTTER * 0.5;
  lights(t); halos(); fx.update(t, fxCars, SHUTTER); scene.updateMatrixWorld();
  post.uv.iVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
  post.uv.pVP.value.multiplyMatrices(pcam.projectionMatrix, pcam.matrixWorldInverse);
  post.uv.near.value = camera.near; post.uv.far.value = camera.far;
  const p = P3.setFromMatrixPosition(cars[0].group.matrix), n = N3.setFromMatrixColumn(cars[0].group.matrix, 1);
  post.uv.roadP.value.set(n.x, n.y, n.z, -n.dot(p)); mirror.U.uBlur.value = V * SHUTTER;
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
  if (PHONE ? envShot !== si : true) { envShot = si; bakeEnv(); }
  renderer.shadowMap.needsUpdate = true;                  // снимок окружения делался без красной машины — тени заново
  mirror.render(renderer, scene, camera, p, n, [world.road, world.apron, world.pit]);
  renderer.setRenderTarget(post.main); renderer.clear(); renderer.render(scene, camera);
  HL.set(0, 0.6, shot.focus).applyMatrix4(cars[0].group.matrix); post.dof.focus.value = HL.applyMatrix4(camera.matrixWorldInverse).z * -1; post.dof.ap.value = 0.62;
  post.out.time.value = t % 10; post.render(renderer);
}

// ================= Показ =================
let t0 = 0, cur = STILL ? Number(QS.get('t')) : 0, held = false;
const pick = (i) => { si = i; shot = SHOTS[i]; cur = 0; [...$('shots').children].forEach((b, k) => b.setAttribute('aria-pressed', String(k === i))); };
$('shots').innerHTML = SHOTS.map((s) => `<button type="button">${s.name}</button>`).join('');
[...$('shots').children].forEach((b, i) => { b.onclick = () => { held = true; pick(i); if (STILL) { cur = Number(QS.get('t')); frame(cur); } }; });
{ const c = cur; pick(si); cur = c; }
if (STILL) { frame(cur); addEventListener('resize', () => frame(cur)); } else {
  const loop = (now) => {
    requestAnimationFrame(loop); const dt = Math.min(0.05, (now - t0) / 1000); t0 = now; cur += dt * SLOW;
    if (cur > LEN) { if (!held) pick((si + 1) % SHOTS.length); cur = 0; }
    frame(cur);
  };
  requestAnimationFrame(loop);
}
$('loading').remove();
window.__night = { frame, scene, cars, pick, renderer, post, get info() { return renderer.info.render; }, ready: true };
