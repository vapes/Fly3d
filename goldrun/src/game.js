// Чистая игровая логика «Золотого рейса»: исход раунда, план погони и трафика, путь к амбару.
// Не зависит от Three.js — запускается в Node (см. tools/check.mjs).
//
// Механика «crash»: множитель растёт как e^(K·τ). В момент tc грузовик врезается в машину.
// Игрок может нажать «В АМБАР» в любой момент до tc — множитель фиксируется, грузовик уходит в амбар.
// Точка аварии C: P(C ≥ m) = RTP / m, т.е. при любой стратегии ожидаемый возврат = RTP.

export const RTP = 0.97;
export const K = 0.12;            // скорость роста множителя: x2 за 5.8 с, x10 за 19 с
export const MAX_MULT = 1000;     // потолок: на x1000 грузовик сам уходит в амбар
export const INTRO = 2.4;         // разгон от хранилища до начала отсчёта (множитель x1.00)
export const PHASE2_MULT = 1.6;   // с этого множителя грузовик выезжает на встречку
export const T_SWITCH = Math.log(PHASE2_MULT) / K;
export const CROSS_DUR = 1.2;     // переход через двойную сплошную

// Полосы: z > 0 — попутные (правостороннее движение, грузовик едет в +x), z < 0 — встречные.
export const LANES = {
  o1: { z: 1.8, speed: 21, dir: 1 },
  o2: { z: 5.4, speed: 17, dir: 1 },
  c1: { z: -1.8, speed: -23, dir: -1 },
  c2: { z: -5.4, speed: -19, dir: -1 },
};
export const LANE_KEYS = Object.keys(LANES);
export const OTHER = { o1: 'o2', o2: 'o1', c1: 'c2', c2: 'c1' };
export const ROAD_EDGE = 7.6;     // край асфальта
export const DEPOT_Z = 11.5;      // стоянка у хранилища

export const TRUCK = { len: 7.4, wid: 2.5 };
export const VEHICLES = {
  sedan:  { len: 4.6, wid: 1.9, w: 5 },
  suv:    { len: 4.9, wid: 2.0, w: 3 },
  pickup: { len: 5.4, wid: 2.0, w: 3 },
  van:    { len: 5.2, wid: 2.1, w: 2 },
  semi:   { len: 14,  wid: 2.5, w: 1.3 },
};
const TYPE_KEYS = Object.keys(VEHICLES);

// Скорость грузовика
const V0 = 30, VA = 14, VT = 30;

// Манёвр уклонения: грузовик начинает перестроение за SWERVE_LEAD до контакта.
// При аварии встречная машина в последние CRASH_LEAD секунды дёргается туда же —
// до этого момента авария и промах выглядят одинаково.
export const SWERVE_LEAD = 0.45, SWERVE_DUR = 0.6;
export const CRASH_LEAD = 0.2, CRASH_DUR = 0.32;

// ---------- ГПСЧ ----------
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function randomSeed() {
  if (globalThis.crypto?.getRandomValues) return globalThis.crypto.getRandomValues(new Uint32Array(1))[0];
  return Math.floor(Math.random() * 2 ** 32);
}

export const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
export const multAt = (tau) => (tau <= 0 ? 1 : Math.floor(Math.exp(K * tau) * 100 + 1e-9) / 100);
export const tauForMult = (m) => Math.log(m) / K;

// Точка аварии из равномерного u ∈ [0,1): C = floor(100·RTP/(1-u))/100, не меньше 1.00
export function crashPoint(u) {
  const c = Math.floor((100 * RTP) / (1 - u)) / 100;
  return Math.min(MAX_MULT, Math.max(1, c));
}

// Звёзды розыска по множителю
export function stars(m) {
  return m >= 8 ? 5 : m >= 3 ? 4 : m >= PHASE2_MULT ? 3 : m >= 1.25 ? 2 : 1;
}

