// Чистая логика классической европейской рулетки. Не зависит от Three.js — проверяется в Node (tools/rtp.mjs).
//
// 37 лунок (0–36), одно зеро. Множитель — полный возврат вместе со ставкой:
// число x36, сплит x18, стрит/трио x12, угол/первые четыре x9, линия x6, дюжина/колонка x3, шансы x2.
// RTP каждой ставки 36/37 ≈ 97.3%.

export const WHEEL = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
export const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = (n) => (n === 0 ? 'green' : RED.has(n) ? 'red' : 'black');

export const BETS = {};
const add = (key, b) => (BETS[key] = { ...b, win: b.win || ((x) => b.nums.includes(x)) });

for (let n = 0; n <= 36; n++) add('n' + n, { label: String(n), mult: 36, nums: [n], kind: 'straight' });
// внутренние ставки: ключ — «i:» и числа по возрастанию
const inside = (nums, kind) => { nums.sort((a, b) => a - b); add('i:' + nums.join('-'), { label: nums.join('-'), mult: 36 / nums.length, nums, kind }); };
for (let n = 1; n <= 33; n++) inside([n, n + 3], 'split');                         // соседние по горизонтали
for (let n = 1; n <= 36; n++) if (n % 3) inside([n, n + 1], 'split');              // по вертикали
for (let c = 1; c <= 12; c++) inside([3 * c - 2, 3 * c - 1, 3 * c], 'street');
for (let n = 1; n <= 32; n++) if (n % 3) inside([n, n + 1, n + 3, n + 4], 'corner');
for (let c = 1; c <= 11; c++) inside([3 * c - 2, 3 * c - 1, 3 * c, 3 * c + 1, 3 * c + 2, 3 * c + 3], 'line');
inside([0, 1], 'split'); inside([0, 2], 'split'); inside([0, 3], 'split');
inside([0, 1, 2], 'trio'); inside([0, 2, 3], 'trio');
inside([0, 1, 2, 3], 'basket');

const range = (a, b, f = () => true) => { const r = []; for (let n = a; n <= b; n++) if (f(n)) r.push(n); return r; };
Object.entries({
  red: ['Красное', 2, range(1, 36, (n) => RED.has(n))],
  black: ['Чёрное', 2, range(1, 36, (n) => !RED.has(n))],
  odd: ['Нечёт', 2, range(1, 36, (n) => n % 2 === 1)],
  even: ['Чёт', 2, range(1, 36, (n) => n % 2 === 0)],
  low: ['1–18', 2, range(1, 18)],
  high: ['19–36', 2, range(19, 36)],
  d1: ['1–12', 3, range(1, 12)],
  d2: ['13–24', 3, range(13, 24)],
  d3: ['25–36', 3, range(25, 36)],
  c1: ['Колонка 1, 4, 7…', 3, range(1, 36, (n) => n % 3 === 1)],
  c2: ['Колонка 2, 5, 8…', 3, range(1, 36, (n) => n % 3 === 2)],
  c3: ['Колонка 3, 6, 9…', 3, range(1, 36, (n) => n % 3 === 0)],
}).forEach(([k, [label, mult, nums]]) => add(k, { label, mult, nums, kind: 'outside' }));

export const KIND_NAMES = { straight: 'Число', split: 'Сплит', street: 'Стрит', trio: 'Трио', corner: 'Угол', basket: 'Первые четыре', line: 'Линия', outside: '' };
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

// Выпавшее число 0..36
export const spinNumber = (seed = randomSeed()) => Math.floor(rng(seed)() * 37);

// Расчёт выигрыша: bets — { ключ ставки: сумма }
export function settle(bets, number) {
  let total = 0;
  const wins = {};
  for (const [k, amount] of Object.entries(bets)) {
    if (amount && BETS[k].win(number)) {
      wins[k] = Math.round(amount * BETS[k].mult * 100) / 100;
      total += wins[k];
    }
  }
  return { total: Math.round(total * 100) / 100, wins };
}

// Точный RTP ставки
export const rtp = (key) => (BETS[key].nums.length * BETS[key].mult) / 37;
