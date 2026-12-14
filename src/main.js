import * as THREE from 'three';
import { SPEEDS, DECK_Y, generateRound, buildPath, laneSampler, landingChance, MAX_MULT } from './game.js';
import { createBonus, createRocket, createCloud } from './models.js';
import { createShip } from './ship.js';
import { createPlane, animatePlane } from './plane.js';
import { Sfx } from './audio.js';

// ================= Качество графики =================
// На телефонах (iPhone/iPad/Android) — облегчённый режим. Принудительно: ?quality=low или ?quality=high
const QS = new URLSearchParams(location.search);
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)); // iPadOS притворяется Mac
const LOW = QS.get('quality') ? QS.get('quality') === 'low' : IS_MOBILE;

// ================= Рендер и сцена =================
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const HORIZON = new THREE.Color(0xbfe3f5);
scene.fog = new THREE.Fog(HORIZON, 140, 520);

const camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1500);

// Небо: градиентная сфера
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(900, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: new THREE.Color(0x2f7fd8) }, bottom: { value: HORIZON } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y*1.6+0.05,0.0,1.0); gl_FragColor = vec4(mix(bottom, top, pow(h,0.8)),1.0);}',
  })
);
scene.add(sky);

// Солнце
const sunDisc = new THREE.Mesh(new THREE.CircleGeometry(30, 32), new THREE.MeshBasicMaterial({ color: 0xfff3c4, fog: false }));
scene.add(sunDisc);

