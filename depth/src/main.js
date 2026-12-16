import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  crashPoint, multAt, multRaw, tauAt, depthAt, zoneAt, randomSeed,
  INTRO, MAX_MULT, BETS, AUTOS, ZONES,
} from './game.js';
import { createSub, prepareCrush, crushSub, uncrushSub, createBeamCone } from './models.js';
import { createWorld, S } from './world.js';
import { Sfx } from './audio.js';

// ================= Качество =================
const QS = new URLSearchParams(location.search);
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const LOW = QS.get('quality') ? QS.get('quality') === 'low' : IS_MOBILE;
const TS = Number(QS.get('ts') ?? 1) || 1;
const OFFSET = 25; // подлодка в ожидании стоит на 25 м, чтобы камера была под водой

// ================= Рендер =================
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW || window.devicePixelRatio < 2, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.2, 400);
const world = createWorld(scene, { low: LOW });

let composer = null;
if (!LOW) {
  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.7, 0.5, 0.82));
  composer.addPass(new OutputPass());
}
let portrait = false;
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  if (composer) composer.setSize(w, h);
  camera.aspect = w / h;
  portrait = w / h < 0.9;
  camera.fov = portrait ? 68 : 55;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

// ================= Частицы (пузыри, осколки стекла) =================
const MAX_P = LOW ? 500 : 1100;
const pMesh = new THREE.InstancedMesh(
  new THREE.IcosahedronGeometry(0.5, 1),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }),
  MAX_P,
);
pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pMesh.frustumCulled = false;
for (let i = 0; i < MAX_P; i++) pMesh.setColorAt(i, new THREE.Color(1, 1, 1));
pMesh.count = 0;
scene.add(pMesh);
const particles = [];
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
const BUBBLE = 0x9fe6ff;
function burst(pos, color, count, { speed = 3, size = 0.15, life = 1.6, buoy = 6, spread = 0.6, vel = null } = {}) {
  const c = new THREE.Color(color);
  for (let i = 0; i < count; i++) {
    if (particles.length >= MAX_P) particles.shift();
    const v = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.3, Math.random() - 0.5).normalize().multiplyScalar(speed * (0.3 + Math.random()));
    if (vel) v.add(vel);
    const p = pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread, (Math.random() - 0.5) * spread));
    particles.push({ p, v, life: life * (0.6 + Math.random() * 0.6), max: life, buoy, color: c, size: size * (0.4 + Math.random()), ph: Math.random() * 6 });
  }
}
function updateParticles(dt, t) {
  let n = 0;
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i];
    p.life -= dt;
    if (p.life <= 0) continue;
    p.v.y += p.buoy * dt;
    p.v.multiplyScalar(1 - Math.min(0.9, dt * 1.6));
    p.p.addScaledVector(p.v, dt);
    p.p.x += Math.sin(t * 9 + p.ph) * dt * 0.4;
    const k = Math.min(1, (p.life / p.max) * 3);
    _m4.compose(p.p, _q.identity(), _s.setScalar(p.size * k));
    pMesh.setMatrixAt(n, _m4);
    pMesh.setColorAt(n, p.color);
    particles[n++] = p;
  }
  particles.length = n;
  pMesh.count = n;
  pMesh.instanceMatrix.needsUpdate = true;
  if (pMesh.instanceColor) pMesh.instanceColor.needsUpdate = true;
}

// ================= Подлодка =================
const sub = createSub();
const pivot = new THREE.Group();
pivot.add(sub.root);
scene.add(pivot);
const beams = sub.lamps.map((l) => {
  const b = createBeamCone(42, 9);
  b.position.copy(l.position);
  b.rotation.z = -0.38;
  b.userData.noCrush = true;
  sub.body.add(b);
  return b;
});
const spot = new THREE.SpotLight(0xfff1d6, 0, 95, 0.55, 0.5, 1.0);
spot.position.set(2.0, -0.6, 0);
spot.target.position.set(14, -6, 0);
sub.body.add(spot, spot.target);
const fill = new THREE.PointLight(0xffe2b0, 0, 26, 1.3);   // подсветка корпуса со стороны камеры
scene.add(fill);
const ballastHome = sub.ballast.map((b) => ({ pos: b.position.clone(), parent: b.parent }));
let dropped = [];