// ---------- Кинематика грузовика (до побега в амбар) ----------
export function truckX(tau) {
  if (tau < 0) { const u = Math.max(0, tau + INTRO); return (V0 * (u * u - INTRO * INTRO)) / (2 * INTRO); }
  return V0 * tau + VA * (tau - VT * (1 - Math.exp(-tau / VT)));
}
export function truckV(tau) {
  if (tau < 0) return (V0 * Math.max(0, tau + INTRO)) / INTRO;
  return V0 + VA * (1 - Math.exp(-tau / VT));
}
export function truckZ(segs, tau) {
  let z = DEPOT_Z;
  for (const s of segs) {
    if (tau < s.t0) break;
    z = s.z0 + (s.z1 - s.z0) * smooth((tau - s.t0) / s.dur);
  }
  return z;
}

// ---------- Машины ----------
// v: { lane, type, x0 (x при τ=0), speed, swerves: [{t0,dur,dz,crash?}], brake: {t0, dec} | null }
export function vehX(v, tau) {
  if (v.brake && tau > v.brake.t0) {
    const t0 = v.brake.t0, s = v.speed, a = v.brake.dec;
    const dt = Math.min(tau - t0, Math.abs(s) / a);
    return v.x0 + s * t0 + s * dt - Math.sign(s) * 0.5 * a * dt * dt;
  }
  return v.x0 + v.speed * tau;
}
export function vehV(v, tau) {
  if (v.brake && tau > v.brake.t0) return Math.sign(v.speed) * Math.max(0, Math.abs(v.speed) - v.brake.dec * (tau - v.brake.t0));
  return v.speed;
}
export function vehZ(v, tau) {
  let z = LANES[v.lane].z;
  for (const s of v.swerves) if (tau > s.t0) z += s.dz * smooth((tau - s.t0) / s.dur);
  return z;
}

// Перекрытие прямоугольников (грузовик может быть повёрнут на yaw)
function overlaps(tx, tz, tyaw, vx, vz, dims, mx = 0, mz = 0) {
  const c = Math.abs(Math.cos(tyaw)), s = Math.abs(Math.sin(tyaw));
  const hx = (TRUCK.len / 2) * c + (TRUCK.wid / 2) * s;
  const hz = (TRUCK.len / 2) * s + (TRUCK.wid / 2) * c;
  return Math.abs(tx - vx) < hx + dims.len / 2 + mx && Math.abs(tz - vz) < hz + dims.wid / 2 + mz;
}

function pickType(r, allowSemi = true) {
  let tot = 0;
  for (const k of TYPE_KEYS) if (allowSemi || k !== 'semi') tot += VEHICLES[k].w;
  let u = r() * tot;
  for (const k of TYPE_KEYS) {
    if (!allowSemi && k === 'semi') continue;
    u -= VEHICLES[k].w;
    if (u <= 0) return k;
  }
  return 'sedan';
}

const expo = (r, mean) => -Math.log(1 - r()) * mean;
const halfSum = (type) => (TRUCK.len + VEHICLES[type].len) / 2;
// Когда препятствие, встреченное в момент te, полностью окажется позади грузовика
function clearTime(te, type, dir) {
  const rel = dir > 0 ? truckV(te) - LANES.o2.speed : truckV(te) + Math.abs(LANES.c2.speed);
  return te + (2 * halfSum(type)) / Math.max(4, rel) + 0.1;
}

// Машина в полосе lane, передний/задний край которой коснётся грузовика ровно в момент te
function placeObstacle(lane, type, te) {
  const L = LANES[lane];
  const xc = truckX(te) + halfSum(type);
  return { lane, type, x0: xc - L.speed * te, speed: L.speed, swerves: [], brake: null };
}