scene.add(new THREE.HemisphereLight(0xdff2ff, 0x2a5a78, 1.1));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.2);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(sun.shadow.camera, { left: -60, right: 60, top: 40, bottom: -40, near: 1, far: 200 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

// Океан: волны считаются в мировых координатах, сетка едет за камерой
const OCEAN_SIZE = 700, OCEAN_SEG = LOW ? 64 : 110, OCEAN_CELL = OCEAN_SIZE / OCEAN_SEG;
const oceanGeo = new THREE.PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE, OCEAN_SEG, OCEAN_SEG);
oceanGeo.rotateX(-Math.PI / 2);
const ocean = new THREE.Mesh(oceanGeo, new THREE.MeshStandardMaterial({ color: 0x1e7fb0, roughness: 0.35, metalness: 0.15, flatShading: true }));
ocean.receiveShadow = true;
scene.add(ocean);
const oceanBase = Float32Array.from(oceanGeo.attributes.position.array);

function waveHeight(x, z, t) {
  return Math.sin(x * 0.08 + t * 1.2) * 0.45 + Math.cos(z * 0.11 + t * 0.9) * 0.35 + Math.sin((x + z) * 0.05 + t * 0.6) * 0.5;
}
function updateOcean(t, cx) {
  ocean.position.x = Math.round(cx / OCEAN_CELL) * OCEAN_CELL;
  const p = oceanGeo.attributes.position.array;
  for (let i = 0; i < p.length; i += 3) {
    p[i + 1] = waveHeight(oceanBase[i] + ocean.position.x, oceanBase[i + 2], t);
  }
  oceanGeo.attributes.position.needsUpdate = true;
}

// Облака и острова на фоне (бесконечно переиспользуются)
let seedCounter = 7;
const bgRand = () => { seedCounter = (seedCounter * 16807) % 2147483647; return seedCounter / 2147483647; };
const clouds = [];
for (let i = 0; i < (LOW ? 20 : 34); i++) {
  const c = createCloud(bgRand, LOW ? 1 : 2);
  const back = bgRand() < 0.75;
  c.position.set(-150 + bgRand() * 600, back ? 14 + bgRand() * 40 : 40 + bgRand() * 20, back ? -40 - bgRand() * 160 : 10 + bgRand() * 40);
  c.scale.setScalar(1 + bgRand() * 1.4);
  scene.add(c);
  clouds.push(c);
}
const islands = [];
const islandMat = new THREE.MeshStandardMaterial({ color: 0x4f8a5b, flatShading: true, roughness: 1 });
const sandMat = new THREE.MeshStandardMaterial({ color: 0xe8d49a, flatShading: true, roughness: 1 });
for (let i = 0; i < 12; i++) {
  const g = new THREE.Group();
  const h = 18 + bgRand() * 40;
  const m = new THREE.Mesh(new THREE.ConeGeometry(20 + bgRand() * 30, h, 7), islandMat);
  m.position.y = h / 2 - 1;
  const s = new THREE.Mesh(new THREE.CylinderGeometry(38, 44, 2, 9), sandMat);
  g.add(m, s);
  // острова слева и справа от маршрута — справа видны только в виде сзади
  const side = i % 3 === 2 ? 1 : -1;
  g.position.set(-200 + i * 90 + bgRand() * 40, 0, side * (240 + bgRand() * 140));
  scene.add(g);
  islands.push(g);
}
function recycleBackground(cx) {
  for (const c of clouds) if (c.position.x < cx - 200) c.position.x += 650;
  for (const g of islands) if (g.position.x < cx - 350) g.position.x += 1080;
}

// ================= Частицы =================
// Все частицы — один InstancedMesh: дым, искры, брызги и конфетти рисуются за одну отрисовку.
// Вместо прозрачности частица к концу жизни уменьшается.
const MAX_PARTICLES = LOW ? 350 : 800;
const pMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.6, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), MAX_PARTICLES);
pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pMesh.frustumCulled = false;
const _white = new THREE.Color(1, 1, 1);
for (let i = 0; i < MAX_PARTICLES; i++) pMesh.setColorAt(i, _white);
pMesh.count = 0;
scene.add(pMesh);
const particles = [];
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3();
// carry — скорость по X, которую частицы наследуют от самолёта (чтобы не летели назад в камеру)
function burst(pos, color, count, { speed = 10, size = 0.5, life = 1, gravity = -14, spread = 1, carry = 0 } = {}) {
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    if (particles.length >= MAX_PARTICLES) particles.shift(); // самые старые уступают место
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3 * spread, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.4 + Math.random()));
    v.x += carry;
    particles.push({
      p: pos.clone(), v, life, max: life, gravity, color: c,
      size: size * (0.5 + Math.random()), spin: (Math.random() - 0.5) * 10, rot: Math.random() * 6,
    });
  }
}
function updateParticles(dt) {
  let n = 0;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) continue;
    p.v.y += p.gravity * dt;
    p.p.addScaledVector(p.v, dt);
    p.rot += p.spin * dt;
    const k = Math.min(1, (p.life / p.max) * 1.6);
    _q.setFromEuler(_e.set(p.rot, p.rot * 0.7, 0));
    _m4.compose(p.p, _q, _s.setScalar(p.size * k));
    pMesh.setMatrixAt(n, _m4);
    pMesh.setColorAt(n, p.color);
    particles[n++] = p;
  }
  particles.length = n;
  pMesh.count = n;
  pMesh.instanceMatrix.needsUpdate = true;
  if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
}

// ================= Объекты игры =================
const plane = createPlane({ lod: LOW ? 'low' : 'high' });
scene.add(plane);
const PLANE_GROUND = DECK_Y + 1.35;

const launchShip = createShip({ launch: true, lod: LOW ? 'low' : 'high' });
launchShip.position.set(12, 0, 0);
scene.add(launchShip);


let roundObjects = [];
const VIEW_AHEAD = 120; // на каком расстоянии впереди видны кольца
 // всё, что надо убрать после раунда