// ================= Интерфейс =================
const $ = (id) => document.getElementById(id);
const ui = {
  balance: $('balance'), bet: $('bet'), betMinus: $('bet-minus'), betPlus: $('bet-plus'), auto: $('auto'),
  go: $('go'), goMain: $('go-main'), goSub: $('go-sub'), seed: $('seed'), reset: $('reset'),
  mult: $('mult'), multBox: $('mult-box'), payout: $('payout'), depth: $('depth'), press: $('press'),
  history: $('history'), phase: $('phase'), zone: $('zone'), banner: $('banner'), bannerTitle: $('banner-title'), bannerSub: $('banner-sub'),
  flash: $('flash'), fade: $('fade'), gaugeScale: $('gauge-scale'), gaugeMark: $('gauge-mark'), gaugeVal: $('gauge-val'),
  sonar: $('sonar'), rules: $('rules'), rulesModal: $('rules-modal'), rulesClose: $('rules-close'), sound: $('sound'),
};
const sfx = new Sfx();
const store = {
  balance: Number(localStorage.getItem('depth.balance') ?? 1000),
  betIdx: Number(localStorage.getItem('depth.betIdx') ?? 3),
  autoIdx: Number(localStorage.getItem('depth.autoIdx') ?? 0),
};
if (!Number.isFinite(store.balance)) store.balance = 1000;
if (!(store.betIdx >= 0 && store.betIdx < BETS.length)) store.betIdx = 3;
if (!(store.autoIdx >= 0 && store.autoIdx < AUTOS.length)) store.autoIdx = 0;
const save = () => {
  localStorage.setItem('depth.balance', String(store.balance));
  localStorage.setItem('depth.betIdx', String(store.betIdx));
  localStorage.setItem('depth.autoIdx', String(store.autoIdx));
};
const bet = () => BETS[store.betIdx];
const money = (v) => '$' + v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const payout = (m) => Math.floor(roundBet * m * 100 + 1e-6) / 100;
const meters = (d) => `${Math.round(d).toLocaleString('ru-RU')} м`;

// шкала глубины: корень, чтобы мелководье не сжималось в точку
const GAUGE_MAX = 3000;
const gpos = (d) => Math.sqrt(Math.min(GAUGE_MAX, Math.max(0, d)) / GAUGE_MAX);
ui.gaugeScale.innerHTML = [0, 100, 500, 1500, 3000].map((d) => `<div class="tick" data-p="${gpos(d)}" style="top:${gpos(d) * 100}%">${meters(d)}</div>`).join('')
  + ZONES.slice(1).map((z) => `<div class="tick zone" data-p="${gpos(z.from)}" style="top:${gpos(z.from) * 100}%">${z.name}</div>`).join('');
const gaugeTicks = [...ui.gaugeScale.children];

let state = 'idle'; // idle | run | rise | crush | result
let s = 0, depthM = 0, C = 1, tcS = 0, seed = 0, roundBet = 0, cashMult = 0, won = false;
let rise = null, crush = null, zoneName = '', nextPing = 0, nextCreak = 0, firstSeed = QS.get('seed') ? Number(QS.get('seed')) : null;

