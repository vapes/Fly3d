import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  generateRound, sampleAt, leadSampler, vehX, vehZ, barnGeometry, landingChance, STARS_FOR,
  SPEEDS, LANES, TRUCK, POLICE, VEHICLES, DEPOT_X, DEPOT_Z, MAX_MULT, START_ALT, RAM, ROAD_EDGE,
} from './game.js';
import { createTruck, createCar, createHeli, createBeam, createBarn, createDepot, createPolice, createGate, CAR_COLORS, MAT, goldBarGeometry } from './models.js';
import { createWorld } from './world.js';
import { Sfx } from './audio.js';

// ================= Качество =================
const QS = new URLSearchParams(location.search);
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const LOW = QS.get('quality') ? QS.get('quality') === 'low' : IS_MOBILE;
const TS = Number(QS.get('ts') ?? 1) || 1;

// ================= Рендер =================
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW || window.devicePixelRatio < 2, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 2200);
const world = createWorld(scene, renderer, { low: LOW });

let composer = null;
if (!LOW) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.4, 0.9));
  composer.addPass(new OutputPass());
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  if (composer) composer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ================= Частицы =================
const MAX_P = LOW ? 400 : 900;
const pMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), MAX_P);
pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pMesh.frustumCulled = false;
for (let i = 0; i < MAX_P; i++) pMesh.setColorAt(i, new THREE.Color(1, 1, 1));
pMesh.count = 0;
scene.add(pMesh);
const particles = [];
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();
function burst(pos, color, count, { speed = 8, size = 0.4, life = 1, gravity = -12, up = 0.3, vel = null, grow = 0 } = {}) {
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    if (particles.length >= MAX_P) particles.shift();
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.7 + up - 0.35, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random()));
    if (vel) v.add(vel);
    particles.push({ p: pos.clone(), v, life: life * (0.6 + Math.random() * 0.6), max: life, gravity, color: c, size: size * (0.5 + Math.random()), grow, rot: Math.random() * 6 });
  }
}
function updateParticles(dt) {
  let n = 0;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) continue;
    p.v.y += p.gravity * dt;
    p.v.multiplyScalar(1 - Math.min(0.9, dt * 0.8));
    p.p.addScaledVector(p.v, dt);
    if (p.p.y < 0.05) { p.p.y = 0.05; p.v.y *= -0.3; }
    p.rot += dt * 3;
    const k = Math.min(1, (p.life / p.max) * 1.8) * (1 + p.grow * (1 - p.life / p.max));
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

// ================= Объекты =================
const truck = createTruck();
const truckPivot = new THREE.Group();
const TRUCK_CY = 1.8;
truckPivot.add(truck.root);
truck.root.position.y = -TRUCK_CY;
scene.add(truckPivot);

const depot = createDepot();
depot.position.set(-62, 0, 26);
scene.add(depot);
const apron = new THREE.Mesh(new THREE.PlaneGeometry(70, 16), new THREE.MeshStandardMaterial({ color: 0x8d877d, roughness: 0.95 }));
apron.rotation.x = -Math.PI / 2;
apron.position.set(-48, 0.03, 15.5);
apron.receiveShadow = true;
scene.add(apron);

const heli = createHeli();
scene.add(heli.root);
const beam = createBeam();
scene.add(beam);
const spot = new THREE.SpotLight(0xe6eeff, LOW ? 900 : 1400, 140, 0.2, 0.55, 1.6);
scene.add(spot, spot.target);

// золото, которое высыпается при таране и аварии
const GOLD_N = 60;
const goldMesh = new THREE.InstancedMesh(goldBarGeometry(), MAT.gold, GOLD_N);
goldMesh.castShadow = true;
goldMesh.count = 0;
goldMesh.frustumCulled = false;
scene.add(goldMesh);
let goldBars = [];
function spillGold(n, from, vel) {
  for (let i = 0; i < n; i++) {
    if (goldBars.length >= GOLD_N) goldBars.shift();
    goldBars.push({
      p: from.clone().add(new THREE.Vector3(Math.random() - 0.5, Math.random(), (Math.random() - 0.5) * 1.5)),
      v: vel.clone().add(new THREE.Vector3((Math.random() - 0.5) * 6, 3 + Math.random() * 6, (Math.random() - 0.5) * 8)),
      r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      w: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10), rest: false,
    });
  }
}

// пулы
const carPool = new Map();
function takeCar(type, color) {
  const key = type + ':' + color;
  const arr = carPool.get(key);
  const m = arr && arr.length ? arr.pop() : createCar(type, color);
  m.userData.key = key;
  m.rotation.set(0, 0, 0);
  m.position.y = 0;
  scene.add(m);
  return m;
}
function releaseCar(m) {
  scene.remove(m);
  if (!carPool.has(m.userData.key)) carPool.set(m.userData.key, []);
  carPool.get(m.userData.key).push(m);
}
const policePool = [];
function takePolice() {
  const p = policePool.pop() || createPolice();
  p.root.rotation.set(0, 0, 0);
  p.root.position.y = 0;
  scene.add(p.root);
  return p;
}
function releasePolice(p) { scene.remove(p.root); policePool.push(p); }

const barnPool = [[], [], []];
let barnObjs = new Map();
function takeBarn(style) {
  const b = barnPool[style].pop() || createBarn(style);
  scene.add(b.root);
  b.open = 0.15; b.openTarget = 0.15;
  return b;
}
const drivewayMat = new THREE.MeshStandardMaterial({ color: 0x8a6d4a, roughness: 1 });
const drivewayGeo = new THREE.PlaneGeometry(1, 5.5);
drivewayGeo.rotateX(-Math.PI / 2);

