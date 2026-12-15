// Чистая логика игры «Три кости». Не зависит от Three.js — проверяется в Node (tools/rtp.mjs).
//
// Бросаются три честные кости: 216 равновероятных исходов. Множители подобраны так,
// что у каждой ставки RTP ≈ 97% (множитель ≈ 210 / число выигрышных исходов).
// Множитель — это полный возврат вместе со ставкой (x2 = ставка + столько же).

const sum = (d) => d[0] + d[1] + d[2];
const isTriple = (d) => d[0] === d[1] && d[1] === d[2];

// Ставки на сумму: множитель по числу комбинаций
const TOTAL_MULT = { 4: 70, 5: 35, 6: 21, 7: 14, 8: 10, 9: 8.4, 10: 7.8, 11: 7.8, 12: 8.4, 13: 10, 14: 14, 15: 21, 16: 35, 17: 70 };

export const BETS = {
  small: { label: 'Малое', sub: '4–10', mult: 2, win: (d) => !isTriple(d) && sum(d) <= 10 },
  big: { label: 'Большое', sub: '11–17', mult: 2, win: (d) => !isTriple(d) && sum(d) >= 11 },
  odd: { label: 'Нечёт', sub: '', mult: 2, win: (d) => !isTriple(d) && sum(d) % 2 === 1 },
  even: { label: 'Чёт', sub: '', mult: 2, win: (d) => !isTriple(d) && sum(d) % 2 === 0 },
  anyTriple: { label: 'Любой триплет', sub: '', mult: 35, win: isTriple },
};
for (const [t, m] of Object.entries(TOTAL_MULT)) {
  BETS['t' + t] = { label: t, sub: '', mult: m, total: Number(t), win: (d) => sum(d) === Number(t) };
}
for (let v = 1; v <= 6; v++) {
  BETS['tr' + v] = { label: `${v}${v}${v}`, sub: '', mult: 210, triple: v, win: (d) => isTriple(d) && d[0] === v };
}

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

// Результат броска: три числа 1..6
export function rollDice(seed = randomSeed()) {
  const r = rng(seed);
  return [1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6), 1 + Math.floor(r() * 6)];
}

// Расчёт выигрыша: bets — { ключ ставки: сумма }
export function settle(bets, dice) {
  let total = 0;
  const wins = {};
  for (const [k, amount] of Object.entries(bets)) {
    if (!amount) continue;
    if (BETS[k].win(dice)) {
      wins[k] = Math.round(amount * BETS[k].mult * 100) / 100;
      total += wins[k];
    }
  }
  return { total: Math.round(total * 100) / 100, wins };
}

// Точный RTP ставки: перебор всех 216 исходов
export function rtp(key) {
  let s = 0;
  for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) for (let c = 1; c <= 6; c++) if (BETS[key].win([a, b, c])) s += BETS[key].mult;
  return s / 216;
}

export const describe = (d) => {
  const s = sum(d);
  if (isTriple(d)) return `${s} · триплет`;
  return `${s} · ${s <= 10 ? 'малое' : 'большое'} · ${s % 2 ? 'нечёт' : 'чёт'}`;
};
