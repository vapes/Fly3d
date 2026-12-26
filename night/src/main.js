import * as THREE from 'three';
import { CHIPS} from '../../oval/src/game.js';
import { BET_KEYS, cleanBets, SPECIAL, MAX_BET, combos, carOf, known } from './bets.js';
import { playRace, setRules, LAPS, FINISH_T, END_T, TOTAL, V, GRID, STAGGER } from '../../oval/src/race.js';
import { trackAt, LAP, OUT, IN, R, HALF } from '../../oval/src/track.js';
import { loadTextures } from '../../oval/src/world.js';
import { Sound } from './sound.js';
import { loadCar } from './car.js';
import { createStage, poseMatrix, CS, WHEEL_R } from './stage.js';
import { connect, clock, loadReplay } from './net.js';
import { keepAwake, fullscreenOnTap, copy } from './screen.js';
import { RULES, clean, tidy, face, HOUSE, NAME_MAX, MODELS, PAINTS, LIGHTS, FINISH, LIVERY, WINGS, RIMS, GLOWS } from './config.js';

// ?seed= — повторяемые заезды, ?low — облегчённая графика, ?scale= — чёткость, ?stream — эфир без кнопок, ?replay= — повтор гонки
const QS = new URLSearchParams(location.search), $ = (id) => document.getElementById(id);
const LOW = QS.has('low') || /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const FORCED = QS.get('seed'), STREAM = QS.has('stream');
if (STREAM) document.body.classList.add('stream');
const report = (s) => { $('fault').hidden = false; $('fault').textContent = s; };
const [tex, model] = await Promise.all([loadTextures(), loadCar(), ...['700 40px Oswald', 'italic 700 40px Oswald'].map((f) => document.fonts.load(f, 'ОВАЛ 7').catch(() => {}))])
  .catch((e) => { $('loading').textContent = 'Не удалось загрузить игру. Обновите страницу.'; throw e; });

// ================= Состояние =================
const fmt = (v) => v.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (v) => Math.round(v * 100) / 100;
const KEY = 'night3d.v1';
let store = {};                  // в браузере остаются только машина и удобства; баланс, ставки и история — на сервере
try { store = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { store = {}; }
store.chip = CHIPS.includes(store.chip) ? store.chip : 25;
store.last = cleanBets(store.last) ?? {};
store.car = clean(store.car);
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch { /* приватный режим */ } };

let state = 'bet';               // bet → lights → race → done
let round = null, race = null, result = null, balance = 0, history = [], seq = 0;   // последнее, что сообщил сервер
let bets = {}, slot = null, card, plan = null, grid = [0, 1, 2];
let tape = null;                 // повтор по ссылке: гонка идёт без сервера, ставок и баланса
let time = 0, t = 0, wall = 0, evI = 0, slow = 1, resultShown = false;
const sfx = new Sound();
{ // гонки идут сами, поэтому до первого нажатия звуки не копим: браузер проиграл бы их потом все разом
  const ensure = sfx.ensure.bind(sfx), ua = navigator.userActivation; sfx.ensure = () => (ua && !ua.hasBeenActive ? null : ensure()); }
let CARS = [], my = -1;          // my — какая из трёх машин своя, −1 если своей в заезде нет
const setTeam = (list, mine = -1) => { my = mine; CARS = list.map((c, i) => face(c, i === mine)); };
const inGarage = () => [store.car, HOUSE[1], HOUSE[2]];   // в гараже своя машина стоит на первом месте
setTeam(HOUSE);
const stage = createStage({ canvas: $('scene'), tex, model, colors: HOUSE, low: LOW, report });
const { camera, pcam, world, cars, debris, smoke, flame: fire, bits, renderer } = stage;
const SCALE_MAX = Number(QS.get('scale')) || (LOW ? 1 : Math.min(devicePixelRatio, 1.5)); stage.scale = SCALE_MAX;
CARS.forEach((c, i) => stage.paintDebris(i, c.hex));
const pose = [{}, {}, {}], T = {}, T2 = {};
const total = () => round2(Object.values(bets).reduce((a, b) => a + b, 0));

// ================= Сервер =================
// Игра ничего не решает сама: открывает ставки, начинает гонку и платит по сообщениям сервера.
let vt = Date.now();             // ручное время для проверок (?hold)
const HOLD = QS.has('hold'), local = HOLD ? () => vt : clock;
let ahead = 0;                   // на сколько часы сервера впереди наших
const now = () => local() + ahead;
const legacy = store.balance != null ? { balance: round2(store.balance + (store.pending || 0)), history: store.history, car: store.car } : { car: store.car };

const mineIn = (list) => { const i = list.findIndex((x) => x.mine); return i < 0 ? null : i; };
const incoming = {
  hello(m) {
    ahead = m.now - local(); balance = m.balance; history = m.history; round = m.round; race = m.race; result = m.result; bets = m.bets; slot = mineIn(round.cars);
    net.send({ type: 'car', car: store.car }); offline(false); follow();
  },
  round(m) { round = m.round; race = null; result = null; bets = {}; slot = null; if (!garage) follow(); },
  cars(m) { round.cars = m.cars; if (state === 'bet' && !garage) { dress(m.cars); renderCards(); updateUI(); } },
  bets(m) {
    if (m.seq !== seq) return;   // уже отправлены более новые ставки
    bets = m.bets; slot = m.slot; balance = m.balance; if (!m.ok) banner('Ставка не принята', 'bad', 1.6); updateUI();
  },
  race(m) {
    race = m.race; balance = race.balance; bets = race.bets; slot = mineIn(race.cars); if (total() > 0) { store.last = { ...bets }; store.lastSlot = slot; save(); }
    if (garage) updateUI(); else follow();
  },
  result(m) {
    result = m.result; balance = result.balance; history = result.history;
    if (garage) { if (result.stake) banner(result.total ? `Ставка сыграла: +${fmt(result.total)}` : 'Ставка не сыграла', result.total ? 'flag' : 'bad', 3); updateUI(); }
  },
  balance(m) { balance = m.balance; updateUI(); },
};
const offline = (v) => { $('offline').hidden = !v; };

// машины заезда: свою в гараже видно сразу, остальные — как прислал сервер
function dress(list) {
  const c = list.map((x) => clean(x.mine && !race ? store.car : x.car)); setTeam(c, list.findIndex((x) => x.mine));
  c.forEach((v, i) => { cars[i].apply(v); stage.paintDebris(i, CARS[i].hex); });
}
function clearScene() {
  plan = null; t = 0; wall = 0; slow = 1; resultShown = false; shot = null; bannerT = 0; $('banner').classList.remove('show');
  cars.forEach((c) => { c.repair(); }); debris.flat().forEach((d) => { d.o.visible = false; });
  smoke.clear(); fire.clear(); bits.clear(); stage.fire.intensity = 0; cutNow = true;
  document.body.classList.remove('racing', 'over'); $('result').hidden = true; $('lights').className = '';
  world.lights.forEach((m) => m.color.set(0x2a0b0b));
}
// показать то, что сейчас происходит на сервере: ставки или гонку с нужной секунды
function follow() {
  clearScene(); if (round.id != null || race) sfx.preload(race?.id ?? round.id); state = 'bet'; card = round.card; grid = round.grid; dress(race ? race.cars : round.cars);
  if (race) watch(); else { setRules(RULES); renderCards(); renderHistory(); updateUI(); drawPylon(grid.map((i) => ({ i }))); }
}

