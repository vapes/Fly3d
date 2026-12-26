// Сценарий гонки: по заранее известному исходу (кто разобьётся, кто победит) строит движение машин.
// Позиции просчитываются с шагом 1/60 с; план проверяется на столкновения и при неудаче строится заново.
import { rng, LAPS as OVAL_LAPS } from './game.js';
import { LAP } from './track.js';

export const V = 84, TAU_START = 3.5;      // крейсерская скорость, разгон
export const DT = 1 / 60;
export const CAR_L = 5.1, CAR_W = 2.0;
const LAT_MIN = -5.5, LAT_MAX = 3.5;
const SLIDE = 1.35;                        // постоянная торможения разбитой машины

// Свои синус и экспонента: только + и ×, поэтому одно зерно даёт одну и ту же гонку в любом браузере (от этого зависят ссылки на повтор)
const TAU = 2 * Math.PI;
const sin = (x) => { x -= TAU * Math.round(x / TAU); const q = x * x; let a = x, r = x; for (let k = 2; k < 26; k += 2) { a *= -q / (k * (k + 1)); r += a; } return r; };
const exp = (x) => { const y = x / 1024; let a = 1, r = 1; for (let k = 1; k < 9; k++) { a *= y / k; r += a; } for (let k = 0; k < 10; k++) r *= r; return r; };
const S = (t) => V * (t - TAU_START * (1 - exp(-t / TAU_START)));
// Старт: место → [отставание, ряд]. Друг за другом или в одну линию (места — слева направо, если смотреть на машины спереди)
export const STAGGER = [[-7, -3.6], [-14, 2.4], [-21, -3.6]], ROW = [[-7, 2.2], [-7, -1], [-7, -4.2]];
export let GRID = STAGGER;

// Правила гонки. «Большой овал» едет 3 круга со старта друг за другом, «Ночной» — 2 круга со старта в линию:
// он вызывает setRules перед расчётом, а playRace берёт правила из сценария
export let LAPS, TOTAL, FINISH_T, END_T;
export function setRules({ laps = OVAL_LAPS, line = false } = {}) {
  GRID = line ? ROW : STAGGER;
  const n = laps; if (n === LAPS) return; LAPS = n; TOTAL = n * LAP;
  let a = 0, b = 200; for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (S(m) < TOTAL) a = m; else b = m; }
  FINISH_T = b; END_T = b + 14;
}
setRules();

const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const outCubic = (x) => { const u = 1 - Math.min(1, Math.max(0, x)); return 1 - u * u * u; };

function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function gridOrder(seed) { return shuffle([0, 1, 2], rng(seed ^ 0x51ab)); }

export function planRace(outcome, seed, grid = [0, 1, 2]) {
  for (let k = 0; k < 500; k++) {
    const p = attempt(outcome, rng((seed + k * 7919) >>> 0), grid);
    if (p) { p.tries = k + 1; return p; }
  }
  throw new Error('не удалось построить гонку');
}

