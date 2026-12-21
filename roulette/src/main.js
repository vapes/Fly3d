import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BETS, CHIPS, WHEEL, LOWER, colorOf, spinRound, settle, rtp, randomSeed, STRAIGHT_MULT, TRAPDOORS } from './game.js';
import { planSpin, SPIN, PW, SW } from './spin.js';
import { createWheel, createLowerWheel, createStand, createBall, createRoom, MAT, DIM, surfaceY, polar } from './models.js';
import { Sfx } from './audio.js';
import { mergeStatic } from './merge.js';

// ================= Качество графики =================
const QS = new URLSearchParams(location.search);
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const LOW = QS.get('quality') ? QS.get('quality') === 'low' : IS_MOBILE;
const LOD = LOW ? 'low' : 'high';
const TS = Number(QS.get('ts')) || 1;
const FORCED_SEED = QS.get('seed');
const FORCE_DROP = QS.has('drop');     // отладка: шарик всегда проваливается

// ================= Рендер и сцена =================
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x120806);
scene.fog = new THREE.Fog(0x120806, 40, 90);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
pmrem.dispose();

scene.add(new THREE.HemisphereLight(0xfff0dd, 0x2a1008, 0.45));
const lamp = new THREE.DirectionalLight(0xffe6c2, 2.4);
lamp.position.set(3, 18, 6);
lamp.castShadow = true;
lamp.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(lamp.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 8, far: 30 });
lamp.shadow.bias = -0.0004;
lamp.shadow.normalBias = 0.02;
scene.add(lamp);
const rim = new THREE.DirectionalLight(0xff9a5a, 0.6);
rim.position.set(-8, 5, -10);
scene.add(rim);
// свет «подвала» — между колёсами
const under = new THREE.PointLight(0xff5a3a, 18, 12, 1.6);
under.position.set(0, DIM.y0 - 1.0, 0);
scene.add(under);
const underFill = new THREE.PointLight(0xffc070, 6, 10, 1.6);
underFill.position.set(0, 1.4, 4.5);
scene.add(underFill);

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);

scene.add(createRoom({ lod: LOD }));
{ const st = createStand({ lod: LOD }); mergeStatic(st); scene.add(st); }
const wheel = createWheel({ lod: LOD });
scene.add(wheel.group);
const lower = createLowerWheel({ lod: LOD });
scene.add(lower.group);
// неподвижные детали склеиваются по материалам — меньше отрисовок (люки остаются отдельными)
mergeStatic(wheel.rotor, new Set(wheel.doors));
mergeStatic(wheel.stator);
mergeStatic(lower.rotor);
const ball = createBall({ lod: LOD });
scene.add(ball);

let rotorA = 0, lowerA = 0;
// где лежит шарик между запусками
let rest = { on: 'main', rel: WHEEL.indexOf(0) * PW, r: DIM.pocketR, y: DIM.y0 + DIM.pocketY };

