import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  generateRound, planEscape, escapeAt, truckX, truckV, truckZ, vehX, vehZ, vehV, multAt, stars,
  INTRO, LANES, VEHICLES, TRUCK, DEPOT_Z, MAX_MULT, RTP, PHASE2_MULT, barnGeometry, ROAD_EDGE,
} from './game.js';
import { createTruck, createCar, createHeli, createBeam, createBarn, createDepot, createPolice, CAR_COLORS, MAT, goldBarGeometry } from './models.js';
import { createWorld } from './world.js';
import { Sfx } from './audio.js';

// ================= Качество =================
const QS = new URLSearchParams(location.search);
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const LOW = QS.get('quality') ? QS.get('quality') === 'low' : IS_MOBILE;
const TS = Number(QS.get('ts') ?? 1) || 1; // ускорение для отладки

// ================= Рендер =================
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW || window.devicePixelRatio < 2, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.3, 2200);
const world = createWorld(scene, renderer, { low: LOW });

let composer = null, bloom = null;
if (!LOW) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.45, 0.4, 0.93);
  composer.addPass(bloom);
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

// ================= Частицы (один InstancedMesh) =================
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
const truckPivot = new THREE.Group();   // центр масс — для кувырков при аварии
const TRUCK_CY = 1.8;
truckPivot.add(truck.root);
truck.root.position.y = -TRUCK_CY;
scene.add(truckPivot);
truck.root.traverse((o) => { if (o.isMesh) o.castShadow = true; });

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

// Золотые слитки (разлетаются при аварии)
const GOLD_N = 28;
const goldMesh = new THREE.InstancedMesh(goldBarGeometry(), MAT.gold, GOLD_N);
goldMesh.castShadow = true;
goldMesh.count = 0;
goldMesh.frustumCulled = false;
scene.add(goldMesh);
let goldBars = [];

