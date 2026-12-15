import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BETS, CHIPS, rollDice, settle, rtp, randomSeed } from './game.js';
import { goodThrow, faceFix, faceUp, FPS, TABLE } from './physics.js';
import { createDie, createCup, createTable, createRoom, MAT } from './models.js';
import { mergeStatic } from './merge.js';
import { Sfx } from './audio.js';

// ================= Качество графики =================
const QS = new URLSearchParams(location.search);
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ||
  (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)); // iPadOS притворяется Mac
const LOW = QS.get('quality') ? QS.get('quality') === 'low' : IS_MOBILE;
const LOD = LOW ? 'low' : 'high';
const TS = Number(QS.get('ts')) || 1;     // отладка: ускорение времени
const FORCED_SEED = QS.get('seed');      // отладка: детерминированные результаты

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
scene.fog = new THREE.Fog(0x120806, 35, 80);
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
pmrem.dispose();

scene.add(new THREE.HemisphereLight(0xfff0dd, 0x2a1008, 0.45));
// тёплый свет лампы над столом — даёт тени от костей
const lamp = new THREE.DirectionalLight(0xffe6c2, 2.4);
lamp.position.set(3, 16, 7);
lamp.castShadow = true;
lamp.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
Object.assign(lamp.shadow.camera, { left: -11, right: 11, top: 9, bottom: -9, near: 4, far: 30 });
lamp.shadow.bias = -0.0004;
lamp.shadow.normalBias = 0.02;
scene.add(lamp);
const rim = new THREE.DirectionalLight(0xff9a5a, 0.6);
rim.position.set(-8, 5, -10);
scene.add(rim);

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);

scene.add(createRoom({ lod: LOD }));
const table = createTable({ lod: LOD });
const felt = table.children[0];
mergeStatic(table, new Set([felt]), { castShadow: true, receiveShadow: true });
scene.add(table);

// подставка для стакана справа от стола
const STAND = new THREE.Vector3(TABLE.hw + 2.6, 0, 1.4);
const stand = new THREE.Group();
{
  const top = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.45, 0.25, LOW ? 20 : 40), MAT.gold);
  top.position.y = 0.12;
  const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.7, 1.3, LOW ? 12 : 24), MAT.wood);
  leg.position.y = -0.6;
  top.castShadow = true; top.receiveShadow = true; leg.castShadow = true;
  stand.add(top, leg);
  stand.position.copy(STAND);
  scene.add(stand);
}
const CUP_REST = STAND.clone().setY(0.25);
const cup = createCup({ lod: LOD });
cup.scale.setScalar(0.85);
cup.position.copy(CUP_REST);
scene.add(cup);

const dice = [0, 1, 2].map(() => {
  const d = createDie({ lod: LOD });
  scene.add(d);
  return d;
});
// стартовая раскладка: кости уже лежат на столе
[[-0.8, 0.6, 4], [0.7, -0.4, 5], [1.9, 0.9, 6]].forEach(([x, z, v], i) => {
  dice[i].position.set(x, 0.5, z);
  dice[i].rotation.y = i * 0.7 - 0.5;
  dice[i].userData.face.quaternion.copy(faceFix(1, v));
});