function renderUI() {
  ui.balance.textContent = money(store.balance);
  ui.bet.textContent = money(bet());
  ui.auto.textContent = AUTOS[store.autoIdx] ? `x${AUTOS[store.autoIdx]}` : 'выкл';
  const idle = state === 'idle' || state === 'result';
  ui.betMinus.disabled = !idle || store.betIdx === 0;
  ui.betPlus.disabled = !idle || store.betIdx === BETS.length - 1;
  ui.auto.disabled = !idle;
  ui.reset.hidden = !(idle && store.balance < BETS[0]);
  ui.go.className = '';
  if (idle) {
    ui.go.disabled = store.balance < bet();
    ui.goMain.textContent = state === 'idle' ? 'ПОГРУЖЕНИЕ' : 'ЕЩЁ РАЗ';
    ui.goSub.textContent = `ставка ${money(bet())}`;
  } else if (state === 'run' && s >= INTRO) {
    ui.go.disabled = false;
    ui.go.className = 'cash';
    ui.goMain.textContent = 'ВСПЛЫТЬ';
  } else {
    ui.go.disabled = true;
    ui.go.className = 'busy';
    ui.goMain.textContent = state === 'rise' ? 'ВСПЛЫВАЕМ' : state === 'crush' ? 'КОРПУС!' : 'ПОГРУЖАЕМСЯ';
    ui.goSub.textContent = '';
  }
}
function setMult(m) {
  ui.mult.textContent = `x${m.toFixed(2)}`;
  ui.payout.textContent = money(payout(m));
  ui.multBox.classList.toggle('hot', m >= 2 && state === 'run');
  if (state === 'run' && s >= INTRO) ui.goSub.textContent = money(payout(m));
}
function setDepth(d) {
  ui.depth.textContent = meters(d);
  ui.press.textContent = `${Math.round(1 + d / 10)} атм`;
  ui.gaugeMark.style.top = `${gpos(d) * 100}%`;
  ui.gaugeVal.textContent = meters(d);
  // подписи шкалы под отметкой глубины прячем, чтобы не налезали
  const g = gpos(d);
  for (const el of gaugeTicks) el.style.opacity = Math.abs(el.dataset.p - g) < 0.035 ? 0 : '';
}
function pushHistory(c, w) {
  const el = document.createElement('span');
  el.className = 'hchip ' + (c >= 10 ? 'big' : c >= 2 ? 'mid' : 'low') + (w ? ' won' : '');
  el.textContent = `x${c.toFixed(2)}`;
  ui.history.prepend(el);
  while (ui.history.children.length > 14) ui.history.lastChild.remove();
}
function showBanner(title, sub, cls) {
  ui.bannerTitle.textContent = title;
  ui.bannerSub.innerHTML = sub;
  ui.banner.className = 'show ' + cls;
}
function flashPhase(text, cls = '', ms = 1500) {
  ui.phase.textContent = text;
  ui.phase.className = 'show ' + cls;
  clearTimeout(flashPhase.t);
  flashPhase.t = setTimeout(() => (ui.phase.className = ''), ms);
}
function showZone(z) {
  ui.zone.innerHTML = `${z.name}<small>${meters(z.from)}</small>`;
  ui.zone.className = 'show';
  clearTimeout(showZone.t);
  showZone.t = setTimeout(() => (ui.zone.className = ''), 2600);
}

ui.betMinus.onclick = () => { sfx.click(); if (store.betIdx > 0) store.betIdx--; save(); renderUI(); };
ui.betPlus.onclick = () => { sfx.click(); if (store.betIdx < BETS.length - 1) store.betIdx++; save(); renderUI(); };
ui.auto.onclick = () => { sfx.click(); store.autoIdx = (store.autoIdx + 1) % AUTOS.length; save(); renderUI(); };
ui.reset.onclick = () => { store.balance = 1000; save(); renderUI(); };
ui.sound.onclick = () => { sfx.setMuted(!sfx.muted); ui.sound.textContent = sfx.muted ? '🔇' : '🔊'; };
ui.sound.textContent = sfx.muted ? '🔇' : '🔊';
ui.rules.onclick = () => { ui.rulesModal.hidden = false; };
ui.rulesClose.onclick = () => { ui.rulesModal.hidden = true; };
ui.rulesModal.onclick = (e) => { if (e.target === ui.rulesModal) ui.rulesModal.hidden = true; };
ui.go.onclick = () => onGo();
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat || !ui.rulesModal.hidden) return;
  e.preventDefault();
  if (!ui.go.disabled) onGo();
});
function onGo() {
  sfx.ensure();
  sfx.startLoops();
  if (state === 'idle') startRound();
  else if (state === 'result') again();
  else if (state === 'run') cashout(false);
}

// ================= Раунд =================
function resetSub() {
  uncrushSub(sub);
  for (const b of beams) b.visible = true;
  sub.root.rotation.set(0, 0, 0);
  for (let i = 0; i < sub.ballast.length; i++) {
    const b = sub.ballast[i];
    ballastHome[i].parent.add(b);
    b.position.copy(ballastHome[i].pos);
    b.rotation.set(0, 0, 0);
  }
  dropped = [];
  setLights(1);
  sub.dome.visible = true;
}
function setLights(k) {
  for (const l of sub.lamps) l.material.color.setScalar(k);
  for (const p of sub.portholes) p.material.emissiveIntensity = 3.6 * k;
  sub.consoleM.color.setRGB(0.27 * k, k, 0.82 * k);
  lightK = k;
}
let lightK = 1;

