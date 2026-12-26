// Проверка «Большого овала»: точный RTP, частоты исходов и сценарии гонок.
// node oval/tools/check.mjs [гонок] [night] — night: правила «Ночного овала», 2 круга со старта в линию
import { makeCard, drawOutcome, settle, BET_KEYS, oddsFor, rng } from '../src/game.js';
import { planRace, gridOrder, setRules, FINISH_T, END_T, TOTAL } from '../src/race.js';

const N = Number(process.argv[2]) || 1000;
if (process.argv[3] === 'night') setRules({ laps: 2, line: true, cases: true });
const fail = (m) => { console.error('ОШИБКА: ' + m); process.exit(1); };

// 1. RTP: точный по вероятностям и по розыгрышам
let lo = 1, hi = 0, minOdds = 99, maxOdds = 0;
const paid = {}, r = rng(1);
const SIM = 400000;
for (let k = 0; k < SIM; k++) {
  const card = makeCard(k * 31 + 5);
  if (k < 20000) for (const key of BET_KEYS) {
    const p = (key[0] === 'w' ? card.pWin : card.pSafe)[+key[1]], odds = oddsFor(card, key);
    lo = Math.min(lo, p * odds); hi = Math.max(hi, p * odds);
    minOdds = Math.min(minOdds, odds); maxOdds = Math.max(maxOdds, odds);
  }
  const o = drawOutcome(card, Math.floor(r() * 2 ** 32));
  if (o.crashed[o.winner]) fail('победила разбитая машина');
  const { wins } = settle(card, Object.fromEntries(BET_KEYS.map((x) => [x, 100])), o);
  for (const [key, w] of Object.entries(wins)) paid[key] = (paid[key] || 0) + w / 100;
}
console.log(`RTP точный: ${(lo * 100).toFixed(2)}…${(hi * 100).toFixed(2)}%, коэффициенты x${minOdds}…x${maxOdds}`);
console.log('RTP по розыгрышам:', BET_KEYS.map((x) => `${x} ${((100 * paid[x]) / SIM).toFixed(1)}%`).join('  '));
if (lo < 0.95 || hi > 0.966 || minOdds <= 1.05) fail('RTP вне диапазона');
for (const x of BET_KEYS) if (Math.abs(paid[x] / SIM - 0.962) > 0.012) fail('розыгрыши не сходятся с расчётом: ' + x);

// 2. Сценарии: исход на трассе совпадает с выпавшим, движение без рывков
let tries = 0, worst = 0, crashes = 0, passes = 0;
for (let k = 0; k < N; k++) {
  const card = makeCard(k), o = drawOutcome(card, k * 17 + 3);
  const p = planRace(o, k * 101 + 9, gridOrder(k));
  tries += p.tries; worst = Math.max(worst, p.tries);
  if (p.order[0] !== o.winner) fail(`гонка ${k}: первым приехал не тот`);
  o.crashed.forEach((c, i) => {
    if (c !== !!p.wreck[i]) fail(`гонка ${k}: авария не совпала с исходом`);
    if (c) { crashes++; if (p.cross[i] !== Infinity) fail(`гонка ${k}: разбитая машина финишировала`); }
    else if (p.cross[i] === Infinity) fail(`гонка ${k}: машина ${i} не доехала`);
  });
  let lead = -1;
  for (let i = 0; i < 3; i++) {
    let prev = p.sample(i, 0);
    for (let t = 1 / 60; t < END_T - 0.05; t += 1 / 60) {
      const q = p.sample(i, t);
      if (![q.s, q.lat, q.yaw, q.roll, q.h].every(Number.isFinite)) fail(`гонка ${k}: NaN`);
      if (Math.abs(q.s - prev.s) > 2.2) fail(`гонка ${k}, машина ${i}: рывок вперёд ${(q.s - prev.s).toFixed(2)} на ${t.toFixed(2)} с`);
      if (Math.abs(q.lat - prev.lat) > 0.55) fail(`гонка ${k}, машина ${i}: рывок вбок ${(q.lat - prev.lat).toFixed(2)} на ${t.toFixed(2)} с`);
      prev = q;
    }
  }
  for (let t = 5; t < FINISH_T; t += 0.25) { const l = p.standings(t)[0].i; if (lead >= 0 && l !== lead) passes++; lead = l; }
}
console.log(`гонок ${N}: аварий ${crashes}, смен лидера в среднем ${(passes / N).toFixed(1)}, попыток на план ${(tries / N).toFixed(1)} (макс. ${worst}); финиш на ${FINISH_T.toFixed(1)} с, дистанция ${TOTAL.toFixed(0)}`);
console.log('OK');