// ================= Частицы =================
function particleSystem(geo, mat, max) {
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  const white = new THREE.Color(1, 1, 1);
  for (let i = 0; i < max; i++) mesh.setColorAt(i, white);
  mesh.count = 0;
  scene.add(mesh);
  const list = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3();
  return {
    burst(pos, { color = 0xffffff, count = 10, speed = 4, size = 1, life = 1, gravity = -12, floor = 0.03 } = {}) {
      const c = new THREE.Color(color);
      for (let i = 0; i < count; i++) {
        if (list.length >= max) list.shift();
        const v = new THREE.Vector3(Math.random() - 0.5, 0.6 + Math.random(), Math.random() - 0.5).normalize().multiplyScalar(speed * (0.5 + Math.random()));
        list.push({ p: pos.clone(), v, life: life * (0.7 + Math.random() * 0.6), max: life, gravity, floor, color: c, size: size * (0.6 + Math.random() * 0.8), spin: (Math.random() - 0.5) * 14, rot: Math.random() * 6 });
      }
    },
    update(dt) {
      let n = 0;
      for (const p of list) {
        p.life -= dt;
        if (p.life <= 0) continue;
        p.v.y += p.gravity * dt;
        p.p.addScaledVector(p.v, dt);
        if (p.p.y < p.floor) { p.p.y = p.floor; p.v.y *= -0.3; p.v.x *= 0.6; p.v.z *= 0.6; }
        p.rot += p.spin * dt;
        const k = Math.min(1, (p.life / p.max) * 2);
        q.setFromEuler(e.set(p.rot, p.rot * 0.6, p.rot * 0.3));
        m4.compose(p.p, q, s.setScalar(p.size * k));
        mesh.setMatrixAt(n, m4);
        mesh.setColorAt(n, p.color);
        list[n++] = p;
      }
      list.length = n;
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}
const sparks = particleSystem(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), LOW ? 200 : 500);
const coins = particleSystem(new THREE.CylinderGeometry(0.16, 0.16, 0.04, LOW ? 10 : 16), MAT.gold, LOW ? 120 : 260);

// ================= Состояние и интерфейс =================
const sfx = new Sfx();
const $ = (id) => document.getElementById(id);
const fmt = (v) => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const CHIP_COLORS = { 1: ['#e8e8e8', '#222'], 5: ['#d9342b', '#fff'], 10: ['#2b6fd9', '#fff'], 50: ['#1f9e5a', '#fff'], 100: ['#1a1a1a', '#ffd27a'] };

const store = JSON.parse(localStorage.getItem('roulette3d.v1') || '{}');
store.balance ??= 1000;
store.chip = CHIPS.includes(store.chip) ? store.chip : 5;
store.lastBets ??= {};
store.history ??= [];
const save = () => localStorage.setItem('roulette3d.v1', JSON.stringify(store));

let bets = {};
let undoStack = [];
let state = 'betting'; // betting | spinning | result
const stakeSum = (b = bets) => Math.round(Object.values(b).reduce((s, v) => s + v, 0) * 100) / 100;

// ---- поле ставок: сетка 14×5 как на европейском столе
const cells = {};
const board = $('board');
function makeCell(key, html, cls, col, row) {
  const b = document.createElement('button');
  b.className = 'cell ' + cls;
  b.innerHTML = html + '<span class="stake"></span>';
  b.style.gridColumn = col; b.style.gridRow = row;
  b.onclick = () => placeChip(key);
  board.appendChild(b);
  cells[key] = b;
}
makeCell('n0', '<b>0</b>', 'num green', '1', '1 / span 3');
for (let n = 1; n <= 36; n++) makeCell('n' + n, `<b>${n}</b><em></em>`, 'num ' + colorOf(n), String(Math.ceil(n / 3) + 1), String(3 - ((n - 1) % 3)));
['c3', 'c2', 'c1'].forEach((k, i) => makeCell(k, '<b>2:1</b><i>x3</i>', 'out', '14', String(i + 1)));
['d1', 'd2', 'd3'].forEach((k, i) => makeCell(k, `<b>${BETS[k].label}</b><i>x3</i>`, 'out', `${2 + i * 4} / span 4`, '4'));
[['low', '1–18'], ['even', 'ЧЁТ'], ['red', '<span class="dia red"></span>'], ['black', '<span class="dia black"></span>'], ['odd', 'НЕЧЁТ'], ['high', '19–36']]
  .forEach(([k, l], i) => makeCell(k, `<b>${l}</b><i>x2</i>`, 'out', `${2 + i * 2} / span 2`, '5'));

const chipBtns = CHIPS.map((c) => {
  const b = document.createElement('button');
  b.className = 'chip';
  b.textContent = c;
  const [bg, fg] = CHIP_COLORS[c];
  b.style.background = bg; b.style.color = fg;
  b.onclick = () => { store.chip = c; save(); sfx.click(); updateUI(); };
  $('chips').appendChild(b);
  return { b, c };
});

let round = null, plan = null, spinT = 0, roundBets = null, roundStake = 0, evIdx = 0, lastFret = null;
let trapGlow = 0;            // 0..1 — подсветка люков

function clearTraps() {
  for (const c of Object.values(cells)) { c.classList.remove('trap', 'win', 'hit'); const em = c.querySelector('em'); if (em) em.textContent = ''; }
  for (const d of wheel.doors) { d.userData.mat.emissive.setRGB(0, 0, 0); d.userData.trap = false; }
  $('traps').classList.remove('show');
}

function enterBetting() {
  if (state !== 'result') return;
  state = 'betting';
  clearTraps();
  $('result').classList.remove('show');
  trapGlow = 0;
  camMode = 'base';
}

function placeChip(key) {
  sfx.ensure();
  if (state === 'spinning') return;
  enterBetting();
  if (stakeSum() + store.chip > store.balance + 1e-9) { flash('Недостаточно средств'); return; }
  bets[key] = Math.round(((bets[key] || 0) + store.chip) * 100) / 100;
  undoStack.push([key, store.chip]);
  sfx.chip();
  updateUI();
}

$('undo').onclick = () => {
  enterBetting();
  const last = undoStack.pop(); if (!last) return;
  const [k, a] = last;
  bets[k] = Math.round((bets[k] - a) * 100) / 100;
  if (bets[k] <= 0) delete bets[k];
  sfx.click(); updateUI();
};
$('clear').onclick = () => { enterBetting(); bets = {}; undoStack = []; sfx.click(); updateUI(); };
$('double').onclick = () => {
  enterBetting();
  if (stakeSum() * 2 > store.balance + 1e-9) { flash('Недостаточно средств'); return; }
  for (const k of Object.keys(bets)) { undoStack.push([k, bets[k]]); bets[k] *= 2; }
  sfx.chip(); updateUI();
};
$('repeat').onclick = () => {
  enterBetting();
  if (stakeSum(store.lastBets) > store.balance + 1e-9) { flash('Недостаточно средств'); return; }
  bets = { ...store.lastBets };
  undoStack = Object.entries(bets);
  sfx.chip(); updateUI();
};
$('spin').onclick = () => spin();
window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat) { e.preventDefault(); spin(); } });
$('reset').onclick = () => { store.balance = 1000; save(); updateUI(); };
$('sound').onclick = () => { sfx.setMuted(!sfx.muted); $('sound').textContent = sfx.muted ? '🔇' : '🔊'; };
$('sound').textContent = sfx.muted ? '🔇' : '🔊';
$('rules').onclick = () => ($('rules-modal').hidden = false);
$('rules-close').onclick = () => ($('rules-modal').hidden = true);
{
  const counts = {};
  for (const v of LOWER) counts[v] = (counts[v] || 0) + 1;
  $('pay-table').innerHTML = '<table><tr><th>Ставка</th><th>Множитель</th><th>RTP</th></tr>' + [
    ['Число (прямая)', `x${STRAIGHT_MULT}, на люке — x${Math.min(...LOWER)}…x${Math.max(...LOWER)}`, 'n7'],
    ['Красное / Чёрное, Чёт / Нечёт, 1–18 / 19–36', 'x2', 'red'],
    ['Дюжина, колонка 2:1', 'x3', 'd1'],
  ].map(([l, m, k]) => `<tr><td>${l}</td><td>${m}</td><td>${(rtp(k) * 100).toFixed(1)}%</td></tr>`).join('') + '</table>' +
    '<p class="lower-list">Нижнее колесо: ' + Object.keys(counts).map(Number).sort((a, b) => a - b).map((v) => `<b>x${v}</b>${counts[v] > 1 ? ` — ${counts[v]} сектора` : ''}`).join(', ') + '.</p>';
  $('trap-count').textContent = TRAPDOORS;
}

