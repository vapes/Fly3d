import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BETS, CHIPS, WHEEL, colorOf, spinNumber, settle, rtp, randomSeed, KIND_NAMES } from './game.js';
import { planSpin, SPIN, PW } from './spin.js';
import { createWheel, createTable, createBall, createRoom, createChipMaterials, createDolly, CHIP_R, CHIP_H, CHIP_STYLE, MAT, DIM, surfaceY, polar, TABLE } from './models.js';
import { betXZ, numXZ, LAYOUT } from './dims.js';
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

// ================= Рендер и сцена =================
const canvas = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LOW ? 1.5 : 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x100705);
scene.fog = new THREE.Fog(0x100705, 45, 110);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.6;
pmrem.dispose();

scene.add(new THREE.HemisphereLight(0xfff0dd, 0x2a1008, 0.4));
// две лампы над столом: над колесом (тени от шарика и турели) и над раскладкой
const lamp = new THREE.DirectionalLight(0xffe6c2, 2.2);
lamp.position.set(2, 20, 5);
lamp.castShadow = true;
lamp.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(lamp.shadow.camera, { left: -7, right: 7, top: 7, bottom: -7, near: 8, far: 32 });
lamp.shadow.bias = -0.0004;
lamp.shadow.normalBias = 0.02;
scene.add(lamp);
const lamp2 = new THREE.DirectionalLight(0xffe0b8, 1.3);
lamp2.position.set(15, 20, 5);
lamp2.target.position.set(14, 0, 0);
lamp2.castShadow = !LOW;
lamp2.shadow.mapSize.set(1024, 1024);
Object.assign(lamp2.shadow.camera, { left: -9, right: 9, top: 6, bottom: -6, near: 8, far: 32 });
lamp2.shadow.normalBias = 0.02;
scene.add(lamp2, lamp2.target);
const rim = new THREE.DirectionalLight(0xff9a5a, 0.5);
rim.position.set(-10, 6, -12);
scene.add(rim);

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 250);

scene.add(createRoom({ lod: LOD }));
{ const t = createTable({ lod: LOD }); mergeStatic(t); scene.add(t); }
const wheel = createWheel({ lod: LOD });
mergeStatic(wheel.rotor);
mergeStatic(wheel.stator);
scene.add(wheel.group);
// подсветка выигравшей лунки — вращается вместе с ротором
const glow = new THREE.Mesh(new THREE.RingGeometry(DIM.ringIn + 0.02, DIM.ringOut - 0.04, 6, 1, -PW / 2, PW).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }));
glow.position.y = 0.135;
glow.visible = false;
scene.add(glow);
const ball = createBall({ lod: LOD });
scene.add(ball);
const dolly = createDolly();
dolly.visible = false;
scene.add(dolly);

let rotorA = 0, rotorW = SPIN.idle, wheelT = 0;   // угол и скорость ротора, время с последнего разгона
let rest = { rel: WHEEL.indexOf(0) * PW, r: DIM.pocketR, y: DIM.y0 + DIM.pocketY };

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
    burst(pos, { color = 0xffffff, count = 10, speed = 4, size = 1, life = 1, gravity = -12, floor = DIM.tableY } = {}) {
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
const sparks = particleSystem(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), LOW ? 200 : 400);

