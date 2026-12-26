// Ставки: какие бывают, коэффициенты и выплаты. Шанс каждой ставки — точная сумма по всем исходам и историям гонки,
// поэтому и у составных ставок возврат такой же, как у простых. Перемножать коэффициенты нельзя: события зависят друг от друга.
import { outcomes, TARGET } from '../../oval/src/game.js';
import { stories } from '../../oval/src/race.js';

const pairs = [0, 1, 2].flatMap((a) => [0, 1, 2].filter((b) => b !== a).map((b) => 'c' + a + b));
// w0 — придёт первой, s0 — финиширует, c01 — нулевая первая, а первая сойдёт; остальные — про гонку целиком
export const SPECIAL = ['all', 'two', 'pile', 'hurt'], BET_KEYS = ['w0', 'w1', 'w2', 's0', 's1', 's2', ...pairs, ...SPECIAL];
export const MAX_BET = 1000;             // предел на одну ставку; ставки только целые: выплата выходит точной, без округления
export const combos = (i) => pairs.filter((k) => +k[1] === i), carOf = (k) => (/^[wsc]\d/.test(k) ? +k[1] : null);

// o: { winner, crashed, pile, hurt } — hurt: машина, которую развернуло или ударило о стену, но она поехала дальше
export function isWin(k, o) {
  if (k === 'all') return !o.crashed.some(Boolean);
  if (k === 'two') return o.crashed.filter(Boolean).length === 2;
  if (k === 'pile') return !!o.pile;
  if (k === 'hurt') return o.hurt === o.winner;
  return k[0] === 'w' ? o.winner === +k[1] : k[0] === 's' ? !o.crashed[+k[1]] : o.winner === +k[1] && o.crashed[+k[2]];
}
export const factsOf = (story) => ({ pile: !!story.pile, hurt: story.inc ? story.who : null });

export function chances(pace, risk) {
  const p = Object.fromEntries(BET_KEYS.map((k) => [k, 0]));
  for (const o of outcomes(pace, risk)) for (const s of stories(o)) for (const k of BET_KEYS) if (isWin(k, { ...o, ...factsOf(s) })) p[k] += o.p * s.p;
  return p;
}
export const oddsTable = (pace, risk) => Object.fromEntries(Object.entries(chances(pace, risk)).map(([k, p]) => [k, Math.floor((100 * TARGET) / p + 1e-9) / 100]));

// Чужие данные: null, если хоть одна ставка недопустима
export function cleanBets(raw) {
  if (!raw || typeof raw !== 'object') return null; const b = {};
  for (const k of BET_KEYS) { const v = raw[k]; if (v == null || v === 0) continue; if (!Number.isInteger(v) || v < 0 || v > MAX_BET) return null; b[k] = v; }
  return b;
}
export function settle(odds, bets, o) {
  const wins = {}; let cents = 0;
  for (const [k, v] of Object.entries(bets)) if (isWin(k, o)) { const c = v * Math.round(odds[k] * 100); wins[k] = c / 100; cents += c; }
  return { wins, total: cents / 100 };
}

// Что уже ясно по ходу гонки: true — сыграла, false — нет, null — пока неизвестно.
// f: { out: [да/нет ×3], home: [доехала ×3], winner, pile, hurt: [×3] }
export function known(k, f) {
  const out = f.out.filter(Boolean).length, done = f.winner != null;
  if (k === 'all') return out ? false : f.home.every(Boolean) || null;
  if (k === 'two') return out === 2 ? true : done ? false : null;
  if (k === 'pile') return f.pile ? true : done ? false : null;
  if (k === 'hurt') return done ? f.hurt[f.winner] : null;
  const a = +k[1], first = f.winner === a ? true : done || f.out[a] ? false : null;
  if (k[0] === 'w') return first;
  if (k[0] === 's') return f.out[a] ? false : f.home[a] || null;
  const gone = f.out[+k[2]] ? true : done ? false : null;
  return first === false || gone === false ? false : first && gone ? true : null;
}