// Пулы машин
const carPool = new Map();
function takeCar(type, color) {
  const key = type + ':' + color;
  const arr = carPool.get(key);
  const m = arr && arr.length ? arr.pop() : createCar(type, color);
  m.userData.key = key;
  m.visible = true;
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

// Амбары раунда
const barnPool = [[], [], []];
let barnObjs = new Map(); // barn -> {root, doors}
function takeBarn(style) {
  const b = barnPool[style].pop() || createBarn(style);
  scene.add(b.root);
  b.doors.forEach((d) => (d.rotation.y = 0.25 * d.userData.side));
  b.open = 0.15; b.openTarget = 0.15;
  return b;
}
const drivewayMat = new THREE.MeshStandardMaterial({ color: 0x8a6d4a, roughness: 1 });
const drivewayGeo = new THREE.PlaneGeometry(1, 5.5);
drivewayGeo.rotateX(-Math.PI / 2);

// Полицейские машины для финала аварии
const police = [createPolice(), createPolice()];
police.forEach((p) => { p.root.visible = false; scene.add(p.root); });

// ================= Звук и UI =================
const sfx = new Sfx();
const $ = (id) => document.getElementById(id);
const ui = {
  balance: $('balance'), bet: $('bet'), betMinus: $('bet-minus'), betPlus: $('bet-plus'), go: $('go'), goMain: $('go-main'), goSub: $('go-sub'),
  mult: $('mult'), multBox: $('mult-box'), payout: $('payout'), stars: $('stars'), history: $('history'), auto: $('auto'),
  sound: $('sound'), rules: $('rules'), rulesModal: $('rules-modal'), rulesClose: $('rules-close'), reset: $('reset'),
  banner: $('banner'), bannerTitle: $('banner-title'), bannerSub: $('banner-sub'), fade: $('fade'), seed: $('seed'),
  map: $('minimap'), phase: $('phase'),
};
const BETS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
const AUTOS = [0, 1.2, 1.5, 2, 3, 5, 10, 25, 100];
const store = {
  balance: Number(localStorage.getItem('goldrun.balance') ?? 1000),
  betIdx: Number(localStorage.getItem('goldrun.betIdx') ?? 3),
  autoIdx: Number(localStorage.getItem('goldrun.autoIdx') ?? 0),
};
if (!Number.isFinite(store.balance)) store.balance = 1000;
if (!(store.betIdx >= 0 && store.betIdx < BETS.length)) store.betIdx = 3;
if (!(store.autoIdx >= 0 && store.autoIdx < AUTOS.length)) store.autoIdx = 0;
const money = (v) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const save = () => {
  localStorage.setItem('goldrun.balance', String(store.balance));
  localStorage.setItem('goldrun.betIdx', String(store.betIdx));
  localStorage.setItem('goldrun.autoIdx', String(store.autoIdx));
};
const bet = () => BETS[store.betIdx];

let state = 'idle'; // idle | intro | chase | escape | crash | result
let round = null;
let tau = 0, lockedMult = 1, roundBet = 0, starLevel = 0;

function renderUI() {
  ui.balance.textContent = money(store.balance);
  ui.bet.textContent = money(bet());
  ui.auto.textContent = AUTOS[store.autoIdx] ? `x${AUTOS[store.autoIdx]}` : 'выкл';
  const idle = state === 'idle';
  ui.betMinus.disabled = !idle || store.betIdx === 0;
  ui.betPlus.disabled = !idle || store.betIdx === BETS.length - 1;
  ui.auto.disabled = !idle;
  ui.reset.hidden = !idle || store.balance >= BETS[0];
  ui.sound.textContent = sfx.muted ? '🔇' : '🔊';
  ui.go.className = '';
  if (idle) {
    ui.goMain.textContent = 'ПОГНАЛИ';
    ui.goSub.textContent = `ставка ${money(bet())}`;
    ui.go.disabled = store.balance < bet();
  } else if (state === 'intro') {
    ui.go.className = 'cash';
    ui.goMain.textContent = 'В АМБАР';
    ui.goSub.textContent = 'отрываемся…';
    ui.go.disabled = true;
  } else if (state === 'chase') {
    ui.go.className = 'cash';
    ui.goMain.textContent = 'В АМБАР';
    ui.go.disabled = false;
  } else if (state === 'escape') {
    ui.go.className = 'locked';
    ui.goMain.textContent = 'ЗАБРАНО';
    ui.goSub.textContent = money(Math.round(roundBet * lockedMult * 100) / 100);
    ui.go.disabled = true;
  } else if (state === 'result') {
    ui.goMain.textContent = 'ЕЩЁ РЕЙС';
    ui.goSub.textContent = `ставка ${money(bet())}`;
    ui.go.disabled = store.balance < bet();
  } else if (state === 'crash') {
    ui.go.className = 'busted';
    ui.goMain.textContent = 'ПОЙМАН';
    ui.goSub.textContent = `авария на x${round.crashMult.toFixed(2)}`;
    ui.go.disabled = true;
  } else {
    ui.go.disabled = true;
  }
}
function setMult(m) {
  ui.mult.textContent = `x${m.toFixed(2)}`;
  if (state === 'chase' || state === 'intro') {
    const p = Math.round(roundBet * m * 100) / 100;
    ui.payout.textContent = money(p);
    if (state === 'chase') ui.goSub.textContent = money(p);
  }
  ui.multBox.classList.toggle('hot', m >= 2);
}
function setStars(n) {
  if (n === starLevel) return;
  if (n > starLevel && starLevel > 0) { sfx.star(); ui.stars.classList.remove('flash'); void ui.stars.offsetWidth; ui.stars.classList.add('flash'); }
  starLevel = n;
  [...ui.stars.children].forEach((s, i) => s.classList.toggle('on', i < n));
}
function pushHistory(c, won) {
  const el = document.createElement('span');
  el.className = 'hchip ' + (c >= 10 ? 'big' : c >= 2 ? 'mid' : 'low') + (won ? ' won' : '');
  el.textContent = c >= MAX_MULT ? `x${MAX_MULT}` : `x${c.toFixed(2)}`;
  ui.history.prepend(el);
  while (ui.history.children.length > 12) ui.history.lastChild.remove();
}
function showBanner(title, sub, cls) {
  ui.bannerTitle.textContent = title;
  ui.bannerSub.innerHTML = sub;
  ui.banner.className = 'show ' + cls;
}
const hideBanner = () => (ui.banner.className = '');
function flashPhase(text, ms) {
  setTimeout(() => { if (ui.phase.textContent === text) ui.phase.className = ''; }, ms);
}

ui.betMinus.onclick = () => { sfx.click(); store.betIdx = Math.max(0, store.betIdx - 1); save(); renderUI(); };
ui.betPlus.onclick = () => { sfx.click(); store.betIdx = Math.min(BETS.length - 1, store.betIdx + 1); save(); renderUI(); };
ui.auto.onclick = () => { sfx.click(); store.autoIdx = (store.autoIdx + 1) % AUTOS.length; save(); renderUI(); };
ui.sound.onclick = () => { sfx.ensure(); sfx.setMuted(!sfx.muted); renderUI(); };
ui.rules.onclick = () => (ui.rulesModal.hidden = false);
ui.rulesClose.onclick = () => (ui.rulesModal.hidden = true);
ui.rulesModal.onclick = (e) => { if (e.target === ui.rulesModal) ui.rulesModal.hidden = true; };
ui.reset.onclick = () => { store.balance = 1000; save(); renderUI(); };
let again = false;
function playAgain() { if (state === 'result' && !again) { again = true; backToIdle(true); } }
ui.go.onclick = () => { if (state === 'idle') startRound(); else if (state === 'chase') cashout(); else if (state === 'result') playAgain(); };
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || !ui.rulesModal.hidden) return;
  e.preventDefault();
  if (state === 'idle' && !ui.go.disabled) startRound();
  else if (state === 'chase') cashout();
  else if (state === 'result' && !ui.go.disabled) playAgain();
});
$('rtp').textContent = `${(RTP * 100).toFixed(0)}%`;

// ================= Раунд =================
let vehs = [];          // { v (из плана), mesh, color, passed }
let escape = null, crashInfo = null, resultTimer = 0;
let debris = [];
let shake = 0, timeScale = 1, slowmo = 0;
let doorsClosed = false;

