// Чистая логика «Большого овала». Не зависит от Three.js — проверяется в Node (tools/check.mjs).
//
// У каждой машины на заезд есть «темп» (сила в борьбе за победу) и «риск» (шанс аварии).
// Аварии независимы, но хотя бы одна машина всегда доезжает; победитель выбирается среди доехавших
// пропорционально темпу. Коэффициенты считаются из точных вероятностей: RTP каждой ставки ≈ 96%.

export const CARS = [
  { id: 0, num: '7', name: 'Гром', color: 'Красная', css: '#f0302c', hex: 0xc4100e, dark: '#5e0b0b', ink: '#ffffff' },
  { id: 1, num: '33', name: 'Комета', color: 'Синяя', css: '#2f86ff', hex: 0x0a43c4, dark: '#06235e', ink: '#ffffff' },
  { id: 2, num: '88', name: 'Молния', color: 'Жёлтая', css: '#ffc917', hex: 0xf5a800, dark: '#1c1a17', ink: '#1a1200' },
];
export const LAPS = 3;
export const CHIPS = [1, 5, 25, 100, 500];
export const TARGET = 0.965;

// Детерминированный ГПСЧ (mulberry32) — для ?seed= и проверок
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed() {
  if (globalThis.crypto?.getRandomValues) {
    const a = new Uint32Array(1);
    globalThis.crypto.getRandomValues(a);
    return a[0];
  }
  return Math.floor(Math.random() * 2 ** 32);
}

// Все возможные исходы с вероятностями: { p, crashed: [bool×3], winner }
export function outcomes(pace, risk) {
  const list = [];
  let sum = 0;
  for (let mask = 0; mask < 7; mask++) {            // 7 = разбились все — такого не бывает
    const crashed = [0, 1, 2].map((i) => !!(mask & (1 << i)));
    const p = crashed.reduce((a, c, i) => a * (c ? risk[i] : 1 - risk[i]), 1);
    const w = pace.reduce((a, v, i) => a + (crashed[i] ? 0 : v), 0);
    sum += p;
    for (let i = 0; i < 3; i++) if (!crashed[i]) list.push({ p: (p * pace[i]) / w, crashed, winner: i });
  }
  for (const o of list) o.p /= sum;
  return list;
}

const oddsOf = (p) => Math.floor((100 * TARGET) / p + 1e-9) / 100;

// Афиша заезда: темп, риск, вероятности и коэффициенты
export function makeCard(seed) {
  const r = rng(seed);
  const pace = [0, 1, 2].map(() => 0.6 + 1.1 * r());
  const risk = [0, 1, 2].map(() => 0.2 + 0.32 * r());
  return { seed, ...cardOf(pace, risk) };
}
export function cardOf(pace, risk) {
  const outs = outcomes(pace, risk);
  const pWin = [0, 1, 2].map((i) => outs.reduce((a, o) => a + (o.winner === i ? o.p : 0), 0));
  const pSafe = [0, 1, 2].map((i) => outs.reduce((a, o) => a + (o.crashed[i] ? 0 : o.p), 0));
  return { pace, risk, outs, pWin, pSafe, oddsWin: pWin.map(oddsOf), oddsSafe: pSafe.map(oddsOf) };
}

// Исход заезда. Тянется отдельным ГПСЧ уже после того, как ставки приняты.
export function drawOutcome(card, seed) {
  let x = rng(seed)();
  for (const o of card.outs) { x -= o.p; if (x < 0) return o; }
  return card.outs[card.outs.length - 1];
}

// Ставки: ключи w0..w2 — «придёт первой», s0..s2 — «не разобьётся»
export const BET_KEYS = ['w0', 'w1', 'w2', 's0', 's1', 's2'];
export const oddsFor = (card, key) => (key[0] === 'w' ? card.oddsWin : card.oddsSafe)[+key[1]];
export const isWin = (key, o) => (key[0] === 'w' ? o.winner === +key[1] : !o.crashed[+key[1]]);

export function settle(card, bets, outcome) {
  const wins = {};
  let total = 0;
  for (const [k, amount] of Object.entries(bets)) {
    if (!amount || !isWin(k, outcome)) continue;
    wins[k] = Math.round(amount * oddsFor(card, k) * 100) / 100;
    total += wins[k];
  }
  return { wins, total: Math.round(total * 100) / 100 };
}
