// Проверка математики рулетки: точный RTP всех ставок и симуляция. node roulette/tools/rtp.mjs [запусков]
import { BETS, rtp, spinNumber, settle } from '../src/game.js';

const N = Number(process.argv[2] || 200000);
let bad = false;
const kinds = {};
for (const [k, b] of Object.entries(BETS)) {
  const r = rtp(k);
  if (Math.abs(r - 36 / 37) > 1e-9) { console.error(`${k}: RTP ${r}`); bad = true; }
  kinds[b.kind] = (kinds[b.kind] || 0) + 1;
}
console.log('ставок по видам:', JSON.stringify(kinds), 'всего', Object.keys(BETS).length);
const all = Object.fromEntries(Object.keys(BETS).map((k) => [k, 1]));
const nums = new Array(37).fill(0);
let ret = 0;
for (let i = 0; i < N; i++) {
  const n = spinNumber((i * 2654435761 + 12345) >>> 0);
  nums[n]++;
  ret += settle(all, n).total;
}
const sim = ret / N / Object.keys(BETS).length;
console.log(`RTP точно=${(36 / 37 * 100).toFixed(2)}%  симуляция (все ставки сразу)=${(sim * 100).toFixed(2)}%`);
const dev = Math.max(...nums.map((c) => Math.abs(c / (N / 37) - 1)));
console.log(`равномерность чисел ±${(dev * 100).toFixed(1)}%`);
if (Math.abs(sim - 36 / 37) > 0.02 || dev > 0.1) bad = true;
if (bad) process.exit(1);