function startRound() {
  if (store.balance < bet()) return;
  roundBet = bet();
  store.balance = Math.round((store.balance - roundBet) * 100) / 100;
  save();
  seed = firstSeed ?? randomSeed();
  firstSeed = null;
  C = crashPoint(seed);
  tcS = INTRO + (C <= 1 ? 0 : tauAt(C));
  ui.seed.textContent = `погружение #${seed.toString(16).padStart(8, '0')}`;
  s = 0; won = false; cashMult = 0; rise = null; crush = null;
  zoneName = ZONES[0].name; nextPing = 0.8; nextCreak = 3 + Math.random() * 3;
  state = 'run';
  ui.banner.className = '';
  ui.multBox.className = '';
  canvas.classList.remove('crushed');
  setMult(1);
  flashPhase('ПОГРУЖЕНИЕ!', '', 1100);
  sfx.blow();
  burst(pivot.position.clone().add(new THREE.Vector3(0, 1.4, 0)), BUBBLE, 60, { speed: 4, size: 0.22, spread: 2.5 });
  renderUI();
}
function again() {
  ui.fade.classList.add('on');
  ui.banner.className = '';
  setTimeout(() => {
    resetSub();
    state = 'idle';
    depthM = 0;
    world.reseed(randomSeed());
    snapCamera = true;
    ui.multBox.className = '';
    canvas.classList.remove('crushed');
    setMult(1);
    setDepth(0);
    startRound();
    ui.fade.classList.remove('on');
  }, 380);
}

function cashout(auto, at = null) {
  if (state !== 'run' || s < INTRO) return;
  const tau = s - INTRO;
  if (s >= tcS && at === null) return; // уже поздно — корпус лопнул в этом же кадре
  cashMult = at ?? Math.min(multAt(tau), C);
  const win = payout(cashMult);
  store.balance = Math.round((store.balance + win) * 100) / 100;
  won = true;
  save();
  state = 'rise';
  rise = { t: 0, d0: depthM, T: Math.min(4.2, 2 + depthM / 900) };
  setMult(cashMult);
  ui.multBox.className = 'won';
  flashPhase(auto ? 'АВТО-ВСПЛЫТИЕ!' : 'ПРОДУВКА БАЛЛАСТА!', 'good', 1400);
  sfx.blow();
  // балласт падает в бездну
  for (const b of sub.ballast) {
    scene.attach(b);
    dropped.push({ obj: b, v: new THREE.Vector3((Math.random() - 0.5) * 1.5, -2, (Math.random() - 0.5) * 1.5), w: new THREE.Vector3(Math.random() * 2, Math.random() * 2, Math.random() * 2) });
  }
  burst(pivot.position.clone().add(new THREE.Vector3(0, -0.6, 0)), BUBBLE, 90, { speed: 6, size: 0.25, spread: 2.5 });
  renderUI();
}
function finishRise() {
  state = 'result';
  const win = payout(cashMult);
  const big = cashMult >= 10;
  sfx.splash();
  sfx.win(big);
  showBanner(big ? 'ГЛУБОКИЙ УЛОВ!' : 'ВСПЛЫЛИ!', `<b>+${money(win)}</b> · x${cashMult.toFixed(2)}<small>корпус лопнул бы на x${C.toFixed(2)}</small>`, 'win');
  pushHistory(C, true);
  burst(pivot.position.clone().add(new THREE.Vector3(0, 2, 0)), 0xffffff, 80, { speed: 7, size: 0.3, spread: 4, buoy: 3 });
  renderUI();
}