function clearRound() {
  for (const o of vehs) if (o.mesh) releaseCar(o.mesh);
  vehs = [];
  for (const [, b] of barnObjs) { scene.remove(b.root); if (b.drive) scene.remove(b.drive); barnPool[b.style].push(b); }
  barnObjs = new Map();
  for (const d of debris) if (d.detached) { d.obj.parent?.remove(d.obj); d.restore?.(); }
  debris = [];
  goldBars = []; goldMesh.count = 0;
  police.forEach((p) => (p.root.visible = false));
  escape = null; crashInfo = null; doorsClosed = false;
  truckPivot.rotation.set(0, 0, 0);
  truck.body.rotation.set(0, 0, 0);
  truck.doors.forEach((d, i) => { truck.body.add(d); d.position.set(-3.66, 2.3, i === 0 ? 0.62 : -0.62); d.rotation.set(0, 0, 0); });
  canvas.classList.remove('busted');
}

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
    round = generateRound(forced ? Number(forced) >>> 0 : undefined);
    ui.seed.textContent = `рейс #${round.seed.toString(16).padStart(8, '0')}`;
    vehs = round.vehicles.map((v) => ({ v, mesh: null, color: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)], passed: false, knocked: false }));
    world.setBlocked((x, z, r) => {
      for (const b of round.barns) {
        if (Math.sign(z) !== b.side) continue;
        if (x > b.x - 24 - r && x < b.x + 20 + r && Math.abs(z) > 7 && Math.abs(z) < 42) return true;
      }
      return x > -110 && x < -10 && z > 8 && z < 40; // хранилище
    });
    tau = -INTRO;
    lockedMult = 1;
    starLevel = 0; setStars(1);
    heliState.pos.set(truckX(-INTRO) - 90, 45, 30);
    state = 'intro';
    setMult(1);
    ui.payout.textContent = money(roundBet);
    ui.phase.textContent = 'ВЫЕЗД С ХРАНИЛИЩА';
    ui.phase.className = 'show';
    camState.mode = 'chase';
    camState.snap = true;
    renderUI();
    ui.fade.classList.remove('on');
  }, 260);
}

function cashout(auto = false) {
  if (state !== 'chase' || tau >= round.tc) return;
  lockedMult = lockedMult === MAX_MULT ? MAX_MULT : multAt(tau);
  escape = planEscape(round, tau);
  state = 'escape';
  // выигрыш зафиксирован — сразу на баланс
  const win = Math.round(roundBet * lockedMult * 100) / 100;
  store.balance = Math.round((store.balance + win) * 100) / 100;
  save();
  sfx.coins(6);
  const b = ensureBarn(escape.barn);
  b.openTarget = 1;
  sfx.brakes();
  setMult(lockedMult);
  ui.multBox.classList.add('locked');
  ui.phase.textContent = auto ? 'АВТО: УХОДИМ В АМБАР' : 'УХОДИМ В АМБАР!';
  ui.phase.className = 'show good';
  flashPhase(ui.phase.textContent, 1800);
  $('pot-label').textContent = 'забираем:';
  renderUI();
}