// ================= Звук и UI =================
const sfx = new Sfx();
const $ = (id) => document.getElementById(id);
const ui = {
  balance: $('balance'), bet: $('bet'), betMinus: $('bet-minus'), betPlus: $('bet-plus'),
  play: $('play'), mult: $('mult'), potential: $('potential'), history: $('history'),
  toast: $('toast'), speedBtns: [...document.querySelectorAll('[data-speed]')],
  sound: $('sound'), rules: $('rules'), rulesModal: $('rules-modal'), rulesClose: $('rules-close'),
  chances: $('chances'), reset: $('reset'), seed: $('seed'),
};
const BETS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
const store = {
  balance: Number(localStorage.getItem('fly3d.balance') ?? 1000),
  betIdx: Number(localStorage.getItem('fly3d.betIdx') ?? 3),
  speed: localStorage.getItem('fly3d.speed') ?? 'normal',
};
if (!Number.isFinite(store.balance)) store.balance = 1000;
if (!SPEEDS[store.speed]) store.speed = 'normal';
const fmt = (v) => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function save() {
  localStorage.setItem('fly3d.balance', String(store.balance));
  localStorage.setItem('fly3d.betIdx', String(store.betIdx));
  localStorage.setItem('fly3d.speed', store.speed);
}
function bet() { return BETS[store.betIdx]; }
function renderUI() {
  ui.balance.textContent = fmt(store.balance);
  ui.bet.textContent = fmt(bet());
  ui.speedBtns.forEach((b) => b.classList.toggle('active', b.dataset.speed === store.speed));
  const busy = state !== 'idle';
  ui.play.disabled = busy || store.balance < bet();
  ui.betMinus.disabled = busy || store.betIdx === 0;
  ui.betPlus.disabled = busy || store.betIdx === BETS.length - 1;
  ui.speedBtns.forEach((b) => (b.disabled = busy));
  ui.reset.hidden = busy || store.balance >= BETS[0];
  ui.sound.textContent = sfx.muted ? '🔇' : '🔊';
}
function setMultHUD(m) {
  ui.mult.textContent = `x${m.toFixed(2)}`;
  ui.potential.textContent = fmt(m * bet());
  ui.mult.classList.remove('bump'); void ui.mult.offsetWidth; ui.mult.classList.add('bump');
}
function pushHistory(win, m) {
  const el = document.createElement('span');
  el.className = 'chip ' + (win ? 'win' : 'lose');
  el.textContent = win ? `x${m.toFixed(2)}` : '✕';
  ui.history.prepend(el);
  while (ui.history.children.length > 14) ui.history.lastChild.remove();
}
function showToast(html, cls) {
  ui.toast.innerHTML = html;
  ui.toast.className = 'show ' + cls;
}
function hideToast() { ui.toast.className = ''; }

ui.betMinus.onclick = () => { sfx.click(); store.betIdx = Math.max(0, store.betIdx - 1); save(); renderUI(); setMultHUD(1); };
ui.betPlus.onclick = () => { sfx.click(); store.betIdx = Math.min(BETS.length - 1, store.betIdx + 1); save(); renderUI(); setMultHUD(1); };
ui.speedBtns.forEach((b) => (b.onclick = () => { sfx.click(); store.speed = b.dataset.speed; save(); renderUI(); }));
ui.sound.onclick = () => { sfx.ensure(); sfx.setMuted(!sfx.muted); renderUI(); };
ui.rules.onclick = () => {
  ui.chances.innerHTML = Object.entries(SPEEDS)
    .map(([k, s]) => `<li><b>${s.label}</b>: шанс посадки ≈ ${(landingChance(k) * 100).toFixed(0)}%, RTP ≈ ${(s.rtpTarget * 100).toFixed(0)}%</li>`)
    .join('');
  ui.rulesModal.hidden = false;
};
ui.rulesClose.onclick = () => (ui.rulesModal.hidden = true);
ui.rulesModal.onclick = (e) => { if (e.target === ui.rulesModal) ui.rulesModal.hidden = true; };
ui.reset.onclick = () => { store.balance = 1000; save(); renderUI(); };
ui.play.onclick = startRound;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.repeat && ui.rulesModal.hidden) { e.preventDefault(); if (!ui.play.disabled) startRound(); }
});

// ================= Раунд =================
let state = 'idle'; // idle | flying | landed | crashed
let round = null, path = null;
let touchX = 0, planeX = 0, planeV = 0, mult = 1, nextEvent = 0, endTimer = 0;
let rockets = [], bonuses = [], ships = [];
let shake = 0, smoke = 0, splashed = false, exhaustTimer = 0;

function clearRound() {
  for (const o of roundObjects) scene.remove(o);
  roundObjects = [];
  rockets = []; bonuses = []; ships = [];
}

function resetPlane() {
  planeX = 0; planeV = 0;
  plane.position.set(-2, PLANE_GROUND, 0);
  plane.rotation.set(0, 0, 0);
  plane.visible = true;
}