// ================= Звук и UI =================
const sfx = new Sfx();
const $ = (id) => document.getElementById(id);
const ui = {
  balance: $('balance'), bet: $('bet'), betMinus: $('bet-minus'), betPlus: $('bet-plus'), go: $('go'), goMain: $('go-main'), goSub: $('go-sub'),
  mult: $('mult'), multBox: $('mult-box'), payout: $('payout'), stars: $('stars'), history: $('history'), speeds: [...document.querySelectorAll('[data-speed]')],
  sound: $('sound'), rules: $('rules'), rulesModal: $('rules-modal'), rulesClose: $('rules-close'), reset: $('reset'), chances: $('chances'),
  banner: $('banner'), bannerTitle: $('banner-title'), bannerSub: $('banner-sub'), fade: $('fade'), seed: $('seed'),
  map: $('minimap'), phase: $('phase'), lead: $('lead-fill'), leadBox: $('lead'),
};
const BETS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
const store = {
  balance: Number(localStorage.getItem('goldrun.balance') ?? 1000),
  betIdx: Number(localStorage.getItem('goldrun.betIdx') ?? 3),
  speed: localStorage.getItem('goldrun.speed') ?? 'normal',
};
if (!Number.isFinite(store.balance)) store.balance = 1000;
if (!(store.betIdx >= 0 && store.betIdx < BETS.length)) store.betIdx = 3;
if (!SPEEDS[store.speed]) store.speed = 'normal';
const money = (v) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const save = () => {
  localStorage.setItem('goldrun.balance', String(store.balance));
  localStorage.setItem('goldrun.betIdx', String(store.betIdx));
  localStorage.setItem('goldrun.speed', store.speed);
};
const bet = () => BETS[store.betIdx];

let state = 'idle'; // idle | starting | run | crash | result
let round = null, lead = null;
let t = 0, mult = 1, roundBet = 0, starLevel = 0, nextEvent = 0;

function renderUI() {
  ui.balance.textContent = money(store.balance);
  ui.bet.textContent = money(bet());
  const idle = state === 'idle';
  ui.betMinus.disabled = !idle || store.betIdx === 0;
  ui.betPlus.disabled = !idle || store.betIdx === BETS.length - 1;
  ui.speeds.forEach((b) => { b.classList.toggle('active', b.dataset.speed === store.speed); b.disabled = !idle; });
  ui.reset.hidden = !idle || store.balance >= BETS[0];
  ui.sound.textContent = sfx.muted ? '🔇' : '🔊';
  ui.go.className = '';
  if (idle || state === 'result') {
    ui.goMain.textContent = idle ? 'ПОГНАЛИ' : 'ЕЩЁ РЕЙС';
    ui.goSub.textContent = `ставка ${money(bet())}`;
    ui.go.disabled = store.balance < bet();
  } else {
    ui.go.className = 'running';
    ui.goMain.textContent = 'В ПУТИ';
    ui.goSub.textContent = SPEEDS[round?.speed ?? store.speed].label.toLowerCase();
    ui.go.disabled = true;
  }
}
function setMult(m, bump = true) {
  mult = m;
  ui.mult.textContent = `x${m.toFixed(2)}`;
  ui.payout.textContent = money(Math.round(roundBet * m * 100) / 100);
  ui.multBox.classList.toggle('hot', m >= 2);
  if (bump) { ui.mult.classList.remove('bump'); void ui.mult.offsetWidth; ui.mult.classList.add('bump'); }
}
function setStars(n) {
  if (n === starLevel) return;
  if (n > starLevel && starLevel > 0) { sfx.star(); ui.stars.classList.remove('flash'); void ui.stars.offsetWidth; ui.stars.classList.add('flash'); }
  starLevel = n;
  [...ui.stars.children].forEach((s, i) => s.classList.toggle('on', i < n));
}
function setLead(a) {
  const k = Math.max(0, Math.min(1, a / 26));
  ui.lead.style.width = `${k * 100}%`;
  ui.lead.style.background = k > 0.45 ? 'var(--green)' : k > 0.2 ? 'var(--gold)' : '#ff4d5e';
  ui.leadBox.classList.toggle('low', k < 0.2);
}
function pushHistory(win, m) {
  const el = document.createElement('span');
  el.className = 'hchip ' + (win ? 'won' : 'lost');
  el.textContent = win ? `x${m.toFixed(2)}` : '✕';
  ui.history.prepend(el);
  while (ui.history.children.length > 12) ui.history.lastChild.remove();
}
function showBanner(title, sub, cls) {
  ui.bannerTitle.textContent = title;
  ui.bannerSub.innerHTML = sub;
  ui.banner.className = 'show ' + cls;
}
const hideBanner = () => (ui.banner.className = '');
function flashPhase(text, cls = '', ms = 1500) {
  ui.phase.textContent = text;
  ui.phase.className = 'show ' + cls;
  clearTimeout(flashPhase.t);
  flashPhase.t = setTimeout(() => (ui.phase.className = ''), ms);
}
function popText(text, cls, pos) {
  // всплывающая надпись над точкой мира
  const v = pos.clone().project(camera);
  if (v.z > 1) return;
  const el = document.createElement('div');
  el.className = 'pop ' + cls;
  el.textContent = text;
  el.style.left = `${(v.x * 0.5 + 0.5) * 100}%`;
  // надписи, появившиеся почти одновременно, не налезают друг на друга
  const now = performance.now();
  popText.recent = (popText.recent || []).filter((q) => now - q < 900);
  const shift = popText.recent.length * 48;
  popText.recent.push(now);
  el.style.top = `calc(${(-v.y * 0.5 + 0.5) * 100}% - ${shift}px)`;
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), 1400);
}