function finishWin() {
  state = 'result';
  const win = Math.round(roundBet * lockedMult * 100) / 100;
  sfx.win(lockedMult >= 5);
  pushHistory(round.crashMult, true);
  showBanner('УШЛИ ОТ ПОГОНИ', `<b>+${money(win)}</b> · x${lockedMult.toFixed(2)}<br><small>авария была бы на x${round.crashMult >= MAX_MULT ? MAX_MULT : round.crashMult.toFixed(2)}</small>`, 'win');
  ui.phase.className = '';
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
    // подъезд: от края дороги до ворот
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

// ---------------- Авария ----------------
function startCrash() {
  state = 'crash';
  slowmo = 1.1;
  shake = 1.4;
  sfx.crash();
  ui.phase.className = '';
  setMult(round.crashMult);
  ui.multBox.classList.add('crashed');
  $('pot-label').textContent = 'потеряно:';
  ui.payout.textContent = money(roundBet);
  const tx = truckPivot.position.x, tz = truckPivot.position.z;
  const cv = round.crashVeh;
  const o = vehs.find((q) => q.v === cv);
  const head = cv.speed < 0;                     // лобовое со встречной
  const side = Math.sign(vehZ(cv, tau) - tz) || 1;
  const vT = truckV(tau);
  // грузовик: подлетает и кувыркается
  addDebris(truckPivot, {
    vel: new THREE.Vector3(head ? vT * 0.28 : vT * 0.55, head ? 7.5 : 5.5, -side * (head ? 5 : 4)),
    ang: new THREE.Vector3(-side * (head ? 5.2 : 3.8), (Math.random() - 0.5) * 2.5, head ? -1.6 : -0.7),
    restH: (roll) => 1.25 + 0.55 * Math.abs(Math.cos(roll)),
    isTruck: true,
  });
  if (o && o.mesh) {
    o.knocked = true;
    addDebris(o.mesh, {
      vel: new THREE.Vector3(head ? cv.speed * -0.15 + vT * 0.35 : vT * 0.6, 4, side * 6),
      ang: new THREE.Vector3(side * 3, (Math.random() - 0.5) * 6, 0.5),
      restH: () => 0, ground: true,
    });
  }
  // двери и золото
  truck.doors.forEach((d, i) => {
    d.getWorldPosition(_v); d.getWorldQuaternion(_q);
    scene.attach(d);
    addDebris(d, { vel: new THREE.Vector3(vT * 0.2 - 4, 6 + Math.random() * 4, (i ? -1 : 1) * 5), ang: new THREE.Vector3(Math.random() * 8, Math.random() * 8, 0), restH: () => 0.08, ground: true, detached: true });
  });
  const back = new THREE.Vector3(-3.6, 0.4, 0).applyQuaternion(truckPivot.quaternion).add(truckPivot.position);
  goldBars = [];
  for (let i = 0; i < GOLD_N; i++) {
    goldBars.push({
      p: back.clone().add(new THREE.Vector3(Math.random() - 0.5, Math.random(), (Math.random() - 0.5) * 1.5)),
      v: new THREE.Vector3(vT * (0.15 + Math.random() * 0.35), 4 + Math.random() * 7, (Math.random() - 0.5) * 12),
      r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      w: new THREE.Vector3(Math.random() * 10, Math.random() * 10, Math.random() * 10),
      rest: false,
    });
  }
  goldMesh.count = GOLD_N;
  const hit = new THREE.Vector3(tx + (head ? 3.5 : 3.8), 1.4, tz + side * 0.8);
  burst(hit, 0xffc46b, 40, { speed: 16, size: 0.22, life: 0.8, gravity: -20 });
  burst(hit, 0xff5a1a, 26, { speed: 9, size: 0.7, life: 0.9, gravity: 2, up: 0.6 });
  burst(hit, 0xffd24a, 16, { speed: 12, size: 0.28, life: 1.4, gravity: -18 });
  // остальные машины тормозят перед местом аварии
  for (const q of vehs) {
    if (q.knocked || !q.v) continue;
    const v = q.v;
    const x = vehX(v, tau), s = vehV(v, tau);
    const dist = (tx - x) * Math.sign(s);
    if (dist > 0 && dist < 220 && Math.abs(vehZ(v, tau) - tz) < 9) {
      const stop = Math.max(2, dist - 16 - Math.random() * 10);
      v.brake = { t0: tau, dec: Math.min(16, Math.max(3, (s * s) / (2 * stop))) };
    }
  }
  crashInfo = { t: 0, x: tx, z: tz, side, policeOn: false, banner: false };
  pushHistory(round.crashMult, false);
  renderUI();
}

function addDebris(obj, o) {
  debris.push({ obj, vel: o.vel, ang: o.ang, rest: false, restH: o.restH, ground: o.ground, isTruck: o.isTruck, detached: o.detached, bounces: 0 });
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
    const floor = d.ground ? d.restH(o.rotation.x) : d.restH(o.rotation.x);
    if (o.position.y < floor) {
      o.position.y = floor;
      if (Math.abs(d.vel.y) > 2.5) {
        d.vel.y = -d.vel.y * 0.32;
        d.vel.x *= 0.72; d.vel.z *= 0.72;
        d.ang.multiplyScalar(0.62);
        d.bounces++;
        if (d.isTruck) { shake = Math.max(shake, 0.6); sfx.thud(); burst(o.position.clone().setY(0.3), 0x6a5a48, 14, { speed: 6, size: 0.9, life: 1.2, gravity: 1, up: 0.5 }); }
      } else {
        d.vel.y = 0;
        d.vel.x *= 1 - Math.min(1, dt * 2.5); d.vel.z *= 1 - Math.min(1, dt * 2.5);
        d.ang.multiplyScalar(1 - Math.min(1, dt * 3));
        // уложить на ближайшую устойчивую грань
        const snap = (a) => Math.round(a / (Math.PI / 2)) * (Math.PI / 2);
        o.rotation.x += (snap(o.rotation.x) - o.rotation.x) * Math.min(1, dt * 4);
        o.rotation.z += (snap(o.rotation.z) - o.rotation.z) * Math.min(1, dt * 4);
        if (d.vel.lengthSq() < 0.05 && d.ang.lengthSq() < 0.05) d.rest = true;
      }
    }
  }
  // слитки
  if (goldBars.length) {
    for (let i = 0; i < goldBars.length; i++) {
      const g = goldBars[i];
      if (!g.rest) {
        g.v.y -= 22 * dt;
        g.p.addScaledVector(g.v, dt);
        g.r.x += g.w.x * dt; g.r.y += g.w.y * dt; g.r.z += g.w.z * dt;
        if (g.p.y < 0.09) {
          g.p.y = 0.09;
          if (Math.abs(g.v.y) > 2) { g.v.y *= -0.35; g.v.x *= 0.6; g.v.z *= 0.6; g.w.multiplyScalar(0.5); }
          else { g.v.set(0, 0, 0); g.r.x = 0; g.r.z = 0; g.rest = true; }
        }
      }
      _q.setFromEuler(g.r);
      _m4.compose(g.p, _q, _s.set(1, 1, 1));
      goldMesh.setMatrixAt(i, _m4);
    }
    goldMesh.instanceMatrix.needsUpdate = true;
  }
}