// ---------- Раунд ----------
export function generateRound(seed = randomSeed()) {
  const r = rng(seed);
  const crashMult = crashPoint(r());
  const willCrash = crashMult < MAX_MULT;
  // авария — в момент, когда множитель перешёл бы через C (на самом C ещё можно забрать выигрыш)
  const tc = willCrash ? Math.log(crashMult + 0.01) / K : Infinity;
  const tMax = tauForMult(MAX_MULT);
  const tEnd = Math.min(tc, tMax) + 9;

  // 1. Моменты встреч (промахов) — не зависят от исхода.
  const times = [];
  let t = 1.0 + expo(r, 0.6);
  let phase = 1;
  while (t < tEnd + 4) {
    const dir = t < T_SWITCH ? 1 : -1;
    const type = pickType(r, true);
    if (phase === 1 && clearTime(t, type, 1) > T_SWITCH - 0.05) {
      phase = 2;
      t = T_SWITCH + CROSS_DUR + 0.55 + expo(r, 0.5);
      continue;
    }
    times.push({ t, type, dir, kind: 'near' });
    const gapMin = Math.max(clearTime(t, type, dir) + SWERVE_LEAD - t, 0.8);
    t += gapMin + expo(r, 1.1);
  }

  // 2. Авария встраивается в ту же последовательность.
  const crossWin = tc >= T_SWITCH - SWERVE_LEAD && tc < T_SWITCH + CROSS_DUR + SWERVE_LEAD;
  let crash = null;
  if (willCrash) {
    const ctype = pickType(r, true);
    const cdir = tc < T_SWITCH + CROSS_DUR * 0.5 ? 1 : -1;
    const variant = tc < SWERVE_LEAD || crossWin ? 'hold' : 'swerve';
    crash = { t: tc, type: ctype, dir: cdir, kind: 'crash', variant };
    // убрать промахи, которые мешают аварии (до и после неё)
    for (let i = times.length - 1; i >= 0; i--) {
      const e = times[i];
      if (e.t < tc) {
        if (clearTime(e.t, e.type, e.dir) + (variant === 'swerve' ? SWERVE_LEAD : 0) > tc) times.splice(i, 1);
      } else if (e.t - SWERVE_LEAD < clearTime(tc, ctype, cdir) + 0.05) times.splice(i, 1);
    }
    times.push(crash);
    times.sort((a, b) => a.t - b.t);
  }

  // 3. Полосы и манёвры грузовика: каждое препятствие — в его текущей полосе, он уходит в соседнюю.
  const segs = [{ t0: -1.7, dur: 1.4, z0: DEPOT_Z, z1: LANES.o2.z }];
  const vehicles = [];
  let lane = 'o2';
  let crossed = false;
  const doCross = () => {
    segs.push({ t0: T_SWITCH, dur: CROSS_DUR, z0: LANES[lane].z, z1: LANES.c1.z, cross: true });
    lane = 'c1';
    crossed = true;
  };
  let crashVeh = null;
  for (const e of times) {
    if (!crossed && e.t >= T_SWITCH - SWERVE_LEAD && !(e.kind === 'crash' && e.variant === 'hold' && e.t < T_SWITCH)) doCross();
    if (e.kind === 'crash' && e.variant === 'hold') {
      // без манёвра грузовика: машина в ближайшей к нему полосе
      const zt = truckZ(segs, e.t);
      let best = 'o2', bd = Infinity;
      for (const k of LANE_KEYS) { const d = Math.abs(LANES[k].z - zt); if (d < bd) { bd = d; best = k; } }
      const v = placeObstacle(best, e.type, e.t);
      v.swerves.push({ t0: e.t - CRASH_LEAD, dur: CRASH_DUR, dz: zt - LANES[best].z, crash: true });
      v.role = 'crash';
      vehicles.push(v); crashVeh = v;
      continue;
    }
    const v = placeObstacle(lane, e.type, e.t);
    const to = OTHER[lane];
    segs.push({ t0: e.t - SWERVE_LEAD, dur: SWERVE_DUR, z0: LANES[lane].z, z1: LANES[to].z });
    if (e.kind === 'crash') {
      const zt = truckZ(segs, e.t);
      v.swerves.push({ t0: e.t - CRASH_LEAD, dur: CRASH_DUR, dz: zt - LANES[lane].z, crash: true });
      v.role = 'crash'; crashVeh = v;
    } else v.role = 'near';
    vehicles.push(v);
    lane = to;
  }
  if (!crossed) doCross();
  segs.sort((a, b) => a.t0 - b.t0);

  // Встречная машина при выезде на встречку: проскакивает прямо перед переходом через сплошную.
  {
    const cs = segs.find((s) => s.cross);
    const thr = TRUCK.wid / 2 + VEHICLES.sedan.wid / 2 + 0.2;
    let tin = cs.t0;
    while (tin < cs.t0 + cs.dur && Math.abs(truckZ(segs, tin) - LANES.c1.z) >= thr) tin += 0.01;
    const type = r() < 0.5 ? 'sedan' : 'suv';
    const dur = (2 * halfSum(type)) / (truckV(tin) + Math.abs(LANES.c1.speed));
    const td = tin - dur - 0.08;
    if (!(crashVeh && Math.abs(td - tc) < 0.6) && td > 0.3) {
      const v = placeObstacle('c1', type, td);
      v.role = 'decoy';
      vehicles.push(v);
    }
  }

  // 4. Фоновый трафик: только там, где он не мешает грузовику и препятствиям.
  const truckAt = (tau) => truckX(tau);
  const tTraffic = tEnd + 4;
  for (const k of LANE_KEYS) {
    const L = LANES[k];
    let lo = Infinity, hi = -Infinity;
    for (let tau = -INTRO; tau <= tTraffic; tau += 0.5) {
      lo = Math.min(lo, truckAt(tau) - 160 - L.speed * tau);
      hi = Math.max(hi, truckAt(tau) + 340 - L.speed * tau);
    }
    const inLane = vehicles.filter((v) => v.lane === k);
    for (let x0 = lo + r() * 40; x0 < hi; x0 += 24 + expo(r, L.dir > 0 ? 55 : 45)) {
      const type = pickType(r, true);
      const v = { lane: k, type, x0, speed: L.speed, swerves: [], brake: null, role: 'amb' };
      const gap = (a) => (VEHICLES[a.type].len + VEHICLES[type].len) / 2 + 7;
      if (inLane.some((o) => Math.abs(o.x0 - x0) < gap(o))) continue;
      if (conflictsWithPlan(v, segs, -INTRO, tTraffic, 4, 0.6)) continue;
      vehicles.push(v); inLane.push(v);
    }
  }

  // 5. Амбары по обе стороны дороги. Первые — подальше от хранилища.
  const barns = [];
  const xEnd = truckX(tEnd) + 500;
  for (const side of [1, -1]) {
    for (let x = 110 + (side < 0 ? 35 : 0) + r() * 25; x < xEnd; x += 64 + r() * 28) barns.push({ x, side, style: Math.floor(r() * 3) });
  }
  barns.sort((a, b) => a.x - b.x);

  return { seed, crashMult, willCrash, tc, tMax, tEnd, segs, vehicles, barns, crashVeh };
}

