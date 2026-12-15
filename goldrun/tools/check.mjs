// Проверка «Золотого рейса» (рескин Fly3D):
//  1) исход и выплата совпадают с Fly3D (та же математика, тот же RTP);
//  2) раскладка: фоновый трафик не задевает грузовик, полицию и заслон; арки стоят на пути;
//     при успехе грузовик заезжает в амбар, при неудаче упирается в заслон.
// node goldrun/tools/check.mjs [раундов на режим]
import * as FLY from '../../src/game.js';
import { generateRound, SPEEDS, TRUCK, POLICE, VEHICLES, vehX, vehZ, overlaps, sampleAt, barnGeometry, RAM } from '../src/game.js';

const N = Number(process.argv[2] ?? 400);
let fail = 0;
const bad = (m) => { fail++; if (fail < 15) console.log('  ✗', m); };

for (const key of Object.keys(SPEEDS)) {
  let paid = 0, wins = 0, maxGen = 0, veh = 0, dur = 0;
  // RTP той же математики Fly3D на большом числе раундов (быстро, без раскладки)
  const M = 200000;
  let fp = 0;
  for (let i = 0; i < M; i++) fp += FLY.generateRound(key, (i * 2654435761) >>> 0, { layout: false }).payoutMult;
  for (let i = 0; i < N; i++) {
    const seed = (i * 40503 + 17) >>> 0;
    const t0 = performance.now();
    const R = generateRound(key, seed);
    maxGen = Math.max(maxGen, performance.now() - t0);
    const F = FLY.generateRound(key, seed, { layout: false });
    if (F.win !== R.win || F.payoutMult !== R.payoutMult) bad(`${key} seed ${seed}: исход отличается от Fly3D`);
    paid += R.payoutMult; wins += R.win ? 1 : 0; veh += R.vehicles.length; dur += R.tEnd;
    const S = R.samples;
    // трафик
    for (const v of R.vehicles) {
      const d = VEHICLES[v.type];
      for (const p of S) {
        if (overlaps(p.x, p.z, p.yaw, TRUCK.len, TRUCK.wid, vehX(v, p.t), vehZ(v), d.len, d.wid)) { bad(`${key} seed ${seed}: ${v.type} ${v.lane} задевает грузовик в t=${p.t.toFixed(2)}`); break; }
      }
      for (const e of R.rams) {
        for (let t = e.t - RAM.lead; t < e.t; t += 0.02) {
          const q = R.policeAt(e, t);
          if (q && overlaps(q.x, q.z, 0, POLICE.len, POLICE.wid, vehX(v, t), vehZ(v), d.len, d.wid)) { bad(`${key} seed ${seed}: ${v.type} задевает полицию`); t = 1e9; }
        }
      }
    }
    // полиция не касается грузовика до момента тарана; при промахе не касается вовсе
    for (const e of R.rams) {
      for (let t = e.t - RAM.lead; t <= e.t; t += 0.01) {
        const q = R.policeAt(e, t); if (!q) continue;
        const p = sampleAt(S, t);
        const hit = overlaps(p.x, p.z, 0, TRUCK.len, TRUCK.wid, q.x, q.z, POLICE.len, POLICE.wid, 0, e.type === 'rocket' && t > e.t - 0.03 ? 0.15 : 0);
        if (hit && !(e.type === 'rocket' && t > e.t - 0.03)) { bad(`${key} seed ${seed}: таран (${e.type}) касается раньше времени t=${t.toFixed(2)} из ${e.t.toFixed(2)}`); break; }
      }
      if (e.type === 'rocket') {
        const q = R.policeAt(e, e.t), p = sampleAt(S, e.t);
        if (!overlaps(p.x, p.z, 0, TRUCK.len, TRUCK.wid, q.x, q.z, POLICE.len, POLICE.wid, 0, 0.15)) bad(`${key} seed ${seed}: таран не достал грузовик`);
      }
    }
    // арки
    for (const g of R.gates) {
      const k = S.findIndex((p) => p.x >= g.x);
      const tz = k < 0 ? null : S[k].z;
      if (!g.decoy && Math.abs(tz - g.z) > 0.6) bad(`${key} seed ${seed}: арка не на пути`);
      if (g.decoy && tz != null && Math.abs(tz - g.z) < 3) bad(`${key} seed ${seed}: обманка на пути грузовика`);
    }
    // финал
    const last = S[S.length - 1];
    if (R.win) {
      const gm = barnGeometry(R.finalBarn);
      if (Math.hypot(last.x - gm.D.x, last.z - gm.D.z) > 10) bad(`${key} seed ${seed}: не доехал до амбара`);
    } else if (Math.abs(last.x - (R.rbX - TRUCK.len / 2 - POLICE.wid / 2)) > 1) bad(`${key} seed ${seed}: не упёрся в заслон`);
  }
  console.log(`${key.padEnd(7)} RTP Fly3D (200k)=${((fp / M) * 100).toFixed(2)}%  побед=${((wins / N) * 100).toFixed(1)}%  длительность≈${(dur / N).toFixed(1)} с  машин≈${(veh / N).toFixed(0)}  генерация max ${maxGen.toFixed(0)} мс`);
}
if (fail) { console.log(`ОШИБОК: ${fail}`); process.exit(1); }
console.log('OK');