function startRound() {
  if (state !== 'idle' || store.balance < bet()) return;
  sfx.ensure();
  hideToast();
  clearRound();
  resetPlane();

  store.balance = Math.round((store.balance - bet()) * 100) / 100;
  save();
  const forced = new URLSearchParams(location.search).get('seed');
  round = generateRound(store.speed, forced ? Number(forced) : undefined);
  path = buildPath(round).map(([x, y], i, arr) => [x, i === 0 || (round.win && i >= arr.length - 2) ? Math.max(y, PLANE_GROUND) : y]);
  touchX = path[path.length - 2][0];
  pathZ = laneSampler(round.lane);
  ui.seed.textContent = `раунд #${round.seed.toString(16)}`;

  for (const e of round.events) {
    if (e.type === 'bonus') {
      const b = createBonus(e, { lod: LOW ? 'low' : 'high' });
      b.position.set(e.x, e.y, e.z ?? 0);
      scene.add(b); roundObjects.push(b);
      bonuses.push({ ev: e, obj: b, taken: false, fade: 0 });
    } else {
      rockets.push({ ev: e, obj: null, spawned: false, done: false, passed: false, from: new THREE.Vector3(), vel: new THREE.Vector3(), prev: new THREE.Vector3() });
    }
  }
  for (const d of round.decoys) {
    const b = createBonus(d, { lod: LOW ? 'low' : 'high' });
    b.position.set(d.x, d.y, d.z ?? 0);
    scene.add(b); roundObjects.push(b);
    bonuses.push({ ev: d, obj: b, taken: false, fade: 0 });
  }
  for (const s of round.ships) {
    const ship = createShip({ lod: LOW ? 'low' : 'high' });
    ship.position.set(s.x, 0, 0);
    scene.add(ship); roundObjects.push(ship);
    ships.push(ship);
  }

  mult = 1; nextEvent = 0; endTimer = 0; smoke = 0; splashed = false;
  setMultHUD(1);
  state = 'flying';
  sfx.engineStart(round.worldSpeed / 28);
  renderUI();
}

let pathZ = () => 0; // боковое смещение маршрута (кольца не на одной линии)
function pathY(x) {
  if (!path) return PLANE_GROUND;
  if (x <= path[0][0]) return path[0][1];
  for (let i = 1; i < path.length; i++) {
    const [x1, y1] = path[i];
    if (x <= x1) {
      const [x0, y0] = path[i - 1];
      const t = (x - x0) / (x1 - x0);
      const s = (1 - Math.cos(Math.PI * t)) / 2;
      return y0 + (y1 - y0) * s;
    }
  }
  return path[path.length - 1][1];
}

// Манёвр уклонения. Самолёт дёргается от КАЖДОЙ ракеты в последний момент:
// при промахе успевает уйти далеко, при попадании — лишь чуть-чуть, и ракета его догоняет.
// До последних долей секунды попадание и промах выглядят одинаково.
const DODGE = { miss: { z: 7, y: 2.2, after: 12 }, rocket: { z: 2.2, y: 0.7, after: 8 }, quick: { z: 5.5, y: 1.6, after: 5 } };
const DODGE_BEFORE = 6; // насколько заранее (в единицах пути) начинается рывок
// куда уворачивается самолёт; ракета всегда заходит с противоположной стороны
const dodgeSide = (e) => (e.type === 'miss' ? e.side : Math.floor(e.x / 18) % 2 ? 1 : -1);
function dodgeAt(x) {
  let z = 0, y = 0;
  if (!round) return { z, y };
  for (const e of round.events) {
    const cfg = DODGE[e.quick ? 'quick' : e.type];
    if (!cfg) continue;
    const d = (x - e.x) / (x < e.x ? DODGE_BEFORE : cfg.after);
    if (Math.abs(d) > 3) continue;
    const g = Math.exp(-d * d);
    z += dodgeSide(e) * cfg.z * g;
    y += cfg.y * g;
  }
  return { z, y };
}

function applyEvent(e) {
  mult = e.mult;
  setMultHUD(mult);
}