ui.betMinus.onclick = () => { sfx.click(); store.betIdx = Math.max(0, store.betIdx - 1); save(); renderUI(); };
ui.betPlus.onclick = () => { sfx.click(); store.betIdx = Math.min(BETS.length - 1, store.betIdx + 1); save(); renderUI(); };
ui.speeds.forEach((b) => (b.onclick = () => { sfx.click(); store.speed = b.dataset.speed; save(); renderUI(); }));
ui.sound.onclick = () => { sfx.ensure(); sfx.setMuted(!sfx.muted); renderUI(); };
ui.rules.onclick = () => {
  ui.chances.innerHTML = Object.entries(SPEEDS).map(([k, s]) => `<li>${s.icon} <b>${s.label}</b>: до амбара доезжают ≈ ${(landingChance(k) * 100).toFixed(0)}% рейсов</li>`).join('');
  ui.rulesModal.hidden = false;
};
ui.rulesClose.onclick = () => (ui.rulesModal.hidden = true);
ui.rulesModal.onclick = (e) => { if (e.target === ui.rulesModal) ui.rulesModal.hidden = true; };
ui.reset.onclick = () => { store.balance = 1000; save(); renderUI(); };
let again = false;
ui.go.onclick = () => {
  if (state === 'idle') startRound();
  else if (state === 'result' && !again) { again = true; backToIdle(true); }
};
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || !ui.rulesModal.hidden) return;
  e.preventDefault();
  if (!ui.go.disabled) ui.go.onclick();
});

// ================= Раунд =================
let vehs = [], gates = [], rams = [], roadblock = [];
let debris = [], crashInfo = null, resultTimer = 0, doorsClosed = false;
let shake = 0, slowmo = 0, cine = null;

function clearRound() {
  for (const o of vehs) if (o.mesh) releaseCar(o.mesh);
  vehs = [];
  for (const g of gates) { scene.remove(g.obj); g.obj.userData.label.material.dispose(); }
  gates = [];
  for (const r of rams) if (r.car) releasePolice(r.car);
  rams = [];
  for (const [, b] of barnObjs) { scene.remove(b.root); scene.remove(b.drive); barnPool[b.style].push(b); }
  barnObjs = new Map();
  for (const d of debris) {
    if (d.detached) d.obj.parent?.remove(d.obj);
    if (d.police && !roadblockHas(d.police)) { d.obj.visible = true; releasePolice(d.police); }
  }
  debris = [];
  for (const p of roadblock) { p.root.visible = true; releasePolice(p); }
  roadblock = [];
  goldBars = []; goldMesh.count = 0;
  crashInfo = null; doorsClosed = false; cine = null;
  truckPivot.rotation.set(0, 0, 0);
  truck.body.rotation.set(0, 0, 0);
  truck.doors.forEach((d, i) => { truck.body.add(d); d.position.set(-3.66, 2.3, i === 0 ? 0.62 : -0.62); d.rotation.set(0, 0, 0); });
  canvas.classList.remove('busted');
}

const roadblockHas = (p) => roadblock.includes(p);
const blockDepot = (x, z) => x > -110 && x < -10 && z > 8 && z < 40;

function startRound() {
  if (state !== 'idle' || store.balance < bet()) return;
  sfx.ensure();
  sfx.startLoops();
  hideBanner();
  roundBet = bet();
  store.balance = Math.round((store.balance - roundBet) * 100) / 100;
  save();
  state = 'starting';
  renderUI();
  ui.fade.classList.add('on');
  setTimeout(() => {
    clearRound();
    clearIdleTraffic();
    const forced = QS.get('seed');
    round = generateRound(store.speed, forced ? Number(forced) >>> 0 : undefined);
    lead = leadSampler(round);
    ui.seed.textContent = `рейс #${round.seed.toString(16).padStart(8, '0')}`;
    vehs = round.vehicles.map((v) => ({ v, mesh: null, color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)], passed: false }));
    gates = round.gates.map((g) => {
      const obj = createGate(g.kind, g.value);
      obj.position.set(g.x, 0, g.z);
      obj.visible = false;
      scene.add(obj);
      return { g, obj, taken: false, fade: 0 };
    });
    rams = round.rams.map((e) => ({ e, car: null, done: false }));
    world.setBlocked((x, z, r) => {
      for (const b of round.barns) {
        if (Math.sign(z) !== b.side) continue;
        if (x > b.x - 8 - r && x < b.x + 36 + r && Math.abs(z) > 7 && Math.abs(z) < 42) return true;
      }
      return blockDepot(x, z);
    });
    t = 0; nextEvent = 0;
    starLevel = 0; setStars(1);
    setMult(1, false);
    setLead(START_ALT);
    ui.multBox.classList.remove('locked', 'crashed', 'hot');
    heliState.pos.set(DEPOT_X - 90, 45, 30);
    state = 'run';
    flashPhase('ВЫЕЗД С ХРАНИЛИЩА', '', 1600);
    camSnap = true;
    renderUI();
    ui.fade.classList.remove('on');
  }, 260);
}

function finishWin() {
  state = 'result';
  const m = round.finalMult;
  const win = Math.round(roundBet * m * 100) / 100;
  store.balance = Math.round((store.balance + win) * 100) / 100;
  save();
  sfx.win(m >= 5);
  pushHistory(true, m);
  ui.multBox.classList.add('locked');
  showBanner('УШЛИ ОТ ПОГОНИ', `<b>+${money(win)}</b> · x${m.toFixed(2)}`, 'win');
  resultTimer = 5;
  renderUI();
}

function ensureBarn(b) {
  let o = barnObjs.get(b);
  if (!o) {
    o = takeBarn(b.style);
    o.style = b.style;
    const g = barnGeometry(b);
    o.root.position.set(g.D.x, 0, g.D.z);
    o.root.rotation.y = g.yaw;
    const len = Math.hypot(g.D.x - g.M.x, g.D.z - g.M.z) + 7;
    o.drive = new THREE.Mesh(drivewayGeo, drivewayMat);
    o.drive.scale.set(len, 1, 1);
    o.drive.position.set((g.D.x + g.M.x) / 2 - g.u.x * 3, 0.035, (g.D.z + g.M.z) / 2 - g.u.z * 3);
    o.drive.rotation.y = g.yaw;
    o.drive.receiveShadow = true;
    scene.add(o.drive);
    barnObjs.set(b, o);
  }
  return o;
}

