// «Золотой рейс» — рескин Fly3D. Математика раунда (события, множитель, шанс успеха, RTP)
// берётся без изменений из ../../src/game.js; здесь — только раскладка на дорогу:
//   кольцо +N / xN      → неоновая арка на полосе;
//   ракета попала       → полиция таранит, счётчик пополам;
//   ракета мимо         → грузовик уворачивается, полицейский улетает в кювет;
//   высота самолёта     → отрыв от вертолёта (тает с каждым участком);
//   посадка на корабль  → поворот в амбар; падение в воду → полицейский заслон.
// Не зависит от Three.js — запускается в Node (см. tools/check.mjs).
import * as FLY from '../../src/game.js';

export const MAX_MULT = FLY.MAX_MULT;
export const START_ALT = FLY.START_ALT;
export const landingChance = FLY.landingChance;
export const randomSeed = FLY.randomSeed;
export const rng = FLY.rng;
export const SPEEDS = {
  slow:   { label: 'Медленно', icon: '🐢', v: 26 },
  normal: { label: 'Нормально', icon: '🚚', v: 32 },
  fast:   { label: 'Быстро', icon: '⚡', v: 40 },
  turbo:  { label: 'Турбо', icon: '🔥', v: 50 },
};

// Единицы Fly3D → метры дороги
export const XS = 2.2;
const X0 = 90;
export const toM = (x) => X0 + (x - FLY.FIRST_EVENT_X) * XS;
export const PHASE_X = 360;       // дальше этой отметки — по встречке

export const LANES = {
  o1: { z: 1.8, speed: 21, dir: 1 },
  o2: { z: 5.4, speed: 17, dir: 1 },
  c1: { z: -1.8, speed: -23, dir: -1 },
  c2: { z: -5.4, speed: -19, dir: -1 },
};
export const LANE_KEYS = Object.keys(LANES);
export const OTHER = { o1: 'o2', o2: 'o1', c1: 'c2', c2: 'c1' };
export const ROAD_EDGE = 7.6;
export const DEPOT_Z = 11.5;
export const DEPOT_X = -36;
export const TRUCK = { len: 7.4, wid: 2.5 };
export const POLICE = { len: 4.9, wid: 1.95 };
export const VEHICLES = {
  sedan:  { len: 4.6, wid: 1.9, w: 5 },
  suv:    { len: 4.9, wid: 2.0, w: 3 },
  pickup: { len: 5.4, wid: 2.0, w: 3 },
  van:    { len: 5.2, wid: 2.1, w: 2 },
  semi:   { len: 14,  wid: 2.5, w: 1.3 },
};
const TYPE_KEYS = Object.keys(VEHICLES);

// Уклонение от тарана: попадание — грузовик дёргается чуть-чуть, промах — уходит на полосу.
export const DODGE = { miss: { z: 3.3, before: 13, after: 26 }, rocket: { z: 1.0, before: 13, after: 18 } };
export const RAM = { lead: 1.8, swerve: 0.35, side: 3.4, hit: 2.25 };

export const smooth = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const cosInterp = (pts) => (x) => {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    const [x1, z1] = pts[i];
    if (x <= x1) {
      const [x0, z0] = pts[i - 1];
      const s = (1 - Math.cos((Math.PI * (x - x0)) / (x1 - x0))) / 2;
      return z0 + (z1 - z0) * s;
    }
  }
  return pts[pts.length - 1][1];
};

// Отрыв (высота Fly3D) в точке x дороги: те же ключевые точки, что у траектории самолёта
export function leadSampler(round) {
  const pts = [[toM(FLY.FIRST_EVENT_X - 18), START_ALT]];
  for (const e of round.events) {
    if (e.type === 'miss') continue;
    pts.push([e.xm, e.y - FLY.DECK_Y]);
    pts.push([e.xm + (e.type === 'rocket' ? 5 : 6) * XS, e.altAfter]);
  }
  pts.push([Math.max(pts[pts.length - 1][0] + 4, round.endX), 0]);
  return (x) => {
    if (x <= pts[0][0]) return START_ALT;
    for (let i = 1; i < pts.length; i++) {
      if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return Math.max(0, y0 + ((y1 - y0) * (x - x0)) / Math.max(1e-6, x1 - x0)); }
    }
    return 0;
  };
}

function pickType(r) {
  let tot = 0;
  for (const k of TYPE_KEYS) tot += VEHICLES[k].w;
  let u = r() * tot;
  for (const k of TYPE_KEYS) { u -= VEHICLES[k].w; if (u <= 0) return k; }
  return 'sedan';
}
function pickBonus(r) {
  if (r() < 0.12) { const v = r(); return { kind: 'mul', value: v < 0.55 ? 2 : v < 0.85 ? 3 : v < 0.97 ? 4 : 5 }; }
  const v = r();
  return { kind: 'add', value: v < 0.45 ? 0.2 : v < 0.75 ? 0.5 : v < 0.93 ? 1 : v < 0.99 ? 2 : 5 };
}
const expo = (r, mean) => -Math.log(1 - r()) * mean;