// ================= Интерфейс =================
const vars = (c) => `--c:${c.css};--ink:${c.ink}`;
const num = (c) => `<span class="num" style="${vars(c)}">${c.num}</span>`;
const title = (i) => `№${CARS[i].num} «${CARS[i].name}»`;
const NAMES = { all: ['Все доедут', 'Все доедут'], two: ['Сойдут две', 'Сойдут две'], pile: ['Столкновение', 'Столкновение'], hurt: ['Победит пострадавшая', 'Победит битая'] };      // полное и короткое, для телефона
const betName = (k) => (NAMES[k] ? NAMES[k][0] : k[0] === 'c' ? `первая, а №${CARS[+k[2]].num} сойдёт` : k[0] === 'w' ? 'придёт первой' : 'финиширует');
const betOn = (i) => BET_KEYS.some((k) => carOf(k) === i && bets[k]);
let combo = false;               // что на карточках: ставки на машину или комбо и события
const betBtn = (k, label) => `<button class="bet" data-k="${k}"><span>${label}</span><b>x${card.odds[k].toFixed(2)}</b><em></em></button>`;
function showCombo(v) { combo = v; sfx.click(); renderCards(); updateUI(); shownSec = null; }
[...$('bet-tabs').children].forEach((b, i) => { b.onclick = () => showCombo(!!i); });
function renderCards() {
  const old = document.activeElement, focus = $('cards').contains(old) ? (old.dataset.k ? `[data-k="${old.dataset.k}"]` : `[data-slot="${old.dataset.slot}"]`) : null;
  [...$('bet-tabs').children].forEach((b, i) => b.setAttribute('aria-pressed', combo === !!i)); document.body.classList.toggle('combo', combo);
  $('cards').innerHTML = CARS.map((c, i) => `<section class="car ${c.mine ? 'mine' : ''}" style="${vars(c)}">
    <header><b>${c.num}</b><span>${c.name}${c.mine ? '<small>ваша</small>' : ''}</span></header>
    ${combo ? `<p>придёт первой, а</p><div class="bets">${combos(i).map((k) => betBtn(k, `№${CARS[+k[2]].num} сойдёт`)).join('')}</div></section>` : `<div class="bets">${betBtn('w' + i, 'Придёт первой')}${betBtn('s' + i, 'Финиширует')}</div>
    <button class="swap" data-slot="${i}" ${round.cars[i].taken ? 'disabled' : ''}>${round.cars[i].taken ? 'Место занято' : c.mine ? 'Убрать мою' : 'Заменить на мою<small></small>'}</button></section>`}`).join('') + (combo ? `<div id="special">${SPECIAL.map((k) => betBtn(k, `<i>${NAMES[k][0]}</i><i>${NAMES[k][1]}</i>`)).join('')}</div>` : '');
  for (const b of $('cards').querySelectorAll('.swap')) b.onclick = () => (slot === +b.dataset.slot ? withdraw() : enter(+b.dataset.slot));
  if (focus) $('cards').querySelector(focus)?.focus();
  for (const b of $('cards').querySelectorAll('.bet')) {
    b.addEventListener('click', () => place(b.dataset.k));
    b.addEventListener('contextmenu', (e) => { e.preventDefault(); if (state !== 'bet') return; if (slot != null && ['w' + slot, 's' + slot].includes(b.dataset.k)) withdraw(); else { delete bets[b.dataset.k]; sendBets(); } });
  }
}
const CHIP_CSS = { 1: '#7b8696', 5: '#d92a26', 25: '#1f8a4c', 100: '#22262d', 500: '#7a35b8' };
$('chips').innerHTML = CHIPS.map((v) => `<button class="chip" data-v="${v}" style="--k:${CHIP_CSS[v]}" aria-label="Фишка ${v}">${v}</button>`).join('');
for (const b of $('chips').children) b.addEventListener('click', () => { store.chip = +b.dataset.v; save(); sfx.click(); updateUI(); });

function place(k) {
  if (state !== 'bet') return;
  const left = Math.floor(balance - total()), room = MAX_BET - (bets[k] || 0), add = Math.min(store.chip, left, room);
  if (room <= 0) { banner(`Предел ставки — ${MAX_BET.toLocaleString('ru-RU')}`, 'bad', 1.6); return; }
  if (add <= 0) { banner('Не хватает кредитов', 'bad', 1.4); return; }
  bets[k] = round2((bets[k] || 0) + add);
  sfx.chip(); sendBets();
}
// Заменить машину своей. Вместе с ней ставятся обе ставки: придёт первой и финиширует. При пересадке ставки едут следом
const autoStake = (left, n) => Math.min(store.chip, Math.floor(left / n + 1e-6));      // ставки только целые
function enter(i) {
  if (state !== 'bet' || round.cars[i].taken) return;
  const b = { ...bets };
  if (slot != null) for (const k of ['w', 's']) { b[k + i] = Math.min(MAX_BET, (b[k + i] || 0) + b[k + slot]); delete b[k + slot]; }
  const miss = ['w' + i, 's' + i].filter((k) => !b[k]), left = balance - Object.values(b).reduce((a, v) => a + v, 0), each = autoStake(left, miss.length);
  if (miss.length && !(each > 0)) { banner('Не хватает кредитов на две ставки', 'bad', 1.8); return; }
  for (const k of miss) b[k] = each;
  bets = b; slot = i; sfx.chip(); sendBets();
}
function withdraw() { if (state !== 'bet' || slot == null) return; delete bets['w' + slot]; delete bets['s' + slot]; slot = null; sfx.click(); sendBets(); }
function sendBets() { net.send({ type: 'bets', round: round.id, seq: ++seq, bets, slot }); updateUI(); }
function updateUI() {
  const s = total();
  $('balance').textContent = fmt(race ? balance : balance - s);
  $('stake').textContent = fmt(s);
  $('reset').hidden = !(balance < 1 && !(race && !result && s > 0));
  $('clear').disabled = s <= 0;
  const ls = Object.values(store.last).reduce((a, b) => a + b, 0);
  $('repeat').disabled = !ls || ls > balance;
  for (const b of $('chips').children) b.classList.toggle('sel', +b.dataset.v === store.chip);
  for (const b of document.querySelectorAll('.swap small')) { const i = b.parentNode.dataset.slot, n = ['w' + i, 's' + i].filter((k) => !bets[k]).length, v = n && autoStake(balance - s, n); b.textContent = slot == null && v > 0 ? 'ставка ' + Array(n).fill(v.toLocaleString('ru-RU')).join(' + ') : ''; }
  for (const b of document.querySelectorAll('.bet')) {
    const v = bets[b.dataset.k];
    b.classList.toggle('has', !!v);
    b.querySelector('em').textContent = v ? v.toLocaleString('ru-RU') : '';
  }
  [...$('cards').querySelectorAll('.car')].forEach((e, i) => e.classList.toggle('bet-on', betOn(i)));
  [...$('bet-tabs').children].forEach((b, i) => { const v = BET_KEYS.reduce((a, k) => a + (/^[ws]\d/.test(k) === !i && bets[k] || 0), 0); b.querySelector('em').textContent = v ? v.toLocaleString('ru-RU') : ''; });
}
function renderHistory() {
  $('history').innerHTML = history.length ? '<span>Побеждали</span>' + history.slice(0, innerWidth < 760 ? 6 : 10).map((c) => num(face(clean(c)))).join('') : '';
}
let bannerT = 0;
function banner(text, cls = '', dur = 2) { const b = $('banner'); b.textContent = text; b.className = 'show ' + cls; bannerT = dur; }

$('clear').onclick = () => { if (state !== 'bet') return; bets = {}; slot = null; sfx.click(); sendBets(); };
$('repeat').onclick = () => { if (state !== 'bet') return; bets = { ...store.last }; const i = store.lastSlot ?? null; slot = i != null && !round.cars[i]?.taken && bets['w' + i] && bets['s' + i] ? i : null; sfx.chip(); sendBets(); };
$('reset').onclick = () => { net.send({ type: 'topup' }); sfx.coins(8); };

