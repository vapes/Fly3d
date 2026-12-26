// Чистая логика «Девятого вала». Не зависит от Three.js — запускается в Node (tools/check.mjs).
//
// Каждая волна — отдельный раунд. Исход один из трёх:
//   trick — сделал финт и устоял, stand — просто устоял, fall — упал.
// Ставки: «устоит» выигрывает и на stand, и на trick; «финт» — только на trick; «упадёт» — на fall.
// Волна вместе с исходом определяется сидом ДО ставки и от ставки не зависит.
// Волну можно пропустить бесплатно: возврат у всех ставок на всех волнах одинаковый, ≈97%.

export const RTP = 0.97;
export const BETS = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
export const PICKS = ['stand', 'trick', 'fall'];
export const TRICKS = {
  spin: { name: 'Аэриал 360', ease: 0.5 },
  tube: { name: 'Проход в трубе', ease: 0.56 },
  shove: { name: 'Кикфлип', ease: 0.38 },
  flip: { name: 'Бэкфлип', ease: 0.28 },
};
const H_MIN = 2.4, H_MAX = 5;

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

const odds = (p) => Math.floor((100 * RTP) / p + 1e-9) / 100;

export function makeWave(seed) {
  const r = rng(seed ^ 0x9e3779b9);
  r();
  const size = r();
  const height = Math.round((H_MIN + (H_MAX - H_MIN) * size) * 10) / 10;
  const trick = Object.keys(TRICKS)[Math.floor(r() * 4)];
  const pFall = 0.25 + 0.33 * size + 0.1 * (r() - 0.5);              // 20–63%
  const pTrick = (1 - pFall) * TRICKS[trick].ease * (0.85 + 0.3 * r());
  const p = { fall: pFall, trick: pTrick, stand: 1 - pFall };
  const u = r();
  const outcome = u < pFall ? 'fall' : u < pFall + pTrick ? 'trick' : 'stand';
  // Как это будет выглядеть: упасть можно и на попытке финта, и просто на вираже
  const attempt = outcome === 'trick' || (outcome === 'fall' && r() < 0.55);
  return {
    seed, height, trick, p, outcome, attempt,
    odds: { stand: odds(p.stand), trick: odds(p.trick), fall: odds(p.fall) },
  };
}

export const wins = (pick, outcome) => pick === outcome || (pick === 'stand' && outcome === 'trick');
// Выплата в центах: деньги считаем целыми, чтобы не копить ошибки округления
export const payoutCents = (wave, pick, betCents) =>
  wins(pick, wave.outcome) ? Math.round(betCents * wave.odds[pick]) : 0;