// ================= Фишки на сукне =================
// Стопка на каждую ставку; сумма раскладывается на номиналы (крупные снизу).
const chipMats = createChipMaterials(!LOW);
const chipGeo = new THREE.CylinderGeometry(CHIP_R, CHIP_R, CHIP_H, LOW ? 20 : 36);
const chipMesh = {};
for (const v of CHIPS) {
  const im = new THREE.InstancedMesh(chipGeo, chipMats[v], 400);
  im.castShadow = true; im.receiveShadow = true;
  im.count = 0; im.frustumCulled = false;
  scene.add(im);
  chipMesh[v] = im;
}
let stacks = [];   // { key, amount, x, z, born, kind: 'bet' | 'win' | 'lose', t0 }
function chipsOf(amount) {
  const out = [];
  let rem = Math.round(amount * 100) / 100;
  for (const v of [...CHIPS].reverse()) while (rem >= v - 1e-9 && out.length < 14) { out.push(v); rem = Math.round((rem - v) * 100) / 100; }
  return out.length ? out : [1];
}
function syncStacks(animKey) {
  const old = new Map(stacks.filter((s) => s.kind === 'bet').map((s) => [s.key, s]));
  stacks = Object.entries(bets).map(([key, amount]) => {
    const [x, z] = betXZ(key, BETS[key].nums);
    const prev = old.get(key);
    return { key, amount, x, z, kind: 'bet', born: key === animKey || !prev ? time : prev.born, spinA: prev?.spinA ?? Math.random() * 6 };
  });
}
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1), _pp = new THREE.Vector3(), _e = new THREE.Euler();
function updateChips() {
  const n = Object.fromEntries(CHIPS.map((v) => [v, 0]));
  for (const st of stacks) {
    const list = chipsOf(st.amount);
    const age = time - st.born;
    let dx = 0, dz = 0, sc = 1;
    if (st.kind === 'lose') {             // крупье забирает проигравшие фишки к колесу
      const u = Math.min(1, Math.max(0, (time - st.t0) / 0.7));
      dx = (2.5 - st.x) * u * u; dz = (4.5 - st.z) * u * u * 0.3; sc = 1 - u;
      if (u >= 1) continue;
    }
    list.forEach((v, i) => {
      // верхняя фишка падает сверху, когда её только положили
      const drop = i === list.length - 1 ? Math.max(0, 0.5 - age) * 2.4 : 0;
      _pp.set(st.x + dx + Math.sin(i * 2.3 + st.spinA) * 0.015, DIM.tableY + CHIP_H * (i + 0.5) + drop * drop, st.z + dz + Math.cos(i * 1.7 + st.spinA) * 0.015);
      _q.setFromEuler(_e.set(0, st.spinA + i * 0.6, 0));
      _m4.compose(_pp, _q, _s.setScalar(sc));
      if (n[v] < 400) chipMesh[v].setMatrixAt(n[v]++, _m4);
    });
  }
  for (const v of CHIPS) { chipMesh[v].count = n[v]; chipMesh[v].instanceMatrix.needsUpdate = true; }
}

// ================= Состояние и интерфейс =================
const sfx = new Sfx();
const $ = (id) => document.getElementById(id);
const fmt = (v) => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const store = JSON.parse(localStorage.getItem('roulette3d.v2') || '{}');
store.balance ??= 1000;
store.chip = CHIPS.includes(store.chip) ? store.chip : 5;
store.lastBets ??= {};
store.history ??= [];
const save = () => localStorage.setItem('roulette3d.v2', JSON.stringify(store));

let bets = {};
let undoStack = [];
let state = 'betting'; // betting | spinning | result
let time = 0;
const stakeSum = (b = bets) => Math.round(Object.values(b).reduce((s, v) => s + v, 0) * 100) / 100;
const short = (v) => (v >= 1000 ? Math.round(v / 100) / 10 + 'k' : String(Math.round(v * 100) / 100));

// ---- поле ставок: сетка 14×5 как на европейском столе + точки внутренних ставок поверх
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
for (let n = 1; n <= 36; n++) makeCell('n' + n, `<b>${n}</b>`, 'num ' + colorOf(n), String(Math.ceil(n / 3) + 1), String(3 - ((n - 1) % 3)));
['c3', 'c2', 'c1'].forEach((k, i) => makeCell(k, '<b>2:1</b>', 'out', '14', String(i + 1)));
['d1', 'd2', 'd3'].forEach((k, i) => makeCell(k, `<b>${BETS[k].label}</b>`, 'out', `${2 + i * 4} / span 4`, '4'));
[['low', '1–18'], ['even', 'ЧЁТ'], ['red', '<span class="dia red"></span>'], ['black', '<span class="dia black"></span>'], ['odd', 'НЕЧЁТ'], ['high', '19–36']]
  .forEach(([k, l], i) => makeCell(k, `<b>${l}</b>`, 'out', `${2 + i * 2} / span 2`, '5'));
