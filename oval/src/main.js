import * as THREE from 'three';
import { CARS, CHIPS, LAPS, BET_KEYS, makeCard, drawOutcome, settle, oddsFor, isWin, randomSeed } from './game.js';
import { planRace, gridOrder, FINISH_T, END_T, TOTAL, V } from './race.js';
import { trackAt, LAP, OUT, IN, R, HALF } from './track.js';
import { createCar, createDebris, createPuffs } from './models.js';
import { createWorld, loadTextures, SUN } from './world.js';
import { Sfx } from './audio.js';

// ================= Качество графики =================
const QS = new URLSearchParams(location.search);
const IS_MOBILE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const LOW = QS.get('quality') ? QS.get('quality') === 'low' : IS_MOBILE;
const TS = Number(QS.get('ts')) || 1;
const FORCED = QS.get('seed');

const [tex] = await Promise.all([
  loadTextures(),
  Promise.race([Promise.all(['700 40px Oswald', 'italic 700 40px Oswald'].map((f) => document.fonts.load(f, 'ОВАЛ 7'))), new Promise((ok) => setTimeout(ok, 2500))]).catch(() => {}),
]).catch((e) => { document.getElementById('loading').textContent = 'Не удалось загрузить игру. Обновите страницу.'; throw e; });

// ================= Рендер и сцена =================
const $ = (id) => document.getElementById(id);
const renderer = new THREE.WebGLRenderer({ canvas: $('scene'), antialias: true, powerPreference: 'high-performance' });
// Чёткость на телефоне: 1.6 физических точки на логическую — глаз разницы с 3 почти не видит, а греется втрое меньше
const PR_MAX = Math.min(window.devicePixelRatio, LOW ? 1.6 : 2);
let PR = PR_MAX;
renderer.setPixelRatio(PR);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb4cbdc, 0.00125);
const hemi = new THREE.HemisphereLight(0xc9d8ea, 0x7b7a66, 1.3);
const sun = new THREE.DirectionalLight(0xffecd0, 3.6);
sun.castShadow = true;
sun.shadow.mapSize.set(LOW ? 1024 : 2048, LOW ? 1024 : 2048);
const SH = LOW ? 24 : 38;
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 10, far: 240 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.035;
scene.add(hemi, sun, sun.target);

const camera = new THREE.PerspectiveCamera(42, 1, 0.3, 2000);
const world = createWorld({ low: LOW, tex });
scene.add(world.root);
const env = world.bakeEnv(renderer, scene);
const cars = CARS.map((c) => { const m = createCar(c, { low: LOW, env }); scene.add(m.group); return m; });
const debris = CARS.map((c) => { const d = createDebris(c, env); d.forEach((x) => scene.add(x.o)); return d; });
const smoke = createPuffs(LOW ? 220 : 600, tex.puff), fire = createPuffs(LOW ? 220 : 500, tex.puff, { additive: true }), bits = createPuffs(300, tex.puff);
scene.add(smoke.points, fire.points, bits.points);

// ================= Состояние =================
const sfx = new Sfx();
const fmt = (v) => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (v) => Math.round(v * 100) / 100;
const KEY = 'oval3d.v1';
let store = {};
try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { store = {}; }
store.balance ??= 1000;
store.chip = CHIPS.includes(store.chip) ? store.chip : 25;
store.last ??= {};
store.history ??= [];
// страницу закрыли посреди гонки — исход уже был известен, зачисляем его
if (store.pending) { store.balance = round2(store.balance + store.pending); store.pending = 0; }
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* приватный режим */ } };
save();

let state = 'bet';               // bet → lights → race → done
let bets = {}, card, plan, outcome, result, grid, raceNo = 0, seedBase = 0;
let time = 0, t = 0, evI = 0, lightsT = 0, fast = false, slow = 1, slowUntil = -1, resultShown = false;
const pose = [{}, {}, {}], T = {}, T2 = {};
const total = () => round2(Object.values(bets).reduce((a, b) => a + b, 0));

function newRound() {
  raceNo++;
  seedBase = FORCED != null ? Number(FORCED) + raceNo - 1 : randomSeed();
  card = makeCard(seedBase);
  grid = gridOrder(seedBase);
  plan = null; outcome = null; t = 0; bets = {}; state = 'bet'; fast = false; slow = 1; slowUntil = -1;
  cars.forEach((c) => { c.repair(); });
  debris.flat().forEach((d) => { d.o.visible = false; });
  smoke.clear(); fire.clear(); bits.clear();
  document.body.classList.remove('racing', 'over');
  $('result').hidden = true;
  world.lights.forEach((m) => m.color.set(0x2a0b0b));
  renderCards(); renderHistory(); updateUI();
  drawPylon(grid.map((i) => ({ i })));
  fit();
}

