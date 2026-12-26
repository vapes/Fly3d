// Проверка честности «Девятого вала»: RTP каждой ставки, частоты исходов, границы коэффициентов.
// node surf/tools/check.mjs [N]
import { makeWave, payoutCents, wins, PICKS, TRICKS, RTP } from '../src/game.js';

const N = Number(process.argv[2] || 1_000_000);
let ok = true;
const fail = (m) => { ok = false; console.log('ОШИБКА:', m); };
const sum = { stand: 0, trick: 0, fall: 0 }, sq = { ...sum }, hit = { ...sum }, exp = { ...sum }, theory = { ...sum };
const lo = { stand: 99, trick: 99, fall: 99 }, hi = { ...sum };
const seen = {};
for (let i = 0; i < N; i++) {
  const w = makeWave((i * 2654435761) >>> 0);
  seen[w.trick] = (seen[w.trick] || 0) + 1;
  if (w.outcome === 'trick' && !w.attempt) fail('финт без попытки');
  if (w.outcome === 'stand' && w.attempt) fail('устоял без финта, но с попыткой');
  for (const k of PICKS) {
    const x = payoutCents(w, k, 10000) / 10000;
    sum[k] += x; sq[k] += x * x; exp[k] += w.p[k]; hit[k] += wins(k, w.outcome);
    const t = w.p[k] * w.odds[k];
    theory[k] += t;
    if (t > RTP + 1e-9 || t < RTP - 0.01) fail(`RTP волны ${w.seed} на ${k}: ${t}`);
    lo[k] = Math.min(lo[k], w.odds[k]); hi[k] = Math.max(hi[k], w.odds[k]);
  }
}
for (const k of PICKS) {
  const m = sum[k] / N, se = Math.sqrt((sq[k] / N - m * m) / N);
  console.log(`${k.padEnd(5)}: RTP ${(m * 100).toFixed(2)}% (расчётный ${(theory[k] / N * 100).toFixed(2)}%), заходит ${(hit[k] / N * 100).toFixed(1)}%, коэффициенты x${lo[k]}–x${hi[k]}`);
  if (Math.abs(m - theory[k] / N) > 5 * se) fail(`RTP ${k}`);
  if (Math.abs(hit[k] - exp[k]) > 5 * Math.sqrt(N / 4)) fail(`частота ${k}`);
  if (lo[k] <= 1) fail(`коэффициент ${k} не выше 1`);
}
if (Object.keys(seen).length !== Object.keys(TRICKS).length) fail('выпадают не все финты');
if (JSON.stringify(makeWave(42)) !== JSON.stringify(makeWave(42))) fail('волна не воспроизводится по сиду');
console.log(ok ? 'OK' : 'ЕСТЬ ОШИБКИ');
process.exit(ok ? 0 : 1);