// ---------- сколько осталось: до закрытия ставок, до следующей гонки
let shownSec = null;
function showTimer() {
  if (tape) return;
  const until = result ? result.nextAt : race ? race.startAt : round.closesAt, left = Math.max(0, (until - now()) / 1000), sec = Math.ceil(left), key = (result ? 'r' : race ? 'g' : 'b') + sec;
  if (!race) $('time-ring').style.strokeDashoffset = 1 - Math.min(1, left / round.lasts);
  if (key === shownSec) return; shownSec = key;
  const hot = !race && sec <= 5; $('timer').classList.toggle('hot', hot);
  if (!race) { $('time-left').textContent = sec; $('time-label').textContent = total() ? 'до старта' : hot ? 'старт без ставки' : 'ваши ставки'; $('timer').style.setProperty('--panel', STREAM ? '0px' : $('panel').offsetHeight + 'px'); if (hot) $('time-left').animate?.([{ transform: 'scale(1.35)' }, { transform: 'none' }], { duration: 350, easing: 'ease-out' }); }
  $('next-in').textContent = `Следующие ставки через ${sec} с`;
  $('g-timer').textContent = result ? `Следующие ставки через ${sec} с` : race ? 'Гонка идёт. Изменения пригодятся в следующей' : `Ставки закроются через ${sec} с`;
  if (hot && !garage && sec > 0) sfx.click();
}
$('rules').onclick = () => { $('rules-modal').hidden = false; $('rules-close').focus(); };
$('rules-close').onclick = () => { $('rules-modal').hidden = true; };
$('rules-modal').onclick = (e) => { if (e.target === $('rules-modal')) $('rules-modal').hidden = true; };
const showMute = () => { $('sound').textContent = sfx.muted ? '🔇' : '🔊'; };
$('sound').onclick = () => { sfx.setMuted(!sfx.muted); showMute(); };
showMute();
const showMusic = () => { $('music').classList.toggle('off', !sfx.musicOn); $('music').setAttribute('aria-pressed', sfx.musicOn); };
$('music').onclick = () => { if (sfx.muted) { sfx.setMuted(false); showMute(); sfx.setMusic(true); } else sfx.setMusic(!sfx.musicOn); showMusic(); };
showMusic();
for (const e of ['click', 'keydown']) addEventListener(e, () => sfx.ensure());      // браузер включает звук только после нажатия
document.addEventListener('visibilitychange', () => sfx.hide(document.hidden));
const CAMS = [['auto', 'авто'], ['mine', 'за моей'], ['heli', 'вертолёт'], ['chase', 'погоня'], ['board', 'с капота']];
let camI = 0;
const cam = () => (my < 0 && CAMS[camI][0] === 'mine' ? CAMS[0] : CAMS[camI]), showCam = () => { $('cam').textContent = 'Камера: ' + cam()[1]; };   // без своей машины «за моей» пропускаем
$('cam').onclick = () => { camI = (camI + 1) % CAMS.length; if (my < 0 && CAMS[camI][0] === 'mine') camI++; showCam(); };
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if (!$('rules-modal').hidden) $('rules-modal').hidden = true; else if (garage) openGarage(false); }
});

// ================= Гараж =================
let garage = false, tab = 0;
const TABS = [['Модель', () => seg('model', 'Кузов', MODELS) + nameRow()], ['Краска', () => sw('paint', 'Цвет кузова', PAINTS) + seg('finish', 'Покрытие', FINISH)],
  ['Рисунок', () => numRow() + seg('livery', 'Раскраска', LIVERY) + sw('light', 'Цвет рисунка', LIGHTS)],
  ['Обвес', () => seg('wing', 'Корма', WINGS) + seg('splitter', 'Сплиттер', ['Нет', 'Есть']) + sw('rim', 'Диски', RIMS) + sw('glow', 'Подсветка днища', GLOWS)]];
const opt = (title, html) => `<div class="opt"><h3>${title}</h3>${html}</div>`, on = (k, i) => `data-k="${k}" data-i="${i}" aria-pressed="${Number(store.car[k]) === i}"`;
const sw = (k, title, list) => opt(title, `<div class="sw">${list.map(([n, c], i) => { const col = c ?? (k === 'rim' ? PAINTS[store.car.paint][1] : null); return `<button type="button" ${on(k, i)} class="${col ? '' : 'none'}" style="--s:${col}" title="${n}" aria-label="${n}"></button>`; }).join('')}</div>`);
const seg = (k, title, list) => opt(title, `<div class="seg">${list.map((n, i) => `<button type="button" ${on(k, i)}>${n}</button>`).join('')}</div>`);
const nameRow = () => opt('Имя', `<div class="numrow"><input id="g-name" class="text" maxlength="${NAME_MAX}" autocomplete="off" spellcheck="false" enterkeyhint="done" value="${store.car.name}" aria-label="Имя машины"></div>`);
const numRow = () => opt('Номер', `<div class="numrow"><button type="button" data-n="-1" aria-label="Меньше">−</button><input id="g-num" inputmode="numeric" maxlength="2" value="${store.car.num}" aria-label="Номер машины"><button type="button" data-n="1" aria-label="Больше">+</button></div>`);
function drawGarage() {
  $('tabs').innerHTML = TABS.map(([n], i) => `<button type="button" role="tab" aria-selected="${i === tab}">${n}</button>`).join('');
  [...$('tabs').children].forEach((b, i) => { b.onclick = () => { tab = i; sfx.click(); drawGarage(); }; });
  $('opts').innerHTML = TABS[tab][1]();
}
function setCar(patch) { store.car = clean({ ...store.car, ...patch }); save(); net.send({ type: 'car', car: store.car }); if (!garage) return; setTeam(inGarage(), 0); if ('name' in patch) return; cars[0].apply(store.car); stage.paintDebris(0, CARS[0].hex); cutNow = true; }
$('opts').addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return; sfx.click();
  if (b.dataset.n) setCar({ num: String((+store.car.num + +b.dataset.n + 100) % 100) });
  else { const k = b.dataset.k, i = +b.dataset.i; setCar({ [k]: k === 'splitter' ? !!i : i }); }
  const key = b.dataset.k ? `[data-k="${b.dataset.k}"][data-i="${b.dataset.i}"]` : `[data-n="${b.dataset.n}"]`, top = $('opts').scrollTop;
  drawGarage(); $('opts').scrollTop = top; $('opts').querySelector(key)?.focus({ preventScroll: true });
});
$('opts').addEventListener('input', (e) => { if (e.target.id === 'g-name') { if (!e.isComposing) { const v = tidy(e.target.value); if (v !== e.target.value) e.target.value = v; setCar({ name: v }); } return; } if (e.target.id !== 'g-num') return; const v = e.target.value = e.target.value.replace(/\D/g, ''); if (v) setCar({ num: v }); });
$('opts').addEventListener('change', (e) => { if (e.target.id === 'g-num') e.target.value = store.car.num; if (e.target.id === 'g-name') { setCar({ name: e.target.value }); e.target.value = store.car.name; } });
$('opts').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'g-name') e.target.blur(); });
$('g-random').onclick = () => { const r = (a) => Math.floor(Math.random() * a.length); setCar({ num: String(1 + Math.floor(Math.random() * 99)), model: r(MODELS), paint: r(PAINTS), light: r(LIGHTS), finish: r(FINISH), livery: r(LIVERY), wing: r(WINGS), splitter: Math.random() < 0.7, rim: r(RIMS), glow: r(GLOWS) }); sfx.chip(); drawGarage(); };
// Гараж открывается в любой момент: гонка на сервере идёт дальше, а после «Готово» показываем её с текущей секунды
function openGarage(v) {
  if (garage === v) return;
  garage = v; document.body.classList.toggle('garage', v); $('garage-panel').hidden = !v; sfx.click(); shownSec = null;
  if (v) { clearScene(); state = 'bet'; setTeam(inGarage(), 0); cars[0].apply(store.car); stage.paintDebris(0, CARS[0].hex); drawGarage(); updateUI(); } else { follow(); $(race ? 'garage2' : 'garage').focus(); }
}
$('garage').onclick = $('garage2').onclick = () => openGarage(true);
$('g-done').onclick = () => openGarage(false);

// ================= Ход гонки =================
// Гонка идёт по часам сервера: сценарий даёт положение машин в любую секунду, поэтому подключиться можно и посередине
function watch() {
  plan = playRace(race.script); evI = 0; facts = { out: [false, false, false], home: [false, false, false], hurt: [false, false, false], winner: null, pile: false }; lastOrder = ''; wall = (now() - race.startAt) / 1000; state = wall < 0 ? 'lights' : 'race';
  document.body.classList.add('racing');
  $('mybets').innerHTML = BET_KEYS.filter((k) => bets[k]).map((k) => `<div class="tag" data-k="${k}">${carOf(k) == null ? '' : num(CARS[carOf(k)])}<span>${carOf(k) == null ? '' : `<strong>${CARS[carOf(k)].name}</strong> `}${betName(k)}</span><b>${bets[k].toLocaleString('ru-RU')} × ${card.odds[k].toFixed(2)}</b></div>`).join('');
  $('mybets').classList.toggle('many', $('mybets').children.length > 4);
  $('stand').innerHTML = CARS.map((c, i) => `<li data-i="${i}" class="${betOn(i) ? 'bet-on' : ''}"><b></b>${num(c)}<span>${c.name}</span><span class="gap"></span></li>`).join('');
  showCam(); if (wall > 0.5) skipTo(); updateUI(); updateTower(true);
}
// пропустить то, что не увидели (вкладка была скрыта, вошли посреди гонки): последствия есть, взрывов и звуков нет
function skipTo() {
  t = Math.max(0, plan.raceAt(wall)); while (evI < plan.events.length && plan.events[evI].t <= t) onEvent(plan.events[evI++], true);
  smoke.clear(); fire.clear(); bits.clear(); debris.flat().forEach((d) => { d.o.visible = false; }); shot = null; shake = 0; cutNow = true;
}
// что уже видно на трассе: по этому отмечаются сыгравшие и проигравшие ставки
let facts;
function noteFact(e) {
  if (['stall', 'hit', 'bump'].includes(e.type)) facts.out[e.car] = true;
  if (e.type === 'bump') facts.out[e.by] = facts.pile = true;
  if (e.type === 'dent' || e.type === 'spin') facts.hurt[e.car] = true;
  if (e.type === 'cross') { facts.home[e.car] = true; if (e.car === plan.winner) facts.winner = e.car; }
  for (const el of $('mybets').children) { const r = known(el.dataset.k, facts); if (r != null) el.classList.add(r ? 'won' : 'dead'); }
}