// ================= Частицы (искры и монеты выигрыша) =================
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
    burst(pos, { color = 0xffffff, count = 10, speed = 4, size = 1, life = 1, gravity = -12 } = {}) {
      const c = new THREE.Color(color);
      for (let i = 0; i < count; i++) {
        if (list.length >= max) list.shift();
        const v = new THREE.Vector3(Math.random() - 0.5, 0.6 + Math.random(), Math.random() - 0.5).normalize().multiplyScalar(speed * (0.5 + Math.random()));
        list.push({ p: pos.clone(), v, life: life * (0.7 + Math.random() * 0.6), max: life, gravity, color: c, size: size * (0.6 + Math.random() * 0.8), spin: (Math.random() - 0.5) * 14, rot: Math.random() * 6 });
      }
    },
    update(dt) {
      let n = 0;
      for (const p of list) {
        p.life -= dt;
        if (p.life <= 0) continue;
        p.v.y += p.gravity * dt;
        p.p.addScaledVector(p.v, dt);
        if (p.p.y < 0.03) { p.p.y = 0.03; p.v.y *= -0.3; p.v.x *= 0.6; p.v.z *= 0.6; }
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
const GLYPH = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
const CHIP_COLORS = { 1: ['#e8e8e8', '#222'], 5: ['#d9342b', '#fff'], 10: ['#2b6fd9', '#fff'], 50: ['#1f9e5a', '#fff'], 100: ['#1a1a1a', '#ffd27a'] };

const store = JSON.parse(localStorage.getItem('dice3d.v1') || '{}');
store.balance ??= 1000;
store.chip = CHIPS.includes(store.chip) ? store.chip : 5;
store.lastBets ??= {};
const save = () => localStorage.setItem('dice3d.v1', JSON.stringify(store));

let bets = {};       // текущие ставки: ключ → сумма
let undoStack = [];
let state = 'betting'; // betting | rolling | result
const stakeSum = (b = bets) => Math.round(Object.values(b).reduce((s, v) => s + v, 0) * 100) / 100;

// поля стола
const cells = {};
function makeCell(key, parent, html) {
  const b = document.createElement('button');
  b.className = 'cell';
  b.innerHTML = html + '<span class="stake"></span>';
  b.onclick = () => placeChip(key);
  parent.appendChild(b);
  cells[key] = b;
}
const rowMain = document.querySelector('.row.main');
const rowTotals = document.querySelector('.row.totals');
const rowTriples = document.querySelector('.row.triples');
const multTag = (k) => `<i>x${BETS[k].mult}</i>`;
makeCell('small', rowMain, `<b>МАЛОЕ</b><small>4–10</small>${multTag('small')}`);
makeCell('odd', rowMain, `<b>НЕЧЁТ</b>${multTag('odd')}`);
makeCell('anyTriple', rowMain, `<b>ЛЮБОЙ ТРИПЛЕТ</b>${multTag('anyTriple')}`);
makeCell('even', rowMain, `<b>ЧЁТ</b>${multTag('even')}`);
makeCell('big', rowMain, `<b>БОЛЬШОЕ</b><small>11–17</small>${multTag('big')}`);
for (let t = 4; t <= 17; t++) makeCell('t' + t, rowTotals, `<b>${t}</b>${multTag('t' + t)}`);
for (let v = 1; v <= 6; v++) makeCell('tr' + v, rowTriples, `<b>${GLYPH[v].repeat(3)}</b>${multTag('tr' + v)}`);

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

function enterBetting() {
  if (state !== 'result') return;
  state = 'betting';
  for (const c of Object.values(cells)) c.classList.remove('win', 'hit');
  $('result').classList.remove('show');
  camMode = 'base';
}

function placeChip(key) {
  sfx.ensure();
  if (state === 'rolling') return;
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
$('roll').onclick = () => roll();
window.addEventListener('keydown', (e) => { if (e.code === 'Space' && !e.repeat) { e.preventDefault(); roll(); } });
$('reset').onclick = () => { store.balance = 1000; save(); updateUI(); };
$('sound').onclick = () => { sfx.setMuted(!sfx.muted); $('sound').textContent = sfx.muted ? '🔇' : '🔊'; };
$('sound').textContent = sfx.muted ? '🔇' : '🔊';
$('rules').onclick = () => ($('rules-modal').hidden = false);
$('rules-close').onclick = () => ($('rules-modal').hidden = true);
$('pay-table').innerHTML = '<table><tr><th>Ставка</th><th>Выигрывает, если</th><th>Множитель</th><th>RTP</th></tr>' + [
  ['small', 'сумма 4–10, не триплет'], ['big', 'сумма 11–17, не триплет'], ['odd', 'сумма нечётная, не триплет'], ['even', 'сумма чётная, не триплет'],
  ['anyTriple', 'три одинаковых числа'], ['tr6', 'выпал именно этот триплет'],
].map(([k, d]) => `<tr><td>${k === 'tr6' ? 'Триплет 1–6' : BETS[k].label}</td><td>${d}</td><td>x${BETS[k].mult}</td><td>${(rtp(k) * 100).toFixed(1)}%</td></tr>`).join('') +
  `<tr><td>Сумма</td><td>сумма равна числу</td><td>${[4, 5, 6, 7, 8, 9, 10].map((t) => `${t}/${21 - t}: x${BETS['t' + t].mult}`).join(', ')}</td><td>97.2–97.5%</td></tr></table>`;

let flashTimer = 0;
function flash(text) {
  $('result-dice').textContent = '';
  $('result-sum').textContent = text;
  $('result-win').textContent = '';
  $('result').classList.add('show');
  flashTimer = 1.4;
}

function updateUI() {
  $('balance').textContent = fmt(store.balance);
  $('stake').textContent = fmt(stakeSum());
  for (const [k, el] of Object.entries(cells)) {
    el.classList.toggle('has', !!bets[k]);
    el.querySelector('.stake').textContent = bets[k] ? (bets[k] >= 1000 ? Math.round(bets[k] / 100) / 10 + 'k' : String(Math.round(bets[k] * 100) / 100)) : '';
    el.disabled = state === 'rolling';
  }
  for (const { b, c } of chipBtns) b.classList.toggle('sel', c === store.chip);
  const rolling = state === 'rolling';
  $('roll').disabled = rolling || stakeSum() <= 0 || stakeSum() > store.balance + 1e-9;
  for (const id of ['undo', 'clear', 'double', 'repeat']) $(id).disabled = rolling;
  $('repeat').disabled = rolling || stakeSum(store.lastBets) <= 0;
  $('reset').hidden = !(store.balance < 1 && !rolling && stakeSum() === 0);
}

function addHistory(d) {
  const el = document.createElement('div');
  const trip = d[0] === d[1] && d[1] === d[2];
  el.className = 'hchip' + (trip ? ' trip' : '');
  el.innerHTML = `<span class="g">${d.map((v) => GLYPH[v]).join('')}</span>${d[0] + d[1] + d[2]}`;
  $('history').prepend(el);
  while ($('history').children.length > (window.innerWidth < 760 ? 4 : 8)) $('history').lastChild.remove();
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

// ================= Бросок =================
const HOLD = new THREE.Vector3(TABLE.hw - 1.5, 3.4, 2.0);    // где стакан трясут и откуда вылетают кости
const THROW_DIR = new THREE.Vector3(-1, -0.12, -0.38).normalize();
const T_LIFT = 0.35, T_SHAKE = 1.05, T_POUR = 1.3, T_BACK = 2.0; // таймлайн стакана, с
let rollT = 0, throwData = null, result = null, playT = 0, impactIdx = 0, roundBets = null, roundStake = 0;
const gatherFrom = [];
let seedCounter = 0;

function roll() {
  sfx.ensure();
  if (state === 'rolling') return;
  enterBetting();
  const stake = stakeSum();
  if (stake <= 0) { flash('Поставьте фишку на поле'); return; }
  if (stake > store.balance + 1e-9) { flash('Недостаточно средств'); return; }
  store.balance = Math.round((store.balance - stake) * 100) / 100;
  store.lastBets = { ...bets };
  roundBets = { ...bets };
  roundStake = stake;
  save();

  // 1) честный результат; 2) физика броска; 3) подмена граней, чтобы сверху был результат
  result = rollDice(FORCED_SEED != null ? (Number(FORCED_SEED) + seedCounter++) >>> 0 : randomSeed());
  throwData = goodThrow({ mouth: HOLD, dir: THROW_DIR });
  dice.forEach((d, i) => d.userData.face.quaternion.copy(faceFix(throwData.faces[i], result[i])));

  state = 'rolling';
  rollT = 0; playT = -1; impactIdx = 0;
  gatherFrom.length = 0;
  for (const d of dice) gatherFrom.push(d.position.clone());
  camMode = 'base';
  updateUI();
}

const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const POUR_Q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), THROW_DIR); // горлышко стакана — к столу
const ease = (t) => t * t * (3 - 2 * t);

function updateRoll(dt) {
  rollT += dt;
  // --- стакан ---
  if (rollT < T_LIFT) {
    const u = ease(rollT / T_LIFT);
    cup.position.lerpVectors(CUP_REST, HOLD, u);
    cup.position.y += Math.sin(u * Math.PI) * 1.2;
    cup.quaternion.identity();
  } else if (rollT < T_SHAKE) {
    const s = rollT * 38;
    cup.position.copy(HOLD).add(_v.set(Math.sin(s) * 0.22, Math.abs(Math.sin(s * 0.5)) * 0.25, Math.cos(s * 1.3) * 0.12));
    cup.rotation.set(Math.sin(s * 0.9) * 0.1, 0, Math.sin(s) * 0.14);
    if (!cup.userData.rattling) { cup.userData.rattling = true; sfx.rattle(T_SHAKE - T_LIFT); }
  } else if (rollT < T_POUR) {
    const u = ease((rollT - T_SHAKE) / (T_POUR - T_SHAKE));
    cup.position.copy(HOLD);
    cup.quaternion.slerpQuaternions(_q1.identity(), POUR_Q, u);
  } else if (rollT < T_BACK) {
    const u = ease((rollT - T_POUR) / (T_BACK - T_POUR));
    cup.position.lerpVectors(HOLD, CUP_REST, u);
    cup.position.y += Math.sin(u * Math.PI) * 1.0;
    cup.quaternion.slerpQuaternions(POUR_Q, _q1.identity(), u);
  } else {
    cup.position.copy(CUP_REST);
    cup.quaternion.identity();
    cup.userData.rattling = false;
  }

  // --- кости: сначала «собираются» в стакан, потом вылетают по записанной физике ---
  if (rollT < T_LIFT) {
    const u = ease(rollT / T_LIFT);
    dice.forEach((d, i) => {
      d.position.lerpVectors(gatherFrom[i], cup.position, u);
      d.scale.setScalar(Math.max(0.01, 1 - u * 0.9));
    });
    return;
  }
  const release = T_SHAKE + (T_POUR - T_SHAKE) * 0.6;
  if (rollT < release) { dice.forEach((d) => (d.visible = false)); return; }
  if (playT < 0) { playT = 0; dice.forEach((d) => { d.visible = true; d.scale.setScalar(1); }); }
  playT += dt;
  const frames = throwData.frames;
  const f = Math.min(frames.length - 1, playT * FPS);
  const i0 = Math.floor(f), i1 = Math.min(frames.length - 1, i0 + 1), k = f - i0;
  dice.forEach((d, i) => {
    const a = frames[i0][i], b = frames[i1][i];
    d.position.set(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
    _q1.set(a[3], a[4], a[5], a[6]); _q2.set(b[3], b[4], b[5], b[6]);
    d.quaternion.slerpQuaternions(_q1, _q2, k);
  });
  // звуки ударов
  let n = 0;
  while (impactIdx < throwData.impacts.length && throwData.impacts[impactIdx].f <= f) {
    const im = throwData.impacts[impactIdx++];
    if (n++ < 3) sfx.impact(im.kind, im.v);
  }
  if (f >= frames.length - 1 && rollT > T_BACK) finishRoll();
}

function finishRoll() {
  state = 'result';
  const res = settle(roundBets, result);
  store.balance = Math.round((store.balance + res.total) * 100) / 100;
  save();
  const s = result[0] + result[1] + result[2];
  const trip = result[0] === result[1] && result[1] === result[2];
  // подсветка полей
  for (const k of Object.keys(BETS)) {
    if (BETS[k].win(result)) cells[k].classList.add(res.wins[k] ? 'win' : 'hit');
  }
  $('result-dice').textContent = result.map((v) => GLYPH[v]).join('');
  $('result-sum').textContent = trip ? `${s} · ТРИПЛЕТ!` : `${s} · ${s <= 10 ? 'малое' : 'большое'} · ${s % 2 ? 'нечёт' : 'чёт'}`;
  const w = $('result-win');
  if (res.total > 0) { w.className = 'win'; w.textContent = '+' + fmt(res.total); }
  else { w.className = 'win lose'; w.textContent = 'ставка не сыграла'; }
  $('result').classList.add('show');
  flashTimer = 0;
  // числа над костями
  dice.forEach((d, i) => popup(_v.copy(d.position).setY(1.4), String(result[i]), '#fff6dc'));
  addHistory(result);
  const centre = dice.reduce((a, d) => a.add(d.position), new THREE.Vector3()).multiplyScalar(1 / 3);
  if (res.total > 0) {
    const big = res.total >= roundStake * 10;
    sfx.win(big);
    coins.burst(centre.clone().setY(1), { count: big ? 50 : 16, speed: big ? 7 : 5, size: 1, life: 1.6, gravity: -14 });
    sparks.burst(centre.clone().setY(1), { color: 0xffd27a, count: big ? 60 : 24, speed: 6, size: 1.2, life: 1, gravity: -4 });
  }
  if (trip) for (let i = 0; i < 3; i++) sparks.burst(dice[i].position.clone().setY(1), { color: [0xff5a3a, 0xffd27a, 0xffffff][i], count: 30, speed: 7, size: 1.3, life: 1.2, gravity: -5 });
  camMode = 'result';
  computeResultView();
  updateUI();
}

// ================= Камера =================
// Обзор стола под углом; во время броска камера следит за костями, затем наезжает сверху на результат.
let camMode = 'base';
const camTarget = new THREE.Vector3(0.8, 0, 0.3), camPos = new THREE.Vector3(0, 12, 12);
// На широком экране смотрим на стол с длинной стороны, на узком (телефон) — вдоль стола,
// с короткой стороны: так стол занимает больше места, а кости летят из стакана к зрителю.
const DIRS = {
  wide: { base: new THREE.Vector3(0, 1.2, 1).normalize(), result: new THREE.Vector3(0, 2.4, 1).normalize() },
  tall: { base: new THREE.Vector3(-1, 1.35, 0.08).normalize(), result: new THREE.Vector3(-1, 2.6, 0.05).normalize() },
};
let DIR = DIRS.wide;
const ui = { top: $('top'), panel: $('panel') };
let viewTop = 0, viewBot = 0;
let baseView = { look: new THREE.Vector3(0.8, 0, 0.3), dist: 18 };
let resultView = null;

// Подбор вида: на каком расстоянии и куда смотреть, чтобы все точки поместились в свободную
// от интерфейса часть экрана (extraTop — ещё отступ сверху, например под табличку результата).
const _fitCam = new THREE.PerspectiveCamera(), _up = new THREE.Vector3();
function fitView(points, center, dir, extraTop = 0) {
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
    // 1) расстояние, при котором размах точек влезает по ширине и высоте
    let lo = 2, hi = 150;
    for (let it = 0; it < 30; it++) {
      const d = (lo + hi) / 2, m = measure(d);
      if (m && m.x1 - m.x0 <= 1.9 && m.y1 - m.y0 <= (yMax - yMin) * 0.94) hi = d; else lo = d;
    }
    dist = hi;
    // 2) сдвигаем точку взгляда, чтобы точки встали по центру свободной области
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

const TABLE_PTS = [];
for (const x of [-TABLE.hw - 0.8, TABLE.hw + 4.0]) for (const z of [-TABLE.hd - 0.8, TABLE.hd + 0.8]) for (const y of [-0.6, 1.2]) TABLE_PTS.push(new THREE.Vector3(x, y, z));

function fitCamera() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  DIR = w / h < 0.9 ? DIRS.tall : DIRS.wide;
  viewTop = ui.top.offsetHeight + (w < 760 ? 26 : 0);
  viewBot = ui.panel.offsetHeight;
  // сдвиг кадра: центр камеры попадает в середину свободной от интерфейса области
  camera.setViewOffset(w, h, 0, (viewBot - viewTop) / 2, w, h);
  camera.updateProjectionMatrix();
  baseView = fitView(TABLE_PTS, new THREE.Vector3(0.8, 0, 0.3), DIR.base);
  if (resultView) computeResultView();
}

// Вид на результат: все три кости в кадре, под табличкой с суммой
function computeResultView() {
  const c = dice.reduce((a, d) => a.add(d.position), new THREE.Vector3()).multiplyScalar(1 / 3).setY(0);
  const pts = [];
  for (const d of dice) for (const dx of [-0.9, 0.9]) for (const dz of [-0.9, 0.9]) pts.push(d.position.clone().add(new THREE.Vector3(dx, 0.5, dz)));
  const banner = document.getElementById('result').offsetHeight + 16;
  const v = fitView(pts, c, DIR.result, banner);
  // не ближе 8 — иначе кости на весь экран; при этом смещение взгляда сохраняем
  resultView = { look: v.look, dist: Math.max(8, v.dist) };
}
window.addEventListener('resize', fitCamera);

const _t = new THREE.Vector3(), _p = new THREE.Vector3();
function updateCamera(dt, time) {
  let dist = baseView.dist, dir = DIR.base;
  _t.copy(baseView.look);
  if (state === 'rolling' && playT >= 0) {
    // следим за центром костей, слегка приближаясь
    const c = dice.reduce((a, d) => a.add(d.position), _p.set(0, 0, 0)).multiplyScalar(1 / 3);
    _t.lerp(c.setY(0), 0.45);
    dist = baseView.dist * 0.82;
  } else if (camMode === 'result' && resultView) {
    _t.copy(resultView.look);
    dist = resultView.dist;
    dir = DIR.result;
  }
  _p.copy(_t).addScaledVector(dir, dist);
  _p.x += Math.sin(time * 0.2) * 0.3;
  const k = Math.min(1, dt * (state === 'rolling' ? 2.5 : 1.8));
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
  if (state === 'rolling') updateRoll(dt);
  else if (cup.position.distanceToSquared(CUP_REST) > 1e-6) cup.position.copy(CUP_REST);
  if (flashTimer > 0) { flashTimer -= dt / TS; if (flashTimer <= 0) $('result').classList.remove('show'); }
  sparks.update(dt);
  coins.update(dt);
  if (debug.cam) { camera.position.set(...debug.cam.pos); camera.lookAt(...debug.cam.look); }
  else updateCamera(dt, time);
  renderer.render(scene, camera);
}

fitCamera();
camTarget.copy(baseView.look);
camPos.copy(camTarget).addScaledVector(DIR.base, baseView.dist);
updateUI();
requestAnimationFrame(tick);
setTimeout(fitCamera, 300);

window.__dice = {
  roll, placeChip,
  get state() { return state; },
  get balance() { return store.balance; },
  get result() { return result; },
  // какая грань сейчас смотрит вверх у каждой кости (с учётом подмены граней)
  get upFaces() { return dice.map((d) => { const q = new THREE.Quaternion(); d.userData.face.getWorldQuaternion(q); return faceUp([q.x, q.y, q.z, q.w]).face; }); },
  get drawCalls() { return renderer.info.render.calls; },
  get triangles() { return renderer.info.render.triangles; },
  get quality() { return LOD; },
  set debugCam(v) { debug.cam = v; },
};