// ---------- амбар ----------
const BARN_DOOR = 22, MOUTH = 9;
// b.x — где подъезд отходит от дороги (устье); ворота дальше по ходу
export function barnGeometry(b) {
  const M = { x: b.x, z: b.side * MOUTH };
  const D = { x: b.x + 16, z: b.side * BARN_DOOR };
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

// ---------- раунд ----------
export function generateRound(speedKey, seed = randomSeed()) {
  const base = FLY.generateRound(speedKey, seed, { layout: false });
  const r = rng((seed ^ 0x5bd1e995) >>> 0);
  const V = SPEEDS[speedKey].v;
  const events = base.events.map((e) => ({ ...e, xm: toM(e.x) }));
  const endX = toM(base.landX);
  const win = base.win;

  // 1. Полосы: сначала попутные, после PHASE_X — встречные. Смены плавные, по ~40 м.
  const lanePts = [[DEPOT_X, DEPOT_Z], [DEPOT_X + 20, DEPOT_Z], [12, LANES.o2.z]];
  let lane = 'o2';
  const gridStep = FLY.STEP * XS;
  let x = toM(FLY.FIRST_EVENT_X) - gridStep * 1.5;
  for (; x < endX - 100; x += gridStep) {
    if (x >= PHASE_X && lane[0] === 'o') lane = 'c1';
    else if (r() < 0.45) lane = OTHER[lane];
    lanePts.push([x, LANES[lane].z]);
  }
  const side = lane[0] === 'o' ? 1 : -1;               // амбар — на стороне последней полосы
  const finalLane = side > 0 ? 'o2' : 'c2';
  lanePts.push([Math.max(lanePts[lanePts.length - 1][0] + 42, endX - 58), LANES[finalLane].z]);
  const laneZ = cosInterp(lanePts);

  // 2. Тараны: полиция подходит сбоку (снаружи), грузовик уворачивается в другую сторону.
  const rams = [];
  for (const e of events) {
    if (e.type === 'bonus') continue;
    const lz = laneZ(e.xm);
    const s = Math.abs(lz) < 0.5 ? 1 : Math.sign(lz);
    e.ramSide = s;
    rams.push(e);
  }
  const dodge = (xx) => {
    let z = 0;
    for (const e of rams) {
      const cfg = DODGE[e.type];
      const d = (xx - e.xm) / (xx < e.xm ? cfg.before : cfg.after);
      if (Math.abs(d) > 3) continue;
      z += -e.ramSide * cfg.z * Math.exp(-d * d);
    }
    return z;
  };
  const roadZ = (xx) => laneZ(xx) + dodge(xx);

  // 3. Финал. Заслон из двух полицейских машин стоит одинаково в обоих исходах;
  //    при успехе устье амбара — до заслона, при неудаче — сразу за ним.
  const rbX = endX + 12;
  const A = endX - 28;                                  // здесь начинается поворот
  const barnX = win ? endX : rbX + 22 + r() * 14;
  const finalBarn = { x: barnX, side, style: Math.floor(r() * 3), final: true };

  // 4. Траектория: точки пути и профиль скорости.
  const pts = [];
  for (let xx = DEPOT_X; xx <= A; xx += 1) pts.push({ x: xx, z: roadZ(xx) });
  const nRoad = pts.length;
  if (win) {
    const g = barnGeometry(finalBarn);
    const zA = roadZ(A);
    bezier({ x: A, z: zA }, { x: A + 12, z: zA }, { x: g.M.x - g.u.x * 8, z: g.M.z - g.u.z * 8 }, g.M, 30, pts);
    const S = { x: g.D.x + g.u.x * 8, z: g.D.z + g.u.z * 8 };
    bezier(g.M, { x: g.M.x + g.u.x * 5, z: g.M.z + g.u.z * 5 }, { x: S.x - g.u.x * 5, z: S.z - g.u.z * 5 }, S, 22, pts);
  } else {
    const crashX = rbX - TRUCK.len / 2 - POLICE.wid / 2 - 0.1;
    for (let xx = A + 1; xx <= crashX + 0.01; xx += 1) pts.push({ x: Math.min(xx, crashX), z: roadZ(xx) });
    pts.push({ x: crashX, z: roadZ(crashX) });
  }
  const sArr = [0];
  for (let i = 1; i < pts.length; i++) sArr.push(sArr[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
  const sA = sArr[nRoad - 1];
  const sEnd = sArr[sArr.length - 1];
  const VT = 17, BRAKE = 46, ACC = V / 2.6;
  const speedAt = (s) => {
    let v = Math.sqrt(2 * ACC * Math.max(0.4, s));      // разгон со стоянки
    if (s > sA - BRAKE) v = Math.min(v, Math.sqrt(VT * VT + (V * V - VT * VT) * Math.max(0, (sA - s) / BRAKE)));
    if (s >= sA && win) v = Math.min(VT, Math.max(2.5, Math.sqrt(2 * 9 * (sEnd - s))));
    return Math.min(V, Math.max(1.5, v));
  };
  const samples = [];
  const dt = 1 / 60;
  let s = 0, t = 0, i = 1;
  while (true) {
    while (i < sArr.length - 1 && sArr[i] < s) i++;
    const a = pts[i - 1], b = pts[i];
    const f = Math.min(1, Math.max(0, (s - sArr[i - 1]) / Math.max(1e-6, sArr[i] - sArr[i - 1])));
    const v = speedAt(s);
    samples.push({ t, x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, yaw: Math.atan2(-(b.z - a.z), b.x - a.x), v, s, road: s <= sA });
    if (s >= sEnd - 1e-3 || samples.length > 20000) break;
    s = Math.min(sEnd, s + v * dt);
    t += dt;
  }
  const tEnd = samples[samples.length - 1].t;
  // время, когда грузовик проходит отметку x (по дороге)
  const timeAtX = (xx) => {
    let lo = 0, hi = samples.length - 1;
    if (xx <= samples[0].x) return 0;
    if (xx >= samples[hi].x) return samples[hi].t + (xx - samples[hi].x) / Math.max(1, samples[hi].v);
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (samples[m].x < xx) lo = m; else hi = m; }
    return samples[hi].t;
  };
  for (const e of events) e.t = timeAtX(e.xm);
  const tA = timeAtX(A);
  const tRb = timeAtX(endX - 90);                       // заслон начинает выезжать

  // 5. Арки: настоящие — на пути грузовика, обманки — в другой полосе; за финалом обманки продолжают «маршрут».
  const gates = [];
  const maxReachX = samples.reduce((m, p) => Math.max(m, p.x), -Infinity);
  const zAtX = (xx) => { const k = samples.findIndex((p) => p.x >= xx); return k < 0 ? samples[samples.length - 1].z : samples[k].z; };
  for (const e of events) if (e.type === 'bonus') gates.push({ x: e.xm, z: zAtX(e.xm), kind: e.kind, value: e.value, ev: e });
  const bonusAt = new Set(events.filter((e) => e.type === 'bonus').map((e) => Math.round(e.x)));
  for (let fx = FLY.FIRST_EVENT_X; fx < base.landX + 140; fx += FLY.STEP) {
    const xm = toM(fx);
    const beyond = xm > maxReachX + 8;
    const chance = xm >= endX - 30 ? 0.75 : bonusAt.has(fx) ? 0.65 : 0.35;
    if (r() >= chance) continue;
    const tz = beyond ? 99 : zAtX(xm);
    const options = LANE_KEYS.map((k) => LANES[k].z).filter((z) => Math.abs(z - tz) > 3.4);
    gates.push({ x: xm, z: options[Math.floor(r() * options.length)], ...pickBonus(r), decoy: true });
  }

  // 6. Полицейские на таран: позиция как функция времени (до события — по плану, после — в рантайме).
  const policeAt = (e, tt) => {
    const t0 = e.t - RAM.lead;
    if (tt < t0 || tt > e.t) return null;
    const u = (tt - t0) / RAM.lead;
    const p = sampleAt(samples, tt);
    const rel = -38 * (1 - u) * (1 - u);
    const k = smooth((tt - (e.t - RAM.swerve)) / RAM.swerve);
    // попадание целит в сам грузовик, промах — туда, где он был бы без манёвра
    // текущий манёвр уклонения грузовика от этого тарана
    const cfg = DODGE[e.type];
    const dd = (p.x - e.xm) / (p.x < e.xm ? cfg.before : cfg.after);
    const own = -e.ramSide * cfg.z * Math.exp(-dd * dd);
    const from = p.z - own + e.ramSide * RAM.side;
    const to = e.type === 'rocket' ? p.z + e.ramSide * RAM.hit : p.z - own + e.ramSide * 0.9;
    return { x: p.x + rel, z: from + (to - from) * k, v: p.v + (38 * 2 * (1 - u)) / RAM.lead };
  };

  // 7. Амбары вдоль дороги (как цепочка авианосцев: финальный не выделяется).
  const barns = [finalBarn];
  for (const sd of [1, -1]) {
    let bx = 110 + (sd < 0 ? 35 : 0) + r() * 25;
    for (; bx < endX + 520; bx += 64 + r() * 28) {
      if (sd === side && bx > barnX - 60 && bx < barnX + 45) continue;     // рядом с финальным — пусто
      if (sd === side && !win && bx > endX - 60 && bx < rbX + 15) continue;
      barns.push({ x: bx, side: sd, style: Math.floor(r() * 3) });
    }
  }
  barns.sort((a, b) => a.x - b.x);

  // 8. Фоновый трафик: не мешает грузовику, полиции и заслону.
  const vehicles = [];
  const tTraffic = tEnd + 6;
  for (const k of LANE_KEYS) {
    const L = LANES[k];
    let lo = Infinity, hi = -Infinity;
    for (let tt = 0; tt <= tTraffic; tt += 0.5) {
      const px = sampleAt(samples, tt).x;
      lo = Math.min(lo, px - 160 - L.speed * tt);
      hi = Math.max(hi, px + 360 - L.speed * tt);
    }
    const inLane = [];
    for (let x0 = lo + r() * 40; x0 < hi; x0 += 22 + expo(r, L.dir > 0 ? 50 : 40)) {
      const type = pickType(r);
      const v = { lane: k, type, x0, speed: L.speed, brake: null };
      if (inLane.some((o) => Math.abs(o.x0 - x0) < (VEHICLES[o.type].len + VEHICLES[type].len) / 2 + 7)) continue;
      if (vehicleConflicts(v, samples, rams, policeAt, { rbX, side, tRb, tEnd })) continue;
      vehicles.push(v); inLane.push(v);
    }
  }

  return {
    seed, speed: speedKey, V, win, finalMult: base.finalMult, payoutMult: base.payoutMult,
    events, endX, rbX, A, tA, tRb, tEnd, side, finalBarn, barns, gates, vehicles, samples, rams,
    laneZ, roadZ, policeAt, lanePts,
  };
}

export function sampleAt(samples, t) {
  if (t <= 0) return samples[0];
  const k = Math.min(samples.length - 1, Math.floor(t * 60));
  return samples[k];
}

export function vehX(v, t) {
  if (v.brake && t > v.brake.t0) {
    const t0 = v.brake.t0, s = v.speed, a = v.brake.dec;
    const d = Math.min(t - t0, Math.abs(s) / a);
    return v.x0 + s * t0 + s * d - Math.sign(s) * 0.5 * a * d * d;
  }
  return v.x0 + v.speed * t;
}
export const vehZ = (v) => LANES[v.lane].z;

export function overlaps(ax, az, ayaw, al, aw, bx, bz, bl, bw, mx = 0, mz = 0) {
  const c = Math.abs(Math.cos(ayaw)), s = Math.abs(Math.sin(ayaw));
  const hx = (al / 2) * c + (aw / 2) * s, hz = (al / 2) * s + (aw / 2) * c;
  return Math.abs(ax - bx) < hx + bl / 2 + mx && Math.abs(az - bz) < hz + bw / 2 + mz;
}

function vehicleConflicts(v, samples, rams, policeAt, end) {
  const d = VEHICLES[v.type];
  const z = vehZ(v);
  for (let k = 0; k < samples.length; k += 3) {
    const p = samples[k];
    const vx = vehX(v, p.t);
    if (Math.abs(vx - p.x) > 60) continue;
    // грузовик (с запасом)
    if (overlaps(p.x, p.z, p.yaw, TRUCK.len, TRUCK.wid, vx, z, d.len, d.wid, 4, 0.7)) return true;
    // заслон: в полосах стороны финала у отметки заслона
    if (p.t >= end.tRb - 0.5 && Math.sign(z) === end.side && Math.abs(vx - end.rbX) < 40 + d.len / 2) return true;
  }
  // после финала — никого рядом с заслоном (там авария или стоят машины)
  for (let t = end.tEnd; t < end.tEnd + 6; t += 0.25) {
    const vx = vehX(v, t);
    if (Math.sign(z) === end.side && Math.abs(vx - end.rbX) < 45) return true;
  }
  for (const e of rams) {
    for (let t = e.t - RAM.lead; t <= e.t + 0.8; t += 0.05) {
      const p = policeAt(e, Math.min(t, e.t));
      if (!p) continue;
      const vx = vehX(v, t);
      if (Math.abs(vx - p.x) < (POLICE.len + d.len) / 2 + 5 && Math.abs(z - p.z) < (POLICE.wid + d.wid) / 2 + 1.0) return true;
      // после события полицейский улетает в сторону — освобождаем коридор
      if (t > e.t && Math.abs(vx - p.x) < 25 && Math.abs(z - p.z) < 7) return true;
    }
  }
  return false;
}

export const STARS_FOR = (lead) => (lead > 18 ? 1 : lead > 12 ? 2 : lead > 7 ? 3 : lead > 3 ? 4 : 5);
