// Проверка физики броска: длительность, доля «неровных» бросков, распределение граней.
// node --import ./dice/tools/loader.mjs dice/tools/physics-check.mjs [бросков]
import { simulateThrow, TABLE, FPS } from '../src/physics.js';

const N = Number(process.argv[2] || 300);
let bad = 0, dur = 0, maxDur = 0, ms = 0, out = 0;
const faces = [0, 0, 0, 0, 0, 0, 0];
for (let i = 0; i < N; i++) {
  const t0 = performance.now();
  const t = simulateThrow({ mouth: { x: 5.0, y: 3.0, z: 2.4 }, dir: { x: -1, y: -0.15, z: -0.42 } });
  ms += performance.now() - t0;
  if (!t.ok) bad++;
  const d = t.frames.length / FPS; dur += d; maxDur = Math.max(maxDur, d);
  for (const f of t.faces) faces[f]++;
  for (const fr of t.frames) for (const s of fr) if (Math.abs(s[0]) > TABLE.hw || Math.abs(s[2]) > TABLE.hd) out++;
}
console.log(`бросков ${N}: неровно легли ${(bad / N * 100).toFixed(1)}%, длительность ср. ${(dur / N).toFixed(2)} с, макс ${maxDur.toFixed(2)} с, расчёт ${(ms / N).toFixed(1)} мс, вылетов за борт ${out}`);
console.log('грани сверху (физически, до подмены):', faces.slice(1).join(' '));
