// Проверка математики: node tools/rtp-sim.mjs [раундов]
import { SPEEDS, generateRound, landingChance, expectedMultiplier } from '../src/game.js';

const N = Number(process.argv[2] || 200000);
for (const key of Object.keys(SPEEDS)) {
  let paid = 0, wins = 0, maxMult = 0, events = 0;
  for (let i = 0; i < N; i++) {
    const r = generateRound(key, (i * 2654435761) >>> 0, { layout: false });
    paid += r.payoutMult;
    events += r.events.length;
    if (r.win) { wins++; maxMult = Math.max(maxMult, r.payoutMult); }
  }
  console.log(
    `${key.padEnd(7)} E[mult]=${expectedMultiplier(key).toFixed(3)} ` +
    `шанс посадки=${(landingChance(key) * 100).toFixed(1)}% ` +
    `RTP=${((paid / N) * 100).toFixed(2)}% побед=${((wins / N) * 100).toFixed(1)}% ` +
    `событий-исходов/раунд=${(events / N).toFixed(1)} макс.выигрыш=x${maxMult}`
  );
}