function attempt(outcome, r, grid) {
  const { winner, crashed } = outcome;
  const N = Math.ceil(END_T / DT) + 2;
  const place = [0, 1, 2].map((i) => grid.indexOf(i));
  const losers = shuffle([0, 1, 2].filter((i) => i !== winner && !crashed[i]), r);

  // --- отрывы: случайные ключи, на финише победитель впереди
  const keysT = [0, 3.5];
  while (keysT[keysT.length - 1] < FINISH_T - 5.5) keysT.push(keysT[keysT.length - 1] + 3.2 + r() * 1.8);
  keysT.push(FINISH_T);
  const n = keysT.length;
  const gap2 = 1.6 + r() * r() * 9, gap3 = gap2 + 2.5 + r() * 9;
  const keys = [0, 1, 2].map((i) => keysT.map((_, k) => {
    if (k === 0) return GRID[place[i]][0];
    if (k === 1) return GRID[place[i]][0] * 0.8;
    if (k === n - 1) return i === winner ? 0 : losers[0] === i ? -gap2 : losers[1] === i ? -gap3 : -4 - r() * 14;
    if (k === n - 2 && i === winner) return -11 + r() * 12;         // победа чаще вырывается на последнем круге
    return -19 + r() * 21;
  }));
  const dAt = (i, t) => {
    if (t >= FINISH_T) return keys[i][n - 1];
    let k = 0;
    while (keysT[k + 1] < t) k++;
    return keys[i][k] + (keys[i][k + 1] - keys[i][k]) * smooth((t - keysT[k]) / (keysT[k + 1] - keysT[k]));
  };

  // --- желаемое время аварий (не раньше, чем все разогнались)
  const want = crashed.map((c) => (c ? 9 + r() * (FINISH_T - 13) : Infinity));
  const wreck = [null, null, null];
  const wob = [0, 1, 2].map(() => ({ f: 0.12 + r() * 0.12, p: r() * 7, c: -2.6 + r() * 2.4, a: 1.5 + r() * 2 }));

  const s = [0, 1, 2].map(() => new Float32Array(N)), lat = [0, 1, 2].map(() => new Float32Array(N));
  const L = grid.map((_, i) => GRID[place[i]][1]);
  const P = [0, 0, 0], brake = [null, null, null], cross = [Infinity, Infinity, Infinity];
  const decel = [40, 40, 40];
  decel[winner] = 26; if (losers[0] != null) decel[losers[0]] = 34;

  for (let f = 0; f < N; f++) {
    const t = f * DT;
    for (let i = 0; i < 3; i++) {
      if (wreck[i]) { const w = wreckPose(wreck[i], t - wreck[i].t); P[i] = w.s; L[i] = w.lat; continue; }
      if (!brake[i]) {
        P[i] = S(t) + dAt(i, t);
        if (P[i] >= TOTAL && !crashed[i]) { cross[i] = t; brake[i] = { v: V, wait: i === winner ? 0.6 : 0 }; }
      } else {
        const b = brake[i];
        if (b.wait > 0) b.wait -= DT; else b.v = Math.max(0, b.v - decel[i] * DT);
        P[i] += b.v * DT;
        if (i === winner && !b.stop && b.v === 0) b.stop = t;
      }
      const go = Math.min(1, t / 6);
      const target = t > FINISH_T ? L[i] : (wob[i].c + wob[i].a * sin(t * wob[i].f * 6.28 + wob[i].p)) * go + GRID[place[i]][1] * (1 - go);
      L[i] += Math.max(-1.6 * DT, Math.min(1.6 * DT, target - L[i]));
    }
    // --- рядом идущие машины расходятся по рядам
    for (let it = 0; it < 6; it++) {
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
        if (wreck[i] || wreck[j]) continue;
        const need = 2.85 * (1 - smooth((Math.abs(P[i] - P[j]) - 6.5) / 11));
        const dl = L[i] - L[j];
        if (Math.abs(dl) >= need) continue;
        const push = ((need - Math.abs(dl)) / 2) * (dl > 0 || (dl === 0 && i > j) ? 1 : -1);
        L[i] += push; L[j] -= push;
      }
      for (let i = 0; i < 3; i++) if (!wreck[i]) L[i] = Math.max(LAT_MIN, Math.min(LAT_MAX, L[i]));
    }
    // --- авария: когда подошло время и есть свободная сторона
    for (let i = 0; i < 3; i++) {
      if (wreck[i] || t < want[i]) continue;
      if (t > FINISH_T - 1.8) return null;
      const clear = (dir) => [0, 1, 2].every((j) => j === i || wreck[j] || P[j] - P[i] > 9 || P[j] - P[i] < -19 || (L[j] - L[i]) * dir < 0);
      const sides = [1, -1].filter(clear);
      if (!sides.length) continue;
      const side = sides[Math.floor(r() * sides.length)];
      const flips = r() < 0.75 ? 1 + Math.floor(r() * 3) : 0;
      wreck[i] = {
        t, side, s0: P[i], l0: L[i], v0: (P[i] - s[i][f - 1]) / DT, hit: side > 0 ? 0.55 : 0.75,
        flips, roof: flips > 0 && r() < 0.45, spin: (r() < 0.5 ? 1 : -1) * (1.2 + r() * 1.6), rest: -14.5 - r() * 4, fire: r() < 0.6,
      };
    }
    for (let i = 0; i < 3; i++) { s[i][f] = P[i]; lat[i][f] = L[i]; }
    // --- проверка: никто ни через кого не проезжает
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      const ds = Math.abs(P[i] - P[j]), dl = Math.abs(L[i] - L[j]);
      const wi = wreck[i] && t - wreck[i].t > 0.4, wj = wreck[j] && t - wreck[j].t > 0.4;
      // обломки проверяются по месту на круге: их проезжают и на следующих кругах
      const dm = wi || wj ? Math.min(ds % LAP, LAP - (ds % LAP)) : ds;
      if (dm < 5.6 && dl < (wi && wj ? 5.6 : wi || wj ? 3.3 : 2.15)) return null;
    }
  }

  // --- «едва удержал»: машину ведёт юзом, но она остаётся в гонке
  const slips = [];
  for (let k = 0, m = 1 + Math.floor(r() * 3); k < m; k++) {
    const car = Math.floor(r() * 3), t = 7 + r() * (FINISH_T - 11);
    if (!wreck[car] || t < wreck[car].t - 2.5) slips.push({ car, t, dir: r() < 0.5 ? 1 : -1 });
  }

  const events = [];
  wreck.forEach((w, car) => {
    if (!w) return;
    events.push({ t: w.t, type: 'blow', car }, { t: w.t + w.hit, type: 'hit', car });
    if (w.flips) { let x = w.hit; for (const [dur] of BOUNCE) { x += dur; events.push({ t: w.t + x, type: 'land', car }); } }
  });
  slips.forEach((e) => events.push({ t: e.t, type: 'slip', car: e.car }));
  cross.forEach((t, car) => { if (t < Infinity) events.push({ t, type: 'cross', car }); });
  events.sort((a, b) => a.t - b.t);

  const plan = playable({ winner, crashed, wreck, events, cross, slips, stop: brake[winner].stop, grid }, linear(s, lat));
  plan.tracks = { s, lat };
  return plan;
}

