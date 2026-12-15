// Проверка математики: точный RTP по таблицам и симуляция запусков.
// node plinko/tools/rtp.mjs [запусков на режим]
import { TABLES, ROWS, rtp, drop } from '../src/game.js';

const N = Number(process.argv[2] || 100000);
let bad = false;
for (const risk of Object.keys(TABLES)) {
  for (const rows of ROWS) {
    const t = TABLES[risk][rows];
    if (t.length !== rows + 1) { console.error(`${risk}/${rows}: ячеек ${t.length}, нужно ${rows + 1}`); bad = true; }
    const exact = rtp(risk, rows);
    let paid = 0;
    for (let i = 0; i < N; i++) paid += drop(risk, rows, (i * 2654435761) >>> 0).mult;
    const sim = paid / N;
    console.log(`${risk.padEnd(4)} ${String(rows).padStart(2)} рядов  RTP точно=${(exact * 100).toFixed(2)}%  симуляция=${(sim * 100).toFixed(2)}%  макс=x${Math.max(...t)}`);
    if (exact < 0.96 || exact > 0.98) { console.error('  RTP вне 96–98%'); bad = true; }
  }
}
if (bad) process.exit(1);