// ================= Интерфейс =================
const vars = (c) => `--c:${c.css};--ink:${c.ink}`;
const num = (c) => `<span class="num" style="${vars(c)}">${c.num}</span>`;
const betName = (k) => (k[0] === 'w' ? 'придёт первой' : 'не разобьётся');
function renderCards() {
  $('cards').innerHTML = CARS.map((c, i) => `<section class="car" style="${vars(c)}">
    <header><b>${c.num}</b><span>${c.name}<small>${c.color} машина</small></span></header>
    <div class="meters"><span>Темп</span><i style="--w:${Math.round(((card.pace[i] - 0.3) / 1.4) * 100)}%"></i><span>Риск</span><i class="risk" style="--w:${Math.round(((card.risk[i] - 0.1) / 0.42) * 100)}%"></i></div>
    <div class="bets">${['w', 's'].map((m) => `<button class="bet" data-k="${m}${i}"><span>${m === 'w' ? 'Придёт первой' : 'Не разобьётся'}</span><b>x${oddsFor(card, m + i).toFixed(2)}</b><em></em></button>`).join('')}</div></section>`).join('');
  for (const b of $('cards').querySelectorAll('.bet')) {
    b.addEventListener('click', () => place(b.dataset.k));
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (state === 'bet') { delete bets[b.dataset.k]; updateUI(); } });
  }
}
const CHIP_CSS = { 1: '#7b8696', 5: '#d92a26', 25: '#1f8a4c', 100: '#22262d', 500: '#7a35b8' };
$('chips').innerHTML = CHIPS.map((v) => `<button class="chip" data-v="${v}" style="--k:${CHIP_CSS[v]}" aria-label="Фишка ${v}">${v}</button>`).join('');
for (const b of $('chips').children) b.addEventListener('click', () => { store.chip = +b.dataset.v; save(); sfx.click(); updateUI(); });

function place(k) {
  if (state !== 'bet') return;
  const left = round2(store.balance - total()), add = Math.min(store.chip, left);
  if (add <= 0) { banner('Не хватает кредитов', 'bad', 1.4); return; }
  bets[k] = round2((bets[k] || 0) + add);
  sfx.chip(); updateUI();
}
function updateUI() {
  const s = total();
  $('balance').textContent = fmt(state === 'bet' ? store.balance - s : store.balance);
  $('stake').textContent = fmt(s);
  $('reset').hidden = !(state === 'bet' && store.balance < 1);
  $('go').disabled = state !== 'bet' || s <= 0;
  $('go').textContent = s > 0 ? 'Старт' : 'Сделайте ставку';
  $('go').classList.toggle('empty', s <= 0);
  $('clear').disabled = s <= 0;
  const ls = Object.values(store.last).reduce((a, b) => a + b, 0);
  $('repeat').disabled = !ls || ls > store.balance;
  for (const b of $('chips').children) b.classList.toggle('sel', +b.dataset.v === store.chip);
  for (const b of document.querySelectorAll('.bet')) {
    const v = bets[b.dataset.k];
    b.classList.toggle('has', !!v);
    b.querySelector('em').textContent = v ? v.toLocaleString('ru-RU') : '';
  }
}
function renderHistory() {
  $('history').innerHTML = store.history.length ? '<span>Побеждали</span>' + store.history.slice(0, innerWidth < 760 ? 6 : 10).map((i) => num(CARS[i])).join('') : '';
}
let bannerT = 0;
function banner(text, cls = '', dur = 2) { const b = $('banner'); b.textContent = text; b.className = 'show ' + cls; bannerT = dur; }

$('clear').onclick = () => { bets = {}; sfx.click(); updateUI(); };
$('repeat').onclick = () => { bets = { ...store.last }; sfx.chip(); updateUI(); };
$('reset').onclick = () => { store.balance = 1000; save(); sfx.coins(8); updateUI(); };
$('rules').onclick = () => { $('rules-modal').hidden = false; $('rules-close').focus(); };
$('rules-close').onclick = () => { $('rules-modal').hidden = true; };
$('rules-modal').onclick = (e) => { if (e.target === $('rules-modal')) $('rules-modal').hidden = true; };
const showMute = () => { $('sound').textContent = sfx.muted ? '🔇' : '🔊'; };
$('sound').onclick = () => { sfx.setMuted(!sfx.muted); showMute(); };
showMute();
$('go').onclick = start;
$('next').onclick = () => { sfx.click(); newRound(); };
$('fast').onclick = () => { fast = !fast; $('fast').classList.toggle('on', fast); };
const CAMS = [['auto', 'авто'], ['heli', 'вертолёт'], ['chase', 'погоня'], ['board', 'с капота']];
let camI = 0;
$('cam').onclick = () => { camI = (camI + 1) % CAMS.length; $('cam').textContent = 'Камера: ' + CAMS[camI][1]; };
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('rules-modal').hidden = true;
  if (e.code !== 'Space' || e.repeat || !$('rules-modal').hidden || e.target.closest?.('button')) return;
  e.preventDefault();
  if (state === 'bet') start(); else if (resultShown) newRound();
});

