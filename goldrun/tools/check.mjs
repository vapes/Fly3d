// Проверка «Золотого рейса»:
//  1) RTP: P(C ≥ m) = RTP/m для любой цели авто-амбара;
//  2) план погони: до аварии никто не задевает грузовик, авария — ровно в tc;
//  3) побег в амбар из случайного момента: путь свободен.
// node goldrun/tools/check.mjs [раундов]
import {
  generateRound, crashPoint, rng, RTP, MAX_MULT, INTRO, TRUCK, VEHICLES,
  truckX, truckZ, vehX, vehZ, planEscape, overlaps, multAt, tauForMult,
} from '../src/game.js';

const N = Number(process.argv[2] ?? 3000);
let fail = 0;
const bad = (msg) => { fail++; if (fail < 15) console.log('  ✗', msg); };

// ---- 1. RTP ----
{
  const r = rng(99);
  const M = 2_000_000;
  const targets = [1.01, 1.2, 1.5, 2, 3, 5, 10, 50, 100];
  const ret = new Map(targets.map((t) => [t, 0]));
  for (let i = 0; i < M; i++) {
    const c = crashPoint(r());
    for (const t of targets) if (c >= t) ret.set(t, ret.get(t) + t);
  }
  console.log('RTP по цели авто-амбара (2 млн раундов, теория ' + (RTP * 100).toFixed(1) + '%):');
  console.log('  ' + targets.map((t) => `x${t}: ${((ret.get(t) / M) * 100).toFixed(2)}%`).join('  '));
  for (const t of targets.slice(0, 6)) if (Math.abs(ret.get(t) / M - RTP) > 0.006) bad(`RTP x${t} = ${ret.get(t) / M}`);
  // точная формула
  let exact = 0;
  for (let u = 0; u < 1; u += 1e-6) if (crashPoint(u) >= 2) exact += 1e-6;
  console.log(`  P(C ≥ 2) = ${exact.toFixed(4)} (теория ${(RTP / 2).toFixed(4)}); x1.00 сразу: ${(1 - RTP) * 100}%`);
  // множитель на экране не может перешагнуть C до аварии
  for (const c of [1, 1.01, 1.5, 2.37, 10, 999.99]) {
    const tc = Math.log(c + 0.01) / 0.12;
    if (multAt(tc - 1e-4) > c) bad(`multAt до аварии > C (${c})`);
    if (multAt(tauForMult(c)) < c) bad(`цель ${c} не достигается`);
  }
}

// ---- 2/3. План погони и побег ----
const stats = { rounds: 0, veh: 0, near: 0, crashes: 0, escapes: 0, ghosts: 0, nearGhosts: 0, knocks: 0, evades: 0, brakes: 0, maxGen: 0 };
const crashAfter = [];
const pick = rng(777);
for (let i = 0; i < N; i++) {
  const seed = (i * 2654435761) >>> 0;
  const t0 = performance.now();
  const R = generateRound(seed);
  stats.maxGen = Math.max(stats.maxGen, performance.now() - t0);
  stats.rounds++;
  stats.veh += R.vehicles.length;
  const tStop = Math.min(R.tc, R.tEnd);
  for (const v of R.vehicles) {
    if (v.role === 'near') stats.near++;
    const dims = VEHICLES[v.type];
    const isCrash = v === R.crashVeh;
    for (let tau = -INTRO; tau < tStop - (isCrash ? 1e-3 : 0); tau += 0.01) {
      if (overlaps(truckX(tau), truckZ(R.segs, tau), 0, vehX(v, tau), vehZ(v, tau), dims)) {
        bad(`seed ${seed}: ${v.role} ${v.type} ${v.lane} задевает грузовик в τ=${tau.toFixed(2)} (tc=${R.tc.toFixed(2)})`);
        break;
      }
    }
  }
  if (R.willCrash) {
    stats.crashes++;
    const v = R.crashVeh;
    if (!v) { bad(`seed ${seed}: нет машины для аварии`); continue; }
    const tau = R.tc + 0.03;
    if (!overlaps(truckX(tau), truckZ(R.segs, tau), 0, vehX(v, tau), vehZ(v, tau), VEHICLES[v.type])) bad(`seed ${seed}: авария не случилась в tc=${R.tc.toFixed(2)} (${v.lane})`);
  }

  // побег в случайный момент до аварии
  if (R.tc > 0.3) {
    const tp = pick() * Math.min(R.tc - 0.01, 40);
    const vehicles = R.vehicles.map((v) => ({ ...v, swerves: v.swerves.map((s) => ({ ...s })) }));
    const esc = planEscape(R, tp, vehicles);
    stats.escapes++;
    for (const v of vehicles) {
      if (v.ghost != null) { stats.ghosts++; if (Math.abs(vehX(v, tp) - truckX(tp)) < 120) stats.nearGhosts++; continue; }
      if (v.knock) { stats.knocks++; continue; }
      if (v.brake) stats.brakes++;
      if (v.swerves.some((s) => s.evade)) stats.evades++;
      for (const p of esc.samples) {
        if (Math.abs(p.z) > 11) break;
        if (overlaps(p.x, p.z, p.plan ? 0 : p.yaw, vehX(v, p.tau), vehZ(v, p.tau), VEHICLES[v.type])) {
          bad(`seed ${seed}: побег в τ=${tp.toFixed(2)} — ${v.role} ${v.type} ${v.lane} в τ=${p.tau.toFixed(2)}`);
          break;
        }
      }
    }
    const last = esc.samples[esc.samples.length - 1];
    crashAfter.push(last.tau - tp);
    if (Math.hypot(last.x - esc.geom.D.x, last.z - esc.geom.D.z) > 10) bad(`seed ${seed}: грузовик не доехал до амбара`);
  }
}
crashAfter.sort((a, b) => a - b);
console.log(`Раундов: ${stats.rounds}, машин в среднем: ${(stats.veh / stats.rounds).toFixed(0)}, промахов в среднем: ${(stats.near / stats.rounds).toFixed(1)}, аварий: ${stats.crashes}`);
console.log(`Генерация раунда: max ${stats.maxGen.toFixed(1)} мс`);
console.log(`Побегов: ${stats.escapes}; машин уклонилось: ${stats.evades}, затормозило: ${stats.brakes}, убрано: ${stats.ghosts} (из них ближе 120 м: ${stats.nearGhosts}), сбито: ${stats.knocks}`);
console.log(`Путь до амбара: медиана ${crashAfter[crashAfter.length >> 1].toFixed(1)} с, максимум ${crashAfter[crashAfter.length - 1].toFixed(1)} с`);
if (fail) { console.log(`ОШИБОК: ${fail}`); process.exit(1); }
console.log('OK');