let flashTimer = 0;
function flash(text) {
  $('result-num').textContent = '';
  $('result-num').className = 'num';
  $('result-sub').textContent = text;
  $('result-win').textContent = '';
  $('result').classList.add('show');
  flashTimer = 1.4;
}

function updateUI() {
  $('balance').textContent = fmt(store.balance);
  $('stake').textContent = fmt(stakeSum());
  const spinning = state === 'spinning';
  for (const [k, el] of Object.entries(cells)) {
    el.classList.toggle('has', !!bets[k]);
    el.querySelector('.stake').textContent = bets[k] ? (bets[k] >= 1000 ? Math.round(bets[k] / 100) / 10 + 'k' : String(Math.round(bets[k] * 100) / 100)) : '';
    el.disabled = spinning;
  }
  for (const { b, c } of chipBtns) b.classList.toggle('sel', c === store.chip);
  $('spin').disabled = spinning || stakeSum() <= 0 || stakeSum() > store.balance + 1e-9;
  for (const id of ['undo', 'clear', 'double', 'repeat']) $(id).disabled = spinning;
  $('repeat').disabled = spinning || stakeSum(store.lastBets) <= 0;
  $('reset').hidden = !(store.balance < 1 && !spinning && stakeSum() === 0);
}

function renderHistory() {
  const h = $('history');
  h.innerHTML = '';
  const max = window.innerWidth < 760 ? 5 : 10;
  for (const it of store.history.slice(0, max)) {
    const el = document.createElement('div');
    el.className = 'hchip ' + colorOf(it.n) + (it.m ? ' drop' : '');
    el.innerHTML = `<b>${it.n}</b>${it.m ? `<small>x${it.m}</small>` : ''}`;
    h.appendChild(el);
  }
}