// ================= Старт и ход гонки =================
function start() {
  if (state !== 'bet' || total() <= 0 || total() > store.balance) return;
  sfx.ensure();
  outcome = drawOutcome(card, FORCED != null ? (seedBase ^ 0x9e3779b9) >>> 0 : randomSeed());
  plan = planRace(outcome, FORCED != null ? seedBase : randomSeed(), grid);
  result = settle(card, bets, outcome);
  store.last = { ...bets };
  store.balance = round2(store.balance - total());
  store.pending = result.total;
  save();
  state = 'lights'; lightsT = 0; t = 0; evI = 0; resultShown = false; shot = null; lastOrder = '';
  $('fast').classList.remove('on');
  document.body.classList.add('racing');
  $('mybets').innerHTML = BET_KEYS.filter((k) => bets[k]).map((k) => `<div class="tag" data-k="${k}">${num(CARS[+k[1]])}<span>${betName(k)}</span><b>${bets[k].toLocaleString('ru-RU')} × ${oddsFor(card, k).toFixed(2)}</b></div>`).join('');
  $('stand').innerHTML = CARS.map((c, i) => `<li data-i="${i}"><b></b>${num(c)}<span>${c.name}</span><span class="gap"></span></li>`).join('');
  updateUI(); updateTower(true); fit();
}
const tagState = (k, cls) => $('mybets').querySelector(`[data-k="${k}"]`)?.classList.add(cls);

function onEvent(e) {
  const c = CARS[e.car], p = pose[e.car];
  if (e.type === 'slip') sfx.screech(0.6);
  if (e.type === 'blow') { sfx.blow(); }
  if (e.type === 'hit') {
    const w = plan.wreck[e.car];
    sfx.crash();
    cars[e.car].crumple(e.car * 3 + raceNo);
    banner(`Авария! №${c.num} «${c.name}»`, 'bad', 2.6);
    for (const k of ['w', 's']) tagState(k + e.car, 'dead');
    shake = 1; slowUntil = fast ? -1 : t + 1.5;
    shot = { mode: 'wreck', car: e.car, until: t + 4.3, seed: Math.random() };
    for (let i = 0; i < 46; i++) spark(p.pos, p.vel, w.side > 0 ? 0xffc46a : 0xc99a5a, 1);
    if (w.side < 0) for (let i = 0; i < 26; i++) dust(p.pos, p.vel);
    debris[e.car].forEach((d, i) => {
      if (d.wheel) cars[e.car].wheels[w.side > 0 ? 1 : 0].steer.visible = false;
      d.o.visible = true; d.live = 6;
      d.o.position.copy(p.pos).add(_v.set(Math.random() - 0.5, 0.8, Math.random() - 0.5));
      d.v.copy(p.vel).multiplyScalar(0.35 + Math.random() * 0.45).add(_v.set(Math.random() * 10 - 5, 5 + Math.random() * 7, Math.random() * 10 - 5));
      d.w.set(Math.random() * 12 - 6, Math.random() * 8 - 4, Math.random() * 12 - 6);
    });
  }
  if (e.type === 'land') { sfx.land(); shake = Math.max(shake, 0.5); for (let i = 0; i < 14; i++) { spark(p.pos, p.vel, 0xffb050, 0.7); if (i % 2) dust(p.pos, p.vel); } }
  if (e.type === 'cross' && e.car === plan.winner) {
    banner(`Победа! №${c.num} «${c.name}»`, 'flag', 3.5);
    sfx.win(result.total > total());
    shot = { mode: 'finish', until: t + 2.6 }; slowUntil = fast ? -1 : t + 0.45;
    trackAt(6, 0, T);
    for (let i = 0; i < 260; i++) confetti(T);
    CARS.forEach((_, i) => tagState('w' + i, i === plan.winner ? 'won' : 'dead'));
  }
  if (e.type === 'cross') tagState('s' + e.car, 'won');
}

function finish() {
  resultShown = true; state = 'done';
  store.balance = round2(store.balance + result.total);
  store.pending = 0;
  store.history.unshift(plan.winner); store.history.length = Math.min(store.history.length, 10);
  save();
  const o = plan.order;
  $('podium').innerHTML = o.map((i, k) => {
    const c = CARS[i], out = !!plan.wreck[i];
    return `<div class="pl ${k ? '' : 'first'} ${out ? 'out' : ''}"><b>${k + 1}</b>${num(c)}<span>${c.name}</span><i>${out ? 'разбилась' : k ? '+' + (plan.cross[i] - plan.cross[o[0]]).toFixed(2).replace('.', ',') + ' с' : 'первая'}</i></div>`;
  }).join('');
  $('res-bets').innerHTML = BET_KEYS.filter((k) => bets[k]).map((k) => {
    const w = isWin(k, outcome);
    return `<div class="rb ${w ? 'win' : 'lose'}"><span>№${CARS[+k[1]].num} ${betName(k)}, ${bets[k].toLocaleString('ru-RU')} × ${oddsFor(card, k).toFixed(2)}</span><b>${w ? '+' + fmt(result.wins[k]) : 'мимо'}</b></div>`;
  }).join('');
  const r = $('res-total');
  const net = round2(result.total - total());
  r.className = net > 0 ? 'plus' : '';
  r.innerHTML = result.total > 0 ? `Выплата ${fmt(result.total)}<small>${net > 0 ? 'в плюсе на ' + fmt(net) : net < 0 ? 'в минусе на ' + fmt(-net) : 'ставка вернулась'}</small>` : `Ставка не сыграла<small>в минусе на ${fmt(-net)}</small>`;
  $('result').hidden = false;
  document.body.classList.add('over');
  fit();
  if (result.total > 0) sfx.coins(result.total > total() ? 14 : 6);
  updateUI();
}

