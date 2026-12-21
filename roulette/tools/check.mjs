// Проверка траекторий шарика: приходит ли он точно в выпавшую лунку, нет ли рывков, сколько длится запуск.
// node roulette/tools/check.mjs [запусков]
import { spinNumber, WHEEL, BETS } from '../src/game.js';
import { planSpin, PW } from '../src/spin.js';
import { DIM, surfaceY, betXZ, cellRect } from '../src/dims.js';

const N = Number(process.argv[2] || 2000);
const TAU = Math.PI * 2;
const angDiff = (a, b) => { const d = (((a - b) % TAU) + TAU) % TAU; return d > Math.PI ? d - TAU : d; };
let worst = 0, worstJump = 0, maxEnd = 0, sumEnd = 0, at = '';
for (let i = 0; i < N; i++) {
  const n = spinNumber((i * 7919 + 3) >>> 0);
  const plan = planSpin(n, { W0: Math.random() * TAU, D: DIM, surfaceY });
  const dt = 1 / 240;
  let prev = null;
  for (let t = 0; t <= plan.end; t += dt) {
    const p = plan.at(t);
    const x = p.r * Math.cos(p.a), z = -p.r * Math.sin(p.a);
    if (prev) { const j = Math.hypot(x - prev.x, z - prev.z, p.y - prev.y) / dt; if (j > worstJump) { worstJump = j; at = `${p.where} t=${t.toFixed(2)}`; } }
    prev = { x, z, y: p.y };
  }
  const te = plan.end + 1, pe = plan.at(te);
  worst = Math.max(worst, Math.abs(angDiff(pe.a - plan.W(te), WHEEL.indexOf(n) * PW)));
  maxEnd = Math.max(maxEnd, plan.end); sumEnd += plan.end;
}
console.log(`запусков ${N}: точность лунки ${(worst / PW * 100).toFixed(3)}% ширины`);
console.log(`макс. скорость шарика ${worstJump.toFixed(1)} ед/с (${at}); длительность ср. ${(sumEnd / N).toFixed(2)} с, макс ${maxEnd.toFixed(2)} с`);
// фишки каждой ставки лежат внутри стола и не совпадают друг с другом
const spots = new Map();
for (const [k, b] of Object.entries(BETS)) {
  const [x, z] = betXZ(k, b.nums);
  const id = x.toFixed(3) + ',' + z.toFixed(3);
  if (spots.has(id)) { console.error(`ставки ${k} и ${spots.get(id)} в одной точке`); process.exit(1); }
  spots.set(id, k);
}
if (cellRect('c3')[0] < cellRect('n36')[0]) process.exit(1);
if (worst > PW * 0.01) { console.error('шарик остановился не там'); process.exit(1); }
if (worstJump > 80) { console.error('рывок в траектории'); process.exit(1); }