// Путь машины по таблице: s, lat, скорость и боковая скорость
const linear = (s, lat) => (i, t, o) => {
  const x = t / DT, f = Math.floor(x), u = x - f, S0 = s[i][f], S1 = s[i][f + 1], l0 = lat[i][f], l1 = lat[i][f + 1];
  // соседний кадр уже может быть аварийным — путь там непрерывен, интерполяция годится
  o.s = S0 + (S1 - S0) * u; o.lat = l0 + (l1 - l0) * u; o.v = (S1 - S0) / DT; o.dl = (l1 - l0) / DT;
};

// Из описания гонки и пути машин делает то, что можно проигрывать: положение любой машины в любой момент
function playable(plan, path) {
  const { winner, wreck, slips, cross } = plan;
  plan.sample = (i, t, out = {}) => {
    t = Math.max(0, Math.min(END_T - DT, t));
    const w = wreck[i];
    out.roll = 0; out.h = 0; out.yaw = 0; out.wreck = false; out.slip = 0; out.donut = 0;
    if (w && t >= w.t) { Object.assign(out, wreckPose(w, t - w.t)); out.wreck = true; out.turn = 0; out.cs = out.s; out.cl = out.lat; return out; }
    path(i, t, out);
    out.turn = 0; out.cs = out.s; out.cl = out.lat;
    out.yaw = -Math.atan2(out.dl, Math.max(12, out.v)) * 1.4;
    for (const e of slips) if (e.car === i) {
      const k = (t - e.t) / 1.5;
      if (k > 0 && k < 1) { out.slip = Math.sin(k * Math.PI); out.yaw += e.dir * 0.34 * Math.sin(k * Math.PI * 3) * (1 - k); }
    }
    if (i === winner && t > plan.stop) {       // победные «пончики»
      const y = Math.min(t - plan.stop, 7), a = 2.6 * (y < 0.8 ? (y * y) / 1.6 : y < 6 ? y - 0.4 : 5.6 + 0.5 * (1 - (7 - y) ** 2));
      out.turn = a; out.cl = out.lat - 3 * smooth(y / 1.6);        // cs, cl — центр круга: за ним, а не за машиной, следит камера
      out.lat += -3 + 3 * Math.cos(a); out.s += 3 * Math.sin(a); out.yaw += a + 0.45 * smooth(y / 0.8);
      out.donut = y < 7 ? smooth(y / 0.8) * smooth(7 - y) : 0;
    }
    return out;
  };
  // место в гонке: порядок в момент t
  plan.standings = (t) => [0, 1, 2].map((i) => ({ i, s: plan.sample(i, t).s, out: !!(wreck[i] && t >= wreck[i].t), t: wreck[i]?.t, cross: cross[i] <= t ? cross[i] : Infinity }))
    .sort((a, b) => a.out - b.out || (a.out ? b.t - a.t : a.cross !== b.cross ? a.cross - b.cross : b.s - a.s));
  // итог: доехавшие по времени, потом разбившиеся — кто позже вылетел, тот выше
  plan.order = plan.standings(END_T).map((x) => x.i);
  return plan;
}

// ================= Сценарий для передачи по сети =================
// Обычные данные (JSON): путь машин 20 раз в секунду в миллиметрах, аварии, события, замедления.
// Проигрыватель строит гонку только из них, поэтому у всех зрителей она одинакова.
const STEP = 3, SLOW = 0.3;