// внутренние ставки: точки на границах и углах чисел
const spotsLayer = document.createElement('div');
spotsLayer.className = 'spots';
board.appendChild(spotsLayer);
for (const [key, b] of Object.entries(BETS)) {
  if (key[0] !== 'i') continue;
  const s = document.createElement('button');
  s.className = 'spot';
  s.title = `${KIND_NAMES[b.kind]} ${b.nums.join('-')} — x${b.mult}`;
  s.innerHTML = '<span class="stake"></span>';
  s.onclick = (e) => { e.stopPropagation(); placeChip(key); };
  const hl = (on) => b.nums.forEach((n) => cells['n' + n].classList.toggle('hl', on));
  s.onpointerenter = () => hl(true);
  s.onpointerleave = () => hl(false);
  spotsLayer.appendChild(s);
  cells[key] = s;
}
// положение точек — по реальным размерам клеток (как на 3D-сукне: см. betXZ)
function layoutSpots() {
  const br = board.getBoundingClientRect();
  const rc = (n) => { const r = cells['n' + n].getBoundingClientRect(); return { x: r.left - br.left + r.width / 2, y: r.top - br.top + r.height / 2, l: r.left - br.left, b: r.bottom - br.top }; };
  const one = rc(1), bottom = one.b + 1.5;
  for (const [key, b] of Object.entries(BETS)) {
    if (key[0] !== 'i') continue;
    const nz = b.nums.filter((n) => n > 0).map(rc);
    const mx = nz.reduce((s, p) => s + p.x, 0) / nz.length, my = nz.reduce((s, p) => s + p.y, 0) / nz.length;
    let x = mx, y = my;
    if (b.nums[0] === 0) { x = one.l - 1.5; if (b.nums.length === 4) y = bottom; }
    else if (b.nums.length === 3 || b.nums.length === 6) y = bottom;
    cells[key].style.left = x + 'px';
    cells[key].style.top = y + 'px';
  }
}

const CHIP_CSS = Object.fromEntries(Object.entries(CHIP_STYLE));
const chipBtns = CHIPS.map((c) => {
  const b = document.createElement('button');
  b.className = 'chip';
  b.textContent = c;
  const [bg, fg] = CHIP_CSS[c];
  b.style.background = bg; b.style.color = fg;
  b.onclick = () => { store.chip = c; save(); sfx.click(); updateUI(); };
  $('chips').appendChild(b);
  return { b, c };
});

let number = null, plan = null, spinT = 0, roundBets = null, roundStake = 0, evIdx = 0, lastFret = null;

function enterBetting() {
  if (state !== 'result') return;
  state = 'betting';
  for (const c of Object.values(cells)) c.classList.remove('win', 'hit');
  $('result').classList.remove('show');
  camMode = 'base';
  if (dolly.visible) dollyT = -time; // убрать маркер
  syncStacks();
}

function placeChip(key) {
  sfx.ensure();
  if (state === 'spinning') return;
  enterBetting();
  if (stakeSum() + store.chip > store.balance + 1e-9) { flash('Недостаточно средств'); return; }
  bets[key] = Math.round(((bets[key] || 0) + store.chip) * 100) / 100;
  undoStack.push([key, store.chip]);
  sfx.chip();
  syncStacks(key);
  updateUI();
}