const _w = new THREE.Vector3();
function scatter(car, w) {                               // разлетаются колесо и куски кузова
  const p = pose[car];
  debris[car].forEach((d) => {
    if (d.wheel) cars[car].wheels[w.side > 0 ? 1 : 0].visible = false;
    d.o.visible = true; d.live = 6;
    d.o.position.copy(p.pos).add(_v.set(Math.random() - 0.5, 0.8, Math.random() - 0.5));
    d.v.copy(p.vel).multiplyScalar(0.35 + Math.random() * 0.45).add(_v.set(Math.random() * 10 - 5, 5 + Math.random() * 7, Math.random() * 10 - 5));
    d.w.set(Math.random() * 12 - 6, Math.random() * 8 - 4, Math.random() * 12 - 6);
  });
}
function onEvent(e, quiet) {
  const p = pose[e.car]; noteFact(e);
  if (quiet) {
    if (e.type === 'hit') { cars[e.car].crumple(e.car * 3 + race.id); cars[e.car].wheels[plan.wreck[e.car].side > 0 ? 1 : 0].visible = false; }
    if (e.type === 'bump') for (const i of [e.car, e.by]) { cars[i].crumple(i * 3 + race.id); }
    if (e.type === 'dent') cars[e.car].dent(e.car * 3 + race.id);
    if (e.type === 'stall') { cars[e.car].lamps(0.12, 0.1); }
    return;
  }
  if (e.type === 'slip') sfx.screech(0.6);
  if (e.type === 'blow') { sfx.blow(); }
  if (e.type === 'stall') {
    sfx.blow(); cars[e.car].lamps(0.12, 0.1); banner(`Не завелась! ${title(e.car)}`, 'bad', 3);
   
  }
  // отказали тормоза: до самого удара неизвестно, чем кончится
  if (e.type === 'brakes') { sfx.screech(1); banner(`Отказали тормоза! ${title(e.car)}`, 'bad', 1.4); shot = { mode: 'wall', car: e.car, until: t + 3.6 }; }
  if (e.type === 'dent') {
    sfx.crash(); shake = 0.8; cars[e.car].dent(e.car * 3 + race.id); banner(`Удар о стену! ${title(e.car)} едет дальше`, 'bad', 2.6);
    trackAt(p.s, p.lat + 1, T); _w.set(T.x, T.y + 0.5, T.z); for (let i = 0; i < 40; i++) spark(_w, p.vel, 0xffc46a, 1);
    const d = debris[e.car].find((x) => !x.wheel); if (d) { d.o.visible = true; d.live = 6; d.o.position.copy(p.pos); d.v.copy(p.vel).multiplyScalar(0.6).add(_v.set(rnd(4), 7, rnd(4))); d.w.set(rnd(12), rnd(8), rnd(12)); }
  }
  if (e.type === 'nudge') shot = { mode: 'spin', car: e.car, until: t + 5.2 };
  if (e.type === 'spin') { sfx.land(); sfx.screech(1); shake = 0.5; banner(`Толчок! ${title(e.car)} развернуло`, 'bad', 2.6); _w.copy(p.pos).lerp(pose[e.by].pos, 0.5); for (let i = 0; i < 24; i++) spark(_w, p.vel, 0xffc46a, 0.8); }
  // занесло — камера заранее переходит на двоих, чтобы удар было видно
  if (e.type === 'skid') { sfx.screech(1); shot = { mode: 'pile', car: e.car, by: e.by, until: t + 2.5 }; }
  if (e.type === 'bump') {
    sfx.crash(); shake = 1; banner(`Столкновение! №${CARS[e.car].num} и №${CARS[e.by].num}`, 'bad', 3);
    for (const i of [e.car, e.by]) { cars[i].crumple(i * 3 + race.id); scatter(i, plan.wreck[i]); }
    _w.copy(pose[e.car].pos).lerp(pose[e.by].pos, 0.5); for (let i = 0; i < 60; i++) spark(_w, p.vel, 0xffc46a, 1.2);
  }
  if (e.type === 'hit' && plan.wreck[e.car].kind === 'pile') { sfx.land(); shake = Math.max(shake, 0.6); for (let i = 0; i < 20; i++) { spark(p.pos, p.vel, 0xffc46a, 0.9); if (plan.wreck[e.car].side < 0) dust(p.pos, p.vel); } }
  else if (e.type === 'hit') {
    const w = plan.wreck[e.car];
    sfx.crash();
    cars[e.car].crumple(e.car * 3 + race.id);
    banner(`Авария! ${title(e.car)}`, 'bad', 2.6);
   
    shake = 1;
    shot = { mode: 'wreck', car: e.car, until: t + 4.3, seed: Math.random() };
    for (let i = 0; i < 46; i++) spark(p.pos, p.vel, w.side > 0 ? 0xffc46a : 0xc99a5a, 1);
    if (w.side < 0) for (let i = 0; i < 26; i++) dust(p.pos, p.vel);
    scatter(e.car, w);
  }
  if (e.type === 'land') { sfx.land(); shake = Math.max(shake, 0.5); for (let i = 0; i < 14; i++) { spark(p.pos, p.vel, 0xffb050, 0.7); if (i % 2) dust(p.pos, p.vel); } }
  if (e.type === 'cross' && e.car === plan.winner) {
    banner(`Победа! ${title(e.car)}`, 'flag', 3.5);
    sfx.win(!!(bets['w' + e.car] || bets['s' + e.car]));
    shot = { mode: 'finish', until: t + 2.6 };
    trackAt(6, 0, T);
    for (let i = 0; i < 260; i++) confetti(T);
  }
}

// ---------- повтор и ссылка на него
const pageUrl = (code) => { const u = new URL(location.href); u.search = u.hash = ''; if (code) u.searchParams.set('replay', code); return u.href; };
function playTape() {
  race = { id: tape.id, startAt: now() + LIGHTS_S * 1000, script: tape.script, cars: tape.cars }; round = { cars: tape.cars, grid: tape.script.grid }; result = null; bets = {}; slot = null;
  document.body.classList.add('replay'); $('tape-name').textContent = `Повтор гонки №${tape.id}`; follow();
}
let sharing = 0;
$('share').onclick = async () => {
  const code = tape ? QS.get('replay') : result?.replay; if (!code) return;
  const ok = await copy(pageUrl(code)), n = ++sharing; $('share').textContent = ok ? 'Ссылка скопирована' : 'Не удалось скопировать'; $('share').classList.toggle('ok', ok); sfx.click();
  setTimeout(() => { if (n === sharing) { $('share').textContent = 'Поделиться'; $('share').classList.remove('ok'); } }, 2500);
};
$('again').onclick = () => { sfx.click(); playTape(); };
$('play').onclick = $('play2').onclick = async () => {    // из повтора — в игру
  if (!tape) return; sfx.click(); paused = true; tape = null; round = race = result = null; window.history.replaceState(null, '', pageUrl()); document.body.classList.remove('replay');
  await goLive(); paused = HOLD; last = performance.now();
};