// Есть ли пересечение машины с запланированным путём грузовика на отрезке времени
export function conflictsWithPlan(v, segs, t0, t1, mx, mz, step = 0.02) {
  const dims = VEHICLES[v.type];
  for (let tau = t0; tau <= t1; tau += step) {
    const tx = truckX(tau), vx = vehX(v, tau);
    if (Math.abs(tx - vx) > 40) { tau += Math.max(0, (Math.abs(tx - vx) - 40) / 90) ; continue; }
    if (overlaps(tx, truckZ(segs, tau), 0, vx, vehZ(v, tau), dims, mx, mz)) return true;
  }
  return false;
}

// ---------- Побег в амбар ----------
const BARN_DOOR = 22;  // |z| ворот амбара
const MOUTH = 9;       // |z| съезда с дороги

export function barnGeometry(b) {
  const D = { x: b.x, z: b.side * BARN_DOOR };
  const M = { x: b.x - 16, z: b.side * MOUTH };
  let ux = D.x - M.x, uz = D.z - M.z;
  const l = Math.hypot(ux, uz); ux /= l; uz /= l;
  return { D, M, u: { x: ux, z: uz }, yaw: Math.atan2(-uz, ux) };
}

function bezier(p0, p1, p2, p3, n, out) {
  for (let i = 1; i <= n; i++) {
    const t = i / n, a = 1 - t;
    out.push({
      x: a * a * a * p0.x + 3 * a * a * t * p1.x + 3 * a * t * t * p2.x + t * t * t * p3.x,
      z: a * a * a * p0.z + 3 * a * a * t * p1.z + 3 * a * t * t * p2.z + t * t * t * p3.z,
    });
  }
}

