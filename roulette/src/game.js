// Чистая логика рулетки «Двойное дно». Не зависит от Three.js — проверяется в Node (tools/rtp.mjs).
//
// Европейское колесо: 37 лунок (0–36). Фишка игры — «двойное дно»: перед каждым запуском
// у 5 случайных лунок открывается люк. Если шарик остановился в такой лунке, дно проваливается,
// шарик падает на нижнее колесо множителей, и прямая ставка на это число платит x40…x200.
// Обычная прямая ставка платит x30 (вместо привычных x36) — так оплачиваются люки.
// Множитель везде — полный возврат вместе со ставкой.

export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

export const TRAPDOORS = 5;            // сколько лунок с двойным дном в каждом запуске
export const STRAIGHT_MULT = 30;       // прямая ставка без люка
// Сектора нижнего колеса (по кругу), множитель прямой ставки, если шарик провалился
export const LOWER = [40, 75, 40, 150, 50, 40, 100, 50, 200, 40, 60, 50];

export const BETS = {};
for (let n = 0; n <= 36; n++) BETS['n' + n] = { label: String(n), mult: STRAIGHT_MULT, straight: n, win: (x) => x === n };
Object.assign(BETS, {
  red: { label: 'Красное', mult: 2, win: (x) => RED.has(x) },
  black: { label: 'Чёрное', mult: 2, win: (x) => x > 0 && !RED.has(x) },
  odd: { label: 'Нечёт', mult: 2, win: (x) => x > 0 && x % 2 === 1 },
  even: { label: 'Чёт', mult: 2, win: (x) => x > 0 && x % 2 === 0 },
  low: { label: '1–18', mult: 2, win: (x) => x >= 1 && x <= 18 },
  high: { label: '19–36', mult: 2, win: (x) => x >= 19 },
  d1: { label: '1–12', mult: 3, win: (x) => x >= 1 && x <= 12 },
  d2: { label: '13–24', mult: 3, win: (x) => x >= 13 && x <= 24 },
  d3: { label: '25–36', mult: 3, win: (x) => x >= 25 },
  c1: { label: '2:1 (1, 4, 7…)', mult: 3, win: (x) => x > 0 && x % 3 === 1 },
  c2: { label: '2:1 (2, 5, 8…)', mult: 3, win: (x) => x > 0 && x % 3 === 2 },
  c3: { label: '2:1 (3, 6, 9…)', mult: 3, win: (x) => x > 0 && x % 3 === 0 },
});

export const CHIPS = [1, 5, 10, 50, 100];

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

// Исход запуска: число, лунки с двойным дном, сектор нижнего колеса.
// Все три независимы и равновероятны; сектор нужен, только если число попало на люк.
export function spinRound(seed = randomSeed()) {
  const r = rng(seed);
  const number = Math.floor(r() * 37);
  const pool = [...Array(37).keys()];
  const trapdoors = [];
  for (let i = 0; i < TRAPDOORS; i++) trapdoors.push(pool.splice(Math.floor(r() * pool.length), 1)[0]);
  const sector = Math.floor(r() * LOWER.length);
  const dropped = trapdoors.includes(number);
  return { number, trapdoors, sector, dropped, lowerMult: dropped ? LOWER[sector] : 0 };
}

// Множитель ставки в этом раунде (0 — проиграла)
export function betMult(key, round) {
  const b = BETS[key];
  if (!b.win(round.number)) return 0;
  if (b.straight != null && round.dropped) return round.lowerMult;
  return b.mult;
}

// Расчёт выигрыша: bets — { ключ ставки: сумма }
export function settle(bets, round) {
  let total = 0;
  const wins = {};
  for (const [k, amount] of Object.entries(bets)) {
    const m = amount ? betMult(k, round) : 0;
    if (m) {
      wins[k] = Math.round(amount * m * 100) / 100;
      total += wins[k];
    }
  }
  return { total: Math.round(total * 100) / 100, wins };
}

// Точный RTP ставки. Люки выбираются равномерно, поэтому выпавшее число попадает на люк
// с вероятностью TRAPDOORS/37 независимо от него самого.
export const LOWER_AVG = LOWER.reduce((a, b) => a + b, 0) / LOWER.length;
export function rtp(key) {
  const b = BETS[key];
  let s = 0;
  for (let n = 0; n <= 36; n++) {
    if (!b.win(n)) continue;
    if (b.straight != null) s += (1 - TRAPDOORS / 37) * b.mult + (TRAPDOORS / 37) * LOWER_AVG;
    else s += b.mult;
  }
  return s / 37;
}