function finish() {
  resultShown = true; state = 'done'; bannerT = 0; $('banner').classList.remove('show');
  $('share').hidden = !(tape || result.replay);
  const o = plan.order;
  $('podium').innerHTML = o.map((i, k) => {
    const c = CARS[i], out = !!plan.wreck[i];
    return `<div class="pl ${k ? '' : 'first'} ${out ? 'out' : ''}"><b>${k + 1}</b>${num(c)}<span>${c.name}</span><i>${out ? (plan.wreck[i].kind === 'stall' ? 'не завелась' : 'разбилась') : k ? '+' + (plan.cross[i] - plan.cross[o[0]]).toFixed(2).replace('.', ',') + ' с' : 'первая'}</i></div>`;
  }).join('');
  $('res-bets').hidden = $('res-total').hidden = !total();
  $('res-bets').innerHTML = BET_KEYS.filter((k) => bets[k]).map((k) => {
    const w = k in result.wins;
    return `<div class="rb ${w ? 'win' : 'lose'}"><span>${carOf(k) == null ? '' : `№${CARS[carOf(k)].num} `}${betName(k)}, ${bets[k].toLocaleString('ru-RU')} × ${card.odds[k].toFixed(2)}</span><b>${w ? '+' + fmt(result.wins[k]) : 'мимо'}</b></div>`;
  }).join('');
  const r = $('res-total');
  const net = round2(result.total - total());
  r.className = net > 0 ? 'plus' : '';
  r.innerHTML = result.total > 0 ? `Выплата ${fmt(result.total)}<small>${net > 0 ? 'в плюсе на ' + fmt(net) : net < 0 ? 'в минусе на ' + fmt(-net) : 'ставка вернулась'}</small>` : `Ставка не сыграла<small>в минусе на ${fmt(-net)}</small>`;
  $('result').hidden = false;
  document.body.classList.add('over');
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
    li.lastChild.textContent = x.out ? (plan.wreck[x.i].kind === 'stall' ? 'сход' : 'авария') : k === 0 ? (t > 0 ? 'лидер' : '') : t < 1 ? '' : '+' + (x.cross < Infinity ? x.cross - st[0].cross : Math.max(0, lead - x.s) / V).toFixed(2).replace('.', ',');
  });
  const key = lap + (lead >= TOTAL) + st.map((x) => x.i + '' + x.out).join();
  if (key !== lastOrder || force) { lastOrder = key; drawPylon(st); }
}
// ================= Частицы =================
const _v = new THREE.Vector3(), _p = new THREE.Vector3();
const smoothstep = THREE.MathUtils.smoothstep, rnd = (a) => (Math.random() - 0.5) * a;
function spark(p, vel, color, k) {
  _p.copy(p).add(_v.set(rnd(1.6), 0.4 + Math.random() * 0.5, rnd(1.6)));
  fire.add(_p, _v.set(vel.x * 0.5 * Math.random() + rnd(16) * k, 2 + Math.random() * 9 * k, vel.z * 0.5 * Math.random() + rnd(16) * k), { color, size: 0.16 + Math.random() * 0.2, grow: -0.08, life: 0.4 + Math.random() * 0.8, alpha: 1, spark: true, g: 14, drag: 0.5, floor: p.y - 0.6 });
}
function dust(p, vel) { _p.copy(p).add(_v.set(rnd(2), 0.2, rnd(2))); smoke.add(_p, _v.set(vel.x * 0.25 + rnd(5), 1 + Math.random() * 3, vel.z * 0.25 + rnd(5)), { color: 0xa08a62, size: 1.4, grow: 3.4, life: 1.1 + Math.random(), alpha: 0.5, drag: 1.2 }); }
function tireSmoke(p, vel, a = 0.4) { _p.copy(p).add(_v.set(rnd(1.4), 0.25, rnd(1.4))); smoke.add(_p, _v.set(vel.x * 0.2 + rnd(2), 0.6 + Math.random(), vel.z * 0.2 + rnd(2)), { color: 0xe6e7e8, size: 1.2, grow: 4, life: 0.9 + Math.random() * 0.8, alpha: a, drag: 1.5 }); }
const CONF = [0xff3030, 0x2f86ff, 0xffc917, 0xffffff];
function confetti(T) { bits.add(_p.set(T.x + rnd(14), 9 + Math.random() * 9, T.z + rnd(26)), _v.set(rnd(9), 2 + Math.random() * 5, rnd(9)), { color: CONF[Math.floor(Math.random() * 4)], size: 0.2 + Math.random() * 0.2, grow: 0, spark: true, life: 3 + Math.random() * 3, alpha: 1, g: 3, drag: 1.1, floor: 0.4 }); }