// План побега с момента tp: путь, скорость и время, плюс уклонение мешающих машин.
// Меняет vehicles (добавляет манёвры/торможение), возвращает { barn, samples }.
// Побег: пробуем два варианта — доделать манёвры по плану, или сразу перестроиться
// в соседнюю полосу. Берём тот, где меньше машин приходится убирать.
export function planEscape(round, tp, vehicles = round.vehicles) {
  const copy = () => vehicles.map((v) => ({ ...v, swerves: v.swerves.map((s) => ({ ...s })), brake: v.brake && { ...v.brake } }));
  const score = (vs) => vs.reduce((a, v) => a + (v.ghost != null ? 100 : v.knock ? 60 : 0) + (v.brake ? 1 : 0), 0);
  const trials = [];
  let vs = copy();
  trials.push({ esc: escapeVariant(round, tp, vs, round.segs), vs });
  const busy = round.segs.some((s) => tp >= s.t0 - 0.05 && tp < s.t0 + s.dur);
  if (score(vs) >= 60 && !busy) {
    const z = truckZ(round.segs, tp);
    let lane = 'o2', bd = Infinity;
    for (const k of LANE_KEYS) { const d = Math.abs(LANES[k].z - z); if (d < bd) { bd = d; lane = k; } }
    const segs = [...round.segs.filter((s) => s.t0 + s.dur <= tp), { t0: tp + 0.02, dur: 0.55, z0: z, z1: LANES[OTHER[lane]].z }];
    vs = copy();
    trials.push({ esc: escapeVariant(round, tp, vs, segs), vs });
  }
  trials.sort((a, b) => score(a.vs) - score(b.vs));
  const best = trials[0];
  vehicles.forEach((v, i) => { const b = best.vs[i]; v.swerves = b.swerves; v.brake = b.brake; if (b.ghost != null) v.ghost = b.ghost; if (b.knock) v.knock = b.knock; });
  return best.esc;
}