// ---------------- Позиция грузовика ----------------
function truckAt(tt) {
  const S = round.samples;
  const f = Math.max(0, tt) * 60;
  const k = Math.min(S.length - 1, Math.floor(f));
  const a = S[k], b = S[Math.min(S.length - 1, k + 1)];
  const u = Math.min(1, f - k);
  return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, yaw: a.yaw + (b.yaw - a.yaw) * u, v: a.v };
}
let prevYaw = 0, lean = 0;
function poseTruck(x, z, yaw, v, dt) {
  truckPivot.position.set(x, TRUCK_CY, z);
  truckPivot.rotation.set(0, yaw, 0);
  const yawRate = (yaw - prevYaw) / Math.max(dt, 1e-3);
  prevYaw = yaw;
  lean += (Math.max(-0.12, Math.min(0.12, -yawRate * v * 0.0045)) - lean) * Math.min(1, dt * 8);
  truck.body.rotation.x = lean;
  for (const w of truck.wheels) w.rotation.z -= (v * dt) / 0.58;
}

// ---------------- События ----------------
function applyEvent(e) {
  const tp = truckPivot.position;
  if (e.type === 'bonus') {
    const g = gates.find((q) => q.g.ev === e);
    if (g) g.taken = true;
    setMult(e.mult);
    sfx.pickup(e.kind === 'mul');
    burst(new THREE.Vector3(e.xm + 2, 0.8, g ? g.g.z : tp.z), e.kind === 'mul' ? 0xffc23a : 0x3dffa0, e.kind === 'mul' ? 40 : 22, { speed: 12, size: 0.3, life: 0.9, gravity: -4, vel: new THREE.Vector3(truckAt(t).v * 0.8, 0, 0) });
    popText(e.kind === 'mul' ? `x${e.value}` : `+${e.value}`, e.kind === 'mul' ? 'gold' : 'green', new THREE.Vector3(tp.x + 2, 6, tp.z));
    return;
  }
  const r = rams.find((q) => q.e === e);
  const s = e.ramSide;
  if (e.type === 'rocket') {
    // таран: искры, золото из кузова, счётчик пополам
    setMult(e.mult);
    sfx.scrape();
    shake = Math.max(shake, 0.9);
    const hit = new THREE.Vector3(tp.x + 1, 1.3, tp.z + s * 1.2);
    burst(hit, 0xffc46b, 34, { speed: 14, size: 0.2, life: 0.7, gravity: -18 });
    spillGold(5, new THREE.Vector3(tp.x - 3.6, 1.4, tp.z), new THREE.Vector3(truckAt(t).v * 0.55, 0, s * 2));
    popText('ТАРАН! x0.5', 'red', new THREE.Vector3(tp.x, 6, tp.z));
    if (r && r.car) knockOff(r, s * 6, 0.82, 2.5);
  } else {
    // промах: полицейский пролетает мимо и улетает в кювет
    sfx.whoosh();
    if (r && r.car) knockOff(r, -s * 9, 0.95, 4.5);
    popText('МИМО!', 'white', new THREE.Vector3(tp.x, 6, tp.z));
  }
  if (r) r.done = true;
}
function knockOff(r, lateral, keep, spin) {
  const v = truckAt(t).v;
  const car = r.car;
  r.car = null;
  addDebris(car.root, {
    vel: new THREE.Vector3(v * keep, 1.5, lateral),
    ang: new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.sign(lateral) * spin, 0),
    restH: () => 0, ground: true, police: car, drag: 1.6,
  });
}

// ---------------- Авария в заслон ----------------
function startCrash() {
  state = 'crash';
  slowmo = 1.1;
  shake = 1.4;
  sfx.crash();
  ui.multBox.classList.add('crashed');
  const tp = truckPivot.position;
  const v = truckAt(t).v;
  const side = round.side;
  addDebris(truckPivot, {
    vel: new THREE.Vector3(v * 0.35, 6.5, side * 3),
    ang: new THREE.Vector3(side * 4.2, (Math.random() - 0.5) * 2, -1.4),
    restH: (roll) => 1.25 + 0.55 * Math.abs(Math.cos(roll)),
    isTruck: true,
  });
  // машина заслона, в которую врезались
  const hitCar = roadblock.reduce((a, p) => (Math.abs(p.root.position.z - tp.z) < Math.abs(a.root.position.z - tp.z) ? p : a), roadblock[0]);
  if (hitCar) addDebris(hitCar.root, { vel: new THREE.Vector3(v * 0.55, 3, side * 2), ang: new THREE.Vector3(0, (Math.random() - 0.5) * 5, 0.4), restH: () => 0, ground: true, drag: 2 });
  truck.doors.forEach((d, i) => {
    scene.attach(d);
    addDebris(d, { vel: new THREE.Vector3(v * 0.2 - 4, 6 + Math.random() * 4, (i ? -1 : 1) * 5), ang: new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0), restH: () => 0.08, ground: true, detached: true });
  });
  const back = new THREE.Vector3(-3.6, 0.4, 0).applyQuaternion(truckPivot.quaternion).add(truckPivot.position);
  spillGold(30, back, new THREE.Vector3(v * 0.3, 1, 0));
  const hit = new THREE.Vector3(tp.x + 3.8, 1.4, tp.z);
  burst(hit, 0xffc46b, 40, { speed: 16, size: 0.22, life: 0.8, gravity: -20 });
  burst(hit, 0xff5a1a, 26, { speed: 9, size: 0.7, life: 0.9, gravity: 2, up: 0.6 });
  // остальные машины тормозят
  for (const q of vehs) {
    const x = vehX(q.v, t), sp = q.v.speed;
    const dist = (tp.x - x) * Math.sign(sp);
    if (dist > 0 && dist < 240) {
      const stop = Math.max(2, dist - 18 - Math.random() * 10);
      q.v.brake = { t0: t, dec: Math.min(16, Math.max(3, (sp * sp) / (2 * stop))) };
    }
  }
  crashInfo = { t: 0, x: tp.x, z: tp.z, banner: false };
  pushHistory(false, mult);
  renderUI();
}

