// Окружение: закатное небо, дорога, болотистые обочины с пальмами, неоновые щиты, город на горизонте.
// Всё бесконечно переиспользуется вдоль оси x вслед за камерой.
import * as THREE from 'three';
import { createBillboard } from './models.js';
import { palmGeometry, palmMaterial } from './palms.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ROAD_EDGE } from './game.js';

export const SUN_DIR = new THREE.Vector3(0.82, 0.1, -0.56).normalize();
export const FOG_COLOR = new THREE.Color(0xf08f78);

function canvasTex(w, h, draw, repeat = [1, 1]) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  return t;
}

function skyMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { sunDir: { value: SUN_DIR } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_Position = p.xyww; }',
    fragmentShader: `
      uniform vec3 sunDir; varying vec3 vD;
      void main(){
        float h = vD.y;
        vec3 top = vec3(0.10,0.07,0.28);
        vec3 mid = vec3(0.52,0.16,0.46);
        vec3 low = vec3(1.0,0.42,0.36);
        vec3 hor = vec3(1.0,0.72,0.45);
        vec3 c = mix(hor, low, smoothstep(0.0, 0.07, h));
        c = mix(c, mid, smoothstep(0.06, 0.28, h));
        c = mix(c, top, smoothstep(0.25, 0.75, h));
        if (h < 0.0) c = mix(hor, vec3(0.94,0.56,0.47), smoothstep(0.0,-0.1,h));
        float s = max(dot(normalize(vD), sunDir), 0.0);
        c += vec3(1.0,0.55,0.25) * pow(s, 8.0) * 0.55;
        c += vec3(1.0,0.75,0.45) * pow(s, 90.0) * 1.2;
        c = mix(c, vec3(1.0,0.93,0.72)*2.2, smoothstep(0.9985, 0.9992, s));
        // полосы облаков у горизонта
        float band = sin(h*120.0 + sin(vD.x*6.0+vD.z*4.0)*2.0) * 0.5 + 0.5;
        c = mix(c, vec3(0.98,0.45,0.55), smoothstep(0.6,1.0,band) * smoothstep(0.02,0.06,h) * (1.0 - smoothstep(0.08,0.16,h)) * 0.35);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

export function createWorld(scene, renderer, { low }) {
  // ---- небо, туман, свет ----
  scene.fog = new THREE.Fog(FOG_COLOR, 90, low ? 420 : 520);
  scene.background = FOG_COLOR.clone();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), skyMaterial());
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  scene.add(sky);

  // отражения для лакированных машин — из того же неба
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMaterial()));
  scene.environment = pm.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.55;
  pm.dispose();

  const hemi = new THREE.HemisphereLight(0xffb3c7, 0x2b3a2c, 0.9);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffa86b, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -45, right: 45, top: 45, bottom: -45, near: 1, far: 260 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // ---- земля ----
  const grassTex = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#4a6b33'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      const v = Math.random();
      g.fillStyle = v < 0.33 ? '#3d5c2a' : v < 0.66 ? '#5a7a3a' : '#6b7d3c';
      g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 4, 2 + Math.random() * 4);
    }
  }, [140, 140]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // ---- дорога ----
  const ROAD_W = ROAD_EDGE * 2 + 3;  // с обочинами
  const roadTex = canvasTex(512, 1024, (g, w, h) => {
    // u — вдоль дороги (x), v — поперёк (z)
    g.fillStyle = '#3a3a40'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { g.fillStyle = Math.random() < 0.5 ? '#333338' : '#434349'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
    const zToV = (z) => ((z + ROAD_W / 2) / ROAD_W) * h;
    // обочины
    g.fillStyle = '#6d655a';
    g.fillRect(0, 0, w, zToV(-ROAD_EDGE)); g.fillRect(0, zToV(ROAD_EDGE), w, h);
    // краевые линии
    g.fillStyle = '#e9e6dc';
    for (const z of [-ROAD_EDGE + 0.25, ROAD_EDGE - 0.25]) g.fillRect(0, zToV(z) - 5, w, 10);
    // двойная сплошная
    g.fillStyle = '#f4c21b';
    g.fillRect(0, zToV(-0.2) - 4, w, 8); g.fillRect(0, zToV(0.2) - 4, w, 8);
    // пунктир между полосами
    g.fillStyle = '#e9e6dc';
    for (const z of [-3.6, 3.6]) g.fillRect(0, zToV(z) - 4, w * 0.45, 8);
  });
  const ROAD_TILE = 12;
  roadTex.repeat.set(1400 / ROAD_TILE, 1);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(1400, ROAD_W), new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.82, metalness: 0.05 }));
  road.rotation.x = -Math.PI / 2;
  road.position.y = 0.02;
  road.receiveShadow = true;
  scene.add(road);

  // ---- каналы с водой по обе стороны ----
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x24525e, roughness: 0.08, metalness: 0.85 });
  const canals = [];
  for (const s of [1, -1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1400, 22), waterMat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(0, 0.04, s * 58);
    m.receiveShadow = true;
    scene.add(m);
    canals.push(m);
  }

  // ---- пальмы (InstancedMesh на каждый вид) ----
  // Вдоль дороги — аллея высоких вашингтоний, дальше — кокосовые рощи и молодые пальмы.
  const palmMat = palmMaterial();
  const PALM_SPAN = 640;
  let seed = 3;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const KINDS = [['fan', 11], ['fan', 29], ['coconut', 5], ['coconut', 17], ['coconut', 41], ['young', 7], ['young', 23]];
  const palmSets = KINDS.map(([kind, sd]) => ({ kind, geo: palmGeometry(kind, sd, { low }), items: [] }));
  const ofKind = (k) => palmSets.filter((p) => p.kind === k);
  const pick = (k) => { const a = ofKind(k); return a[Math.floor(rnd() * a.length)]; };
  const avenueStep = low ? 22 : 16;
  for (const side of [1, -1]) {
    for (let x = -100 + rnd() * 8; x < PALM_SPAN - 100; x += avenueStep + (rnd() - 0.5) * 4) {
      if (rnd() < 0.1) continue;                         // редкие пропуски
      const set = rnd() < 0.82 ? pick('fan') : pick('coconut');
      set.items.push({ x, z: side * (11.2 + rnd() * 1.6), rot: rnd() * 6.28, s: 0.9 + rnd() * 0.25 });
    }
  }
  // рощи: группы по 2–5 пальм
  const groves = low ? 26 : 46;
  for (let g = 0; g < groves; g++) {
    const side = rnd() < 0.5 ? 1 : -1;
    const gx = rnd() * PALM_SPAN - 100, gz = side * (17 + rnd() * 32);
    const n = 2 + Math.floor(rnd() * 4);
    for (let i = 0; i < n; i++) {
      const set = rnd() < 0.6 ? pick('coconut') : rnd() < 0.6 ? pick('young') : pick('fan');
      const z = gz + (rnd() - 0.5) * 9;
      if (Math.abs(z) < 15 || Math.abs(z) > 50) continue;
      set.items.push({ x: gx + (rnd() - 0.5) * 12, z, rot: rnd() * 6.28, s: 0.8 + rnd() * 0.4 });
    }
  }
  for (const set of palmSets) {
    set.im = new THREE.InstancedMesh(set.geo, palmMat, Math.max(1, set.items.length));
    set.im.count = set.items.length;
    set.im.castShadow = true;
    set.im.receiveShadow = true;
    set.im.frustumCulled = false;
    scene.add(set.im);
  }

  // ---- столбы ЛЭП вдоль правой стороны ----
  const poleGeo = mergeGeometries([
    new THREE.CylinderGeometry(0.16, 0.22, 10, 6).translate(0, 5, 0),
    new THREE.BoxGeometry(0.18, 0.18, 3.2).translate(0, 9.3, 0),
  ]);
  const poles = new THREE.InstancedMesh(poleGeo, new THREE.MeshStandardMaterial({ color: 0x4b3a2c, roughness: 1 }), 16);
  poles.castShadow = true;
  poles.frustumCulled = false;
  const poleItems = [];
  for (let i = 0; i < 16; i++) poleItems.push({ x: -60 + i * 42, z: 17.5 });
  scene.add(poles);

  // ---- неоновые щиты ----
  const BB = [
    [['МОТЕЛЬ', '«ФЛАМИНГО»'], '#ff4fd8'],
    [['ЛОМБАРД 24/7', 'КУПИМ ЗОЛОТО'], '#ffd23f'],
    [['КРОКОДИЛ-ШОУ', '5 МИЛЬ'], '#38f2c8'],
    [['ЗАЙМЫ ПОД ЗАЛОГ', 'БЕЗ ВОПРОСОВ'], '#53b4ff'],
    [['БАР «ЗАКАТ»', 'ОТКРЫТО'], '#ff7b3a'],
    [['ПЛЯЖ 12 МИЛЬ', 'ВЕРНИСЬ ЖИВЫМ'], '#ff4f7b'],
  ];
  const billboards = BB.map(([lines, color], i) => {
    const b = createBillboard(lines, color);
    const side = i % 2 ? 1 : -1;
    b.position.set(80 + i * 110, 0, side * (19 + (i % 3) * 3));
    b.rotation.y = side < 0 ? -0.64 : -2.5; // лицом к дороге и к едущим навстречу
    scene.add(b);
    return b;
  });

  // ---- город на горизонте (без тумана) ----
  const city = new THREE.Group();
  const cityMat = new THREE.MeshBasicMaterial({ color: 0x3a1f4f, fog: false });
  const winTex = canvasTex(64, 128, (g, w, h) => {
    g.fillStyle = '#3a1f4f'; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) if (Math.random() < 0.35) { g.fillStyle = Math.random() < 0.5 ? '#ffcf7a' : '#ff8fd0'; g.fillRect(x, y, 3, 4); }
  });
  const winMat = new THREE.MeshBasicMaterial({ map: winTex, fog: false, toneMapped: false });
  const cityParts = [];
  for (let i = 0; i < 46; i++) {
    const w = 16 + rnd() * 26, h = 22 + Math.pow(rnd(), 2.2) * 120, d = 18 + rnd() * 20;
    const geo = new THREE.BoxGeometry(w, h, d).translate(0, h / 2 - 5, 0);
    const m = new THREE.Mesh(geo, rnd() < 0.5 ? cityMat : winMat);
    if (m.material === winMat) { m.material = winMat.clone(); m.material.map = winTex.clone(); m.material.map.repeat.set(w / 20, h / 40); m.material.map.needsUpdate = true; }
    const a = -0.95 + (i / 46) * 0.75 + rnd() * 0.02;
    m.position.set(Math.cos(a) * (930 + rnd() * 50), 0, Math.sin(a) * (930 + rnd() * 50));
    cityParts.push(m);
    city.add(m);
  }
  scene.add(city);

  // что мешает декорациям (подъезды к амбарам) — задаётся из main
  let blocked = () => false;
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0);
  function placePalms(cx, force) {
    for (const set of palmSets) {
      let dirty = force;
      set.items.forEach((it, i) => {
        let moved = force;
        while (it.x < cx - 100) { it.x += PALM_SPAN; moved = true; }
        while (it.x > cx + PALM_SPAN - 100) { it.x -= PALM_SPAN; moved = true; }
        if (!moved) return;
        dirty = true;
        it.hidden = blocked(it.x, it.z, set.kind === 'fan' ? 2.5 : 4.5);
        _q.setFromAxisAngle(_up, it.rot);
        _s.setScalar(it.hidden ? 0.0001 : it.s);
        _m.compose(_p.set(it.x, 0, it.z), _q, _s);
        set.im.setMatrixAt(i, _m);
      });
      if (dirty) set.im.instanceMatrix.needsUpdate = true;
    }
    let pd = force;
    poleItems.forEach((it, i) => {
      let moved = force;
      while (it.x < cx - 80) { it.x += 16 * 42; moved = true; }
      while (it.x > cx + 16 * 42 - 80) { it.x -= 16 * 42; moved = true; }
      if (!moved) return;
      pd = true;
      _s.setScalar(blocked(it.x, it.z, 2) ? 0.0001 : 1);
      _m.compose(_p.set(it.x, 0, it.z), _q.identity(), _s);
      poles.setMatrixAt(i, _m);
    });
    if (pd) poles.instanceMatrix.needsUpdate = true;
    for (const b of billboards) {
      let moved = force;
      while (b.position.x < cx - 90) { b.position.x += 660; moved = true; }
      while (b.position.x > cx + 570) { b.position.x -= 660; moved = true; }
      if (moved) b.visible = !blocked(b.position.x, b.position.z, 7);
    }
  }

  return {
    sun, hemi, sky,
    setBlocked(fn) { blocked = fn; placePalms(this._cx ?? 0, true); },
    update(cx, camera) {
      this._cx = cx;
      sky.position.copy(camera.position);
      ground.position.set(Math.round(cx / 20) * 20, 0, 0);
      road.position.x = Math.round(cx / ROAD_TILE) * ROAD_TILE;
      for (const c of canals) c.position.x = Math.round(cx / 20) * 20;
      city.position.set(camera.position.x, 0, camera.position.z);
      placePalms(cx, false);
      palmMat.userData.uTime.value = performance.now() / 1000;
      // солнце следует за грузовиком
      sun.position.set(cx + 10 + SUN_DIR.x * 100, 52, SUN_DIR.z * 100);
      sun.target.position.set(cx + 10, 0, 0);
    },
  };
}