function finish(win) {
  sfx.engineStop();
  const m = round.finalMult;
  if (win) {
    const pay = Math.round(bet() * m * 100) / 100;
    store.balance = Math.round((store.balance + pay) * 100) / 100;
    sfx.win();
    showToast(`<div class="t1">Посадка!</div><div class="t2">x${m.toFixed(2)}</div><div class="t3">+${fmt(pay)}</div>`, 'win');
    for (let i = 0; i < 4; i++) burst(plane.position.clone().add(new THREE.Vector3(0, 3, 0)), [0xffc23d, 0x37e6a0, 0xff5d8f, 0x5db8ff][i], 25, { speed: 16, size: 0.4, life: 2, gravity: -9 });
  } else {
    sfx.lose();
    showToast(`<div class="t1">Мимо корабля</div><div class="t2 dim">x${m.toFixed(2)}</div><div class="t3">ставка проиграна</div>`, 'lose');
  }
  pushHistory(win, m);
  save();
  state = 'idle';
  renderUI();
}

function update(dt, time) {
  if (state === 'flying' || state === 'landed' || state === 'crashed') {
    const target = round.worldSpeed;
    if (state === 'flying') {
      // разгон на палубе
      planeV = Math.min(target, planeV + target * dt * 0.9);
      if (planeX >= touchX) state = round.win ? 'landed' : 'crashed';
    } else if (state === 'landed') {
      // тормозим так, чтобы остановиться через ~20 единиц палубы
      planeV = Math.max(0, planeV - ((target * target) / 40) * dt);
      if (planeV < 0.4) planeV = 0;
    } else {
      planeV = Math.max(0, planeV - target * dt * 0.9);
    }
    planeX += planeV * dt;

    // события
    while (nextEvent < round.events.length && planeX >= round.events[nextEvent].x) {
      const e = round.events[nextEvent++];
      if (e.type === 'bonus') {
        const b = bonuses.find((q) => q.ev === e);
        b.taken = true;
        sfx.pickup(e.kind === 'mul');
        burst(b.obj.position, e.kind === 'mul' ? 0xffc23d : 0x37e6a0, e.kind === 'mul' ? 40 : 22, { speed: 12, size: 0.35, life: 0.9, gravity: -4, carry: planeV });
      } else if (e.type === 'miss') {
        // ракета проносится мимо — дальше летит по инерции и взрывается в воздухе
        const r = rockets.find((q) => q.ev === e);
        r.passed = true; r.passT = 0;
        sfx.whoosh();
        continue;
      } else {
        const r = rockets.find((q) => q.ev === e);
        r.done = true;
        if (r.obj) { scene.remove(r.obj); }
        sfx.explosion();
        shake = 0.9; smoke = 1.6;
        burst(plane.position, 0xff8a2b, 30, { speed: 14, size: 0.6, life: 0.8, gravity: -2, carry: planeV * 0.9 });
        burst(plane.position, 0x555555, 12, { speed: 4, size: 0.5, life: 1.0, gravity: 2, carry: planeV });
      }
      applyEvent(e);
    }

    // ракеты: стартуют заранее и встречают самолёт ровно в точке события
    const lead = Math.max(55, round.worldSpeed * 1.8);
    for (const r of rockets) {
      if (r.done) continue;
      const miss = r.ev.type === 'miss';
      if (!r.spawned && planeX >= r.ev.x - lead) {
        r.spawned = true;
        r.startX = planeX;
        // подлёт одинаковый для попадания и промаха: снизу-спереди, со стороны, противоположной уклонению
        r.from.set(r.ev.x + 30, -2, pathZ(r.ev.x) - dodgeSide(r.ev) * 26);
        r.obj = createRocket();
        scene.add(r.obj); roundObjects.push(r.obj);
        sfx.rocketLaunch();
      }
      if (r.passed) {
        r.passT += dt;
        r.obj.position.addScaledVector(r.vel, dt);
        if (r.vel.lengthSq() > 0.01) r.obj.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), r.vel.clone().normalize());
        r.obj.userData.flame.scale.set(1, 0.7 + Math.random() * 0.6, 1);
        if (Math.random() < 0.6) burst(r.obj.position, 0xdddddd, 1, { speed: 1, size: 0.7, life: 0.8, gravity: 1 });
        if (r.passT > 0.3) {
          // проскочила мимо — самоликвидация в воздухе позади самолёта
          r.done = true;
          scene.remove(r.obj);
          sfx.pop();
          burst(r.obj.position, 0xff8a2b, 14, { speed: 8, size: 0.35, life: 0.6, gravity: -2, carry: planeV * 0.5 });
          burst(r.obj.position, 0x666666, 6, { speed: 3, size: 0.4, life: 0.9, gravity: 2, carry: planeV * 0.5 });
        }
        continue;
      }
      if (r.spawned && r.obj) {
        const k = Math.min(1, (planeX - r.startX) / (r.ev.x - r.startX));
        // попадание: цель — где самолёт окажется с учётом короткого рывка;
        // промах: цель — где он был бы без манёвра (а он уходит далеко в сторону)
        const dz = dodgeAt(r.ev.x);
        const to = miss ? new THREE.Vector3(r.ev.x, pathY(r.ev.x) - 0.6, pathZ(r.ev.x)) : new THREE.Vector3(r.ev.x, r.ev.y + dz.y, pathZ(r.ev.x) + dz.z);
        const ctrl = new THREE.Vector3((r.from.x + to.x) / 2 + 10, to.y + 8, (r.from.z + to.z) * 0.5);
        const p = new THREE.Vector3()
          .copy(r.from).multiplyScalar((1 - k) ** 2)
          .addScaledVector(ctrl, 2 * (1 - k) * k)
          .addScaledVector(to, k * k);
        if (dt > 0) r.vel.subVectors(p, r.prev).divideScalar(dt);
        r.prev.copy(p);
        r.obj.position.copy(p);
        // ориентируем нос ракеты (+X) в сторону цели
        const dir = to.clone().sub(p);
        if (dir.lengthSq() > 0.01) r.obj.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir.normalize());
        r.obj.userData.flame.scale.set(1, 0.7 + Math.random() * 0.6, 1);
        if (Math.random() < 0.6) burst(p, 0xdddddd, 1, { speed: 1, size: 0.7, life: 0.8, gravity: 1 });
      }
    }

    // самолёт
    const dodge = dodgeAt(planeX);
    const y = pathY(planeX) + dodge.y;
    const slope = (pathY(planeX + 1.5) + dodgeAt(planeX + 1.5).y - pathY(planeX - 1.5) - dodgeAt(planeX - 1.5).y) / 3;
    const dzdx = (dodgeAt(planeX + 1).z + pathZ(planeX + 1) - dodgeAt(planeX - 1).z - pathZ(planeX - 1)) / 2;
    plane.position.set(planeX, y, pathZ(planeX) + dodge.z);
    const pitchTarget = Math.atan(slope) * 0.9;
    const pitchErr = pitchTarget - plane.rotation.z;
    plane.rotation.z = THREE.MathUtils.lerp(plane.rotation.z, pitchTarget, Math.min(1, dt * 8));
    const prevBank = plane.rotation.x;
    plane.rotation.x = Math.sin(time * 1.3) * 0.06 + (smoke > 0 ? Math.sin(time * 18) * 0.12 * smoke : 0) +
      THREE.MathUtils.clamp(dzdx * 1.2, -0.6, 0.6); // крен в сторону уклонения
    plane.rotation.y = -Math.atan(dzdx) * 0.5;
    const flyingNow = state === 'flying';
    animatePlane(plane, dt, time, {
      spin: flyingNow ? 55 : 10 + planeV * 1.5,
      pitchCmd: THREE.MathUtils.clamp(pitchErr * 6, -1, 1),
      rollCmd: THREE.MathUtils.clamp((prevBank - plane.rotation.x) / Math.max(dt, 1e-3) * 2, -1, 1),
      wind: THREE.MathUtils.clamp(planeV / 30, 0, 1),
    });
    // выхлоп мотора
    exhaustTimer -= dt;
    if (flyingNow && exhaustTimer <= 0 && plane.position.y > 1) {
      exhaustTimer = LOW ? 0.15 : 0.07;
      for (const pt of plane.userData.exhaust) {
        burst(plane.localToWorld(pt.clone()), 0x8a8a8a, 1, { speed: 0.8, size: 0.22, life: 0.6, gravity: 1.5, carry: planeV * 0.6 });
      }
    }
    if (smoke > 0) { smoke -= dt; if (Math.random() < 0.7) burst(plane.position.clone().add(new THREE.Vector3(-3, 0.5, 0)), 0x444444, 1, { speed: 2, size: 0.8, life: 0.7, gravity: 2, carry: planeV * 0.75 }); }

    if (state === 'crashed' && !splashed && y < 0.9) {
      splashed = true;
      sfx.splash();
      shake = 0.6;
      burst(new THREE.Vector3(planeX, 0.5, plane.position.z), 0xffffff, 50, { speed: 15, size: 0.5, life: 1.4, gravity: -20, spread: -2 });
      burst(new THREE.Vector3(planeX, 0.5, plane.position.z), 0x7fd3ff, 30, { speed: 11, size: 0.5, life: 1.2, gravity: -20, spread: -2 });
    }
    if (state === 'crashed' && splashed) {
      plane.position.y = Math.min(plane.position.y, y);
      plane.rotation.z = THREE.MathUtils.lerp(plane.rotation.z, -0.5, dt * 2);
    }

    if ((state === 'landed' && planeV <= 0.01) || (state === 'crashed' && splashed && (endTimer += dt) > 1.3)) {
      finish(state === 'landed');
    }
  } else {
    // ожидание: самолёт стоит, винт крутится на холостых
    animatePlane(plane, dt, time, { spin: 9, wind: 0.05 });
  }

  // бонусы
  for (const b of bonuses) {
    const { ring, core, label } = b.obj.userData;
    if (!b.taken) {
      // кольца появляются по мере приближения, чтобы не раскрывать маршрут заранее
      const ahead = b.ev.x - planeX;
      const appear = THREE.MathUtils.clamp((VIEW_AHEAD - ahead) / 25, 0, 1);
      // обманка в последний момент (≈0.3 с) лопается в искры, чтобы не загораживать камеру
      const pop = b.ev.decoy ? THREE.MathUtils.clamp(ahead / 7, 0, 1) : 1;
      if (b.ev.decoy && pop === 0 && !b.popped) {
        b.popped = true;
        burst(b.obj.position, b.ev.kind === 'mul' ? 0xffc23d : 0x37e6a0, LOW ? 6 : 12, { speed: 6, size: 0.3, life: 0.5, gravity: -2, carry: planeV * 0.6 });
      }
      b.obj.visible = appear > 0 && pop > 0;
      b.obj.scale.setScalar((0.2 + 0.8 * appear) * pop);
      ring.rotation.x += dt * 1.5;
      b.obj.position.y = b.ev.y + Math.sin(time * 2 + b.ev.x) * 0.15;
    } else if (b.fade < 1) {
      // собранное кольцо «впитывается» в самолёт: летит вместе с ним, сжимается и гаснет
      b.fade = Math.min(1, b.fade + dt * 3);
      b.obj.position.set(plane.position.x + 1, plane.position.y + 0.4, plane.position.z);
      ring.scale.setScalar(1 - b.fade * 0.8);
      core.scale.setScalar(1 - b.fade * 0.8);
      ring.rotation.x += dt * 12;
      if (!b.ownMat) {
        // материалы общие для всех колец — перед затуханием даём собранному кольцу свои копии
        b.ownMat = true;
        ring.material = ring.material.clone(); core.material = core.material.clone(); label.material = label.material.clone();
      }
      for (const m of [ring.material, core.material, label.material]) { m.transparent = true; m.opacity = 1 - b.fade * b.fade; }
      label.position.y = 4.2 + b.fade * 2.5;
      if (b.fade >= 1) b.obj.visible = false;
    }
  }

  // корабли и огни
  for (const s of [launchShip, ...ships]) {
    s.position.y = Math.sin(time * 0.8 + s.position.x) * 0.15;
    s.rotation.x = Math.sin(time * 0.6 + s.position.x) * 0.012;
    // дальние корабли упрощаем: мелкие огни и радар там всё равно не видны, а за туманом корабль не рисуем
    const dist = Math.abs(s.position.x - camera.position.x);
    s.visible = dist < 470;
    const near = dist < 170;
    s.userData.lightPhases.forEach((ph, i) => (ph.visible = near && (Math.floor(time * 6) + i) % 3 !== 0));
    s.userData.radar.visible = near;
    s.userData.radar.rotation.y += dt * 1.6;
  }


  updateParticles(dt);
}