let lastOrder = '', towerT = 0;
function drawPylon(list) {
  const lead = plan ? Math.max(0, plan.standings(t)[0].s) : 0;
  world.pylon.draw(plan && lead >= TOTAL ? 'ФИНИШ' : `${Math.min(LAPS, Math.floor(lead / LAP) + 1)}/${LAPS}`, list.map(({ i, out }) => ({ ...CARS[i], out })));
}
function updateTower(force) {
  const st = plan.standings(t);
  const lead = st[0].s, lap = Math.min(LAPS, Math.max(1, Math.floor(lead / LAP) + 1));
  $('lap').textContent = lead >= TOTAL ? 'Финиш' : lap === LAPS ? 'Последний круг' : `Круг ${lap} из ${LAPS}`;
  st.forEach((x, k) => {
    const li = $('stand').querySelector(`[data-i="${x.i}"]`);
    li.style.top = k * 38 + 'px';
    li.classList.toggle('out', x.out);
    li.firstChild.textContent = k + 1;
    li.lastChild.textContent = x.out ? 'авария' : k === 0 ? (t > 0 ? 'лидер' : '') : t < 1 ? '' : '+' + (x.cross < Infinity ? x.cross - st[0].cross : Math.max(0, lead - x.s) / V).toFixed(2).replace('.', ',');
  });
  const key = lap + (lead >= TOTAL) + st.map((x) => x.i + '' + x.out).join();
  if (key !== lastOrder || force) { lastOrder = key; drawPylon(st); }
  drawMap();
}
function drawMap() {
  const g = $('map').getContext('2d'), k = 0.68;
  const X = (x) => 150 + x * k, Z = (z) => 85 + z * k;
  g.clearRect(0, 0, 300, 170);
  const path = () => { g.beginPath(); for (let i = 0; i <= 80; i++) { trackAt((i / 80) * LAP, 0, T); i ? g.lineTo(X(T.x), Z(T.z)) : g.moveTo(X(T.x), Z(T.z)); } };
  path(); g.strokeStyle = '#0b1f4a'; g.lineWidth = 17; g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = 9; g.stroke();
  trackAt(0, 0, T); g.fillStyle = '#d3141d'; g.fillRect(X(T.x) - 2, Z(T.z) - 9, 4, 18);
  // отрывы на схеме растянуты втрое, иначе точки сливаются
  const lead = Math.max(...pose.map((p) => (p.wreck ? -1e9 : p.s ?? 0)));
  for (const i of [2, 1, 0]) {
    trackAt(pose[i].wreck ? pose[i].s : lead - (lead - (pose[i].s ?? 0)) * 3, pose[i].lat ?? 0, T);
    g.beginPath(); g.arc(X(T.x), Z(T.z), 9, 0, 7); g.fillStyle = CARS[i].css; g.fill(); g.lineWidth = 3; g.strokeStyle = '#0b1f4a'; g.stroke();
    if (pose[i].wreck) { g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(X(T.x) - 5, Z(T.z) - 5); g.lineTo(X(T.x) + 5, Z(T.z) + 5); g.moveTo(X(T.x) + 5, Z(T.z) - 5); g.lineTo(X(T.x) - 5, Z(T.z) + 5); g.stroke(); }
  }
}

// ================= Частицы =================
const _v = new THREE.Vector3(), _p = new THREE.Vector3();
const rnd = (a) => (Math.random() - 0.5) * a;
function spark(p, vel, color, k) {
  _p.copy(p).add(_v.set(rnd(1.6), 0.4 + Math.random() * 0.5, rnd(1.6)));
  fire.add(_p, _v.set(vel.x * 0.5 * Math.random() + rnd(16) * k, 2 + Math.random() * 9 * k, vel.z * 0.5 * Math.random() + rnd(16) * k), { color, size: 0.16 + Math.random() * 0.2, grow: -0.08, life: 0.4 + Math.random() * 0.8, alpha: 1, spark: true, g: 14, drag: 0.5, floor: p.y - 0.6 });
}
function dust(p, vel) { _p.copy(p).add(_v.set(rnd(2), 0.2, rnd(2))); smoke.add(_p, _v.set(vel.x * 0.25 + rnd(5), 1 + Math.random() * 3, vel.z * 0.25 + rnd(5)), { color: 0xa08a62, size: 1.4, grow: 3.4, life: 1.1 + Math.random(), alpha: 0.5, drag: 1.2 }); }
function tireSmoke(p, vel, a = 0.4) { _p.copy(p).add(_v.set(rnd(1.4), 0.25, rnd(1.4))); smoke.add(_p, _v.set(vel.x * 0.2 + rnd(2), 0.6 + Math.random(), vel.z * 0.2 + rnd(2)), { color: 0xe6e7e8, size: 1.2, grow: 4, life: 0.9 + Math.random() * 0.8, alpha: a, drag: 1.5 }); }
const CONF = CARS.map((c) => c.hex).concat(0xffffff);
function confetti(T) { bits.add(_p.set(T.x + rnd(14), 9 + Math.random() * 9, T.z + rnd(26)), _v.set(rnd(9), 2 + Math.random() * 5, rnd(9)), { color: CONF[Math.floor(Math.random() * 4)], size: 0.2 + Math.random() * 0.2, grow: 0, spark: true, life: 3 + Math.random() * 3, alpha: 1, g: 3, drag: 1.1, floor: 0.4 }); }