export function encodeRace(plan) {
  const { tracks, winner, crashed, wreck, events, cross, slips, stop, grid } = plan, N = tracks.s[0].length;
  // вторые разности: почти все числа короткие
  const pack = (a) => { const q = []; for (let f = 0; f < N + STEP; f += STEP) q.push(Math.round(a[Math.min(f, N - 1)] * 1000)); return q.map((v, k) => (k < 2 ? v : v - 2 * q[k - 1] + q[k - 2])); };
  const slow = events.filter((e) => e.type === 'hit' || (e.type === 'cross' && e.car === winner)).map((e) => [e.t, e.t + (e.type === 'hit' ? 1.5 : 0.45)]);
  return { v: 1, ...(LAPS !== OVAL_LAPS && { laps: LAPS }), ...(GRID === ROW && { line: true }), winner, crashed, wreck, events, cross: cross.map((t) => (t < Infinity ? t : null)), slips, stop, grid, slow, s: tracks.s.map(pack), lat: tracks.lat.map(pack) };
}

export function playRace(d) {
  setRules(d);
  const unpack = (a) => { const q = Float64Array.from(a); for (let k = 2; k < q.length; k++) q[k] += 2 * q[k - 1] - q[k - 2]; return q.map((v) => v / 1000); };
  const s = d.s.map(unpack), lat = d.lat.map(unpack), h = DT * STEP;
  const cubic = (a, x, k) => {                                     // Катмулл — Ром: значение и производная
    const f = Math.min(a.length - 2, Math.floor(x)), u = x - f, p1 = a[f], p2 = a[f + 1], p0 = f ? a[f - 1] : 2 * p1 - p2, p3 = f + 2 < a.length ? a[f + 2] : p2;
    const c1 = (p2 - p0) / 2, c2 = p0 - 2.5 * p1 + 2 * p2 - 0.5 * p3, c3 = (p3 - p0) / 2 + 1.5 * (p1 - p2);
    return k ? (c1 + u * (2 * c2 + 3 * c3 * u)) / h : p1 + u * (c1 + u * (c2 + u * c3));
  };
  const plan = playable({ winner: d.winner, crashed: d.crashed, wreck: d.wreck, events: d.events, cross: d.cross.map((t) => t ?? Infinity), slips: d.slips, stop: d.stop, grid: d.grid },
    (i, t, o) => { const x = t / h; o.s = cubic(s[i], x); o.lat = cubic(lat[i], x); o.v = Math.max(0, cubic(s[i], x, 1)); o.dl = cubic(lat[i], x, 1); });
  // Замедленный повтор аварий и финиша — часть сценария: иначе зрители разойдутся по времени
  plan.speed = (t) => 1 - (1 - SLOW) * Math.max(0, ...d.slow.map(([a, b]) => Math.min(smooth((t - a) / 0.12), smooth((b + 0.25 - t) / 0.25))));
  const W = [0]; for (let k = 1; k <= END_T / DT; k++) W.push(W[k - 1] + DT / plan.speed((k - 0.5) * DT));
  plan.wallAt = (t) => { const x = Math.min(W.length - 1.001, Math.max(0, t / DT)), k = Math.floor(x); return W[k] + (W[k + 1] - W[k]) * (x - k) + Math.max(0, t - (W.length - 1) * DT); };
  plan.raceAt = (w) => {                                           // сколько прошло секунд гонки через w секунд после старта
    if (w <= 0) return w; const last = W.length - 1; if (w >= W[last]) return last * DT + w - W[last];
    let a = 0, b = last; while (b - a > 1) { const m = (a + b) >> 1; if (W[m] <= w) a = m; else b = m; }
    return (a + (w - W[a]) / (W[b] - W[a])) * DT;
  };
  return plan;
}

const BOUNCE = [[0.95, 2.7], [0.65, 1.2], [0.42, 0.45]];     // длительность и высота прыжков

// Положение разбитой машины через x секунд после потери управления
export function wreckPose(w, x) {
  const h = w.hit, up = w.side > 0;
  const out = { s: w.s0 + w.v0 * SLIDE * (1 - exp(-x / SLIDE)), v: w.v0 * exp(-x / SLIDE), h: 0 };
  const edge = up ? 6.9 : -12;
  if (x < h) out.lat = w.l0 + (edge - w.l0) * (x / h) * Math.sqrt(x / h);
  else if (up) out.lat = edge + (w.rest - edge) * smooth((x - 1.75) / 2.7);       // от стены скатывается вниз, на траву
  else out.lat = edge + (w.rest - edge) * outCubic((x - h) / 2.6);
  const u = Math.max(0, x - h);
  out.yaw = -w.side * 0.6 * smooth(x / h) + w.spin * 6.28 * outCubic(u / 4) * (w.flips ? 0.45 : 1);
  out.roll = w.side * (w.flips * 2 * Math.PI + (w.roof ? Math.PI : 0)) * (1 - (1 - Math.min(1, u / 2.4)) ** 2);
  if (w.flips) {
    let b = u;
    for (const [d, H] of BOUNCE) { if (b < d) { const k = b / d; out.h = 4 * H * k * (1 - k); break; } b -= d; }
  }
  out.after = u;
  return out;
}
