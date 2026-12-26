// Сцена и рендер ночного овала. Ничего не знает о ставках: получает положения машин и камеры, рисует кадр.
import * as THREE from 'three';
import './safe.js';
import { trackAt, LAP, OUT, R, HALF } from '../../oval/src/track.js';
import { RULES } from './config.js';
import { ROW } from '../../oval/src/race.js';
import { createWorld } from '../../oval/src/world.js';
import { createDebris, createPuffs } from '../../oval/src/models.js';
import { createCar, WHEEL_R } from './car.js';
import { wetRoad, Mirror } from './road.js';
import { createPost } from './post.js';
import { createFx } from './fx.js';

export const CS = 0.93, C0 = 0.55;                       // размер машины относительно модели; высота центра кузова
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), T = {}, v0 = new THREE.Vector3(), v1 = new THREE.Vector3(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), m0 = new THREE.Matrix4();
const AZ = new THREE.Vector3(0, 0, 1);

// поза из сценария гонки → матрица машины
export function poseMatrix(p, out) {
  // Машина стоит на четырёх колёсах: высоту и наклон задают точки опоры, а не одна точка под центром.
  // Иначе на стыке полотна с плоской обочиной она рывком меняет наклон
  const yaw = p.yaw || 0, cy = Math.cos(yaw), sy = Math.sin(yaw), roll = p.roll || 0, a = 1.4 * CS, b = 0.98 * CS;
  const y = (ds, dl) => trackAt(p.s + ds, p.lat + dl, T).y, hf = y(a * cy, -a * sy), hb = y(-a * cy, a * sy), hl = y(-b * sy, -b * cy), hr = y(b * sy, b * cy);
  trackAt(p.s, p.lat, T); T.y = (hf + hb + hl + hr) / 4;
  Z.set(T.fx * cy - T.nx * sy, (hf - hb) / (2 * a), T.fz * cy - T.nz * sy).normalize(); X.set(-T.nx * cy - T.fx * sy, (hl - hr) / (2 * b), -T.nz * cy - T.fz * sy);
  Y.crossVectors(Z, X).normalize(); X.crossVectors(Y, Z);
  q0.setFromRotationMatrix(m0.makeBasis(X, Y, Z)).multiply(q1.setFromAxisAngle(AZ, roll));
  const lift = CS * Math.max(C0, C0 * Math.abs(Math.cos(roll)) + 0.98 * Math.abs(Math.sin(roll)));
  v0.set(T.x, T.y + (p.h || 0), T.z).addScaledVector(Y, lift);
  return out.compose(v0, q0, v1.setScalar(CS)).multiply(m0.makeTranslation(0, -C0, 0));
}