const _v = new THREE.Vector3();
function popup(pos, text, color, cls = '') {
  _v.copy(pos).project(camera);
  const el = document.createElement('div');
  el.className = 'pop ' + cls;
  el.style.left = ((_v.x + 1) / 2) * window.innerWidth + 'px';
  el.style.top = ((1 - _v.y) / 2) * window.innerHeight + 'px';
  if (color) el.style.color = color;
  el.textContent = text;
  $('popups').appendChild(el);
  setTimeout(() => el.remove(), 1700);
}

// ================= Запуск =================
let seedCounter = 0;
const pickFrom = new THREE.Vector3();
function spin() {
  sfx.ensure();
  if (state === 'spinning') return;
  enterBetting();
  const stake = stakeSum();
  if (stake <= 0) { flash('Поставьте фишку на поле'); return; }
  if (stake > store.balance + 1e-9) { flash('Недостаточно средств'); return; }
  store.balance = Math.round((store.balance - stake) * 100) / 100;
  store.lastBets = { ...bets };
  roundBets = { ...bets };
  roundStake = stake;
  save();

  let seed = FORCED_SEED != null ? (Number(FORCED_SEED) + seedCounter++) >>> 0 : randomSeed();
  round = spinRound(seed);
  if (FORCE_DROP) while (!round.dropped) round = spinRound(++seed);
  plan = planSpin(round, { W0: rotorA, L0: lowerA, D: DIM, surfaceY });
  spinT = 0; evIdx = 0; lastFret = null;
  pickFrom.copy(ball.position);
  // люки этого запуска
  for (const n of round.trapdoors) {
    wheel.doors[WHEEL.indexOf(n)].userData.trap = true;
    cells['n' + n].classList.add('trap');
  }
  $('traps-list').innerHTML = [...round.trapdoors].sort((a, b) => a - b).map((n) => `<span class="${colorOf(n)}">${n}</span>`).join('');
  $('traps').classList.add('show');
  sfx.reveal();
  state = 'spinning';
  camMode = 'spin';
  updateUI();
}

const easeIO = (t) => t * t * (3 - 2 * t);
function updateSpin(dt) {
  spinT += dt;
  const t = spinT;
  trapGlow = Math.min(1, trapGlow + dt * 2);
  // события таймлайна
  while (evIdx < plan.events.length && plan.events[evIdx].t <= t) onEvent(plan.events[evIdx++].e);
  // люк: открывается, ждёт, закрывается
  if (round.dropped) {
    const door = wheel.doors[WHEEL.indexOf(round.number)].userData;
    const open = t < plan.Td ? 0 : t < plan.Td + 0.22 ? easeIO((t - plan.Td) / 0.22) : t < plan.Tf1 + 0.6 ? 1 : Math.max(0, 1 - (t - plan.Tf1 - 0.6) / 0.4);
    door.door.rotation.z = open * 1.35;
  }
  const p = plan.at(t);
  polar(p.r, p.a, p.y, ball.position);
  if (t < 0.35) ball.position.lerpVectors(pickFrom, _v.copy(ball.position), easeIO(t / 0.35)).y += Math.sin((t / 0.35) * Math.PI) * 0.8;
  // звук: гул по дорожке и щелчки по перегородкам
  if (p.where === 'track') { const u = t / plan.TA; sfx.roll(0.9 - u * 0.4, 1 - u * 0.6); }
  else sfx.roll(0, 0.3);
  if (p.rel != null) {
    const step = p.where === 'lower' ? SW : PW;
    const f = Math.floor(p.rel / step + 0.5);
    if (lastFret != null && f !== lastFret && p.where === lastWhere) sfx.tick(p.where === 'lower' ? 0.8 : 0.6);
    lastFret = f;
  }
  lastWhere = p.where;
  if ((p.where === 'fall' || (p.where === 'lower' && t < plan.Tf1 + 1.2)) && Math.random() < 0.7)
    sparks.burst(ball.position, { color: 0xffc35a, count: 1, speed: 0.6, size: 0.7, life: 0.5, gravity: -2, floor: DIM.lowerY });
  if (t >= plan.end) finishSpin();
}
let lastWhere = '';