function addDebris(obj, o) {
  debris.push({ obj, vel: o.vel, ang: o.ang, rest: false, restH: o.restH, isTruck: o.isTruck, detached: o.detached, police: o.police, drag: o.drag ?? 2.5 });
}
function updateDebris(dt) {
  for (const d of debris) {
    if (d.rest) continue;
    const o = d.obj;
    d.vel.y -= 22 * dt;
    o.position.addScaledVector(d.vel, dt);
    o.rotation.x += d.ang.x * dt;
    o.rotation.y += d.ang.y * dt;
    o.rotation.z += d.ang.z * dt;
    const floor = d.restH(o.rotation.x);
    if (o.position.y < floor) {
      o.position.y = floor;
      if (Math.abs(d.vel.y) > 2.5) {
        d.vel.y = -d.vel.y * 0.32;
        d.vel.x *= 0.72; d.vel.z *= 0.72;
        d.ang.multiplyScalar(0.62);
        if (d.isTruck) { shake = Math.max(shake, 0.6); sfx.thud(); burst(o.position.clone().setY(0.3), 0x6a5a48, 14, { speed: 6, size: 0.9, life: 1.2, gravity: 1, up: 0.5 }); }
      } else {
        d.vel.y = 0;
        d.vel.x *= 1 - Math.min(1, dt * d.drag); d.vel.z *= 1 - Math.min(1, dt * d.drag);
        d.ang.multiplyScalar(1 - Math.min(1, dt * 2));
        const snap = (a) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
        o.rotation.x += (snap(o.rotation.x) - o.rotation.x) * Math.min(1, dt * 4);
        o.rotation.z += (snap(o.rotation.z) - o.rotation.z) * Math.min(1, dt * 4);
        if (d.vel.lengthSq() < 0.05 && d.ang.lengthSq() < 0.05) d.rest = true;
      }
    }
    // полицейские в кювете: не дальше канала
    if (d.police) {
      const lim = 44;
      if (Math.abs(o.position.z) > lim) { o.position.z = Math.sign(o.position.z) * lim; d.vel.z = 0; }
      if (o.position.x < camPos.x - 140) { d.rest = true; o.visible = false; }
    }
  }
  if (goldBars.length) {
    for (let i = 0; i < goldBars.length; i++) {
      const g = goldBars[i];
      if (!g.rest) {
        g.v.y -= 22 * dt;
        g.p.addScaledVector(g.v, dt);
        g.r.x += g.w.x * dt; g.r.y += g.w.y * dt; g.r.z += g.w.z * dt;
        if (g.p.y < 0.09) {
          g.p.y = 0.09;
          if (Math.abs(g.v.y) > 2) { g.v.y *= -0.35; g.v.x *= 0.5; g.v.z *= 0.5; g.w.multiplyScalar(0.5); }
          else { g.v.set(0, 0, 0); g.r.x = 0; g.r.z = 0; g.rest = true; }
        }
      }
      _q.setFromEuler(g.r);
      _m4.compose(g.p, _q, _s.set(1, 1, 1));
      goldMesh.setMatrixAt(i, _m4);
    }
    goldMesh.count = goldBars.length;
    goldMesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------- Трафик, полиция, арки ----------------
function updateTraffic(dt, camX) {
  const tp = truckPivot.position;
  for (const q of vehs) {
    const v = q.v;
    const x = vehX(v, t);
    if (x < camX - 160 || x > camX + 380) { if (q.mesh) { releaseCar(q.mesh); q.mesh = null; } continue; }
    if (!q.mesh) q.mesh = takeCar(v.type, q.color);
    q.mesh.position.set(x, 0, vehZ(v));
    q.mesh.rotation.y = v.speed < 0 ? Math.PI : 0;
    if (!q.passed && state === 'run') {
      const rel = x - tp.x;
      if (Math.abs(vehZ(v) - tp.z) < 5.5 && rel < (TRUCK.len + VEHICLES[v.type].len) / 2 && rel > -12) {
        q.passed = true;
        if (Math.abs(vehZ(v) - tp.z) < 4) { sfx.horn(v.speed < 0); shake = Math.max(shake, v.speed < 0 ? 0.3 : 0.15); } else sfx.whoosh();
      }
    }
  }
  // полиция на таран
  for (const r of rams) {
    if (r.done) continue;
    const p = round.policeAt(r.e, t);
    if (!p) continue;
    if (!r.car) { r.car = takePolice(); sfx.siren?.(); }
    const p2 = round.policeAt(r.e, Math.min(r.e.t, t + 0.03)) || p;
    r.car.root.position.set(p.x, 0, p.z);
    r.car.root.rotation.y = Math.atan2(-(p2.z - p.z), Math.max(0.3, p2.x - p.x));
  }
  // заслон: две полицейские машины выезжают с обочины
  if (t >= round.tRb && !roadblock.length && state === 'run') {
    const s = round.side;
    for (let i = 0; i < 2; i++) {
      const p = takePolice();
      p.lane = i ? s * 5.6 : s * 1.9;
      p.from = s * (18 + i * 6);
      p.x = round.rbX + (i ? 1.5 : -1.5);
      roadblock.push(p);
    }
    sfx.brakes();
  }
  roadblock.forEach((p, i) => {
    if (debris.some((d) => d.obj === p.root)) return;
    const k = Math.min(1, Math.max(0, (t - round.tRb) / 1.6));
    const e = 1 - (1 - k) * (1 - k);
    p.root.position.set(p.x - (1 - e) * 6, 0, p.from + (p.lane - p.from) * e);
    p.root.rotation.y = -round.side * (Math.PI / 2 - 0.25 * (i ? 1 : -1)) * (0.6 + 0.4 * e);
  });
  const blink = Math.floor(elapsed * 7) % 2;
  for (const p of [...rams.map((r) => r.car).filter(Boolean), ...roadblock, ...debris.filter((d) => d.police).map((d) => d.police)]) {
    p.red.emissiveIntensity = blink ? 8 : 0.3;
    p.blue.emissiveIntensity = blink ? 0.3 : 8;
  }
  // кольца: проявляются по мере приближения (не раскрывают маршрут заранее)
  for (const g of gates) {
    const { ring, disc, label } = g.obj.userData;
    if (!g.taken) {
      const ahead = g.g.x - tp.x;
      const appear = Math.min(1, Math.max(0, (150 - ahead) / 30));
      // пропущенное кольцо (обманка) гаснет
      const near = Math.min(1, Math.max(0, (16 - g.obj.position.distanceTo(camera.position)) / 8));
      const gone = Math.max(near, Math.min(1, Math.max(0, (2 - ahead) / 8)));
      g.obj.visible = appear > 0 && gone < 1;
      g.obj.scale.setScalar((0.25 + 0.75 * appear) * (1 - gone));
      const pulse = (elapsed * 1.6 + g.g.x * 0.07) % 1;
      g.obj.userData.inner.scale.set(0.6 + pulse * 0.8, 0.6 + pulse * 0.8, 0.35);
      label.position.y = 2.2 + Math.sin(elapsed * 2 + g.g.x) * 0.15;
    } else if (g.fade < 1) {
      g.fade = Math.min(1, g.fade + dt * 2.5);
      g.obj.scale.setScalar(1 + g.fade * 0.6);
      ring.visible = disc.visible = g.fade < 0.6;
      label.position.y = 2.2 + g.fade * 3;
      label.material.opacity = 1 - g.fade;
      if (g.fade >= 1) { g.obj.visible = false; label.material.opacity = 1; }
    }
  }
}

// ---------------- Трафик в ожидании ----------------
let idleCars = [];
function clearIdleTraffic() { idleCars.forEach((c) => releaseCar(c.mesh)); idleCars = []; }
function updateIdleTraffic(dt) {
  const cx = DEPOT_X;
  for (const k of Object.keys(LANES)) {
    const L = LANES[k];
    const spawnX = L.speed > 0 ? cx - 240 : cx + 300;
    const last = idleCars.filter((c) => c.lane === k).reduce((m, c) => Math.min(m, Math.abs(c.x - spawnX)), Infinity);
    if (last > 30 && Math.random() < dt * 0.6) {
      const types = ['sedan', 'sedan', 'suv', 'pickup', 'van', 'semi'];
      const mesh = takeCar(types[Math.floor(Math.random() * types.length)], CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]);
      if (L.speed < 0) mesh.rotation.y = Math.PI;
      idleCars.push({ lane: k, x: spawnX, mesh, speed: L.speed });
    }
  }
  idleCars = idleCars.filter((c) => {
    c.x += c.speed * dt;
    c.mesh.position.set(c.x, 0, LANES[c.lane].z);
    if (c.x < cx - 260 || c.x > cx + 320) { releaseCar(c.mesh); return false; }
    return true;
  });
}

// ---------------- Вертолёт: чем меньше отрыв, тем он ближе ----------------
const heliState = { pos: new THREE.Vector3(-200, 50, 40), look: new THREE.Vector3(), sweep: 0 };
function updateHeli(dt, time) {
  const tp = truckPivot.position;
  const target = new THREE.Vector3();
  let aim = tp.clone();
  if (state === 'idle' || state === 'starting') target.set(tp.x - 160, 60, 60);
  else if (state === 'run') {
    const a = lead ? lead(tp.x) : START_ALT;
    const back = 6 + a * 3.0;
    target.set(tp.x - back + Math.sin(time * 0.4) * 3, 14 + a * 0.35 + Math.sin(time * 0.7), tp.z + 6 + Math.sin(time * 0.3) * 3);
  } else if (state === 'result' && round.win) {
    const g = barnGeometry(round.finalBarn);
    heliState.sweep += dt;
    target.set(g.D.x + 10, 22, g.D.z * 0.5 + Math.sin(heliState.sweep * 0.8) * 8);
    aim = new THREE.Vector3(g.D.x + 30 + Math.sin(heliState.sweep * 1.3) * 18, 0, Math.cos(heliState.sweep * 0.9) * 10);
  } else if (crashInfo) target.set(crashInfo.x - 6 + Math.sin(time * 0.5) * 3, 15, crashInfo.z + 7);
  else target.copy(heliState.pos);
  heliState.pos.lerp(target, 1 - Math.exp(-dt * 1.6));
  const vel = _v.copy(target).sub(heli.root.position);
  heli.root.position.copy(heliState.pos);
  const yaw = Math.atan2(-(aim.z - heliState.pos.z), aim.x - heliState.pos.x);
  heli.root.rotation.y += ((yaw - heli.root.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 2);
  heli.root.rotation.z = -Math.min(0.25, vel.length() * 0.01);
  heli.rotor.rotation.y += dt * 28;
  heli.tailRotor.rotation.z += dt * 40;
  const on = state !== 'idle' && state !== 'starting';
  const blink = Math.floor(time * 6) % 2;
  heli.red.emissiveIntensity = on && blink ? 8 : 0;
  heli.blue.emissiveIntensity = on && !blink ? 8 : 0;
  heli.lamp.getWorldPosition(_v);
  beam.visible = spot.visible = on;
  if (on) {
    heliState.look.lerp(aim, 1 - Math.exp(-dt * 6));
    const dir = _v2.copy(heliState.look).sub(_v);
    const len = dir.length();
    beam.position.copy(_v);
    beam.scale.set(len * 0.2, len, len * 0.2);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.normalize());
    spot.position.copy(_v);
    spot.target.position.copy(heliState.look);
  }
}

// ---------------- Камера ----------------
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let camSnap = true, orbit = 0;
function updateCamera(dt) {
  const tp = truckPivot.position;
  const portrait = camera.aspect < 0.9;
  const pos = new THREE.Vector3(), look = new THREE.Vector3();
  let fov = portrait ? 74 : 58;
  if (state === 'idle' || state === 'starting') {
    orbit += dt * 0.12;
    pos.set(tp.x + Math.cos(orbit) * 15, 4 + Math.sin(orbit * 0.7), tp.z + Math.sin(orbit) * 15);
    look.set(tp.x, 1.8, tp.z);
  } else if (state === 'run' && !cine) {
    const v = truckAt(t).v;
    pos.set(tp.x - (portrait ? 17 : 13.5), portrait ? 6.8 : 5.4, tp.z * 0.55 + 1.2);
    look.set(tp.x + 18, 1.6, tp.z * 0.75);
    fov += Math.min(10, v * 0.2);
    // перед развязкой — кинокамера у амбара/заслона
    if (t >= round.tA - 1.0) {
      const s = round.side, far = portrait ? 1.5 : 1;
      const fx = round.win ? barnGeometry(round.finalBarn).M.x : round.rbX;
      cine = { pos: new THREE.Vector3(fx + 22 * far, 4.5 * far, -s * 7 * far), look: new THREE.Vector3(fx - 6, 1.6, s * 6) };
    }
  }
  if (cine && round && (state === 'run' || ((state === 'closing' || state === 'result') && round.win))) {
    pos.copy(cine.pos);
    look.copy(cine.look).lerp(tp, doorsClosed ? 0.2 : 0.55);
  } else if (crashInfo) {
    orbit += dt * 0.25;
    pos.set(crashInfo.x + Math.cos(orbit) * 17, 5.5, crashInfo.z + Math.sin(orbit) * 17);
    look.set(tp.x, 1.2, tp.z);
  }
  if (camSnap) { camPos.copy(pos); camLook.copy(look); camSnap = false; }
  const k = crashInfo ? 2.2 : cine ? 2.5 : 6;
  camPos.lerp(pos, 1 - Math.exp(-dt * k));
  camLook.lerp(look, 1 - Math.exp(-dt * k * 1.3));
  camera.position.copy(camPos);
  if (shake > 0) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.5;
    camera.position.y += (Math.random() - 0.5) * shake * 0.5;
    shake = Math.max(0, shake - dt * 2.2);
  }
  camera.lookAt(camLook);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
}