let emit = 0;
function effects(dt) {
  emit += dt * (LOW ? 24 : 45);
  const n = Math.min(4, Math.floor(emit)); emit -= Math.floor(emit);
  for (let k = 0; k < n; k++) for (let i = 0; i < 3; i++) {
    const p = pose[i], w = plan.wreck[i];
    if (p.wreck) {
      const x = t - w.t;
      if (x < w.hit) tireSmoke(p.pos, p.vel);
      else if (p.v > 3 && p.h < 0.4) { if (p.lat > IN) { if (k % 2) spark(p.pos, p.vel, 0xffb65c, 0.5); } else dust(p.pos, p.vel); }
      if (x > w.hit && Math.random() < (x < 6 ? 0.75 : 0.4)) smoke.add(_p.copy(p.pos).add(_v.set(rnd(1), 0.5, rnd(1))), _v.set(rnd(1) + 1.2, 2.5 + Math.random() * 1.8, rnd(1)), { color: w.fire ? 0x26262a : 0x9a9c9f, size: 1.3, grow: 2.6, life: 1.8 + Math.random(), alpha: 0.5, drag: 0.4 });
      if (w.fire && x > 1.2) fire.add(_p.copy(p.pos).add(_v.set(rnd(1.6), 0.1 + Math.random() * 0.5, rnd(1.6))), _v.set(rnd(0.8) + 0.4, 2 + Math.random() * 2.5, rnd(0.8)), { flame: true, size: 1.1 + Math.random() * 0.7, grow: 0.3, life: 0.45 + Math.random() * 0.45, alpha: 0.85, drag: 0.3 });
    } else if (p.donut > 0.1 || p.slip > 0.25 || (t < 1.6 && t > 0 && state === 'race')) {
      _v.copy(p.fwd).multiplyScalar(-1.4); tireSmoke(_p.copy(p.pos).add(_v).clone(), p.vel, p.donut ? 0.5 : 0.35);
    } else if (t > FINISH_T && p.v > 8 && p.v < V * 0.8 && k % 2) tireSmoke(p.pos, p.vel, 0.12);
  }
  for (const list of debris) for (const d of list) {
    if (!d.o.visible) continue;
    d.live -= dt;
    d.v.y -= 16 * dt;
    d.o.position.addScaledVector(d.v, dt);
    d.o.rotation.x += d.w.x * dt; d.o.rotation.y += d.w.y * dt; d.o.rotation.z += d.w.z * dt;
    const f = groundAt(d.o.position) + d.r;
    if (d.o.position.y < f) { d.o.position.y = f; d.v.y = Math.abs(d.v.y) * (d.wheel ? 0.55 : 0.3); const q = d.wheel ? 0.9 : 0.6; d.v.x *= q; d.v.z *= q; d.w.multiplyScalar(0.6); if (d.v.length() < 0.6) { d.v.set(0, 0, 0); d.w.set(0, 0, 0); } }
  }
}
// высота полотна под точкой: обратное преобразование к овалу
function groundAt(p) {
  const cx = Math.max(-HALF, Math.min(HALF, p.x)), dx = p.x - cx, lat = Math.hypot(dx, p.z) - R;
  if (lat < IN || lat > OUT) return 0;
  const a = Math.atan2(dx, p.z);                       // 0 — главная прямая, π — задняя
  const s = Math.abs(dx) < 1e-6 ? (p.z > 0 ? cx + HALF : 2 * HALF + Math.PI * R + (HALF - cx)) : dx > 0 ? 2 * HALF + a * R : 4 * HALF + Math.PI * R + (a + Math.PI) * R;
  return trackAt(s - 40, lat, T2).y;                   // s=0 соответствует линии старта (x = −80)
}