// пузыри вырываются из швов по всей длине корпуса, а не облаком из центра
function leak(n) {
  const q = sub.root.getWorldQuaternion(new THREE.Quaternion());
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const local = new THREE.Vector3(-2.8 + Math.random() * 5, Math.cos(a) * 0.9, Math.sin(a) * 0.9);
    const w = local.applyQuaternion(q).add(pivot.position);
    const out = new THREE.Vector3(0, Math.cos(a), Math.sin(a)).applyQuaternion(q).multiplyScalar(2 + Math.random() * 3);
    burst(w, BUBBLE, 1, { speed: 0.5, size: 0.12 + Math.random() * 0.12, life: 1.8, spread: 0.1, buoy: 7, vel: out });
  }
}
function crunch(n) {
  const p = pivot.position;
  sfx.crumple(n);
  ui.flash.classList.remove('on'); void ui.flash.offsetWidth; ui.flash.classList.add('on');
  if (n === 1) {
    shake = 1.0;
    sub.dome.visible = false;
    for (const b of beams) b.visible = false;
    burst(p.clone().add(new THREE.Vector3(2.3, -0.2, 0)), 0xffffff, 30, { speed: 7, size: 0.09, life: 1, buoy: -3, spread: 0.8 });
    leak(40);
  } else {
    sfx.implode();
    shake = 1.5;
    leak(60);
    burst(p.clone(), 0xffd36a, 24, { speed: 6, size: 0.08, life: 0.7, buoy: -4, spread: 2 });
  }
}
function startCrush() {
  state = 'crush';
  crush = { t: 0, banner: false, d0: depthM, stage: 0 };
  prepareCrush(sub);
  setMult(C);
  ui.multBox.className = 'crushed';
  flashPhase('КОРПУС НЕ ДЕРЖИТ!', 'bad', 1000);
  sfx.creak(1);
  sfx.creak(1);
  shake = 0.5;
  pushHistory(C, false);
  renderUI();
}

