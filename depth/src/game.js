// Чистая логика «Глубины» (crash). Не зависит от Three.js — запускается в Node (tools/check.mjs).
//
// После старта подлодка 1.5 с уходит под воду, затем множитель растёт как e^(K·τ).
// Точка, где давление раздавит корпус, C: P(C ≥ m) = RTP / m — при любой стратегии
// (ручной подъём или авто) ожидаемый возврат равен RTP. ≈4% рейсов лопаются сразу на x1.00.

export const RTP = 0.97;
export const K = 0.1;              // x2 за 6.9 с, x10 за 23 с, x100 за 46 с
export const MAX_MULT = 1000;      // на x1000 подлодка всплывает сама
export const INTRO = 1.5;          // погружение до начала отсчёта
export const DESCENT = 42;         // метров в секунду
export const BETS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
export const AUTOS = [0, 1.2, 1.5, 2, 3, 5, 10, 25, 100];
export const ZONES = [
  { from: 0, name: 'Солнечная зона' },
  { from: 200, name: 'Сумеречная зона' },
  { from: 1000, name: 'Полночная зона' },
  { from: 2000, name: 'Бездна' },
];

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
  if (globalThis.crypto?.getRandomValues) return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  return Math.floor(Math.random() * 2 ** 32);
}

// Точка раздавливания по сиду рейса (воспроизводима: ?seed=…)
export function crashPoint(seed) {
  const r = rng(seed ^ 0x5eadbeef);
  r();
  const u = r();
  const c = Math.floor((100 * RTP) / (1 - u)) / 100;
  return Math.min(MAX_MULT, Math.max(1, c));
}

// Множитель через τ секунд после начала отсчёта (как его видит игрок — с округлением вниз до сотых)
export const multAt = (tau) => (tau <= 0 ? 1 : Math.min(MAX_MULT, Math.floor(Math.exp(K * tau) * 100 + 1e-9) / 100));
export const multRaw = (tau) => Math.min(MAX_MULT, Math.exp(K * Math.max(0, tau)));
export const tauAt = (m) => Math.log(m) / K;

// Глубина в метрах через s секунд после старта (плавный разгон в начале)
export function depthAt(s) {
  if (s <= 0) return 0;
  const a = 1.2; // время разгона
  return s < a ? (DESCENT * s * s) / (2 * a) : DESCENT * (s - a / 2);
}
export const zoneAt = (d) => ZONES.reduce((z, q) => (d >= q.from ? q : z), ZONES[0]);

// Итог рейса для стратегии «всплыть на m» (m = 0 — никогда): выплата в долях ставки
export function settle(C, target) {
  if (!target || target > C) return 0;
  return target;
}
