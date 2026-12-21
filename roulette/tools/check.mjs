// Проверка траекторий шарика: приходит ли он точно в выпавшую лунку и нужный сектор,
// нет ли рывков, сколько длится запуск. node roulette/tools/check.mjs [запусков]
import { spinRound, WHEEL } from '../src/game.js';
import { planSpin, PW, SW } from '../src/spin.js';
import { DIM, surfaceY } from '../src/dims.js';

const N = Number(process.argv[2] || 2000);
const TAU = Math.PI * 2;
const angDiff = (a, b) => { const d = (((a - b) % TAU) + TAU) % TAU; return d > Math.PI ? d - TAU : d; };
let worstMain = 0, worstLower = 0, worstJump = 0, maxEnd = 0, sumEnd = 0, drops = 0, worstJumpAt = '';
for (let i = 0; i < N; i++) {
  const round = spinRound((i * 7919 + 3) >>> 0);
  const W0 = Math.random() * TAU, L0 = Math.random() * TAU;
  const plan = planSpin(round, { W0, L0, D: DIM, surfaceY });
  const dt = 1 / 240;
  let prev = null;
  for (let t = 0; t <= plan.end + 0.5; t += dt) {
    const p = plan.at(t);
    const x = p.r * Math.cos(p.a), z = -p.r * Math.sin(p.a);
    if (prev) {
      const j = Math.hypot(x - prev.x, z - prev.z, p.y - prev.y) / dt; // скорость, ед/с
      // на входе в нижнее колесо допускаем «отскок», в остальном — без телепортов
      if (j > worstJump) { worstJump = j; worstJumpAt = `${p.where} t=${t.toFixed(2)}`; }
    }
    prev = { x, z, y: p.y };
  }
  const tm = round.dropped ? plan.Tf0 - 0.01 : plan.end + 0.5;
  const pm = plan.at(tm);
  worstMain = Math.max(worstMain, Math.abs(angDiff(pm.a - plan.W(tm), WHEEL.indexOf(round.number) * PW)));
  if (round.dropped) {
    drops++;
    const te = plan.end + 0.5, pl = plan.at(te);
    worstLower = Math.max(worstLower, Math.abs(angDiff(pl.a - plan.L(te), round.sector * SW)));
    if (pl.where !== 'lower') { console.error('шарик не на нижнем колесе', round); process.exit(1); }
  }
  maxEnd = Math.max(maxEnd, plan.end); sumEnd += plan.end;
}
console.log(`запусков ${N}, провалов ${drops}`);
console.log(`точность: лунка ${(worstMain / PW * 100).toFixed(3)}% ширины, сектор ${(worstLower / SW * 100).toFixed(3)}% ширины`);
console.log(`макс. скорость шарика ${worstJump.toFixed(1)} ед/с (${worstJumpAt}); длительность ср. ${(sumEnd / N).toFixed(2)} с, макс ${maxEnd.toFixed(2)} с`);
if (worstMain > PW * 0.01 || worstLower > SW * 0.01) { console.error('шарик остановился не там'); process.exit(1); }
if (worstJump > 80) { console.error('рывок в траектории'); process.exit(1); }