// ---------------- Мини-карта ----------------
const mctx = ui.map.getContext('2d');
function drawMinimap(time) {
  const W = ui.map.width, H = ui.map.height;
  const cx = W / 2, cy = H * 0.62, sc = 1.15;
  const tp = truckPivot.position;
  mctx.clearRect(0, 0, W, H);
  mctx.save();
  mctx.beginPath(); mctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); mctx.clip();
  mctx.fillStyle = '#2f4a2a'; mctx.fillRect(0, 0, W, H);
  mctx.fillStyle = '#2b6273';
  for (const s of [1, -1]) mctx.fillRect(cx + s * 58 * sc - 11 * sc, 0, 22 * sc, H);
  const toX = (z) => cx + z * sc;
  const toY = (x) => cy - (x - tp.x) * sc;
  mctx.fillStyle = '#9da1a8';
  mctx.fillRect(toX(-ROAD_EDGE), 0, ROAD_EDGE * 2 * sc, H);
  mctx.fillStyle = '#f4c21b'; mctx.fillRect(toX(0) - 0.5, 0, 1, H);
  if (round && state !== 'idle' && state !== 'starting') {
    for (const b of round.barns) {
      const y = toY(b.x);
      if (y < -40 || y > H + 20) continue;
      const g = barnGeometry(b);
      mctx.strokeStyle = '#b08a5a'; mctx.lineWidth = 2;
      mctx.beginPath(); mctx.moveTo(toX(g.M.z), toY(g.M.x)); mctx.lineTo(toX(g.D.z), toY(g.D.x)); mctx.stroke();
      mctx.fillStyle = '#ffcf4a';
      mctx.fillRect(toX(g.D.z) - 5, toY(g.D.x) - 5, 10, 10);
    }
    for (const q of vehs) {
      if (!q.mesh) continue;
      const p = q.mesh.position;
      mctx.fillStyle = q.v.speed < 0 ? '#ff8fb0' : '#ffffff';
      mctx.fillRect(toX(p.z) - 2, toY(p.x) - 3, 4, 6);
    }
    for (const g of gates) {
      if (g.taken || !g.obj.visible) continue;
      mctx.fillStyle = g.g.kind === 'mul' ? '#ffc23a' : '#3dffa0';
      mctx.beginPath(); mctx.arc(toX(g.g.z), toY(g.g.x), 3, 0, Math.PI * 2); mctx.fill();
    }
    const blink = Math.floor(time * 6) % 2;
    for (const p of [...rams.map((r) => r.car).filter(Boolean), ...roadblock]) {
      mctx.fillStyle = blink ? '#ff3b4d' : '#3b7bff';
      mctx.fillRect(toX(p.root.position.z) - 3, toY(p.root.position.x) - 3, 6, 6);
    }
  }
  if (state !== 'idle') {
    const hp = heli.root.position;
    mctx.fillStyle = Math.floor(time * 4) % 2 ? '#ff3b4d' : '#3b7bff';
    mctx.beginPath(); mctx.arc(toX(hp.z), toY(hp.x), 5, 0, Math.PI * 2); mctx.fill();
  }
  mctx.translate(toX(tp.z), toY(tp.x));
  mctx.rotate(state === 'crash' || crashInfo ? 0 : -truckPivot.rotation.y);
  mctx.fillStyle = '#ffc93b'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1.5;
  mctx.beginPath(); mctx.moveTo(0, -8); mctx.lineTo(6, 6); mctx.lineTo(0, 3); mctx.lineTo(-6, 6); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  mctx.strokeStyle = '#0008'; mctx.lineWidth = 4;
  mctx.beginPath(); mctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); mctx.stroke();
}