// ---------------- Трафик ----------------
function updateVehicles(dt, camX) {
  const tPos = truckPivot.position;
  for (const q of vehs) {
    const v = q.v;
    if (q.knocked) continue;
    if (v.ghost != null && tau >= v.ghost) { if (q.mesh) { releaseCar(q.mesh); q.mesh = null; } continue; }
    const x = vehX(v, tau);
    const inView = x > camX - 160 && x < camX + 380;
    if (!inView) { if (q.mesh) { releaseCar(q.mesh); q.mesh = null; } continue; }
    if (!q.mesh) q.mesh = takeCar(v.type, q.color);
    const z = vehZ(v, tau);
    const dz = (vehZ(v, tau + 0.05) - z) / 0.05;
    const sp = vehV(v, tau);
    q.mesh.position.set(x, 0, z);
    q.mesh.rotation.y = (v.speed < 0 ? Math.PI : 0) + Math.atan2(-dz, Math.max(4, Math.abs(sp))) * Math.sign(v.speed);
    // сбитая при побеге машина
    if (v.knock && tau >= v.knock.tau && state === 'escape') {
      q.knocked = true;
      const vt = escape ? escapeAt(escape, tau).v : 20;
      addDebris(q.mesh, { vel: new THREE.Vector3(sp * 0.4 + vt * 0.45, 3.5, v.knock.side * 9), ang: new THREE.Vector3(v.knock.side * 2.5, (Math.random() - 0.5) * 5, 0), restH: () => 0, ground: true });
      sfx.scrape();
      shake = Math.max(shake, 0.7);
      burst(new THREE.Vector3((x + tPos.x) / 2 + 2, 1.2, (z + tPos.z) / 2), 0xffc46b, 30, { speed: 12, size: 0.2, life: 0.7, gravity: -18 });
      continue;
    }
    // промах: сигнал и свист
    if (!q.passed && (state === 'chase' || state === 'intro' || state === 'escape')) {
      const rel = x - tPos.x;
      if (Math.abs(z - tPos.z) < 5.5 && rel < (TRUCK.len + VEHICLES[v.type].len) / 2 && rel > -12) {
        q.passed = true;
        if (Math.abs(z - tPos.z) < 3.9) {
          sfx.horn(v.speed < 0);
          shake = Math.max(shake, v.speed < 0 ? 0.35 : 0.2);
        } else sfx.whoosh();
      }
    }
  }
}