let emit = 0;
function effects(dt) {
  emit += dt * (LOW ? 24 : 45);
  const n = Math.min(4, Math.floor(emit)); emit -= Math.floor(emit);
  for (let k = 0; k < n; k++) for (let i = 0; i < 3; i++) {
    const p = pose[i], w = plan.wreck[i];
    if (p.wreck && w.kind === 'stall') {                 // дым из-под капота: сначала хлопок, потом всё гуще
      if (t < 0.5 || (t > 14 && k)) continue; const a = cars[i].look.head;
      _p.set(rnd(a[0]), a[1] + 0.25, a[2] - 0.75).applyMatrix4(mats[i]); smoke.add(_p, _v.set(rnd(0.9) + 0.5, 1.6 + Math.random() * 1.5, rnd(0.9)), { color: k % 3 ? 0xffffff : 0x9a9da2, size: 0.9, grow: 2, life: 2 + Math.random() * 1.4, alpha: Math.min(0.85, (t - 0.4) * 0.9), drag: 0.35 });
    } else if (p.wreck) {
      const x = t - w.t;
      if (x < w.hit) tireSmoke(p.pos, p.vel);
      else if (p.v > 3 && p.h < 0.4) { if (p.lat > IN) { if (k % 2) spark(p.pos, p.vel, 0xffb65c, 0.5); } else dust(p.pos, p.vel); }
      if (x > w.hit && Math.random() < (x < 6 ? 0.75 : 0.4)) smoke.add(_p.copy(p.pos).add(_v.set(rnd(1), 0.5, rnd(1))), _v.set(rnd(1) + 1.2, 2.5 + Math.random() * 1.8, rnd(1)), { color: w.fire ? 0x26262a : 0x9a9c9f, size: 1.3, grow: 2.6, life: 1.8 + Math.random(), alpha: 0.5, drag: 0.4 });
      if (w.fire && x > 1.2) fire.add(_p.copy(p.pos).add(_v.set(rnd(1.6), 0.1 + Math.random() * 0.5, rnd(1.6))), _v.set(rnd(0.8) + 0.4, 2 + Math.random() * 2.5, rnd(0.8)), { flame: true, size: 1.1 + Math.random() * 0.7, grow: 0.3, life: 0.45 + Math.random() * 0.45, alpha: 0.85, drag: 0.3 });
    } else if (p.lat < IN + 0.8 && p.v > 3) {             // вынесло на траву
      dust(p.pos, p.vel);
    } else if (p.lat > 6.6) {                            // трётся бортом о стену
      trackAt(p.s, p.lat + 1, T2); spark(_p.set(T2.x, T2.y + 0.4, T2.z).clone(), p.vel, 0xffb65c, 0.6);
    } else if (p.donut > 0.1 || p.slip > 0.25 || (t < 1.6 && t > 0 && state === 'race')) {
      _v.copy(p.fwd).multiplyScalar(-1.4); tireSmoke(_p.copy(p.pos).add(_v).clone(), p.vel, p.donut ? 0.5 : 0.35);
    } else if (t > FINISH_T && p.v > 8 && p.v < V * 0.8 && k % 2) tireSmoke(p.pos, p.vel, 0.12);
  }
  for (let i = 0; i < 3; i++) if (cars[i].dented && !pose[i].wreck && n && Math.random() < 0.6) smoke.add(_p.set(rnd(1), 0.9, 1.5).applyMatrix4(mats[i]), _v.set(rnd(1), 1.5, rnd(1)), { color: 0x9a9c9f, size: 0.6, grow: 2, life: 0.8 + Math.random() * 0.6, alpha: 0.3, drag: 0.6 });      // помятая слегка дымит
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

// ================= Машины и камеры =================
const cp = new THREE.Vector3(), ct = new THREE.Vector3(), lastP = new THREE.Vector3(), lastQ = new THREE.Quaternion();
const mats = [0, 1, 2].map(() => new THREE.Matrix4()), prev = mats.map((m) => m.clone()), spin = [0, 0, 0], tmp = {};
const LIGHTS_S = 3.2, SHUTTER = 1 / 170;                                 // выдержка в секундах гонки: от неё зависит смаз
let offX = 0, offY = 0, shot = null, shake = 0, cutI = 0, cutNow = true, lightsT = 0, shotKey = '', W = 1, H = 1, narrow = false;
const gridPose = (i, o) => { const [s, lat] = (garage ? STAGGER : GRID)[grid.indexOf(i)]; return Object.assign(o, { s, lat, yaw: 0, roll: 0, h: 0, v: 0, slip: 0, donut: 0, turn: 0, cs: s, cl: lat, wreck: false }); };
const sample = (i, x, o = {}) => (plan && x > 0 ? plan.sample(i, x, o) : gridPose(i, o));
const fxCars = [0, 1, 2].map((i) => ({ sparks: i !== 1, at(x) { const p = sample(i, x, tmp); trackAt(p.s, p.lat, T2); return { p: new THREE.Vector3(T2.x, T2.y, T2.z), f: new THREE.Vector3(T2.fx, 0, T2.fz), n: new THREE.Vector3(T2.nx, 0, T2.nz), v: p.v, on: x > 0 && !p.wreck && !p.donut }; } }));
function placeCars(dt, sh) {
  for (let i = 0; i < 3; i++) {
    const c = cars[i], p = pose[i], had = p.pos ? _p.copy(p.pos) : null;
    poseMatrix(sample(i, t - sh, tmp), prev[i]); sample(i, t, p); poseMatrix(p, mats[i]);
    p.pos ??= new THREE.Vector3(); p.vel ??= new THREE.Vector3(); p.fwd ??= new THREE.Vector3();
    p.pos.set(0, 0.55, 0).applyMatrix4(mats[i]); p.fwd.setFromMatrixColumn(mats[i], 2).normalize();
    if (had && dt > 0) p.vel.subVectors(p.pos, had).divideScalar(dt); else p.vel.set(0, 0, 0);
    if (p.vel.length() > 200) p.vel.set(0, 0, 0);
    const don = p.wreck ? 0 : p.donut, wf = (p.v + 7.8 * don) / (WHEEL_R * CS), w = p.v / (WHEEL_R * CS) + 60 * don; spin[i] = Math.min(0.5, w * sh * 0.5);
    trackAt(p.s, p.lat, T); const steer = p.wreck ? (plan.wreck[i].kind === 'stall' ? 0 : 0.35) : -(p.yaw - p.turn) * 0.9 + (T.bank > 0.25 ? 0.05 : 0);
    c.wheels.forEach((o, k) => { o.rotation.order = 'YXZ'; o.rotation.x = (o.rotation.x + (k < 2 ? wf : w) * dt) % 6.28318; if (k < 2) o.rotation.y = steer; });
    c.body.rotation.x = plan && t > 0 && t < 4 && !p.wreck ? -0.016 * Math.min(1, t * 2) * (1 - t / 4) : 0;
    c.body.rotation.z = 0.035 * don;                     // крен кузова наружу круга
    if (!p.wreck) c.lamps(c.dented ? 0.45 : 1, t > FINISH_T && p.v > 1 ? 1 : 0.45);
  }
}
const at = (s, lat, y, out) => { trackAt(s, lat, T); return out.set(T.x, T.y + y, T.z); };
const AUTO = ['nose', 'chase', 'side', 'heli', 'front', 'turn', 'low', 'nose', 'heli', 'chase'];
function pickShot() {
  if (shot && t < shot.until) return;
  if (shot?.mode === 'pile') { const q = (i) => plan.wreck[i].flips * 2 + plan.wreck[i].fire, car = q(shot.by) > q(shot.car) ? shot.by : shot.car; shot = { mode: 'wreck', car, until: t + 3.6 }; return; }      // после удара — за той, что кувыркается
  const left = FINISH_T - t;
  if (left < 0.75) { shot = { mode: 'finish', until: 1e9 }; return; }
  if (left < 5.5) { shot = { mode: 'chase', until: FINISH_T - 0.75 }; return; }
  const dead = t < 1 ? plan.wreck.findIndex((w) => w?.kind === 'stall') : -1;
  if (dead >= 0) { shot = { mode: 'stall', car: dead, until: 4.4 }; return; }
  shot = { mode: t < 1 && GRID !== STAGGER ? 'front' : AUTO[cutI++ % AUTO.length], until: Math.min(t + 4.6, FINISH_T - 5.4) };
  if (shot.until - t < 2) shot.until = FINISH_T - 5.4;
}
function updateCamera(dt0) {
  W = innerWidth; H = innerHeight; narrow = W / H < 0.9; stage.resize(W, H);
  camera.up.set(0, 1, 0); let fov = 42, key = state, main = 0, fp = null, ap = 0.35, vx = 0, vy = 0;
  const wide = narrow ? 1.45 : 1;
  if (garage) {                                          // облёт своей машины
    const g = pose[0], a = 0.62 + time * 0.13, tall = narrow ? 2.15 : 1; key = 'garage'; fp = g.pos;
    ct.copy(g.pos); ct.y -= 0.08; const b = Math.atan2(g.fwd.x, g.fwd.z) + a;
    cp.set(ct.x + Math.sin(b) * 6 * tall, ct.y + 0.55 + 0.5 * tall * (0.6 + 0.4 * Math.sin(time * 0.21)), ct.z + Math.cos(b) * 6 * tall); fov = narrow ? 40 : 38; ap = 0.5;
    if (narrow) vy = H * 0.23; else vx = 178;
  } else if (state === 'bet') {
    main = grid[1]; const a = Math.sin(time * 0.16); fp = pose[main].pos; ap = 0.05;      // машины стоят в ряд, каждая над своей карточкой
    const [A, B] = $('cards').children, gap = A && B && !STREAM ? B.offsetLeft - A.offsetLeft : W * (narrow ? 0.31 : 0.26), m = gap / (GRID[0][1] - GRID[1][1]); fov = narrow ? 40 : 30;      // m — точек на метр
    const D = H / 2 / Math.tan(fov * Math.PI / 360) / m, c = pose[main], panel = STREAM ? H * 0.2 : $('panel').offsetHeight;
    trackAt(c.s, c.lat, T); ct.copy(c.pos).addScaledVector(c.fwd, 2); cp.copy(ct).addScaledVector(c.fwd, D); cp.x += T.nx * a * 0.4; cp.z += T.nz * a * 0.4; cp.y += 0.2 + D * 0.12; { const k = Math.sin(T.bank); camera.up.set(-T.nx * k, Math.cos(T.bank), -T.nz * k); }
    // старт на вираже: камера наклонена вместе с ним, и ряд ровный
    vy = H / 2 - (H - panel - m * 0.85);
    $('timer').style.setProperty('--row', m * 1.75 + 'px');
  } else if (state === 'lights') {
    main = grid[0]; fp = pose[main].pos; if (GRID === STAGGER) { at(6 - lightsT * 1.6, -5.6, 0.9 + lightsT * 0.35, cp); at(-10, -0.4, 0.8, ct); } else { at((narrow ? 7 : 2.4) - lightsT * 0.8, -6.4 + lightsT * 0.5, 0.8 + lightsT * 0.25, cp); at(-7.5, -0.9, 0.75, ct); } fov = narrow ? 62 : 44;
  } else {
    const alive = [0, 1, 2].filter((i) => !pose[i].wreck), by = alive.slice().sort((a, b) => pose[b].s - pose[a].s), ss = alive.map((i) => pose[i].s), sMax = Math.max(...ss), sMin = Math.min(...ss), mid = (sMax + sMin) / 2, span = sMax - sMin, lead = pose[by[0]], win = pose[plan.winner];
    if (state === 'race') pickShot();
    let mode = shot?.mode || 'finish'; const locked = cam()[0];
    if (locked !== 'auto' && t < FINISH_T + 0.3) mode = locked === 'mine' && pose[my].wreck ? 'wreck0' : locked;
    if (t > FINISH_T + 2.6) mode = 'winner';
    key = mode + (shot?.until ?? 0) * (locked === 'auto'); main = by[0];
    if (mode === 'nose') { at(lead.s + 6.4 * wide, lead.lat - 2.7, 0.62, cp); at(lead.s - 1, lead.lat + 0.6, 0.6, ct); fp = lead.pos; fov = narrow ? 46 : 36; ap = 0.55; }
    else if (mode === 'low') { const c = pose[by.at(-1)]; main = by.at(-1); at(c.s - 6.2 * wide, c.lat - 1.6, 0.85, cp); at(c.s + 5, c.lat + 0.3, 0.7, ct); fp = c.pos; fov = narrow ? 58 : 44; ap = 0.45; }
    else if (mode === 'mine') { const c = pose[my]; main = my; at(c.s - 7.4 * wide, c.lat - 0.5, 1.9, cp); at(c.s + 6, c.lat, 0.7, ct); fp = c.pos; fov = narrow ? 62 : 50; }
    else if (mode === 'chase') { main = by.at(-1); at(sMin - 10 * wide, -1.5, 3 + span * 0.12 * wide, cp); at(sMin + 13 + span * 0.5, -0.5, 0.4, ct); fov = narrow ? 62 : 48; fp = pose[main].pos; ap = 0.2; }
    else if (mode === 'heli') { at(mid - 12, -28 * wide, 14 * wide + span * 0.3, cp); at(mid + 3, 0, 0, ct); fov = 36 + span * 0.35; ap = 0; }
    else if (mode === 'side') { at(mid + 6, -13 - span * 0.45 * wide - (narrow ? 8 : 0), 1.3, cp); at(mid - 1, 0, 0.9, ct); fov = 42; ap = 0.25; fp = lead.pos; }
    else if (mode === 'front') { at(sMax + 12 * wide, -4.5, 1.7 + span * 0.05, cp); at(mid - 3, -0.6, 0.6, ct); fov = narrow ? 58 : 40; fp = lead.pos; ap = 0.3; }
    else if (mode === 'turn') {
      shot.s ??= sMax + V * 2.6; at(shot.s, -13, 2.2, cp); at(mid, -0.5, 0.6, ct); fp = lead.pos; ap = 0.25;
      fov = THREE.MathUtils.clamp(2 * Math.atan((9 + span * 0.7) * wide / Math.max(8, cp.distanceTo(ct))) * 57.3 * 0.8, 14, 62);
    } else if (mode === 'board') { main = by.at(-1); const p = pose[main]; cp.copy(p.pos).addScaledVector(p.fwd, 0.55).add(_v.set(0, 0.62, 0)); ct.copy(p.pos).addScaledVector(p.fwd, 16); ct.y += 0.1; fov = narrow ? 78 : 64; ap = 0; }
    else if (mode === 'stall' || (mode === 'wreck0' && plan.wreck[my].kind === 'stall')) {       // соперники уже уехали, а эта дымит на решётке
      const i = mode === 'stall' ? shot.car : my, p = pose[i], q = smoothstep(t, 0.6, 2.6); main = i; fp = p.pos; ap = 0.2;
      at(p.s + (13 - 5.5 * q) * wide, p.lat - 3.4 + q, 1.7 - 0.3 * q, cp); at(p.s + 1, p.lat * q - (1 - q), 0.75, ct); fov = narrow ? 52 : 40;
    } else if (mode === 'wall') {                         // с внутренней стороны виража: видно стену и удар
      const p = pose[shot.car], x = t - (shot.t0 ??= t); main = shot.car; fp = p.pos; ap = 0.25; at(p.s + (12 - x * 1.4) * wide, -7.6 - (narrow ? 1.5 : 0), 1.9, cp); ct.copy(p.pos); ct.y += 0.2; fov = narrow ? 46 : 34;
    } else if (mode === 'spin') {                         // с травы: разворачивает прямо на камеру
      const p = pose[shot.car]; main = shot.car; fp = p.pos; ap = 0.2; at(p.s + 9 * wide, Math.min(-17, p.lat - 9 * wide), 2.1, cp); ct.copy(p.pos); ct.y += 0.2; fov = narrow ? 46 : 34;
    } else if (mode === 'pile') {                         // едем впереди двоих: видно занос, удар и куда их раскидало
      const a = pose[shot.car], b = pose[shot.by], gap = Math.abs(a.s - b.s); main = shot.car; ct.copy(a.pos).lerp(b.pos, 0.45); fp = a.pos; ap = 0.12;
      at(Math.max(a.s, b.s) + (9 + gap * 0.25) * wide, -7 + 0.15 * a.lat, 2.6 + gap * 0.06, cp); fov = narrow ? 58 : 44;
    } else if (mode === 'wreck' || mode === 'wreck0') {
      const i = mode === 'wreck0' ? my : shot.car, p = pose[i], w = plan.wreck[i], x = Math.min(6, t - w.t); main = i; fp = p.pos; ap = 0.3;
      at(p.s + 11 - x * 1.5, w.side > 0 ? -15 : 3, 2.4 + x * 0.35, cp); ct.copy(p.pos); ct.y += 0.3; fov = narrow ? 56 : 42;
      if (w.side > 0 && x > 1.7) at(p.s + 11 - x * 1.5, -15 + (x - 1.7) * 5, 2.4 + x * 0.35, cp);
      _v.subVectors(cp, p.pos); const d = Math.hypot(_v.x, _v.z), min = narrow ? 13 : 9.5;
      if (d < min) { if (d < 0.1) _v.set(p.fwd.x, 0, p.fwd.z); _v.y = 0; _v.setLength(min); cp.x = p.pos.x + _v.x; cp.z = p.pos.z + _v.z; cp.y = Math.max(cp.y, p.pos.y + 2.4); }
    } else if (mode === 'finish') { const q = sMax - TOTAL; at(13, -10.5, 1.5, cp); at(q > 0 ? q * 0.9 : Math.max(q, -70) * 0.75, -0.5, 1.1, ct); fov = narrow ? 62 : 46; fp = lead.pos; ap = 0.25; }
    else { const q = Math.sin((t - FINISH_T - 2.6) * 0.16 - 1); main = plan.winner; at(win.cs, win.cl, 0.55, ct); cp.set(ct.x + q * 11 * wide, ct.y + 2.5, ct.z - 9 * wide * Math.sqrt(1 - q * q * 0.75) - 3); fov = 50; fp = win.pos; if (!$('result').hidden) { if (narrow) vy = H * 0.17; else vx = Math.min(190, W * 0.13); } }
  }
  shake = Math.max(0, shake - dt0 * 1.4);
  if (shake > 0) cp.add(_v.set(rnd(0.5), rnd(0.5), rnd(0.5)).multiplyScalar(shake * shake));
  cp.y = Math.max(cp.y, groundAt(cp) + 0.35, 0.4);
  camera.position.copy(cp); camera.lookAt(ct); camera.aspect = W / H; camera.fov = fov;
  const vk = cutNow || key !== shotKey ? 1 : 1 - Math.exp(-dt0 * 3.5); offX += (vx - offX) * vk; offY += (vy - offY) * vk;   // место под таблицу освобождается плавно
  camera.setViewOffset(W, H, offX, offY, W, H); camera.updateProjectionMatrix();
  pcam.projectionMatrix.copy(camera.projectionMatrix); pcam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
  if (key !== shotKey) { shotKey = key; cutNow = true; }
  return { main, still: /^(turn|stall|spin|wall|wreck|finish|winner)/.test(key), dist: fp ? fp.distanceTo(cp) : cp.distanceTo(ct), ap };
}

// ================= Кадр =================
function step(real) {
  const dt0 = Math.min(real, 0.05); time += dt0; let dt = 0;
  if (HOLD) { vt += real * 1000; net?.server.tick(); }
  showTimer();
  if (plan) {
    // время гонки ведём по кадрам и мягко подтягиваем к часам сервера; при большом отставании перескакиваем
    const was = wall; wall += tape ? Math.min(real, 0.1) : real; const aim = tape ? wall : (now() - race.startAt) / 1000;   // повтор ждёт, пока вкладка скрыта
    if (tape && !result && plan.raceAt(wall) > FINISH_T + 3.4) result = { winner: plan.winner, wins: {}, total: 0 };
    const err = aim - wall; let skip = false;
    if (Math.abs(err) > 0.25) wall = aim; else wall += err * 0.05;
    if (wall - was > 0.4) skip = true;
    if (state === 'lights') {
      const q = wall + LIGHTS_S, n0 = Math.floor((was + LIGHTS_S) / 0.8), n = Math.max(0, Math.floor(q / 0.8)), el = $('lights'); lightsT = Math.max(0, q); el.className = 'show';
      [...el.children].forEach((x, i) => x.classList.toggle('on', i < n)); world.lights.forEach((m, i) => m.color.set(i < n ? 0xff2d20 : 0x2a0b0b));
      if (n !== n0 && n > 0 && n <= 3) sfx.beep(false);
      if (wall >= 0) { state = 'race'; el.classList.add('go'); world.lights.forEach((m) => m.color.set(0x2dff6e)); if (!skip) sfx.beep(true); }
    }
    if (state !== 'lights') {
      if (skip) skipTo(); else { const t1 = Math.max(t, plan.raceAt(wall)); dt = t1 - t; t = t1; }
      slow = plan.speed(t); if (t > 0.8) $('lights').className = '';
    }
  }
  const sh = dt > 0 ? SHUTTER * Math.min(1, 0.5 + slow * 0.5) : 0;
  placeCars(dt, sh);
  while (plan && state !== 'lights' && evI < plan.events.length && plan.events[evI].t <= t) onEvent(plan.events[evI++]);
  if (state === 'race' && result && t > FINISH_T) finish();
  if (plan && state !== 'lights') { effects(dt); towerT -= dt0; if (towerT <= 0 && t < END_T) { towerT = 0.1; updateTower(); } }
  smoke.update(dt); fire.update(dt); bits.update(dt);
  const burn = plan ? [0, 1, 2].find((i) => plan.wreck[i]?.fire && t > plan.wreck[i].t + 1.2) : null;
  if (burn != null) { stage.fire.position.copy(pose[burn].pos); stage.fire.position.y += 1.4; stage.fire.intensity = 90 + 40 * Math.sin(time * 31) * Math.sin(time * 17); } else stage.fire.intensity = 0;
  if (bannerT > 0) { bannerT -= dt0; if (bannerT <= 0) $('banner').classList.remove('show'); }
  const c = updateCamera(dt0), f = Math.min(1, dt > 0 ? sh / dt : 0);
  // положение камеры выдержку назад: между прошлым кадром и этим; на склейке смаза нет
  let blur = 0; pcam.position.copy(camera.position); pcam.quaternion.copy(camera.quaternion);
  if (!cutNow && f > 0) { pcam.position.lerp(lastP, f); pcam.quaternion.slerp(lastQ, f); trackAt(pose[c.main].s, 0, T); blur = Math.min(1, Math.abs((camera.position.x - pcam.position.x) * T.fx + (camera.position.z - pcam.position.z) * T.fz)); }
  lastP.copy(camera.position); lastQ.copy(camera.quaternion);
  if (c.ap && dt === 0) c.ap = Math.min(0.6, c.ap * 1.2);
  playSound(dt0);
  const run = c.still || !plan || state === 'lights' ? 0 : THREE.MathUtils.smoothstep(pose[c.main].v / V, 0.05, 0.5);   // едет ли камера вдоль дороги
  return { run, mats, prev, spin, focus: { s: pose[c.main].cs ?? pose[c.main].s, lat: Math.max(IN + 0.1, pose[c.main].cl ?? pose[c.main].lat), i: c.main }, blur, dist: c.dist, ap: c.ap, fxTime: t, fxCars, shutter: sh || 1e-4, v: V, cut: cutNow };
}
// что сейчас слышно: у каждой машины своя громкость, сторона и обороты
let blip = 0, heard = -1;
function playSound(real) {
  const calm = garage || state === 'bet', M = camera.matrixWorld.elements, id = race?.id ?? 0; blip = Math.max(0, blip - real);
  sfx.music(calm ? 'menu' : 'race', false, id);
  if (garage && heard !== store.car.model) { if (heard >= 0) blip = 1.5; heard = store.car.model; } if (!garage) heard = -1;      // в гараже новая модель даёт газу
  sfx.update(pose.map((p, i) => {
    const d = camera.position.distanceTo(p.pos), near = Math.min(1, 14 / (d + 4)), x = ((p.pos.x - camera.position.x) * M[0] + (p.pos.y - camera.position.y) * M[1] + (p.pos.z - camera.position.z) * M[2]) / (d + 3), o = { v: Math.min(1, (p.v || 0) / V), d, pan: x, model: cars[i].cfg.model, g: near, slip: 0 };
    if (garage) return { ...o, g: i ? 0 : 0.5 * near, rev: blip > 0 ? 0.2 + 0.6 * Math.max(0, Math.sin((1.5 - blip) * 8.4)) : 0.03 };
    if (state === 'bet') return { ...o, g: 0, rev: 0.03 };
    if (state === 'lights') return { ...o, rev: 0.12 + 0.5 * Math.max(0, Math.sin(time * (5.2 + i * 0.7) + i * 2)) * Math.min(1, lightsT / 1.5) };      // перегазовки на старте
    if (p.wreck && plan.wreck[i].kind === 'stall') return { ...o, g: t < 1.3 ? near : 0, rev: t < 1.3 ? 0.03 + 0.3 * Math.max(0, Math.sin(t * 19)) * (1 - t / 1.3) : 0 };      // стартер крутит, мотор чихает и глохнет
    if (p.wreck) return { ...o, g: p.v > 4 && p.h < 0.1 ? near : 0, v: 0, rev: 0, slip: 0.7 };
    if (p.donut > 0.1) return { ...o, rev: 0.7 + 0.12 * Math.sin(time * 9), slip: 0.8 };
    return { ...o, slip: state === 'race' && t < 1.4 ? 0.7 * (1 - t / 1.4) : p.slip > 0.15 ? p.slip : 0 };
  }), { crowd: garage ? 0 : state === 'race' ? (t > FINISH_T - 5 || shake > 0 ? 1 : 0.45) : state === 'bet' ? 0.2 : 0.7, slow: calm || state === 'lights' ? 1 : slow, hush: state === 'lights' ? 0.25 : calm ? 1 : slow, dt: real, cut: cutNow });
}
const draw = (real) => { const o = step(real); stage.render(o); cutNow = false; };

// чёткость сама снижается, если видеокарта не успевает, и гонка остаётся плавной
let last = performance.now(), drawn = 0, ema = 16.7, slowFor = 0, paused = false;
function govern(ms) {
  if (state !== 'race' || ms > 250) { slowFor = 0; return; }
  ema += (ms - ema) * 0.05; slowFor = ema > 23 ? slowFor + ms : 0;
  if (slowFor > 1200 && stage.scale > 0.55) { stage.scale = Math.max(0.55, stage.scale * 0.82); slowFor = 0; ema = 16.7; }
}
function tick(now) {
  requestAnimationFrame(tick); if (paused) return;
  const gap = state === 'race' || state === 'lights' || garage || STREAM ? 1000 / 60 : 1000 / 30; if (now - drawn < gap - 3) return;
  drawn = now; const ms = now - last; last = now; govern(ms); draw(ms / 1000);
}
// в ручном режиме сообщения приходят сразу, ещё до того как connect вернёт связь — откладываем их до готовности
let net = null; const early = []; const deliver = (m) => { if (net) incoming[m.type]?.(m); else early.push(m); };
async function goLive() {
  net = connect({ onMessage: deliver, onLost: () => offline(true), legacy, seed: FORCED != null ? Number(FORCED) : null, virtual: HOLD ? local : null });
  early.splice(0).forEach(deliver);
  while (!round) await new Promise((ok) => setTimeout(ok, 20));
}
if (QS.has('replay')) tape = await loadReplay(QS.get('replay'));
if (tape) playTape(); else {
  await goLive(); if (QS.has('replay')) { window.history.replaceState(null, '', pageUrl()); banner('Ссылка на повтор повреждена или устарела', 'bad', 5); }
}
keepAwake(); if (!STREAM) fullscreenOnTap();
if (!tape && store.balance != null) { delete store.balance; delete store.pending; delete store.history; } save();   // баланс уже у сервера
paused = HOLD; draw(0.016); $('loading').remove(); requestAnimationFrame(tick);

// Для проверок (?hold): время идёт только когда его двигают
const hop = () => { net.server.skip(); step(0.001); };
window.__night = { sfx,
  ready: true, stage, pose, scene: stage.scene, place, enter, withdraw, openGarage, setCar, draw, pause(v) { paused = v; last = performance.now(); },
  start() { while (net.server.phase !== 'bets') hop(); hop(); }, newRound() { do hop(); while (net.server.phase !== 'bets'); }, wait(ms) { vt += ms; },
  // промотать до момента гонки без отрисовки и показать кадр
  stepOnly: (h) => { step(h); },
  runTo(to, h = 1 / 30) { for (let k = 0; t < to && k < 9000 && !(to > 1e8 && resultShown); k++) { step(h); } cutNow = false; draw(1 / 60); draw(1 / 60); },
  setShot(mode) { shot = { mode, until: 1e8 }; }, get state() { return state; }, get t() { return t; }, get plan() { return plan; }, get balance() { return race ? balance : balance - total(); }, get result() { return result; }, get car() { return store.car; },
  get info() { return renderer.info.render; },
};