// ================= Машины на трассе =================
const mB = new THREE.Matrix4(), qB = new THREE.Quaternion(), qR = new THREE.Quaternion(), X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
const AY = new THREE.Vector3(0, 1, 0), AZ = new THREE.Vector3(0, 0, 1);
function placeCars(dt) {
  for (let i = 0; i < 3; i++) {
    const c = cars[i], p = pose[i];
    const px = p.pos ? _p.copy(p.pos) : null;
    if (plan) plan.sample(i, t, p);
    else { const k = grid.indexOf(i); Object.assign(p, { s: [-7, -14, -21][k], lat: [-3.6, 2.4, -3.6][k], yaw: 0, roll: 0, h: 0, v: 0, slip: 0, donut: 0, wreck: false }); }
    trackAt(p.s, p.lat, T);
    const cb = Math.cos(T.bank), sb = Math.sin(T.bank);
    Z.set(T.fx, 0, T.fz); X.set(-T.nx * cb, -sb, -T.nz * cb); Y.crossVectors(Z, X);
    qB.setFromRotationMatrix(mB.makeBasis(X, Y, Z)).multiply(qR.setFromAxisAngle(AY, p.yaw)).multiply(qR.setFromAxisAngle(AZ, p.roll));
    c.pivot.quaternion.copy(qB);
    // центр кузова приподнимается, когда машина на боку или на крыше
    const lift = Math.max(0.7, 0.7 * Math.abs(Math.cos(p.roll)) + 0.98 * Math.abs(Math.sin(p.roll)));
    c.pivot.position.set(T.x, T.y, T.z).addScaledVector(Y, lift).add(_v.set(0, p.h, 0));
    p.pos ??= new THREE.Vector3(); p.vel ??= new THREE.Vector3(); p.fwd ??= new THREE.Vector3();
    if (px && dt > 0) p.vel.subVectors(c.pivot.position, px).divideScalar(dt); else p.vel.set(0, 0, 0);
    if (p.vel.length() > 200) p.vel.set(0, 0, 0);
    p.pos.copy(c.pivot.position);
    c.blob.position.set(T.x, T.y, T.z).addScaledVector(Y, 0.02); c.blob.quaternion.copy(qB); if (p.roll) c.blob.quaternion.multiply(qR.setFromAxisAngle(AZ, -p.roll));
    c.blob.material.opacity = 1 / (1 + p.h * 1.6);
    c.spin(p.v > 22 || p.donut > 0.3);
    p.fwd.set(0, 0, 1).applyQuaternion(qB);
    // подвеска, дрожь, колёса
    c.body.position.y = -0.7 + (p.v > 5 && !p.wreck ? Math.sin(time * 41 + i * 2) * 0.008 : 0);
    c.body.rotation.x = plan && t < 4 && !p.wreck ? -0.02 * Math.min(1, t * 2) * (1 - t / 4) : 0;
    const turn = 5.1 / R * (T.bank > 0.25 ? 1 : 0);
    for (const w of c.wheels) {
      w.w.rotation.x += (p.v / 0.345) * dt * w.side * (p.donut ? 0 : 1) + (p.donut ? 40 * dt * w.side : 0);
      if (w.front) w.steer.rotation.y = (w.side > 0 ? 0 : Math.PI) + (p.wreck ? 0.35 : turn - p.yaw * (p.donut ? 0 : 1));
    }
  }
}

// ================= Камера =================
let W = 1, H = 1, narrow = false, shot = null, shake = 0, cutI = 0;
const cp = new THREE.Vector3(), ct = new THREE.Vector3();
const at = (s, lat, y, out) => { trackAt(s, lat, T); return out.set(T.x, T.y + y, T.z); };
function fit() {
  W = innerWidth; H = innerHeight;
  renderer.setPixelRatio(PR); renderer.setSize(W, H, false);
  camera.aspect = W / H;
  narrow = W / H < 0.9;
  const pad = state === 'bet' ? $('panel').offsetHeight : 0;
  const res = !$('result').hidden;                     // карточка итогов справа (на телефоне — снизу)
  camera.setViewOffset(W, H, res && !narrow ? 190 : 0, res && narrow ? H * 0.17 : pad / 2 - (pad ? 20 : 0), W, H);
}
addEventListener('resize', () => { fit(); renderHistory(); });