// ---------------- Простой трафик в режиме ожидания ----------------
let idleCars = [];
let idleClock = 0;
function clearIdleTraffic() { idleCars.forEach((c) => releaseCar(c.mesh)); idleCars = []; }
function updateIdleTraffic(dt) {
  idleClock += dt;
  const cx = truckX(-INTRO);
  for (const k of Object.keys(LANES)) {
    const L = LANES[k];
    const inLane = idleCars.filter((c) => c.lane === k);
    const spawnX = L.speed > 0 ? cx - 240 : cx + 300;
    const last = inLane.reduce((m, c) => Math.min(m, Math.abs(c.x - spawnX)), Infinity);
    if (last > 30 + Math.random() * 400 && Math.random() < dt * 0.6) {
      const types = ['sedan', 'sedan', 'suv', 'pickup', 'van', 'semi'];
      const type = types[Math.floor(Math.random() * types.length)];
      const mesh = takeCar(type, CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)]);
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

// ---------------- Вертолёт ----------------
const heliState = { pos: new THREE.Vector3(-200, 50, 40), look: new THREE.Vector3(), t: 0, sweep: 0 };
function updateHeli(dt, t) {
  const tp = truckPivot.position;
  const target = new THREE.Vector3();
  let aim = tp.clone();
  if (state === 'idle') {
    target.set(tp.x - 160, 60, 60);
  } else if (state === 'intro' || state === 'chase') {
    target.set(tp.x - 20 + Math.sin(t * 0.4) * 4, 18 + Math.sin(t * 0.7) * 1.5, tp.z + 9 + Math.sin(t * 0.3) * 4);
  } else if (state === 'escape' || (state === 'result' && escape)) {
    // вертолёт теряет грузовик: проходит над амбаром и шарит прожектором по дороге
    const g = escape.geom;
    const over = doorsClosed ? 1 : 0;
    heliState.sweep += dt;
    target.set(g.D.x - 8 + over * 30, 22, g.D.z * 0.6 + Math.sin(heliState.sweep * 0.8) * 8);
    if (doorsClosed) aim = new THREE.Vector3(g.D.x + 25 + Math.sin(heliState.sweep * 1.3) * 18, 0, Math.cos(heliState.sweep * 0.9) * 10);
  } else if (crashInfo) {
    target.set(crashInfo.x - 6 + Math.sin(t * 0.5) * 3, 15, crashInfo.z + 7);
  }
  const k = state === 'intro' ? 1.2 : 1.8;
  heliState.pos.lerp(target, 1 - Math.exp(-dt * k));
  const vel = _v.copy(target).sub(heli.root.position);
  heli.root.position.copy(heliState.pos);
  const yaw = Math.atan2(-(aim.z - heliState.pos.z), aim.x - heliState.pos.x);
  heli.root.rotation.y += ((yaw - heli.root.rotation.y + Math.PI * 3) % (Math.PI * 2) - Math.PI) * Math.min(1, dt * 2);
  heli.root.rotation.z = -Math.min(0.25, vel.length() * 0.01);
  heli.rotor.rotation.y += dt * 28;
  heli.tailRotor.rotation.z += dt * 40;
  const blink = Math.floor(t * 6) % 2;
  heli.red.emissiveIntensity = state === 'idle' ? 0 : blink ? 8 : 0;
  heli.blue.emissiveIntensity = state === 'idle' ? 0 : blink ? 0 : 8;
  // луч прожектора
  heli.lamp.getWorldPosition(_v);
  const on = state !== 'idle';
  beam.visible = on;
  spot.visible = on;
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
const camState = { mode: 'idle', pos: new THREE.Vector3(), look: new THREE.Vector3(), snap: true, orbit: 0, cine: null };
function updateCamera(dt, t) {
  const tp = truckPivot.position;
  const portrait = camera.aspect < 0.9;
  let pos = new THREE.Vector3(), look = new THREE.Vector3();
  let fov = portrait ? 74 : 58;
  if (state === 'idle' || state === 'starting') {
    camState.orbit += dt * 0.12;
    const a = camState.orbit;
    pos.set(tp.x + Math.cos(a) * 15, 4 + Math.sin(a * 0.7), tp.z + Math.sin(a) * 15);
    look.set(tp.x, 1.8, tp.z);
  } else if (state === 'intro' || state === 'chase' || (state === 'escape' && !camState.cine)) {
    const v = Math.max(0, truckV(Math.min(tau, 60)));
    const back = portrait ? 17 : 13.5;
    pos.set(tp.x - back, portrait ? 6.8 : 5.4, tp.z * 0.55 + 1.2);
    look.set(tp.x + 18, 1.6, tp.z * 0.75);
    fov += Math.min(10, v * 0.22);
    if (state === 'escape') {
      // перед поворотом в амбар — кинокамера у ворот
      const p = escapeAt(escape, tau);
      if (p.s > 0 && escape.geom) {
        const g = escape.geom;
        const distToMouth = Math.hypot(g.M.x - p.x, g.M.z - p.z);
        if (distToMouth < 34) {
          const n = { x: -g.u.z, z: g.u.x };
          const sideSign = Math.sign(g.D.z);
          const far = portrait ? 1.5 : 1;
          camState.cine = {
            pos: new THREE.Vector3(g.M.x + 24 * far - g.u.x * 4 + n.x * 6 * sideSign, 4.2 * far, g.M.z * 0.2 - sideSign * 6 * far),
            look: new THREE.Vector3((g.D.x + g.M.x) / 2, 2, (g.D.z + g.M.z) / 2),
          };
        }
      }
    }
  } else if (state === 'escape' || (state === 'result' && camState.cine)) {
    pos.copy(camState.cine.pos);
    // следим за грузовиком, пока он не скрылся в амбаре
    look.copy(camState.cine.look).lerp(tp, doorsClosed ? 0.15 : 0.5);
    if (doorsClosed) { look.y += 4; pos.y += 0.5 * Math.min(1, resultTimerElapsed()); }
  } else if (crashInfo) {
    camState.orbit += dt * 0.25;
    const a = camState.orbit;
    const r = 17;
    pos.set(crashInfo.x + Math.cos(a) * r, 5.5, crashInfo.z + Math.sin(a) * r);
    look.set(tp.x, 1.2, tp.z);
  } else {
    pos.copy(camState.pos); look.copy(camState.look);
  }
  if (camState.snap) { camState.pos.copy(pos); camState.look.copy(look); camState.snap = false; }
  const k = state === 'crash' ? 2.2 : camState.cine ? 2.5 : 6;
  camState.pos.lerp(pos, 1 - Math.exp(-dt * k));
  camState.look.lerp(look, 1 - Math.exp(-dt * k * 1.3));
  camera.position.copy(camState.pos);
  if (shake > 0) {
    camera.position.x += (Math.random() - 0.5) * shake * 0.5;
    camera.position.y += (Math.random() - 0.5) * shake * 0.5;
    shake = Math.max(0, shake - dt * 2.2);
  }
  camera.lookAt(camState.look);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
}
let resultStart = 0;
const resultTimerElapsed = () => (performance.now() - resultStart) / 1000;

// ---------------- Мини-карта ----------------
const mctx = ui.map.getContext('2d');
function drawMinimap(t) {
  const W = ui.map.width, H = ui.map.height;
  const cx = W / 2, cy = H * 0.62;
  const sc = 1.15; // пикселей на метр
  const tp = truckPivot.position;
  mctx.clearRect(0, 0, W, H);
  mctx.save();
  mctx.beginPath(); mctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); mctx.clip();
  mctx.fillStyle = '#2f4a2a'; mctx.fillRect(0, 0, W, H);
  // каналы
  mctx.fillStyle = '#2b6273';
  for (const s of [1, -1]) mctx.fillRect(cx + s * 58 * sc - 11 * sc, 0, 22 * sc, H);
  // дорога: вверх — вперёд по ходу
  const toX = (z) => cx + z * sc;
  const toY = (x) => cy - (x - tp.x) * sc;
  mctx.fillStyle = '#9da1a8';
  mctx.fillRect(toX(-ROAD_EDGE), 0, ROAD_EDGE * 2 * sc, H);
  mctx.fillStyle = '#f4c21b'; mctx.fillRect(toX(0) - 0.5, 0, 1, H);
  if (round && state !== 'idle' && state !== 'starting') {
    for (const b of round.barns) {
      const y = toY(b.x);
      if (y < -20 || y > H + 20) continue;
      const g = barnGeometry(b);
      const chosen = escape && escape.barn === b;
      mctx.strokeStyle = '#b08a5a'; mctx.lineWidth = 2;
      mctx.beginPath(); mctx.moveTo(toX(g.M.z), toY(g.M.x)); mctx.lineTo(toX(g.D.z), toY(g.D.x)); mctx.stroke();
      mctx.fillStyle = chosen ? '#7dff8a' : '#ffcf4a';
      mctx.fillRect(toX(g.D.z) - 5, toY(g.D.x) - 5, 10, 10);
    }
    for (const q of vehs) {
      if (!q.mesh) continue;
      const p = q.mesh.position;
      mctx.fillStyle = q.v.speed < 0 ? '#ff8fb0' : '#ffffff';
      mctx.fillRect(toX(p.z) - 2, toY(p.x) - 3, 4, 6);
    }
  }
  // вертолёт
  const hp = heli.root.position;
  if (state !== 'idle') {
    mctx.fillStyle = Math.floor(t * 4) % 2 ? '#ff3b4d' : '#3b7bff';
    mctx.beginPath(); mctx.arc(toX(hp.z), toY(hp.x), 5, 0, Math.PI * 2); mctx.fill();
  }
  // грузовик — стрелка
  mctx.translate(toX(tp.z), toY(tp.x));
  mctx.rotate(-truckPivot.rotation.y * (state === 'crash' ? 0 : 1));
  mctx.fillStyle = '#ffc93b'; mctx.strokeStyle = '#000'; mctx.lineWidth = 1.5;
  mctx.beginPath(); mctx.moveTo(0, -8); mctx.lineTo(6, 6); mctx.lineTo(0, 3); mctx.lineTo(-6, 6); mctx.closePath(); mctx.fill(); mctx.stroke();
  mctx.restore();
  mctx.strokeStyle = '#0008'; mctx.lineWidth = 4;
  mctx.beginPath(); mctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); mctx.stroke();
}