function escapeVariant(round, tp, vehicles, segs) {
  // Сначала грузовик доводит текущий и ближайший манёвр уклонения (он безопасен),
  // и только потом уходит к амбару.
  let tb = tp + 0.5;
  for (let changed = true; changed; ) {
    changed = false;
    for (const s of segs) {
      if (s.t0 < tb + 0.05 && s.t0 + s.dur > tb - 1e-6 && s.t0 + s.dur + 0.15 > tb) { tb = s.t0 + s.dur + 0.15; changed = true; }
    }
  }
  const x0 = truckX(tb), v0 = truckV(tb);
  const zLane = truckZ(segs, tb);
  const side = zLane > 0 ? 1 : -1;
  const need = Math.max(24, v0 * 0.8);
  const barn = round.barns.find((b) => b.side === side && b.x - 44 >= x0 + need);
  const g = barnGeometry(barn);
  const A = { x: barn.x - 44, z: zLane };

  const pts = [{ x: x0, z: zLane }];
  bezier({ x: x0, z: zLane }, { x: (x0 * 2 + A.x) / 3, z: zLane }, { x: (x0 + A.x * 2) / 3, z: zLane }, A, Math.max(8, Math.ceil((A.x - x0) / 2)), pts);
  const n1 = pts.length - 1;
  bezier(A, { x: A.x + 14, z: A.z }, { x: g.M.x - g.u.x * 9, z: g.M.z - g.u.z * 9 }, g.M, 30, pts);
  const n2 = pts.length - 1;
  const S = { x: g.D.x + g.u.x * 8, z: g.D.z + g.u.z * 8 };
  bezier(g.M, { x: g.M.x + g.u.x * 5, z: g.M.z + g.u.z * 5 }, { x: S.x - g.u.x * 5, z: S.z - g.u.z * 5 }, S, 20, pts);

  // длины дуг
  const sArr = [0];
  for (let i = 1; i < pts.length; i++) sArr.push(sArr[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const s1 = sArr[n1], s2 = sArr[n2], sEnd = sArr[sArr.length - 1];
  const vt = 17, BRAKE = 46;
  const speedAt = (s) => {
    // полный ход почти до поворота, затем резкое торможение
    if (s < s1) {
      const d = s1 - s;
      if (d > BRAKE) return v0;
      return Math.sqrt(vt * vt + ((v0 * v0 - vt * vt) * d) / BRAKE);
    }
    if (s < s2) return vt;
    const left = sEnd - s;
    return Math.max(2.5, Math.min(vt, Math.sqrt(2 * 9 * left)));
  };
  // проход по времени
  const dt = 1 / 60;
  const samples = [];
  for (let t = tp; t < tb; t += dt) {
    const z = truckZ(segs, t), z2 = truckZ(segs, t + 0.01), v = truckV(t);
    samples.push({ tau: t, x: truckX(t), z, yaw: Math.atan2(-(z2 - z) / 0.01, v), v, s: 0, plan: true });
  }
  let s = 0, tau = tb, i = 1;
  const posAt = (s) => {
    while (i < sArr.length - 1 && sArr[i] < s) i++;
    while (i > 1 && sArr[i - 1] > s) i--;
    const a = pts[i - 1], b = pts[i];
    const f = Math.min(1, Math.max(0, (s - sArr[i - 1]) / Math.max(1e-6, sArr[i] - sArr[i - 1])));
    return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, yaw: Math.atan2(-(b.z - a.z), b.x - a.x) };
  };
  while (true) {
    const p = posAt(s);
    const v = speedAt(s);
    samples.push({ tau, x: p.x, z: p.z, yaw: p.yaw, v, s });
    if (s >= sEnd - 0.02 || samples.length > 6000) break;
    s = Math.min(sEnd, s + Math.max(0.6, v) * dt);
    tau += dt;
  }

  // машины, которые иначе врезались бы в грузовик, уходят в соседнюю полосу или тормозят
  const conflict = (v, mx, mz) => {
    const dims = VEHICLES[v.type];
    for (let k = 0; k < samples.length; k++) {
      const p = samples[k];
      if (Math.abs(p.z) > ROAD_EDGE + 3) break;
      const vx = vehX(v, p.tau);
      if (Math.abs(vx - p.x) > 30) continue;
      // на участке по плану промахи задуманы впритирку — там запас не нужен
      if (overlaps(p.x, p.z, p.plan ? 0 : p.yaw, vx, vehZ(v, p.tau), dims, p.plan ? 0.2 : mx, p.plan ? 0.1 : mz)) return true;
    }
    return false;
  };
  const firstContact = (v) => {
    const dims = VEHICLES[v.type];
    for (const p of samples) {
      if (Math.abs(p.z) > ROAD_EDGE + 3) break;
      const vz = vehZ(v, p.tau);
      if (overlaps(p.x, p.z, p.plan ? 0 : p.yaw, vehX(v, p.tau), vz, dims)) return { tau: p.tau, side: Math.sign(vz - p.z) || 1 };
    }
    return null;
  };
  for (const v of vehicles) {
    // запланированный «удар» отменяется; если машина уже дёрнулась — возвращается в полосу
    const hit = v.swerves.find((sw) => sw.crash);
    if (hit) {
      v.swerves = v.swerves.filter((sw) => !sw.crash || sw.t0 <= tp);
      if (hit.t0 <= tp) v.swerves.push({ t0: tp, dur: 0.14, dz: -hit.dz * smooth((tp - hit.t0) / hit.dur), evade: true });
    }
    if (!conflict(v, 1.5, 0.4)) continue;
    const back = v.swerves.reduce((a, sw) => a + (tp > sw.t0 ? sw.dz : 0), 0);
    const to = OTHER[v.lane];
    v.swerves.push({ t0: tp + 0.05, dur: 0.7, dz: LANES[to].z - LANES[v.lane].z - back, evade: true });
    if (!conflict(v, 1.5, 0.4)) continue;
    v.swerves.pop();
    v.brake = { t0: tp + 0.05, dec: 9 };
    if (!conflict(v, 1, 0.3)) continue;
    v.swerves.push({ t0: tp + 0.05, dur: 0.7, dz: LANES[to].z - LANES[v.lane].z - back, evade: true });
    if (!conflict(v, 0.5, 0.2)) continue;
    // Поздно уворачиваться: грузовик сносит машину с дороги (выигрыш уже зафиксирован).
    v.swerves.pop();
    v.brake = null;
    const contact = firstContact(v);
    if (contact) v.knock = contact;
    else v.ghost = tp;
  }

  return { barn, geom: barnGeometry(barn), samples, tp, tb, sEnd };
}

export function escapeAt(esc, tau) {
  const sm = esc.samples;
  if (tau <= sm[0].tau) return sm[0];
  const k = Math.min(sm.length - 1, Math.floor((tau - sm[0].tau) * 60));
  return sm[k];
}

export { overlaps };