const AUTO = ['chase', 'heli', 'side', 'front', 'turn', 'heli', 'chase', 'side'];
function pickShot() {
  if (shot && t < shot.until) return;
  const left = FINISH_T - t;
  if (left < 0.75) { shot = { mode: 'finish', until: 1e9 }; return; }
  if (left < 5.5) { shot = { mode: 'chase', until: FINISH_T - 0.75 }; return; }
  shot = { mode: AUTO[cutI++ % AUTO.length], until: Math.min(t + 5.2, FINISH_T - 5.4) };
  if (shot.until - t < 2) shot.until = FINISH_T - 5.4;
}
function updateCamera(dt) {
  let fov = 42;
  const wide = narrow ? 1.45 : 1;
  if (state === 'bet') {
    const a = Math.sin(time * 0.16) * 3;
    at(3.5 + a * 0.5, -9 + a, narrow ? 4.4 : 2.7, cp); at(-14, -0.6, narrow ? 0.3 : 0.6, ct);
    fov = narrow ? 66 : 44;
  } else if (state === 'lights') {
    at(10 - lightsT * 2.2, -4.5, 2.2 + lightsT * 0.5, cp); at(-14, -0.6, 1.4, ct); fov = narrow ? 62 : 46;
  } else {
    const alive = [0, 1, 2].filter((i) => !pose[i].wreck);
    const ss = alive.map((i) => pose[i].s), sMax = Math.max(...ss), sMin = Math.min(...ss), mid = (sMax + sMin) / 2, span = sMax - sMin;
    if (state === 'race') pickShot();
    let mode = shot?.mode || 'finish', win = pose[plan.winner];
    const locked = CAMS[camI][0];
    if (locked !== 'auto' && t < FINISH_T + 0.3) mode = locked;
    if (t > FINISH_T + 2.6) mode = 'winner';
    if (mode === 'chase') { at(sMin - 11 * wide, -1.5, 4 + span * 0.12 * wide, cp); at(sMin + 13 + span * 0.5, -0.5, 0.4, ct); fov = narrow ? 64 : 50; }
    else if (mode === 'heli') { at(mid - 12, -30 * wide, 17 * wide + span * 0.3, cp); at(mid + 3, 0, 0, ct); fov = 40 + span * 0.35; }
    else if (mode === 'side') { at(mid + 7, -14.5 - span * 0.45 * wide - (narrow ? 8 : 0), 1.9, cp); at(mid - 1, 0, 0.9, ct); fov = 46; }
    else if (mode === 'front') { at(sMax + 13 * wide, -4.5, 2.4 + span * 0.05, cp); at(mid - 3, -0.6, 0.6, ct); fov = narrow ? 60 : 44; }
    else if (mode === 'turn') {
      // стационарная камера у бровки: пролёт машин мимо
      shot.s ??= sMax + V * 2.7;
      at(shot.s, -13, 3.4, cp); at(mid, -0.5, 0.6, ct); fov = THREE.MathUtils.clamp(2 * Math.atan((9 + span * 0.7) * wide / Math.max(8, cp.distanceTo(ct))) * 57.3 * 0.8, 14, 62);
    } else if (mode === 'board') {
      const i = plan.standings(t).filter((x) => !x.out).at(-1).i, p = pose[i];
      cp.copy(p.pos).addScaledVector(p.fwd, -0.3).add(_v.set(0, 1.05, 0)); ct.copy(p.pos).addScaledVector(p.fwd, 16); ct.y += 0.1; fov = narrow ? 80 : 66;
    } else if (mode === 'wreck') {
      const p = pose[shot.car], w = plan.wreck[shot.car], x = t - w.t;
      const a = w.side > 0 ? -15 : 3;
      at(p.s + 11 - x * 1.5, a, 3.4 + x * 0.35, cp); ct.copy(p.pos); ct.y += 0.3; fov = narrow ? 58 : 46;
      if (w.side > 0 && x > 1.7) at(p.s + 11 - x * 1.5, -15 + (x - 1.7) * 5, 3.4 + x * 0.35, cp);
      // обломки катятся к камере — отъезжаем, чтобы машина не закрыла весь кадр
      _v.subVectors(cp, p.pos); const d = Math.hypot(_v.x, _v.z), min = narrow ? 13 : 9.5;
      if (d < min) { if (d < 0.1) _v.set(p.fwd.x, 0, p.fwd.z); _v.y = 0; _v.setLength(min); cp.x = p.pos.x + _v.x; cp.z = p.pos.z + _v.z; cp.y = Math.max(cp.y, p.pos.y + 3); }
    } else if (mode === 'finish') {
      const q = sMax - TOTAL;                          // до линии (−) или после неё (＋)
      at(15, -10.5, 2.4, cp); at(q > 0 ? q * 0.9 : Math.max(q, -70) * 0.75, -0.5, 1.2, ct); fov = narrow ? 64 : 48;
    }
    else { const a = (t - FINISH_T) * 0.22 + 0.4; at(win.s, win.lat, 0, ct); ct.copy(win.pos); cp.set(ct.x + Math.cos(a + 2.2) * 14 * wide, ct.y + 5.5, ct.z - Math.abs(Math.sin(a + 0.4)) * 11 * wide - 3); fov = 44; }
  }
  shake = Math.max(0, shake - dt * 1.4);
  if (shake > 0) cp.add(_v.set(rnd(0.5), rnd(0.5), rnd(0.5)).multiplyScalar(shake * shake));
  cp.y = Math.max(cp.y, 0.5);
  camera.position.copy(cp); camera.lookAt(ct);
  camera.fov = fov; camera.updateProjectionMatrix();
  const k = (H * PR) / (2 * Math.tan((fov * Math.PI) / 360));
  for (const s of [smoke, fire, bits]) s.mat.uniforms.k.value = k;
  sun.target.position.copy(state === 'race' && shot?.mode === 'wreck' ? pose[shot.car].pos : ct);
  sun.position.copy(sun.target.position).addScaledVector(SUN, 120);
}