// ---------------- Поза грузовика ----------------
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

// ================= Цикл =================
const clock = new THREE.Clock();
let elapsed = 0;
function parkedPose() { poseTruck(truckX(-INTRO), DEPOT_Z, 0, 0, 0.016); }
parkedPose();

function frame() {
  requestAnimationFrame(frame);
  const rawDt = Math.min(0.05, clock.getDelta()) * TS;
  if (slowmo > 0) { slowmo -= rawDt; timeScale = slowmo > 0.4 ? 0.22 : 0.22 + (0.4 - slowmo) / 0.4 * 0.78; } else timeScale = 1;
  const dt = rawDt * timeScale;
  elapsed += rawDt;

  if (state === 'idle' || state === 'starting') {
    updateIdleTraffic(dt);
  }
  if (state === 'intro' || state === 'chase') {
    tau += dt;
    const z = truckZ(round.segs, tau), z2 = truckZ(round.segs, tau + 0.02);
    const v = truckV(tau);
    poseTruck(truckX(tau), z, Math.atan2(-(z2 - z) / 0.02, Math.max(2, v)), v, dt);
    if (state === 'intro' && tau >= 0) {
      state = 'chase';
      ui.phase.textContent = 'ОТОРВИСЬ ОТ ВЕРТОЛЁТА';
      renderUI();
      setTimeout(() => { if (ui.phase.textContent === 'ОТОРВИСЬ ОТ ВЕРТОЛЁТА') ui.phase.className = ''; }, 1800);
    }
    if (tau >= 0) {
      const m = multAt(tau);
      setMult(Math.min(m, round.crashMult));
      setStars(stars(m));
      if (m >= PHASE2_MULT && !ui.phase.dataset.p2) {
        ui.phase.dataset.p2 = '1';
        ui.phase.textContent = 'ПО ВСТРЕЧКЕ!';
        ui.phase.className = 'show bad';
        setTimeout(() => { if (ui.phase.textContent === 'ПО ВСТРЕЧКЕ!') ui.phase.className = ''; }, 1600);
      }
    }
    if (tau >= round.tc) startCrash();
    else if (state === 'chase') {
      const auto = AUTOS[store.autoIdx];
      if (auto && multAt(tau) >= auto) cashout(true);
      else if (!round.willCrash && tau >= round.tMax) { lockedMult = MAX_MULT; cashout(true); }
    }
  } else if (state === 'escape' || (state === 'result' && escape)) {
    tau += dt;
    const p = escapeAt(escape, tau);
    poseTruck(p.x, p.z, p.yaw, p.v, dt);
    const last = escape.samples[escape.samples.length - 1];
    const b = barnObjs.get(escape.barn);
    if (state === 'escape' && tau >= last.tau + 0.15 && !doorsClosed) {
      doorsClosed = true;
      b.openTarget = 0;
      resultStart = performance.now();
      setTimeout(() => sfx.thud(), 450);
      setTimeout(() => { if (state === 'escape') finishWin(); }, 700);
    }
  } else if (state === 'result') {
    ui.goMain.textContent = 'ЕЩЁ РЕЙС';
    ui.goSub.textContent = `ставка ${money(bet())}`;
    ui.go.disabled = store.balance < bet();
  } else if (state === 'crash') {
    tau += dt;
    crashInfo.t += dt;
    if (crashInfo.t > 0.6 && Math.random() < dt * 30) {
      const tp = truckPivot.position;
      burst(new THREE.Vector3(tp.x + (Math.random() - 0.5) * 3, tp.y + 0.5, tp.z + (Math.random() - 0.5) * 2), Math.random() < 0.5 ? 0xff7a1a : 0xffc23a, 2, { speed: 2, size: 0.7, life: 0.7, gravity: 4, up: 1 });
      burst(new THREE.Vector3(tp.x, tp.y + 1.5, tp.z), 0x2a2228, 1, { speed: 2, size: 1.4, life: 2.4, gravity: 2.5, up: 1, grow: 1.5 });
    }
    if (!crashInfo.policeOn && crashInfo.t > 0.9) {
      crashInfo.policeOn = true;
      police.forEach((p, i) => {
        p.root.visible = true;
        p.x = crashInfo.x - 140 - i * 30;
        p.stop = crashInfo.x - 13 - i * 7;
        p.z = (i ? -1 : 1) * 9.6;
        p.root.position.set(p.x, 0, p.z);
        p.root.rotation.y = 0;
      });
    }
    if (crashInfo.policeOn) {
      police.forEach((p, i) => {
        const d = p.stop - p.x;
        p.x += Math.min(d, Math.max(0, Math.sqrt(Math.max(0, d) * 2 * 14)) * dt);
        p.root.position.x = p.x;
        if (d < 1) p.root.rotation.y += ((i ? 0.5 : -0.5) - p.root.rotation.y) * Math.min(1, dt * 2);
        const blink = Math.floor(elapsed * 7 + i) % 2;
        p.red.emissiveIntensity = blink ? 8 : 0.3;
        p.blue.emissiveIntensity = blink ? 0.3 : 8;
      });
    }
    if (!crashInfo.banner && crashInfo.t > 1.4) {
      crashInfo.banner = true;
      state = 'result';
      canvas.classList.add('busted');
      sfx.lose();
      showBanner('ВЗЯЛИ', `авария на x${round.crashMult.toFixed(2)} · ставка ${money(roundBet)} потеряна`, 'lose');
      resultTimer = 5;
      renderUI();
    }
  }
  if (state === 'result') {
    resultTimer -= rawDt;
    if (resultTimer <= 0) backToIdle();
  }

  if (round && state !== 'idle' && state !== 'starting') updateVehicles(dt, camState.pos.x);
  updateDebris(dt);
  // ворота амбаров
  for (const [, b] of barnObjs) {
    b.open += (b.openTarget - b.open) * Math.min(1, dt * (b.openTarget > b.open ? 3 : 6));
    b.doors.forEach((d) => (d.rotation.y = -b.open * 1.7 * d.userData.side));
  }
  // амбары появляются, когда входят в зону видимости
  if (round && state !== 'idle' && state !== 'starting') {
    const cx = camState.pos.x;
    for (const bb of round.barns) if (bb.x > cx - 120 && bb.x < cx + 420 && !barnObjs.has(bb)) ensureBarn(bb);
  }
  updateHeli(dt, elapsed);
  updateCamera(rawDt, elapsed);
  updateParticles(dt);
  world.update(camState.pos.x, camera);

  // звук
  if (sfx.loops) {
    const v = state === 'intro' || state === 'chase' ? truckV(tau) : state === 'escape' ? escapeAt(escape, tau).v : 0;
    const heliVol = state === 'idle' ? 0 : state === 'result' ? 0.3 : 1 / (1 + heli.root.position.distanceTo(camera.position) / 40);
    sfx.setLoops(v, heliVol, state === 'idle' ? 0 : state === 'result' ? 0.3 : 1);
  }
  drawMinimap(elapsed);
  if (composer) composer.render(); else renderer.render(scene, camera);
}