function onEvent(e) {
  const num = round.number;
  if (e === 'deflect') sfx.clack();
  else if (e === 'settle') {
    sfx.thud();
    popup(_v.copy(ball.position).setY(ball.position.y + 0.6), String(num), { red: '#ff7a6a', black: '#fff6dc', green: '#7dffb0' }[colorOf(num)]);
    if (round.dropped) { sfx.drumroll(0.9); showBanner('ДВОЙНОЕ ДНО!', 'drop'); }
  } else if (e === 'door') { sfx.door(); camMode = 'drop'; }
  else if (e === 'drop') sfx.whoosh();
  else if (e === 'lowerLand') { sfx.thud(); sparks.burst(ball.position.clone(), { color: 0xff7a4a, count: 20, speed: 3, life: 0.6, gravity: -6, floor: DIM.lowerY }); }
  else if (e === 'lowerSettle') {
    const m = round.lowerMult;
    popup(_v.copy(ball.position).setY(ball.position.y + 0.7), 'x' + m, '#ffd27a', 'big');
    sparks.burst(ball.position.clone().setY(DIM.lowerY + 0.4), { color: 0xffd27a, count: m >= 100 ? 70 : 35, speed: 5, life: 1, gravity: -5, floor: DIM.lowerY });
  }
}

let bannerTimer = 0;
function showBanner(text, cls) {
  const b = $('banner');
  b.textContent = text; b.className = 'show ' + cls;
  bannerTimer = 1.6;
}

function finishSpin() {
  state = 'result';
  sfx.roll(0, 0.3);
  const num = round.number;
  // где остался шарик
  const p = plan.at(plan.end);
  rest = round.dropped
    ? { on: 'lower', rel: round.sector * SW, r: p.r, y: DIM.lowerY + DIM.ball }
    : { on: 'main', rel: plan.phiT, r: DIM.pocketR, y: DIM.y0 + DIM.pocketY };
  const res = settle(roundBets, round);
  store.balance = Math.round((store.balance + res.total) * 100) / 100;
  store.history.unshift({ n: num, m: round.dropped ? round.lowerMult : 0 });
  store.history.length = Math.min(store.history.length, 20);
  save();
  for (const k of Object.keys(BETS)) if (BETS[k].win(num)) cells[k].classList.add(res.wins[k] ? 'win' : 'hit');
  if (round.dropped) cells['n' + num].querySelector('em').textContent = 'x' + round.lowerMult;
  const rn = $('result-num');
  rn.textContent = String(num);
  rn.className = 'num ' + colorOf(num);
  const c = colorOf(num);
  $('result-sub').textContent = num === 0 ? 'зеро' : `${c === 'red' ? 'красное' : 'чёрное'} · ${num % 2 ? 'нечёт' : 'чёт'} · ${num <= 18 ? '1–18' : '19–36'}` + (round.dropped ? ` · дно x${round.lowerMult}` : '');
  const w = $('result-win');
  if (res.total > 0) { w.className = 'win'; w.textContent = '+' + fmt(res.total); }
  else { w.className = 'win lose'; w.textContent = 'ставка не сыграла'; }
  $('result').classList.add('show');
  flashTimer = 0;
  renderHistory();
  if (res.total > 0) {
    const big = res.total >= roundStake * 10;
    sfx.win(big);
    const at = ball.position.clone().setY(ball.position.y + 0.5);
    coins.burst(at, { count: big ? 50 : 16, speed: big ? 7 : 5, life: 1.6, gravity: -14, floor: round.dropped ? DIM.lowerY : DIM.y0 });
    sparks.burst(at, { color: 0xffd27a, count: big ? 60 : 24, speed: 6, size: 1.2, life: 1, gravity: -4 });
  }
  camMode = round.dropped ? 'drop' : 'result';
  updateUI();
}