// ================= Камера =================
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
let snapCamera = true, shake = 0;
let orbitA = -0.41;
function updateCamera(dt, t) {
  const p = pivot.position;
  const lost = state === 'crush' || (state === 'result' && !won);
  // во время погружения камера облетает подлодку по кругу
  const spin = state === 'run' ? 0.17 : state === 'rise' ? 0.09 : lost ? 0.05 : 0.04;
  orbitA += dt * spin;
  if (lost) {
    // при смятии камера уходит в боковой ракурс, чтобы было видно, как мнётся корпус
    const target = -0.35 + Math.round((orbitA + 0.35) / (Math.PI * 2)) * Math.PI * 2;
    orbitA += (target - orbitA) * Math.min(1, dt * 3);
  }
  let R = portrait ? 18 : 12.5;
  if (lost) R *= 0.75;
  let h = lost ? 1.6 : 2.4 + 2.2 * Math.sin(orbitA * 0.8 + 1);
  if (state === 'rise') h -= 2.8;
  const want = new THREE.Vector3(p.x + Math.sin(orbitA) * R, p.y + h, p.z + Math.cos(orbitA) * R);
  want.z = Math.max(want.z, world.wallZ(want.x, want.y) + 4); // не залезать в скалу
  const wantLook = p.clone().add(new THREE.Vector3(-0.2, state === 'rise' ? 0.6 : -0.7, 0));
  if (snapCamera) { camPos.copy(want); camLook.copy(wantLook); snapCamera = false; }
  const k = Math.min(1, dt * 3);
  camPos.x += (want.x - camPos.x) * k;
  camPos.z += (want.z - camPos.z) * k;
  camPos.y += (want.y - camPos.y) * Math.min(1, dt * 6);
  camLook.lerp(wantLook, Math.min(1, dt * 6));
  camera.position.copy(camPos);
  if (shake > 0) {
    camera.position.add(new THREE.Vector3((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake * 0.5));
    shake = Math.max(0, shake - dt * 1.4);
  }
  camera.lookAt(camLook);
}

// ================= Сонар =================
const sctx = ui.sonar.getContext('2d');
let sweep = 0;
const blipGlow = new Map();
function drawSonar(dt) {
  const W = ui.sonar.width, R = W / 2;
  sctx.clearRect(0, 0, W, W);
  sctx.save();
  sctx.beginPath(); sctx.arc(R, R, R - 1, 0, Math.PI * 2); sctx.clip();
  sctx.fillStyle = '#021d1e'; sctx.fillRect(0, 0, W, W);
  sctx.strokeStyle = '#1f6b5e'; sctx.lineWidth = 1;
  for (const r of [0.33, 0.66, 0.97]) { sctx.beginPath(); sctx.arc(R, R, R * r, 0, Math.PI * 2); sctx.stroke(); }
  sctx.beginPath(); sctx.moveTo(0, R); sctx.lineTo(W, R); sctx.moveTo(R, 0); sctx.lineTo(R, W); sctx.stroke();
  sweep = (sweep + dt * 2.2) % (Math.PI * 2);
  const g = sctx.createConicGradient ? sctx.createConicGradient(sweep - 0.9, R, R) : null;
  if (g) {
    g.addColorStop(0, 'rgba(70,255,190,0)'); g.addColorStop(0.14, 'rgba(70,255,190,0.35)'); g.addColorStop(0.145, 'rgba(70,255,190,0)');
    sctx.fillStyle = g; sctx.fillRect(0, 0, W, W);
  }
  const scale = R / 55;
  const p = pivot.position;
  for (const b of world.blips()) {
    const dx = (b.x - p.x) * scale, dy = (b.y - p.y) * -scale;
    if (dx * dx + dy * dy > R * R) continue;
    const ang = (Math.atan2(dy, dx) + Math.PI * 2) % (Math.PI * 2);
    let d = sweep - ang; if (d < 0) d += Math.PI * 2;
    const glow = Math.max(0, 1 - d / 3);
    sctx.fillStyle = `rgba(120,255,200,${0.15 + glow * 0.85})`;
    sctx.beginPath(); sctx.arc(R + dx, R + dy, 2.5 + glow * 2, 0, Math.PI * 2); sctx.fill();
  }
  // подлодка
  sctx.fillStyle = '#ffc21a';
  sctx.beginPath(); sctx.ellipse(R, R, 7, 3.5, 0, 0, Math.PI * 2); sctx.fill();
  sctx.restore();
  sctx.fillStyle = '#7fffd0'; sctx.font = '600 14px Oswald, sans-serif'; sctx.textAlign = 'center';
  sctx.fillText(meters(depthM), R, W - 22);
}

// ================= Кадр =================
const clock = new THREE.Clock();
let elapsed = 0, lastSpeed = 0;
function frame() {
  const rdt = Math.min(0.05, clock.getDelta());
  const dt = rdt * TS;
  elapsed += dt;
  let speed = 0; // м/с, плюс — вниз
  const prevDepth = depthM;

  if (state === 'run') {
    s += dt;
    const tau = s - INTRO;
    depthM = depthAt(s);
    const auto = AUTOS[store.autoIdx];
    if (s >= INTRO && multRaw(tau) >= MAX_MULT) cashout(true, MAX_MULT);
    else if (s >= INTRO && auto && auto <= C && multRaw(tau) >= auto) cashout(true, auto);
    else if (s >= tcS) startCrush();
    else {
      setMult(multAt(tau));
      if (s >= INTRO && ui.go.className !== 'cash') renderUI();
      const z = zoneAt(depthM);
      if (z.name !== zoneName) { zoneName = z.name; showZone(z); }
      if (s > nextPing) { sfx.ping(); nextPing = s + 2.6; }
      if (s > nextCreak) {
        const k = Math.min(1, depthM / 1500);
        sfx.creak(k);
        shake = Math.max(shake, 0.12 + k * 0.2);
        nextCreak = s + 5 - k * 3 + Math.random() * 3;
      }
      if (Math.random() < dt * 14) burst(pivot.position.clone().add(new THREE.Vector3(-3.4, 0, 0)), BUBBLE, 1, { speed: 1.5, size: 0.12 });
    }
  } else if (state === 'rise') {
    rise.t += dt;
    const k = Math.min(1, rise.t / rise.T);
    const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    depthM = rise.d0 * (1 - e);
    if (Math.random() < dt * 40) burst(pivot.position.clone().add(new THREE.Vector3(-1, -1, 0)), BUBBLE, 2, { speed: 2, size: 0.18, spread: 2 });
    if (k >= 1) finishRise();
  } else if (state === 'crush') {
    crush.t += dt;
    const ct = crush.t;
    // смятие в три такта: стон металла → первый хлопок → банку дожимает
    const eo = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
    const a = 0.06 * eo(ct / 0.45) + 0.5 * eo((ct - 0.45) / 0.12) + 0.44 * eo((ct - 0.9) / 0.28);
    if (a !== crush.a && crush.a !== 1) { crushSub(sub, a); crush.a = a >= 0.999 ? 1 : a; }
    if (ct >= 0.45 && crush.stage === 0) { crush.stage = 1; crunch(1); }
    if (ct >= 0.9 && crush.stage === 1) { crush.stage = 2; crunch(2); }
    depthM += dt * 7 * Math.min(1, Math.max(0, ct - 0.9));
    setLights(ct < 0.45 ? (Math.random() < 0.3 ? 0.4 : 1) : ct < 1.3 ? (Math.random() < 0.5 ? 0.1 : 0.7) * (1 - (ct - 0.45) / 0.85) : 0);
    if (ct > 0.9 && Math.random() < dt * 30) leak(1);
    if (ct > 2.1 && !crush.banner) {
      crush.banner = true;
      canvas.classList.add('crushed');
      sfx.lose();
      showBanner('РАЗДАВИЛО', `корпус не выдержал на <b style="color:#ff8a94">x${C.toFixed(2)}</b> · ${meters(depthM)}<small>ставка ${money(roundBet)} сгорела</small>`, 'lose');
      state = 'result';
      renderUI();
    }
  } else if (state === 'result' && !won) {
    depthM += dt * 3 * Math.max(0, 1 - (depthM - crush.d0) / 60); // обломки медленно уходят вниз
  }
  speed = (depthM - prevDepth) / Math.max(dt, 1e-4);
  lastSpeed += (speed - lastSpeed) * Math.min(1, dt * 4);

  // поза подлодки
  const wd = depthM + OFFSET;
  const bob = Math.sin(elapsed * 0.9) * 0.25;
  pivot.position.set(0, -wd * S + bob, 0);
  let pitch = 0, roll = Math.sin(elapsed * 0.7) * 0.03;
  if (state === 'run') pitch = -0.1 - Math.min(0.08, lastSpeed / 600);
  if (state === 'rise') pitch = 0.32;
  if (state === 'crush' || (state === 'result' && !won)) { pitch = -0.2 - Math.min(0.9, (crush?.t ?? 2) * 0.25); roll = 0.4 * Math.min(1, (crush?.t ?? 2)); }
  sub.root.rotation.z += (pitch - sub.root.rotation.z) * Math.min(1, dt * 2);
  sub.root.rotation.x += (roll - sub.root.rotation.x) * Math.min(1, dt * 2);
  const motor = state === 'run' ? 1 : state === 'rise' ? 1.6 : state === 'idle' || (state === 'result' && won) ? 0.3 : 0;
  sub.prop.rotation.x += dt * motor * 14;
  for (const th of sub.thrusters) th.rotation.x -= dt * motor * 18;
  sub.beacon.material.color.setRGB(Math.floor(elapsed * 1.6) % 2 && lightK > 0.2 ? 1 : 0.08, 0.05, 0.05);
  for (const d of dropped) {
    d.v.y -= dt * 6;
    d.obj.position.addScaledVector(d.v, dt);
    d.obj.rotation.x += d.w.x * dt; d.obj.rotation.y += d.w.y * dt;
  }

  // свет подлодки: в темноте ярче
  const dark = Math.min(1, wd / 350);
  spot.intensity = (40 + 1300 * dark * dark) * lightK; // на мелководье светит солнце, прожектор нужен в темноте
  for (const b of beams) b.material.uniforms.uOpacity.value = (0.14 + 0.36 * dark) * lightK;
  fill.position.copy(pivot.position).lerp(camera.position, 0.55).add(new THREE.Vector3(0, 3, 0)); // подсветка всегда со стороны камеры
  fill.intensity = (4 + 22 * dark) * Math.max(0.15, lightK);

  setDepth(depthM);
  updateCamera(dt, elapsed);
  world.update(dt, wd, camera, { speed: lastSpeed * S, sub: state === 'run' ? pivot.position.y : null });
  updateParticles(dt, elapsed);
  sfx.setLoops(motor, wd);
  if (!IS_MOBILE || !LOW) drawSonar(rdt);

  if (composer) composer.render(); else renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

world.reseed(QS.get('world') ? Number(QS.get('world')) : randomSeed());
setMult(1);
setDepth(0);
renderUI();
requestAnimationFrame(frame);

window.__dp = {
  get state() { return state; }, get s() { return s; }, get crushT() { return crush?.t ?? 0; }, get C() { return C; }, get depth() { return depthM; },
  start: () => onGo(), cashout: () => cashout(false), setAuto(i) { store.autoIdx = i; renderUI(); }, renderer, scene, camera,
};