function backToIdle(restart = false) {
  ui.fade.classList.add('on');
  setTimeout(() => {
    hideBanner();
    clearRound();
    round = null;
    state = 'idle';
    tau = -INTRO;
    ui.multBox.classList.remove('locked', 'crashed', 'hot');
    ui.mult.textContent = 'x1.00';
    ui.payout.textContent = money(bet());
    $('pot-label').textContent = 'в амбаре:';
    delete ui.phase.dataset.p2;
    ui.phase.className = '';
    camState.cine = null;
    camState.snap = true;
    parkedPose();
    setStars(0);
    starLevel = 0;
    heliState.pos.set(truckX(-INTRO) - 160, 60, 60);
    world.setBlocked((x, z) => x > -110 && x < -10 && z > 8 && z < 40);
    again = false;
    renderUI();
    if (restart && store.balance >= bet()) startRound();
    else ui.fade.classList.remove('on');
  }, 260);
}

world.setBlocked((x, z) => x > -110 && x < -10 && z > 8 && z < 40);
ui.payout.textContent = money(bet());
renderUI();
frame();

// отладка
window.__gr = { setAuto(i) { store.autoIdx = i; renderUI(); }, get state() { return state; }, get tau() { return tau; }, get round() { return round; }, start: startRound, cashout, renderer, scene, camera };