// ================= Камера =================
let camMode = 'base', camAz = 0;
const TAU = Math.PI * 2;
const camTarget = new THREE.Vector3(), camPos = new THREE.Vector3(0, 14, 14);
const DIRS = {
  base: new THREE.Vector3(0, 1.05, 1).normalize(),
  spin: new THREE.Vector3(0, 1.5, 1).normalize(),
  result: new THREE.Vector3(0, 2.6, 1).normalize(),
  drop: new THREE.Vector3(0, 0.42, 1).normalize(),
};
const ui = { top: $('top'), panel: $('panel') };
let viewTop = 0, viewBot = 0;
const views = {};

const _fitCam = new THREE.PerspectiveCamera(), _up = new THREE.Vector3();
function fitView(points, center, dir, extraTop = 0, fill = 0.94) {
  const h = window.innerHeight;
  const yMax = 1 - (2 * (viewTop + extraTop)) / h, yMin = -1 + (2 * viewBot) / h;
  const look = center.clone();
  _fitCam.copy(camera);
  const measure = (d) => {
    _fitCam.position.copy(look).addScaledVector(dir, d);
    _fitCam.lookAt(look);
    _fitCam.updateMatrixWorld();
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const p of points) {
      const q = _v.copy(p).project(_fitCam);
      if (q.z >= 1) return null;
      x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y);
    }
    return { x0, x1, y0, y1 };
  };
  let dist = 60;
  for (let pass = 0; pass < 3; pass++) {
    let lo = 2, hi = 150;
    for (let it = 0; it < 30; it++) {
      const d = (lo + hi) / 2, m = measure(d);
      if (m && m.x1 - m.x0 <= 2 * fill && m.y1 - m.y0 <= (yMax - yMin) * fill) hi = d; else lo = d;
    }
    dist = hi;
    const m = measure(dist);
    if (!m) break;
    const V = 2 * dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    _up.setFromMatrixColumn(_fitCam.matrixWorld, 1);
    const right = new THREE.Vector3().setFromMatrixColumn(_fitCam.matrixWorld, 0);
    look.addScaledVector(_up, (((m.y0 + m.y1) / 2 - (yMax + yMin) / 2) / 2) * V);
    look.addScaledVector(right, (((m.x0 + m.x1) / 2) / 2) * V * camera.aspect);
  }
  return { look, dist };
}

const ring = (r, ys, n = 16) => { const a = []; for (let i = 0; i < n; i++) for (const y of ys) a.push(polar(r, (i / n) * Math.PI * 2, y)); return a; };
const PTS = {
  base: [...ring(5.5, [DIM.y0 + 0.7, DIM.y0 + 2.0 * 0]), ...ring(5.5, [DIM.y0 - 0.4]), ...ring(6.0, [0.1])],
  spin: [...ring(5.45, [DIM.y0 + 0.65]), ...ring(1, [DIM.y0 + 1.9], 4)],
  result: ring(4.3, [DIM.y0 + 0.2]),
  drop: [...ring(4.95, [DIM.lowerY - 0.1, DIM.lowerY + 0.4]), ...ring(4.6, [DIM.y0 - 0.45])],
};
function fitCamera() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  viewTop = ui.top.offsetHeight + (w < 760 ? 30 : 0);
  viewBot = ui.panel.offsetHeight;
  camera.setViewOffset(w, h, 0, (viewBot - viewTop) / 2, w, h);
  camera.updateProjectionMatrix();
  const banner = w < 760 ? 90 : 120;   // место под табличку результата
  views.base = fitView(PTS.base, new THREE.Vector3(0, DIM.y0 * 0.5, 0), DIRS.base);
  views.spin = fitView(PTS.spin, new THREE.Vector3(0, DIM.y0, 0), DIRS.spin, w < 760 ? 30 : 0);
  views.result = fitView(PTS.result, new THREE.Vector3(0, DIM.y0, 0), DIRS.result, banner);
  views.drop = fitView(PTS.drop, new THREE.Vector3(0, 1.6, 0), DIRS.drop, w < 760 ? 60 : 40, 0.97);
  renderHistory();
}
window.addEventListener('resize', fitCamera);

