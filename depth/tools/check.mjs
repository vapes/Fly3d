// Проверка честности «Глубины»: распределение точки раздавливания и RTP при разных стратегиях.
// node depth/tools/check.mjs [N]
import { crashPoint, settle, multAt, tauAt, RTP, AUTOS, MAX_MULT } from '../src/game.js';

const N = Number(process.argv[2] || 1_000_000);
let ok = true;
const fail = (m) => { ok = false; console.log('ОШИБКА:', m); };

const cs = new Float64Array(N);
for (let i = 0; i < N; i++) cs[i] = crashPoint((i * 2654435761) >>> 0);

const instant = cs.filter((c) => c === 1).length / N;
const expInstant = 1 - RTP / 1.01;
console.log(`сразу на x1.00: ${(instant * 100).toFixed(2)}%  ожидается ${(expInstant * 100).toFixed(2)}%`);
if (Math.abs(instant - expInstant) > 5 * Math.sqrt(expInstant / N) + 1e-4) fail('доля x1.00');
for (const m of [1.5, 2, 5, 10, 100]) {
  const p = cs.filter((c) => c >= m).length / N;
  const exp = RTP / m;
  const se = Math.sqrt(exp * (1 - exp) / N);
  console.log(`P(C ≥ x${m}) = ${(p * 100).toFixed(3)}%  ожидается ${(exp * 100).toFixed(3)}%`);
  if (Math.abs(p - exp) > 5 * se + 1e-4) fail(`распределение на x${m}`);
}
for (const a of AUTOS.filter(Boolean).concat([1.01, 1.97, 33.3])) {
  let ret = 0;
  for (let i = 0; i < N; i++) ret += settle(cs[i], a);
  const rtp = ret / N;
  const p = RTP / a, se = a * Math.sqrt(p * (1 - p) / N);
  console.log(`авто x${a}: RTP ${(rtp * 100).toFixed(2)}%`);
  if (Math.abs(rtp - RTP) > 5 * se + 1e-3) fail(`RTP при авто x${a}`);
}
// множитель на экране в момент раздавливания не превышает C, и показывает C ровно на tc
for (const c of [1.01, 1.5, 2, 3.33, 10, 123.45, MAX_MULT]) {
  const m = multAt(tauAt(c));
  if (m > c || m < c - 0.011) fail(`multAt(tauAt(${c})) = ${m}`);
}
if (cs.reduce((a, c) => Math.max(a, c), 0) > MAX_MULT) fail('множитель выше потолка');
console.log(ok ? 'OK' : 'ЕСТЬ ОШИБКИ');
process.exit(ok ? 0 : 1);
