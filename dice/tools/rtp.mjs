// Проверка математики «Трёх костей»: точный RTP каждой ставки (перебор 216 исходов)
// и симуляция бросков. node dice/tools/rtp.mjs [бросков]
import { BETS, rtp, rollDice, settle } from '../src/game.js';

const N = Number(process.argv[2] || 200000);
let bad = false;
const hits = {};
for (let i = 0; i < N; i++) {
  const d = rollDice((i * 2654435761) >>> 0);
  for (const k of Object.keys(BETS)) if (settle({ [k]: 1 }, d).total > 0) hits[k] = (hits[k] || 0) + 1;
}
for (const k of Object.keys(BETS)) {
  const exact = rtp(k), sim = ((hits[k] || 0) * BETS[k].mult) / N;
  console.log(`${(BETS[k].label + ' ' + BETS[k].sub).padEnd(18)} x${String(BETS[k].mult).padEnd(4)} RTP точно=${(exact * 100).toFixed(2)}%  симуляция=${(sim * 100).toFixed(2)}%`);
  if (exact < 0.955 || exact > 0.98) { console.error('  RTP вне 95.5–98%'); bad = true; }
}
if (bad) process.exit(1);