const _t = new THREE.Vector3(), _p = new THREE.Vector3();
function updateCamera(dt, time) {
  let mode = camMode;
  // во время запуска: общий план, пока шарик на борту, затем ближе к лункам
  if (state === 'spinning' && mode === 'spin' && spinT < plan.TA - 1.2) mode = 'base';
  const v = views[mode] || views.base;
  // при провале камера обходит колесо, чтобы шарик был на ближней к зрителю стороне
  let az = 0;
  if (mode === 'drop' && round?.dropped) {
    az = plan.lowerEndA + Math.PI / 2;   // сразу туда, где шарик остановится внизу
    if (state === 'result') az = (rest.on === 'lower' ? lowerA + rest.rel : 0) + Math.PI / 2;
    // не смотреть сквозь золотую стойку (они стоят через 90°, начиная с 45°)
    const rel = (((az - Math.PI / 2 - Math.PI / 4) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2), gap = 0.3;
    if (rel < gap) az += gap - rel; else if (rel > Math.PI / 2 - gap) az -= rel - (Math.PI / 2 - gap);
  }
  let d = (((az - camAz) % TAU) + TAU) % TAU; if (d > Math.PI) d -= TAU;
  camAz += d * Math.min(1, dt * (state === 'result' ? 2.5 : 1.6));
  _t.copy(v.look).applyAxisAngle(_up.set(0, 1, 0), camAz);
  _p.copy(DIRS[mode] || DIRS.base).applyAxisAngle(_up, camAz).multiplyScalar(v.dist).add(_t);
  const orbit = mode === 'drop' ? 0.25 : 0.12;
  _p.sub(_t).applyAxisAngle(_up.set(0, 1, 0), Math.sin(time * 0.15) * orbit).add(_t);
  const k = Math.min(1, dt * (mode === 'drop' ? 2.2 : 1.6));
  camPos.lerp(_p, k);
  camTarget.lerp(_t, k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
}

// ================= Главный цикл =================
const clock = new THREE.Clock();
let time = 0;
const debug = { cam: null };
function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05) * TS;
  time += dt;
  rotorA += SPIN.wW * dt;
  lowerA += SPIN.wL * dt;
  wheel.rotor.rotation.y = rotorA;
  lower.rotor.rotation.y = lowerA;
  if (state === 'spinning') updateSpin(dt);
  else polar(rest.r, (rest.on === 'main' ? rotorA : lowerA) + rest.rel, rest.y, ball.position);
  // люки светятся золотом
  const pulse = 0.55 + 0.45 * Math.sin(time * 6);
  for (const d of wheel.doors) if (d.userData.trap) d.userData.mat.emissive.setRGB(1.0, 0.62, 0.1).multiplyScalar(trapGlow * (0.5 + pulse * 0.7));
  if (flashTimer > 0) { flashTimer -= dt / TS; if (flashTimer <= 0) $('result').classList.remove('show'); }
  if (bannerTimer > 0) { bannerTimer -= dt / TS; if (bannerTimer <= 0) $('banner').className = ''; }
  sparks.update(dt);
  coins.update(dt);
  if (debug.cam) { camera.position.set(...debug.cam.pos); camera.lookAt(...debug.cam.look); }
  else updateCamera(dt, time);
  renderer.render(scene, camera);
}

fitCamera();
camTarget.copy(views.base.look);
camPos.copy(camTarget).addScaledVector(DIRS.base, views.base.dist);
updateUI();
renderHistory();
requestAnimationFrame(tick);
setTimeout(fitCamera, 300);

window.__roulette = {
  spin, placeChip,
  get state() { return state; },
  get balance() { return store.balance; },
  get round() { return round; },
  get spinT() { return spinT; },
  get plan() { return plan; },
  // номер лунки под шариком по текущим углам сцены (проверка, что анимация пришла куда нужно)
  get ballPocket() {
    const a = Math.atan2(-ball.position.z, ball.position.x) - rotorA;
    return WHEEL[((Math.round(a / PW) % 37) + 37) % 37];
  },
  get ballSector() {
    const a = Math.atan2(-ball.position.z, ball.position.x) - lowerA;
    return ((Math.round(a / SW) % LOWER.length) + LOWER.length) % LOWER.length;
  },
  get drawCalls() { return renderer.info.render.calls; },
  get triangles() { return renderer.info.render.triangles; },
  set debugCam(v) { debug.cam = v; },
  set camMode(v) { camMode = v; },
};
