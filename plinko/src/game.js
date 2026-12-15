// Чистая логика «Фонарей удачи». Не зависит от Three.js — проверяется в Node (tools/rtp.mjs).
//
// Фонарик поднимается снизу вверх сквозь ряды штырьков. На каждом штырьке он уходит
// влево или вправо с вероятностью 1/2, поэтому номер верхней ячейки k (0..rows)
// распределён биномиально: P(k) = C(rows, k) / 2^rows. RTP считается точно.

export const ROWS = [8, 12, 16];

export const RISKS = {
  low: { label: 'Низкий' },
  mid: { label: 'Средний' },
  high: { label: 'Высокий' },
};

// Множители ячеек слева направо. Подобраны tools/make-tables.mjs (RTP ≈ 97%).
export const TABLES = {
  low: {
    8: [5.6, 2.5, 1.3, 0.8, 0.5, 0.8, 1.3, 2.5, 5.6],
    12: [10, 5.7, 3.1, 1.7, 1.1, 0.7, 0.5, 0.7, 1.1, 1.7, 3.1, 5.7, 10],
    16: [16, 10, 6.2, 3.8, 2.3, 1.4, 0.9, 0.7, 0.5, 0.7, 0.9, 1.4, 2.3, 3.8, 6.2, 10, 16],
  },
  mid: {
    8: [13, 3.7, 1.2, 0.6, 0.4, 0.6, 1.2, 3.7, 13],
    12: [33, 14, 4.8, 2, 0.9, 0.5, 0.4, 0.5, 0.9, 2, 4.8, 14, 33],
    16: [110, 41, 16, 6.8, 2.9, 1.4, 0.7, 0.5, 0.4, 0.5, 0.7, 1.4, 2.9, 6.8, 16, 41, 110],
  },
  high: {
    8: [29, 5.1, 1.1, 0.3, 0.2, 0.3, 1.1, 5.1, 29],
    12: [170, 36, 7.4, 1.8, 0.5, 0.2, 0.2, 0.2, 0.5, 1.8, 7.4, 36, 170],
    16: [1000, 220, 51, 12, 2.7, 0.8, 0.3, 0.2, 0.2, 0.2, 0.3, 0.8, 2.7, 12, 51, 220, 1000],
  },
};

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

const binom = (n, k) => {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
};

export const slotChance = (rows, k) => binom(rows, k) / 2 ** rows;

export function rtp(risk, rows) {
  return TABLES[risk][rows].reduce((s, m, k) => s + m * slotChance(rows, k), 0);
}

// Один запуск: путь (0 — влево, 1 — вправо на каждом ряду), ячейка и множитель.
export function drop(risk, rows, seed = randomSeed()) {
  const r = rng(seed);
  const path = [];
  for (let i = 0; i < rows; i++) path.push(r() < 0.5 ? 0 : 1);
  const slot = path.reduce((a, b) => a + b, 0);
  return { seed, risk, rows, path, slot, mult: TABLES[risk][rows][slot] };
}

// Уровень ячейки по множителю — от него зависят цвет и фигурка.
export function tier(mult) {
  if (mult >= 100) return 5; // золотая жаба
  if (mult >= 20) return 4;  // кошка удачи
  if (mult >= 5) return 3;   // слиток
  if (mult >= 2) return 2;   // красный конверт
  if (mult >= 1) return 1;   // монета
  return 0;
}
