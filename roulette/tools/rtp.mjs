// Проверка математики «Двойного дна»: точный RTP каждой ставки и симуляция запусков.
// node roulette/tools/rtp.mjs [запусков]
import { BETS, rtp, spinRound, settle, TRAPDOORS, LOWER, LOWER_AVG } from '../src/game.js';

const N = Number(process.argv[2] || 200000);
let bad = false;
const ret = {}, nums = new Array(37).fill(0), secs = new Array(LOWER.length).fill(0);
let drops = 0;
const all = Object.fromEntries(Object.keys(BETS).map((k) => [k, 1]));
for (let i = 0; i < N; i++) {
  const r = spinRound((i * 2654435761 + 12345) >>> 0);
  nums[r.number]++; secs[r.sector]++;
  if (r.trapdoors.length !== TRAPDOORS || new Set(r.trapdoors).size !== TRAPDOORS) { console.error('люки повторяются', r); process.exit(1); }
  if (r.dropped) drops++;
  const { wins } = settle(all, r);
  for (const [k, w] of Object.entries(wins)) ret[k] = (ret[k] || 0) + w;
}
const show = ['n0', 'n17', 'n36', 'red', 'black', 'odd', 'even', 'low', 'high', 'd1', 'd2', 'd3', 'c1', 'c2', 'c3'];
for (const k of Object.keys(BETS)) {
  const exact = rtp(k), sim = (ret[k] || 0) / N;
  if (show.includes(k)) console.log(`${BETS[k].label.padEnd(16)} RTP точно=${(exact * 100).toFixed(2)}%  симуляция=${(sim * 100).toFixed(2)}%`);
  if (exact < 0.955 || exact > 0.98) { console.error(`  ${k}: RTP вне 95.5–98%`); bad = true; }
}
// прямые ставки в среднем по всем числам — симуляция должна сойтись с точным значением
const straightSim = Object.keys(BETS).filter((k) => BETS[k].straight != null).reduce((s, k) => s + (ret[k] || 0), 0) / N / 37;
console.log(`прямые ставки в среднем: точно=${(rtp('n0') * 100).toFixed(2)}%  симуляция=${(straightSim * 100).toFixed(2)}%`);
console.log(`провалов на нижнее колесо: ${(drops / N * 100).toFixed(2)}% (ожидается ${(TRAPDOORS / 37 * 100).toFixed(2)}%), средний множитель внизу x${LOWER_AVG.toFixed(2)}`);
const dev = (arr) => Math.max(...arr.map((c) => Math.abs(c / (N / arr.length) - 1)));
console.log(`равномерность: числа ±${(dev(nums) * 100).toFixed(1)}%, сектора ±${(dev(secs) * 100).toFixed(1)}%`);
if (Math.abs(straightSim - rtp('n0')) > 0.03) { console.error('симуляция прямых ставок не сходится'); bad = true; }
if (bad) process.exit(1);