$('undo').onclick = () => {
  enterBetting();
  const last = undoStack.pop(); if (!last) return;
  const [k, a] = last;
  bets[k] = Math.round((bets[k] - a) * 100) / 100;
  if (bets[k] <= 0) delete bets[k];
  sfx.click(); syncStacks(); updateUI();
};
$('clear').onclick = () => { enterBetting(); bets = {}; undoStack = []; sfx.click(); syncStacks(); updateUI(); };
$('double').onclick = () => {
  enterBetting();
  if (stakeSum() * 2 > store.balance + 1e-9) { flash('Недостаточно средств'); return; }
  for (const k of Object.keys(bets)) { undoStack.push([k, bets[k]]); bets[k] *= 2; }
  sfx.chip(); syncStacks(); updateUI();
};
$('repeat').onclick = () => {
  enterBetting();
  if (stakeSum(store.lastBets) > store.balance + 1e-9) { flash('Недостаточно средств'); return; }
  bets = Object.fromEntries(Object.entries(store.lastBets).filter(([k]) => BETS[k]));
  undoStack = Object.entries(bets);
  sfx.chip(); syncStacks(); updateUI();
};
$('spin').onclick = () => spin();
window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat) { e.preventDefault(); spin(); } });
$('reset').onclick = () => { store.balance = 1000; save(); updateUI(); };
$('sound').onclick = () => { sfx.setMuted(!sfx.muted); $('sound').textContent = sfx.muted ? '🔇' : '🔊'; };
$('sound').textContent = sfx.muted ? '🔇' : '🔊';
$('rules').onclick = () => ($('rules-modal').hidden = false);
$('rules-close').onclick = () => ($('rules-modal').hidden = true);
$('pay-table').innerHTML = '<table><tr><th>Ставка</th><th>Чисел</th><th>Выплата</th><th>Множитель</th></tr>' + [
  ['Число', 1, '35 к 1', 36], ['Сплит — граница двух чисел', 2, '17 к 1', 18], ['Стрит — нижний край столбца, трио с зеро', 3, '11 к 1', 12],
  ['Угол — пересечение четырёх чисел, первые четыре (0–3)', 4, '8 к 1', 9], ['Линия — нижний угол двух столбцов', 6, '5 к 1', 6],
  ['Дюжина, колонка 2:1', 12, '2 к 1', 3], ['Красное/чёрное, чёт/нечёт, 1–18/19–36', 18, '1 к 1', 2],
].map(([l, c, p, m]) => `<tr><td>${l}</td><td>${c}</td><td>${p}</td><td>x${m}</td></tr>`).join('') + '</table>' +
  `<p class="note">RTP каждой ставки — ${(rtp('n0') * 100).toFixed(1)}%.</p>`;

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
    el.querySelector('.stake').textContent = bets[k] ? short(bets[k]) : '';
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
  for (const n of store.history.slice(0, window.innerWidth < 760 ? 8 : 12)) {
    const el = document.createElement('div');
    el.className = 'hchip ' + colorOf(n);
    el.textContent = n;
    h.appendChild(el);
  }
}

const _v = new THREE.Vector3();
function popup(pos, text, color) {
  _v.copy(pos).project(camera);
  const el = document.createElement('div');
  el.className = 'pop';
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
  number = spinNumber(FORCED_SEED != null ? (Number(FORCED_SEED) + seedCounter++) >>> 0 : randomSeed());
  plan = planSpin(number, { W0: rotorA, wStart: rotorW, D: DIM, surfaceY });   // крупье раскручивает колесо
  wheelT = 0;
  spinT = 0; evIdx = 0; lastFret = null;
  pickFrom.copy(ball.position);
  state = 'spinning';
  camMode = 'spin';
  sfx.click();
  updateUI();
}

const easeIO = (t) => t * t * (3 - 2 * t);
function updateSpin(dt) {
  spinT += dt;
  const t = spinT;
  while (evIdx < plan.events.length && plan.events[evIdx].t <= t) onEvent(plan.events[evIdx++].e);
  const p = plan.at(t);
  polar(p.r, p.a, p.y, ball.position);
  // крупье берёт шарик из лунки и запускает по борту
  if (t < 0.4) ball.position.lerpVectors(pickFrom, _v.copy(ball.position), easeIO(t / 0.4)).y += Math.sin((t / 0.4) * Math.PI) * 0.9;
  if (p.where === 'track') { const u = t / plan.TA; sfx.roll(0.9 - u * 0.4, 1 - u * 0.6); }
  else sfx.roll(0, 0.3);
  if (p.rel != null) {
    const f = Math.floor(p.rel / PW + 0.5);
    if (lastFret != null && f !== lastFret) sfx.tick(0.6);
    lastFret = f;
  }
  if (t >= plan.end) finishSpin();
}

function onEvent(e) {
  if (e === 'deflect') sfx.clack();
  else if (e === 'settle') {
    sfx.thud();
    popup(_v.copy(ball.position).setY(ball.position.y + 0.6), String(number), { red: '#ff7a6a', black: '#fff6dc', green: '#7dffb0' }[colorOf(number)]);
  }
}