// ================= Цикл =================
const clock = new THREE.Clock();
let elapsed = 0;
const parkedPose = () => poseTruck(DEPOT_X, DEPOT_Z, 0, 0, 0.016);
parkedPose();

function frame() {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.05, clock.getDelta()) * TS;
  let timeScale = 1;
  if (slowmo > 0) { slowmo -= rawDt; timeScale = slowmo > 0.4 ? 0.22 : 0.22 + ((0.4 - slowmo) / 0.4) * 0.78; }
  const dt = rawDt * timeScale;
  elapsed += rawDt;

  if (state === 'idle' || state === 'starting') updateIdleTraffic(dt);
  if (state === 'run') {
    t += dt;
    const p = truckAt(t);
    poseTruck(p.x, p.z, p.yaw, p.v, dt);
    while (nextEvent < round.events.length && t >= round.events[nextEvent].t) applyEvent(round.events[nextEvent++]);
    const a = lead(p.x);
    setLead(a);
    setStars(STARS_FOR(a));
    if (a < 3 && !ui.phase.dataset.low) { ui.phase.dataset.low = '1'; flashPhase('ВЕРТОЛЁТ НАСТИГАЕТ!', 'bad', 1500); }
    if (p.x > 360 && !ui.phase.dataset.p2 && round.lanePts.some(([x, z]) => z < 0)) { ui.phase.dataset.p2 = '1'; flashPhase('ПО ВСТРЕЧКЕ!', 'bad', 1400); }
    // ворота финального амбара открываются заранее
    if (round.win && t >= round.tA - 1.2) ensureBarn(round.finalBarn).openTarget = 1;
    if (t >= round.tEnd) {
      if (round.win) {
        if (!doorsClosed) {
          doorsClosed = true;
          ensureBarn(round.finalBarn).openTarget = 0;
          setTimeout(() => sfx.thud(), 450);
          setTimeout(finishWin, 700);
          state = 'closing';
        }
      } else startCrash();
    }
  } else if (state === 'crash' || (state === 'result' && crashInfo)) {
    t += dt;
    crashInfo.t += dt;
    if (crashInfo.t > 0.6 && Math.random() < dt * 30) {
      const tp = truckPivot.position;
      burst(new THREE.Vector3(tp.x + (Math.random() - 0.5) * 3, tp.y + 0.5, tp.z + (Math.random() - 0.5) * 2), Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, 2, { speed: 2, size: 0.7, life: 0.7, gravity: 4, up: 1 });
      burst(new THREE.Vector3(tp.x, tp.y + 1.5, tp.z), 0x2a2228, 1, { speed: 2, size: 1.4, life: 2.4, gravity: 2.5, up: 1, grow: 1.5 });
    }
    if (!crashInfo.banner && crashInfo.t > 1.4) {
      crashInfo.banner = true;
      state = 'result';
      canvas.classList.add('busted');
      sfx.lose();
      showBanner('ВЗЯЛИ', `не дотянули до амбара · x${mult.toFixed(2)} · ставка ${money(roundBet)} потеряна`, 'lose');
      resultTimer = 5;
      renderUI();
    }
  } else if (state === 'closing' || state === 'result') t += dt;
  if (state === 'result') {
    resultTimer -= rawDt;
    if (resultTimer <= 0 && !again) { again = true; backToIdle(false); }
  }

  if (round && state !== 'idle' && state !== 'starting') {
    updateTraffic(dt, camPos.x);
    for (const bb of round.barns) if (bb.x > camPos.x - 120 && bb.x < camPos.x + 420) ensureBarn(bb);
  }
  updateDebris(dt);
  for (const [, b] of barnObjs) {
    b.open += (b.openTarget - b.open) * Math.min(1, dt * (b.openTarget > b.open ? 3 : 6));
    b.doors.forEach((d) => (d.rotation.y = -b.open * 1.7 * d.userData.side));
  }
  updateHeli(dt, elapsed);
  updateCamera(rawDt);
  updateParticles(dt);
  world.update(camPos.x, camera);
  if (sfx.loops) {
    const v = state === 'run' ? truckAt(t).v : 0;
    const near = state === 'run' ? 1 / (1 + heli.root.position.distanceTo(camera.position) / 40) : state === 'result' ? 0.25 : 0;
    sfx.setLoops(v, near, state === 'run' ? 1 : state === 'result' ? 0.3 : 0);
  }
  drawMinimap(elapsed);
  if (composer) composer.render(); else renderer.render(scene, camera);
}

function backToIdle(restart) {
  ui.fade.classList.add('on');
  setTimeout(() => {
    hideBanner();
    clearRound();
    round = null; lead = null;
    state = 'idle';
    ui.multBox.classList.remove('locked', 'crashed', 'hot');
    setMult(1, false);
    ui.payout.textContent = money(bet());
    delete ui.phase.dataset.p2; delete ui.phase.dataset.low;
    ui.phase.className = '';
    setLead(START_ALT);
    camSnap = true;
    parkedPose();
    setStars(0); starLevel = 0;
    heliState.pos.set(DEPOT_X - 160, 60, 60);
    world.setBlocked(blockDepot);
    again = false;
    renderUI();
    if (restart && store.balance >= bet()) startRound();
    else ui.fade.classList.remove('on');
  }, 260);
}

world.setBlocked(blockDepot);
roundBet = bet();
setMult(1, false);
setLead(START_ALT);
renderUI();
frame();

window.__gr = { get state() { return state; }, get t() { return t; }, get round() { return round; }, start: startRound, setSpeed(s) { store.speed = s; renderUI(); } };