// ================= Главный цикл =================
function step(real) {
  const dt0 = Math.min(real, 0.05) * TS;
  time += dt0;
  let dt = 0;
  if (state === 'lights') {
    const was = Math.floor(lightsT / 0.8); lightsT += dt0;
    const now = Math.floor(lightsT / 0.8), el = $('lights');
    el.className = 'show';
    [...el.children].forEach((x, i) => x.classList.toggle('on', i < now));
    world.lights.forEach((m, i) => m.color.set(i < now ? 0xff2d20 : 0x2a0b0b));
    if (now !== was && now <= 3) sfx.beep(false);
    if (now >= 4) { state = 'race'; el.classList.add('go'); world.lights.forEach((m) => m.color.set(0x2dff6e)); sfx.beep(true); }
  }
  if (state === 'race' || state === 'done') {
    const target = t < slowUntil ? 0.32 : fast && t < FINISH_T - 1 ? 3 : 1;
    slow += (target - slow) * Math.min(1, dt0 * 9);
    dt = dt0 * slow; t += dt;
    if (t > 0.8) $('lights').className = '';
  }
  placeCars(dt);
  while (plan && state !== 'lights' && evI < plan.events.length && plan.events[evI].t <= t) onEvent(plan.events[evI++]);
  if (state === 'race' && t > FINISH_T + 3.4) finish();
  if (plan && state !== 'lights') { effects(dt); towerT -= dt0; if (towerT <= 0 && t < END_T) { towerT = 0.1; updateTower(); } }
  smoke.update(dt); fire.update(dt); bits.update(dt);
  if (bannerT > 0) { bannerT -= dt0; if (bannerT <= 0) $('banner').classList.remove('show'); }
  const ba = time * 0.02; world.blimp.position.set(Math.cos(ba) * 150, 88, Math.sin(ba) * 110 - 20); world.blimp.rotation.y = -ba - Math.PI / 2;
  updateCamera(dt0);
  sfx.engines(pose.map((p) => {
    const d = camera.position.distanceTo(p.pos), run = p.wreck ? 0 : 1;
    return { v: state === 'lights' ? 0.25 + 0.15 * Math.sin(time * 9 + d) : Math.min(1, (p.v || 0) / V) || (p.donut ? 0.8 : 0), g: state === 'bet' ? 0 : run * Math.min(1, 14 / (d + 4)) };
  }), state === 'race' ? (t > FINISH_T - 5 || shake > 0 ? 1 : 0.4) : state === 'bet' ? 0.12 : 0.6);
}
// ================= Бережный режим =================
// Не больше 60 кадров в гонке (на 120-герцовых экранах лишние пропускаются) и 30 — на экране ставок и итогов.
// Если устройство не успевает или нагрелось, чёткость понижается ступенями.
let last = performance.now(), paused = false, drawn = 0, ema = 16.7, slowFor = 0, lastDrop = null;
function govern(ms) {
  if (state !== 'race' || ms > 250) { slowFor = 0; ema = 16.7; return; }
  ema += (ms - ema) * 0.05;
  slowFor = ema > 20.5 ? slowFor + ms : 0;
  if (slowFor < 1500 || PR <= 1) return;
  slowFor = 0;
  // прошлое понижение не помогло (например, режим энергосбережения держит 30 кадров) — вернуть чёткость и не трогать
  if (lastDrop && ema > lastDrop.ema * 0.93) { if (lastDrop.stop == null) { PR = lastDrop.pr; lastDrop.stop = 0; fit(); } else if ((lastDrop.stop += 1500) > 20000) lastDrop = null; return; }
  lastDrop = { ema, pr: PR };
  PR = Math.max(1, PR * 0.85); fit();
}
function tick(now) {
  requestAnimationFrame(tick);
  if (paused) return;
  const gap = state === 'race' || state === 'lights' ? 1000 / 60 : 1000 / 30;
  if (now - drawn < gap - 3) return;
  drawn = now;
  const ms = now - last; last = now;
  govern(ms);                          // до отрисовки: смена размера очищает холст
  step(ms / 1000);
  renderer.render(scene, camera);
}
newRound();
setTimeout(fit, 300);
renderer.compile(scene, camera);
$('loading').remove();
requestAnimationFrame(tick);

window.__oval = {
  start, place, newRound, fit,
  get state() { return state; }, get t() { return t; }, get plan() { return plan; }, get balance() { return store.balance; }, get info() { return renderer.info.render; },
  get cardNow() { return card; }, get result() { return result; }, get outcome() { return outcome; }, get shot() { return shot; },
  pause(v) { paused = v; last = performance.now(); },
  run(sec, h = 1 / 30) { for (let x = 0; x < sec; x += h) step(h); renderer.render(scene, camera); },
  runTo(to, h = 1 / 30) { for (let k = 0; t < to && k < 9000; k++) step(h); renderer.render(scene, camera); },
  setCam(i) { camI = i; }, view(p, l, f = 45) { camera.position.set(...p); camera.lookAt(...l); camera.fov = f; camera.clearViewOffset(); camera.updateProjectionMatrix(); renderer.render(scene, camera); },
  get pr() { return PR; }, govern,
  pose, scene,
};