// маркер числа: dollyT > 0 — время появления, < 0 — время, когда его начали убирать
let dollyT = 0;
function updateDolly() {
  if (!dollyT) return;
  const [x, z] = numXZ(dollyNum);
  if (dollyT > 0) {
    const u = Math.min(1, (time - dollyT) / 0.5);
    dolly.visible = true;
    dolly.position.set(x, DIM.tableY + (1 - easeIO(u)) * 3, z);
    dolly.rotation.y = (1 - u) * 4;
  } else {
    const u = Math.min(1, (time + dollyT) / 0.4);
    dolly.position.y = DIM.tableY + u * u * 3;
    if (u >= 1) { dolly.visible = false; dollyT = 0; }
  }
}
let dollyNum = 0;

function finishSpin() {
  state = 'result';
  sfx.roll(0, 0.3);
  rest = { rel: plan.phiT, r: DIM.pocketR, y: DIM.y0 + DIM.pocketY };
  const res = settle(roundBets, number);
  store.balance = Math.round((store.balance + res.total) * 100) / 100;
  store.history.unshift(number);
  store.history.length = Math.min(store.history.length, 20);
  save();
  for (const k of Object.keys(BETS)) if (BETS[k].win(number) && cells[k]) cells[k].classList.add(res.wins[k] ? 'win' : 'hit');
  const rn = $('result-num');
  rn.textContent = String(number);
  rn.className = 'num ' + colorOf(number);
  const c = colorOf(number);
  $('result-sub').textContent = number === 0 ? 'зеро' : `${c === 'red' ? 'красное' : 'чёрное'} · ${number % 2 ? 'нечёт' : 'чёт'} · ${number <= 18 ? '1–18' : '19–36'}`;
  const w = $('result-win');
  if (res.total > 0) { w.className = 'win'; w.textContent = '+' + fmt(res.total); }
  else { w.className = 'win lose'; w.textContent = 'ставка не сыграла'; }
  $('result').classList.add('show');
  flashTimer = 0;
  renderHistory();
  // маркер на выигравшее число, проигравшие фишки уходят, к выигравшим добавляется выплата
  dollyNum = number; dollyT = time + 0.3;
  for (const st of stacks) if (!res.wins[st.key]) { st.kind = 'lose'; st.t0 = time + 1.0; }
  for (const [k, win] of Object.entries(res.wins)) {
    const [x, z] = betXZ(k, BETS[k].nums);
    stacks.push({ key: k + '+', amount: win - roundBets[k], x: x + 0.42, z: z - 0.18, kind: 'win', born: time + 0.9, spinA: Math.random() * 6 });
  }
  if (res.total > 0) {
    const big = res.total >= roundStake * 10;
    sfx.win(big);
    const at = ball.position.clone().setY(ball.position.y + 0.5);
    sparks.burst(at, { color: 0xffd27a, count: big ? 60 : 24, speed: 5, size: 1.1, life: 1, gravity: -4, floor: DIM.y0 });
  }
  camMode = 'result';
  resultAt = time;
  updateUI();
}

// ================= Камера =================
let camMode = 'base', resultAt = 0;
const TAU = Math.PI * 2;
const DIRS = {
  base: new THREE.Vector3(0, 1.15, 1).normalize(),
  spin: new THREE.Vector3(0, 1.45, 1).normalize(),
  result: new THREE.Vector3(0, 2.4, 1).normalize(),
};
const ui = { top: $('top'), panel: $('panel') };
let viewTop = 0, viewBot = 0, wide = true;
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
    let lo = 2, hi = 200;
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