export function createStage({ canvas, tex, model, colors, low, report }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1); renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.info.autoReset = false;
  renderer.debug.onShaderError = (gl, prog, vs, fs) => { const log = [gl.getProgramInfoLog(prog), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join(' ').slice(0, 400); console.error(log); report('Видеокарта не приняла шейдер. Пришлите снимок экрана: ' + log); };
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); report('Видеокарте не хватило памяти на эту сцену. Обновите страницу или откройте на компьютере.'); });
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(35, 1, 0.12, 1400), pcam = camera.clone();
  scene.fog = new THREE.FogExp2(0x141d30, 0.0042);

  // ---------- стадион ночью
  const world = createWorld({ low: false, tex, laps: RULES.laps, grid: ROW }); scene.add(world.root);
  world.blimp.visible = false; world.sky.visible = false;
  world.root.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return; const m = o.material;
    if (m.map === tex.trees) m.color.setRGB(0.016, 0.022, 0.04);
    if (m.isMeshStandardMaterial && m.color.getHex() === 0x18232c) { m.emissive.set(0xffb878); m.emissiveIntensity = 0.5; }   // в ложах горит свет
  });
  world.crowdM.emissiveIntensity = 0.16; world.lampM.emissive.set(0xdce8ff); world.lampM.emissiveIntensity = 40;
  const mirror = new Mirror(low);
  world.road.material = wetRoad(world.road.material, tex, mirror.U, low); world.apron.material = wetRoad(world.apron.material, tex, mirror.U, low); world.pit.material = world.apron.material;

  const sky = new THREE.Mesh(new THREE.SphereGeometry(850, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, toneMapped: false, uniforms: { map: { value: tex.sky } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); gl_Position.z = gl_Position.w * .99999; }',
    // вечер: полоса заката у горизонта, облака с дневной панорамы подсвечены снизу
    fragmentShader: `precision highp float; varying vec3 d; uniform sampler2D map;
      void main(){ vec3 v = normalize(d); float h = max(v.y, 0.), az = clamp(dot(v.xz / max(length(v.xz), 1e-4), vec2(-.8762, .4819)) * .5 + .5, 0., 1.);
        vec3 p = texture2D(map, vec2(atan(v.z, v.x) * .15915494 + .5, clamp(asin(h) * .63661977, .002, .998))).rgb; float cl = smoothstep(.35, .95, p.r);
        vec3 c = mix(vec3(.030, .050, .105), vec3(.004, .008, .022), smoothstep(0., .55, h)); float g = exp(-h * 7.) * pow(az, 2.2);
        c += vec3(1.05, .33, .085) * g * .5 + vec3(.16, .08, .15) * exp(-h * 3.2) * pow(az, 1.6) * .22;
        c *= mix(1., .55 + 1.1 * g, cl * .75); c += cl * vec3(.55, .2, .1) * g * .22;
        gl_FragColor = vec4(c, 1.); }`,
  }));
  sky.frustumCulled = false; sky.renderOrder = -1; scene.add(sky);

  // ---------- прожекторы: под козырьком главной трибуны и на мачтах вдоль остальной трассы
  const fixtures = [], lampMeshes = [];                  // сами панели в зеркальный кадр не попадают
  world.root.traverse((o) => { if (o.isMesh && o.material === world.lampM) lampMeshes.push(o); });
  {
    const poles = [], n = low ? 14 : 24;
    for (let i = 0; i < 25; i++) fixtures.push({ p: new THREE.Vector3(-114 + i * 9.5, 21.6, R + 21 + 17 * 1.15 * 0.19 - 0.9), ry: Math.PI, w: 1 });
    const from = 200 + 26, len = LAP - 240 - 52;         // s = −40…200 — главная прямая, там светит трибуна
    for (let i = 0; i <= n; i++) { trackAt(from + (len * i) / n, OUT + 9, T); const p = new THREE.Vector3(T.x, 18, T.z); poles.push(p); fixtures.push({ p, ry: Math.atan2(-T.nx, -T.nz), w: 1.25 }); }
    const N = fixtures.length, L = new THREE.InstancedMesh(new THREE.BoxGeometry(0.62, 0.62, 0.1), new THREE.MeshBasicMaterial({ color: new THREE.Color(46, 50, 58), fog: false }), N * 8);
    const steel = new THREE.MeshStandardMaterial({ color: 0x15181d, roughness: 0.5 }), B = new THREE.InstancedMesh(new THREE.BoxGeometry(3.4, 1.7, 0.3), steel, N), P = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16, 0.3, 18, 8), steel, poles.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(); let k = 0;
    fixtures.forEach((f, i) => {
      q.setFromEuler(new THREE.Euler(0.62, f.ry, 0, 'YXZ')); s.setScalar(f.w); B.setMatrixAt(i, m.compose(f.p, q, s));
      for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) L.setMatrixAt(k++, m.compose(new THREE.Vector3((a - 1.5) * 0.8 * f.w, (b - 0.5) * 0.8 * f.w, 0.2).applyQuaternion(q).add(f.p), q, s));
    });
    poles.forEach((p, i) => P.setMatrixAt(i, m.makeTranslation(p.x, 9, p.z)));
    L.frustumCulled = B.frustumCulled = P.frustumCulled = false; scene.add(L, B, P); lampMeshes.push(L);
  }

  // источники бликов на асфальте: прожекторы и мачты внутреннего поля
  const glints = fixtures.map((f) => ({ p: f.p, d: new THREE.Vector3(Math.sin(f.ry) * 0.81, -0.58, Math.cos(f.ry) * 0.81), I: 260 * f.w * f.w, k: 0 }));
  for (let i = 0; i < 12; i++) { trackAt((i + 0.5) * (LAP / 12), 0, T); const x = T.x - T.nx * 24, z = T.z - T.nz * 24; if (Math.abs(z - 41) < 8 && Math.abs(x) < 95) continue; glints.push({ p: new THREE.Vector3(x, 24.6, z), d: new THREE.Vector3(T.nx * 0.9, -0.43, T.nz * 0.9), I: 420, k: 0 }); }
  const lampU = mirror.U.uLampP.value, lampD = mirror.U.uLampD.value;
  function pickLamps(cam) {                               // ближайшие в поле зрения; дальние плавно гаснут, чтобы список менялся незаметно
    cam.getWorldDirection(v1);
    for (const g of glints) { v0.subVectors(g.p, cam.position); const d = v0.length(); g.k = d * (1.25 - v0.dot(v1) / d); }
    glints.sort((a, b) => a.k - b.k); const lim = glints[lampU.length]?.k ?? 1e9;
    lampU.forEach((u, i) => { const g = glints[i]; u.set(g.p.x, g.p.y, g.p.z, g.I * Math.min(1, (lim - g.k) / (lim * 0.3))); lampD[i].copy(g.d); });
  }

  // ---------- свет: следует за местом действия
  scene.add(new THREE.HemisphereLight(0x51689c, 0x1c1a1c, 0.55));
  const spot = (color, I, ang, size) => { const l = new THREE.SpotLight(color, I, 0, ang, 0.7, 2); if (size) { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.camera.near = 6; l.shadow.camera.far = 110; l.shadow.bias = -0.0004; l.shadow.normalBias = 0.022; l.shadow.radius = 2; } scene.add(l, l.target); return l; };
  const SM = low ? 1024 : 4096, key = [spot(0xe6eeff, 3400, 0.85, SM), spot(0xe6eeff, 3400, 0.85, low ? 0 : SM)], mast = spot(0xffdcae, 3800, 0.75, SM), head = spot(0xdce8ff, 320, 0.42, 0);
  const fire = new THREE.PointLight(0xff8a30, 0, 30, 1.6); scene.add(fire);

  // ---------- машины, частицы, обработка
  const cars = colors.map((c) => { const car = createCar(model); car.apply(c); car.group.matrixAutoUpdate = false; scene.add(car.group); return car; });
  const fx = createFx(tex, low); scene.add(fx.group);
  const night = (p, gain) => { p.mat.fragmentShader = p.mat.fragmentShader.replace('c.rgb * t.rgb', `c.rgb * t.rgb * ${gain.toFixed(2)}`); Object.assign(p.mat, { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: p.mat.blending === THREE.AdditiveBlending ? THREE.OneFactor : THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }); scene.add(p.points); return p; };
  const smoke = night(createPuffs(low ? 200 : 600, tex.puff), 0.32), flame = night(createPuffs(low ? 200 : 500, tex.puff, { additive: true }), 7), bits = night(createPuffs(300, tex.puff), 0.9);
  const post = createPost(cars.length, low ? 2 : 4, low);
  scene.updateMatrixWorld(); post.uv.wheels.value = cars[0].wheels.map((w) => w.getWorldPosition(new THREE.Vector3()));
  const cubeRT = new THREE.WebGLCubeRenderTarget(low ? 128 : 384, { type: THREE.HalfFloatType }), cube = new THREE.CubeCamera(0.4, 900, cubeRT), pmrem = new THREE.PMREMGenerator(renderer); scene.add(cube);
  let envRT = null, W = 0, H = 0, bakes = 0;

  function bake(i) {                                      // отражения на лаке: снимок того, что вокруг главной машины
    const g = cars[i].group, parts = [fx.group, smoke.points, bits.points, g], vis = parts.map((o) => o.visible); parts.forEach((o) => { o.visible = false; });
    cube.position.setFromMatrixPosition(g.matrix); cube.position.y += 0.85;
    renderer.shadowMap.autoUpdate = false; cube.update(renderer, scene);
    const first = !envRT; envRT = pmrem.fromCubemap(cubeRT.texture, envRT);
    parts.forEach((o, k) => { o.visible = vis[k]; });
    if (first) { for (const c of cars) c.setEnv(envRT.texture); for (const d of debris.flat()) d.o.traverse((o) => { if (o.isMesh) o.material.envMap = envRT.texture; }); }
  }
  const debris = colors.map((c, i) => {
    const list = createDebris({ hex: 0x888888 }, null), wing = cars[i].body.children[1].children[0].clone(true), g = new THREE.Group();
    wing.position.set(0, -1.25, 1.6); wing.visible = true; g.add(wing); g.visible = false; list.push({ o: g, r: 0.12, v: new THREE.Vector3(), w: new THREE.Vector3() });
    list.forEach((d) => { scene.add(d.o); }); return list;
  });
  const paintDebris = (i, hex) => { for (const d of debris[i]) d.o.traverse((o) => { if (o.isMesh && o.material.side === THREE.DoubleSide && !o.material.map) { o.material.color.set(hex).multiplyScalar(0.8); } }); };

  function halos() {
    const h = fx.halo; h.begin();
    for (const f of fixtures) h.add([f.p.x, f.p.y, f.p.z, 15 * f.w], [0.2, 0.25, 0.36, 1], [0, 0, 0, 0]);
    for (const c of cars) if (!c.wrecked && c.group.visible) for (const k of [-1, 1]) {
      // ореол фары виден только спереди, фонаря — только сзади
      v0.set(k * c.look.head[0], c.look.head[1], c.look.head[2] + 0.02).applyMatrix4(c.group.matrix); Z.setFromMatrixColumn(c.group.matrix, 2).normalize(); const f = Z.dot(v1.subVectors(camera.position, v0).normalize());
      if (f > 0) h.add([v0.x, v0.y, v0.z, 1.4], [0.4 * f, 0.5 * f, 0.68 * f, 1], [0, 0, 0, 0]);
      v0.set(k * c.look.tail[0], c.look.tail[1], c.look.tail[2]).applyMatrix4(c.group.matrix); if (f < 0) h.add([v0.x, v0.y, v0.z, 0.8], [-1.1 * f, -0.045 * f, -0.02 * f, 1], [0, 0, 0, 0]);
    }
    h.end();
  }

  // Портрет машины для карточки ставок: та же машина в том же свете, но одна и на прозрачном фоне. Снимается только при смене облика
  const PW = 480, PH = 216, pRT = new THREE.WebGLRenderTarget(PW * 2, PH * 2, { type: THREE.HalfFloatType }), oRT = new THREE.WebGLRenderTarget(PW, PH), pCam = new THREE.PerspectiveCamera(11.5, PW / PH, 0.5, 40), pOrt = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const pQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, uniforms: { t: { value: pRT.texture } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    // фон залит отрицательным цветом: по нему видно, где машины нет
    fragmentShader: `uniform sampler2D t; vec3 tone(vec3 x) { x *= 1.25; return clamp(x * (2.51 * x + .03) / (x * (2.43 * x + .59) + .14), 0., 1.); }
      void main() { ivec2 p = ivec2(gl_FragCoord.xy) * 2; vec4 s = vec4(0.); for (int i = 0; i < 4; i++) { vec3 c = texelFetch(t, p + ivec2(i & 1, i >> 1), 0).rgb; if (min(c.r, min(c.g, c.b)) > -.01) s += vec4(pow(tone(c), vec3(1. / 2.2)), 1.); }
      gl_FragColor = vec4(s.rgb / max(s.a, 1.), s.a / 4.); }` })); pQuad.frustumCulled = false;
  function portrait(i) {
    const c = cars[i], m = c.group.matrixWorld, hid = scene.children.filter((o) => o !== c.group && !o.isLight && o.visible), bg = scene.background, col = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha();
    hid.forEach((o) => { o.visible = false; }); scene.background = null;
    pCam.position.set(-6.6, 2.5, 10.6).applyMatrix4(m); pCam.up.setFromMatrixColumn(m, 1); pCam.lookAt(v0.set(0, 0.6, 0).applyMatrix4(m)); pCam.updateMatrixWorld();
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; renderer.setClearColor(new THREE.Color(-1, -1, -1), 1); renderer.setRenderTarget(pRT); renderer.clear(); renderer.render(scene, pCam);
    renderer.setRenderTarget(oRT); renderer.render(pQuad, pOrt);
    const px = new Uint8Array(PW * PH * 4); renderer.readRenderTargetPixels(oRT, 0, 0, PW, PH, px); renderer.setRenderTarget(null); renderer.setClearColor(col, a);
    hid.forEach((o) => { o.visible = true; }); scene.background = bg;
    const cv = document.createElement('canvas'), x = cv.getContext('2d'), im = x.createImageData(PW, PH); cv.width = PW; cv.height = PH; for (let y = 0; y < PH; y++) im.data.set(px.subarray((PH - 1 - y) * PW * 4, (PH - y) * PW * 4), y * PW * 4); x.putImageData(im, 0, 0);
    return cv.toDataURL();
  }

  const S = {
    portrait, renderer, scene, camera, pcam, world, cars, debris, paintDebris, smoke, flame, bits, fire, post, scale: 1,
    size() { return [W, H]; },
    resize(w, h) {
      w = Math.max(2, Math.round(w * S.scale)); h = Math.max(2, Math.round(h * S.scale)); if (w === W && h === H) return;
      W = w; H = h; renderer.setSize(W, H, false); post.setSize(W, H); mirror.rt.setSize(low ? W / 3 | 0 : W >> 1, low ? H / 3 | 0 : H >> 1);
    },
    // o: { mats, prev — матрицы машин сейчас и выдержку назад, spin — поворот колёс за выдержку, focus: { s, i } — место действия и главная машина,
    //      blur — смаз полотна в метрах, dist — фокус, ap — диафрагма, fxTime, fxCars, shutter, v, cut — смена плана }
    render(o) {
      renderer.info.reset();
      cars.forEach((c, i) => { c.group.matrix.copy(o.mats[i]); c.group.matrixWorldNeedsUpdate = true; post.uv.prev.value[i].copy(o.prev[i]); post.uv.inv.value[i].copy(o.mats[i]).invert(); mirror.U.uCar.value[i].copy(post.uv.inv.value[i]); mirror.U.uGlow.value[i].copy(c.glow).multiplyScalar(c.wrecked ? 0 : 1); post.uv.spin.value[i] = o.spin[i]; });
      const s = o.focus.s, at = (ds, lat, y, out) => { trackAt(s + ds, lat, T); return out.set(T.x, y == null ? T.y : y, T.z); };
      at(15, 21.5, 21, key[0].position); at(-17, 21.5, 21, key[1].position); at(2, -3, null, key[0].target.position); at(-4, -3, null, key[1].target.position); at(24, -27, 25, mast.position); at(-3, 0, null, mast.target.position);
      const fm = o.mats[o.focus.i]; head.position.set(0, 0.57, 2.3).applyMatrix4(fm); head.target.position.set(0, -0.2, 16).applyMatrix4(fm); head.intensity = cars[o.focus.i].wrecked ? 0 : 320;
      camera.updateMatrixWorld(); pickLamps(camera);
      halos(); fx.update(o.fxTime, o.fxCars, o.shutter, o.v);
      const k = H / (2 * Math.tan((camera.fov * Math.PI) / 360)); for (const p of [smoke, flame, bits]) p.mat.uniforms.k.value = k;
      scene.updateMatrixWorld(); camera.updateMatrixWorld(); pcam.updateMatrixWorld();
      post.uv.iVP.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert(); post.uv.pVP.value.multiplyMatrices(pcam.projectionMatrix, pcam.matrixWorldInverse);
      post.uv.near.value = camera.near; post.uv.far.value = camera.far; mirror.U.uBlur.value = o.blur; mirror.U.uRun.value = o.run;
      // тени снимаются при первом проходе, поэтому после снимка окружения (без главной машины) — ещё раз
      if (o.cut || !envRT || (!low && bakes++ % 2 === 0)) { renderer.shadowMap.needsUpdate = true; bake(o.focus.i); }
      renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;
      trackAt(s, o.focus.lat, T); const cb = Math.cos(T.bank), sb = Math.sin(T.bank); v0.set(T.x, T.y, T.z); v1.set(-T.nx * sb, cb, -T.nz * sb);
      cars.forEach((c, i) => { for (const k of [0, 1]) {
        const n = i * 2 + k; v0.set(c.look.head[0] * (k ? 1 : -1), c.look.head[1], c.look.head[2]).applyMatrix4(c.group.matrix); mirror.U.uHeadP.value[n].set(v0.x, v0.y, v0.z, c.wrecked || !c.group.visible ? 0 : 3 * c.head);
        mirror.U.uHeadD.value[n].setFromMatrixColumn(c.group.matrix, 2).normalize(); } c.dimHead(true); });
      trackAt(s, o.focus.lat, T); v0.set(T.x, T.y, T.z);
      mirror.render(renderer, scene, camera, v0.clone(), v1.clone(), [world.road, world.apron, world.pit, fx.halo.mesh, ...lampMeshes]);
      cars.forEach((c) => c.dimHead(false));
      renderer.setRenderTarget(post.main); renderer.clear(); renderer.render(scene, camera);
      post.dof.focus.value = o.dist; post.dof.ap.value = o.ap; post.out.time.value = o.fxTime % 10; post.render(renderer);
    },
  };
  return S;
}
export { WHEEL_R };