// ================= Камера =================
// chase: 0 — вид сбоку (ожидание/результат), 1 — вид сзади по ходу полёта.
// При старте раунда камера плавно облетает самолёт и встаёт за хвост.
let chaseRaw = 0, chase = 0;
const camOffset = new THREE.Vector3(-18, 8, 30);
const camLook = new THREE.Vector3();
let camY = 10, camZ = 0;
const smooth = (t) => t * t * (3 - 2 * t);
function updateCamera(dt, time) {
  const p = plane.position;
  const want = state === 'idle' ? 0 : 1;
  chaseRaw = THREE.MathUtils.clamp(chaseRaw + Math.sign(want - chaseRaw) * dt * 0.65, 0, 1);
  chase = smooth(chaseRaw);

  const portrait = camera.aspect < 1;
  const sideR = 34 * (portrait ? 1.7 : 1);
  const backR = portrait ? 26 : 22;
  const a = THREE.MathUtils.lerp(0.55 + Math.sin(time * 0.15) * 0.12 * (1 - chase), Math.PI / 2, chase);
  const R = THREE.MathUtils.lerp(sideR, backR, chase);
  const h = THREE.MathUtils.lerp(8, 6.5, chase);
  camOffset.set(-Math.sin(a) * R, 0, Math.cos(a) * R);

  // высоту сглаживаем отдельно, по X камера жёстко привязана к самолёту — без отставания на скорости
  camY = THREE.MathUtils.lerp(camY, Math.max(3, p.y + h), Math.min(1, dt * 3));
  camZ = THREE.MathUtils.lerp(camZ, p.z, Math.min(1, dt * 1.6));
  camera.position.set(p.x + camOffset.x, camY, camZ + camOffset.z);
  if (shake > 0) {
    shake = Math.max(0, shake - dt * 1.5);
    camera.position.add(new THREE.Vector3(0, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake));
  }

  const sideAhead = state === 'idle' ? 6 : portrait ? 7 : 16;
  const lookX = p.x + THREE.MathUtils.lerp(sideAhead, 45, chase);
  const lookY = THREE.MathUtils.lerp(Math.max(3, p.y * 0.85), p.y + (portrait ? -4 : 3), chase);
  camLook.set(lookX, THREE.MathUtils.lerp(camLook.y || lookY, lookY, Math.min(1, dt * 4)), camZ);
  camera.lookAt(camLook);

  // лёгкий крен камеры вместе с самолётом в виде сзади
  camera.rotateZ(-plane.rotation.x * 0.15 * chase); // лёгкий наклон горизонта, без укачивания

  // отладка: window.__fly3d.debugCam = [x, y, z] — смотреть на самолёт с заданного смещения
  const dbg = window.__fly3d?.debugCam;
  if (dbg) {
    camera.position.copy(p).add(new THREE.Vector3(...dbg));
    camera.lookAt(p.x + 0.3, p.y + 0.3, p.z);
  }

  sun.position.copy(p).add(new THREE.Vector3(30, 70, 40));
  sun.target.position.copy(p);
  sky.position.set(camera.position.x, 0, camera.position.z);
  sunDisc.position.set(camera.position.x + 250, 160, -700);
  sunDisc.lookAt(camera.position);
}

// ================= Цикл =================
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 62 : 50;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

const clock = new THREE.Clock();
const params = new URLSearchParams(location.search);
const TIME_SCALE = Number(params.get('ts')) || 1; // отладка: ускорение времени
resetPlane();
round = null;
renderUI();
setMultHUD(1);

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05) * TIME_SCALE;
  const time = clock.elapsedTime;
  update(dt, time);
  updateCamera(dt, time);
  updateOcean(time, camera.position.x + 120 + 110 * chase);
  recycleBackground(camera.position.x);
  renderer.render(scene, camera);
});

// для отладки/тестов
window.__fly3d = { quality: LOW ? 'low' : 'high', debugCam: null, get state() { return state; }, get round() { return round; }, get planeX() { return planeX; }, get rockets() { return rockets; }, get drawCalls() { return renderer.info.render.calls; }, get triangles() { return renderer.info.render.triangles; }, MAX_MULT };