const ring = (r, ys, n = 16, a0 = 0, a1 = TAU) => { const a = []; for (let i = 0; i < n; i++) for (const y of ys) a.push(polar(r, a0 + ((a1 - a0) * i) / (n - (a1 - a0 < TAU ? 1 : 0)), y)); return a; };
const L = LAYOUT;
const layoutPts = [];
for (const x of [L.x0 - 0.3, L.x0 + L.zw + 12 * L.cw + L.colW + 0.3]) for (const z of [L.z0 - 0.3, L.z0 + 3 * L.ch + 2 * L.rowH + 0.3]) layoutPts.push(new THREE.Vector3(x, DIM.tableY, z));
function fitCamera() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  wide = w / h > 1.15;
  viewTop = ui.top.offsetHeight + (w < 760 ? 30 : 0);
  viewBot = ui.panel.offsetHeight;
  camera.setViewOffset(w, h, 0, (viewBot - viewTop) / 2, w, h);
  camera.updateProjectionMatrix();
  const wheelPts = [...ring(6.0, [DIM.tableY, 0.7]), ...ring(0.5, [2.2], 4)];
  // на широком экране — колесо и раскладка ставок, на узком — только колесо
  views.base = wide ? fitView([...wheelPts, ...layoutPts], new THREE.Vector3(7, 0, 0), DIRS.base) : fitView(wheelPts, new THREE.Vector3(0, 0, 0), DIRS.base);
  views.spin = fitView([...ring(5.6, [0.66]), ...ring(0.5, [2.2], 4)], new THREE.Vector3(0, 0, 0), DIRS.spin, w < 760 ? 30 : 0);
  // вид сверху на колесо целиком — шарик и подсвеченная лунка видны, где бы они ни были
  views.result = fitView(ring(5.0, [0.66]), new THREE.Vector3(0, 0, 0), DIRS.result, w < 760 ? 100 : 130, 0.97);
  renderHistory();
  layoutSpots();
}
window.addEventListener('resize', fitCamera);

const _t = new THREE.Vector3(), _p = new THREE.Vector3();
function updateCamera(dt, time) {
  // камера не облетает колесо: общий план → колесо → вид сверху на колесо с подсвеченной лункой → общий план
  let mode = camMode;
  if (state === 'spinning') mode = spinT < plan.TA - 1.2 ? 'spin' : 'result';
  else if (state === 'result') mode = time - resultAt < 3.5 ? 'result' : 'base';
  const v = views[mode];
  _t.copy(v.look);
  _p.copy(DIRS[mode]).multiplyScalar(v.dist).add(_t);
  const k = Math.min(1, dt * 1.6);
  camPos.lerp(_p, k);
  camTarget.lerp(_t, k);
  camera.position.copy(camPos);
  camera.lookAt(camTarget);
}
const camTarget = new THREE.Vector3(), camPos = new THREE.Vector3(0, 14, 14);

// ================= Главный цикл =================
const clock = new THREE.Clock();
const debug = { cam: null };
function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.05) * TS;
  time += dt;
  // после остановки шарика колесо постепенно замедляется
  // во время запуска угол ротора берётся из плана (по нему считается путь шарика), потом колесо плавно тормозит
  wheelT += dt;
  if (state === 'spinning') { updateSpin(dt); rotorA = plan.W(spinT); rotorW = plan.omega(spinT); }
  else { rotorW = plan ? plan.omega(wheelT) : SPIN.idle; rotorA += rotorW * dt; }
  wheel.rotor.rotation.y = rotorA;
  glow.rotation.y = rotorA + rest.rel;
  glow.material.opacity = state === 'result' ? 0.7 + 0.3 * Math.sin(time * 5) : Math.max(0, glow.material.opacity - dt * 2);
  glow.visible = glow.material.opacity > 0.01;
  if (state !== 'spinning') polar(rest.r, rotorA + rest.rel, rest.y, ball.position);
  if (flashTimer > 0) { flashTimer -= dt / TS; if (flashTimer <= 0) $('result').classList.remove('show'); }
  sparks.update(dt);
  updateChips();
  updateDolly();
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
  get number() { return number; },
  get spinT() { return spinT; },
  get wheelSpeed() { return rotorW; },
  get ballPocket() {
    const a = Math.atan2(-ball.position.z, ball.position.x) - rotorA;
    return WHEEL[((Math.round(a / PW) % 37) + 37) % 37];
  },
  get drawCalls() { return renderer.info.render.calls; },
  get triangles() { return renderer.info.render.triangles; },
  set debugCam(v) { debug.cam = v; },
  scene,
};
