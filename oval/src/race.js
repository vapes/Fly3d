// Сценарий гонки: по заранее известному исходу (кто разобьётся, кто победит) строит движение машин.
// Позиции просчитываются с шагом 1/60 с; план проверяется на столкновения и при неудаче строится заново.
import { rng, LAPS as OVAL_LAPS } from './game.js';
import { LAP, HALF, TURN } from './track.js';

export const V = 84, TAU_START = 3.5;      // крейсерская скорость, разгон
export const DT = 1 / 60;
export const CAR_L = 5.1, CAR_W = 2.0;
const LAT_MIN = -5.5, LAT_MAX = 3.5, WALL = 7.3, GRASS = -13;      // WALL — трётся бортом о стену, GRASS — вылетела на траву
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
let CASES = false;               // особые случаи: true — не завелась на старте, занесло и ударили сзади; 2 — ещё отказ тормозов, разворот от толчка и удар о стену, после которого едут дальше; 3 — то же, но шансы историй точные (на них ставят)
export function setRules({ laps = OVAL_LAPS, line = false, cases = false } = {}) {
  GRID = line ? ROW : STAGGER; CASES = cases;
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
  if (CASES > 2) {                           // на историю сделаны ставки: подменять её нельзя, поэтому ищем план, пока не найдём
    const story = pickStory3(outcome, rng((seed ^ 0x3c6ef372) >>> 0));
    for (let k = 0; k < 5000; k++) { if (k === 40) story.ahead = true;      // лидер о стену или последняя — на ставки не влияет, а с лидером план находится быстрее
      const p = attempt(outcome, rng((seed + k * 7919) >>> 0), grid, story); if (p) { p.tries = k + 1; p.story = story; return p; } }
    throw new Error('не удалось построить гонку');
  }
  const story = CASES ? (CASES > 1 ? pickStory2 : pickStory)(outcome.crashed, rng((seed ^ 0x3c6ef372) >>> 0)) : {};
  for (let k = 0; k < 500; k++) {
    const p = attempt(outcome, rng((seed + k * 7919) >>> 0), grid, k < 300 ? story : {});
    if (p) { p.tries = k + 1; return p; }
  }
  throw new Error('не удалось построить гонку');
}

// Что случится с теми, кто не доедет: stall — кто не заведётся, pile — двое столкнутся. Кто сойдёт, уже решено, это только «как»
function pickStory(crashed, r) {
  const out = [0, 1, 2].filter((i) => crashed[i]), x = r(), one = out[Math.floor(r() * out.length)];
  if (out.length === 2 && x < 0.5) return { pile: true };
  return out.length && x > 0.76 ? { stall: one } : {};
}
// То же для новых правил. inc — происшествие, после которого машина едет дальше: spin — разворот от толчка, dent — удар о стену.
// last — столкнутся двое первых, а победит ехавшая третьей
function pickStory2(crashed, r) {
  const ok = shuffle([0, 1, 2].filter((i) => !crashed[i]), r), s = pickCase(crashed, r); return { ...s, who: ok[0], ahead: r() < 0.5 };
}
function pickCase(crashed, r) {
  const out = [0, 1, 2].filter((i) => crashed[i]), x = r(), y = r(), one = out[Math.floor(r() * out.length)], inc = y < 0.5 ? 'dent' : 'spin';
  if (out.length === 2) return x < 0.2 ? { pile: true } : x < 0.7 ? { pile: true, last: true, inc: y < 0.55 ? 'dent' : y < 0.8 ? 'spin' : null } : x < 0.82 ? { stall: one } : x < 0.94 ? { brakes: one } : {};
  if (!out.length) return x < 0.8 ? { inc } : {};
  return x < 0.2 ? { stall: one } : { brakes: x < 0.55 ? one : -1, inc: r() < 0.4 ? inc : null };
}
// Все истории гонки при известном исходе, с точными вероятностями. По этому же списку считаются коэффициенты (night/src/bets.js):
// меняете доли здесь — ставки пересчитаются сами. who — кто пострадает, но поедет дальше
export function stories({ crashed, winner }) {
  const out = [0, 1, 2].filter((i) => crashed[i]), ok = [0, 1, 2].filter((i) => !crashed[i]), each = (list, p, f) => list.map((i) => ({ p: p / list.length, ...f(i) }));
  const hurt = (p, more = {}) => ['dent', 'spin'].flatMap((inc) => each(ok, p / 2, (who) => ({ ...more, inc, who })));
  if (!out.length) return [{ p: 0.2 }, ...hurt(0.8)];
  if (out.length === 1) return [{ p: 0.2, stall: out[0] }, { p: 0.21, brakes: out[0] }, ...hurt(0.14, { brakes: out[0] }), { p: 0.27 }, ...hurt(0.18)];
  return [{ p: 0.2, pile: true }, { p: 0.1, pile: true, last: true }, { p: 0.27, pile: true, last: true, inc: 'dent', who: winner }, { p: 0.13, pile: true, last: true, inc: 'spin', who: winner },
    ...each(out, 0.12, (stall) => ({ stall })), ...each(out, 0.12, (brakes) => ({ brakes })), { p: 0.06 }];
}
export function pickStory3(outcome, r) {
  let x = r(); const list = stories(outcome), { p, ...s } = list.find((s) => (x -= s.p) < 0) ?? list[list.length - 1];
  return { ...s, ahead: r() < 0.5 };
}
const HITCH = 48, HALF_LAP = 2 * HALF + TURN;                 // кадров на сближение перед толчком; прямая с виражом
const fromTurn = (s) => (((s - 200) % HALF_LAP) + HALF_LAP) % HALF_LAP;      // сколько проехали от начала ближайшего виража (оно на 200 м от старта)
const SKID = 90;                 // кадров от начала заноса до удара

function attempt(outcome, r, grid, { stall = -1, pile = false, last = false, brakes = -1, inc: incKind = null, who = -1, ahead = false } = {}) {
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
  // перед толчком задняя сидит на хвосте, а третья — впереди них
  if (incKind === 'spin') { const car = CASES > 2 ? who : last ? winner : shuffle([0, 1, 2].filter((i) => !crashed[i]), r)[0], [by, c] = shuffle([0, 1, 2].filter((i) => i !== car), r), x = -8 - r() * 3, gap = 9 + r() * 3; for (const k of [2, 3]) { keys[car][k] = x; keys[by][k] = x - gap; keys[c][k] = 3 + r() * 4; } }
  // перед столкновением двое идут друг за другом, третья — впереди них
  const pair = pile ? shuffle([0, 1, 2].filter((i) => crashed[i]), r) : [], k0 = !pile ? 0 : last && incKind ? n - 3 : 2 + Math.floor(r() * (n - 4));
  // бьётся о стену лидер или последняя: рядом никого, а лидер откатывается на третье место
  if (incKind === 'dent') { const lead = last || ahead, o = shuffle([0, 1, 2].filter((i) => i !== who), r); for (const k of [2, 3]) { keys[who][k] = lead ? 5 + r() * 2 : -19 - r() * 2; o.forEach((i, q) => { keys[i][k] = (lead ? -15 - q * 8 : -5 + q * 5) - r() * 3; }); } }
  if (last) { const gap = 14 + r() * 3, back = (incKind === 'dent' ? 24 : 13) + r() * 14; for (const k of [k0, k0 + 1]) { keys[pair[0]][k] = 13; keys[pair[1]][k] = 13 - gap; keys[winner][k] = 13 - gap - back; } }
  else if (pile) { const x = -8 - r() * 3, gap = 14 + r() * 3; for (const k of [k0, k0 + 1]) { keys[pair[0]][k] = x; keys[pair[1]][k] = x - gap; keys[winner][k] = r() * 3; } }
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

  let hit2 = null; const lane = [null, null, null];
  if (stall >= 0) wreck[stall] = { kind: 'stall', t: DT, out: 1.1, s0: GRID[place[stall]][0], l0: GRID[place[stall]][1], v0: 0, side: 1, hit: 0, flips: 0, spin: 0, rest: 0, fire: false };
  // заглохшую на старте объезжают: каждому своя полоса, пока он рядом с ней
  const around = (i) => {
    const w = wreck[stall], d = (((w.s0 - P[i]) % LAP) + LAP) % LAP;
    if (d > 320 && d < LAP - 10) return (lane[i] = null);
    if (lane[i] == null) {
      const free = w.l0 > 0 ? [-4.9, -1.5] : w.l0 > -2 ? [-5.1, 3.1] : [-0.5, 3], other = [0, 1, 2].find((j) => j !== i && j !== stall && !wreck[j]);
      lane[i] = other != null && lane[other] != null ? free.find((x) => x !== lane[other]) : other != null ? free[L[i] < L[other] ? 0 : 1] : Math.abs(free[0] - L[i]) < Math.abs(free[1] - L[i]) ? free[0] : free[1];
    }
    return lane[i];
  };

  // --- происшествие, после которого едут дальше: путь машины на это время задан, потерянное время она отыгрывает к финишу
  let inc = null; const wantInc = incKind ? 6.5 + r() * (last ? 3 : 8) : Infinity, REC = Math.min(13, FINISH_T - 8);
  const lost = (x, d, dur, end) => (x <= 0 ? 0 : x < dur ? d * smooth(x / dur) : d * (1 - smooth((x - dur) / (end - dur))));
  const drop = (i, t) => {
    if (!inc) return 0; const x = t - inc.t;
    if (i === inc.car) return lost(x - inc.lag, inc.lose, inc.kind === 'spin' ? 3 : 2, Math.min(REC, FINISH_T - inc.t) - inc.lag);
    return i === inc.by ? -(x < 0 ? inc.push * smooth(x / (HITCH * DT) + 1) : inc.push * (1 - smooth(x / 3.5))) : 0;
  };
  const guided = (i, t) => {                 // боковое место машины, пока ею «управляет» происшествие
    if (!inc) return null; const x = t - inc.t, a = inc.l0;
    if (inc.kind === 'dent') return i !== inc.car || x > 3.4 ? null : x < 0.6 ? a + (WALL - a) * (x / 0.6) * Math.sqrt(x / 0.6) : x < 1.5 ? WALL - 0.35 * smooth((x - 0.6) / 0.3) * (1 - smooth((x - 1) / 0.3)) : WALL + (1.2 - WALL) * smooth((x - 1.5) / 1.9);
    if (i === inc.by) return x > 1.4 ? null : x < 0 ? inc.lb + (a + 1.35 - inc.lb) * smooth(x / (HITCH * DT) + 1) : a + 1.35 + 0.5 * smooth(x / 1.2);
    return i !== inc.car || x > 4.4 ? null : x < 0 ? a : x < 1.4 ? a + (GRASS - a) * smooth(x / 1.4) : x < 2.2 ? GRASS : GRASS + (-3.6 - GRASS) * smooth((x - 2.2) / 2.2);
  };
  // едущая третьей видит столкновение и выбирает, где его объехать
  const dodge = (i, t) => {
    const w = wreck.filter(Boolean).map((w) => { for (let q = 0; q < 6; q += 0.1) { const p = wreckPose(w, t + q - w.t); if (P[i] + V * q > p.s) return q > 0 ? p.lat : null; } return null; }).filter((x) => x != null);
    if (!w.length) return null; let best = null, far = -1;
    for (let l = -5; l <= 3.3; l += 0.5) { const d = Math.min(...w.map((x) => Math.abs(x - l))) - Math.abs(l - L[i]) * 0.05; if (d > far) { far = d; best = l; } }
    return best;
  };

  for (let f = 0; f < N; f++) {
    const t = f * DT;
    if ((incKind && !inc && t > FINISH_T - 9) || (CASES > 1 && pile && !hit2 && t > FINISH_T - 3.4)) return null;
    if (incKind && !inc && t >= wantInc && t < FINISH_T - 9) {
      if (incKind === 'dent' && fromTurn(P[who]) < 60) {
        const can = [who].filter((i) => [0, 1, 2].every((j) => j === i || wreck[j] || P[j] - P[i] > 9 || P[j] - P[i] < -17 || L[j] < L[i]));
        if (can.length) { const car = who; inc = { kind: 'dent', car, by: -1, t, lag: 0.55, lose: 32 + r() * 10, push: 0, l0: L[car] }; }
      }
      // толкают на прямой: разворачивает, выносит на траву, и машина возвращается на трассу
      const u = fromTurn(P[0]); if (incKind === 'spin' && u > TURN - 90 && u < TURN + 10) for (const car of CASES > 2 ? [who] : last ? [winner] : shuffle([0, 1, 2], r)) for (let by = 0; by < 3 && !inc; by++) {
        const at = t + HITCH * DT, gap = dAt(car, at) - dAt(by, at) - 4.5, c = 3 - car - by;
        if (by === car || crashed[car] || wreck[by] || wreck[car] || want[by] < t + 6 && !pile || P[car] - P[by] < 6 || gap < 1 || gap > 13 || L[car] > 1.8) continue;
        if (!wreck[c] && P[c] - P[car] < 8 && P[by] - P[c] < 8) continue;
        inc = { kind: 'spin', car, by, t: at, lag: 0.25, lose: 46 + r() * 12, push: gap, l0: L[car], lb: L[by] };
      }
    }
    // столкновение: едущую впереди заносит, она теряет скорость, и вторая не успевает увернуться
    if (pile && !hit2 && t >= keysT[k0] && t < FINISH_T - 3.4 && (!incKind || (inc && t > inc.t + 4.5))) {
      const [a, b] = P[pair[0]] > P[pair[1]] ? pair : [pair[1], pair[0]], c = 3 - a - b, tc = (f + SKID) * DT, gap = dAt(a, tc) - dAt(b, tc) - 4.1, acc = 2 * gap / (SKID * DT - 0.5) ** 2;
      if (P[a] - P[b] > 7 && acc > 14 && acc < 44 && (wreck[c] || P[c] - P[a] > 7 || P[b] - P[c] > 24)) hit2 = { a, b, f0: f, t0: t, acc, la: L[a], lb: L[b], dir: r() < 0.5 ? 1 : -1 };
    }
    const skid = hit2 && f < hit2.f0 + SKID;
    if (hit2 && f === hit2.f0 + SKID) {
      const { a, b } = hit2, va = (P[a] - s[a][f - 2]) / DT, vb = (P[b] - s[b][f - 2]) / DT, m = (va + vb) / 2, up = r() < 0.5 ? 1 : -1;
      const make = (i, side, v0, yaw0) => { const flips = r() < 0.6 ? 1 + Math.floor(r() * 2) : 0; return { kind: 'pile', t, side, s0: P[i], l0: L[i], v0, yaw0, hit: side > 0 ? 0.6 : 0.8, flips, roof: flips > 0 && r() < 0.45, spin: hit2.dir * (0.7 + r()), rest: -14.5 - r() * 4, fire: r() < 0.5 }; };
      P[a] += va * DT; P[b] += vb * DT; wreck[a] = make(a, up, m + 6, hit2.dir * 1.25); wreck[b] = make(b, -up, m - 9, 0);
    }
    for (let i = 0; i < 3; i++) {
      if (wreck[i]) { const w = wreckPose(wreck[i], t - wreck[i].t); P[i] = w.s; L[i] = w.lat; continue; }
      if (!brake[i]) {
        P[i] = S(t) + dAt(i, t) - drop(i, t); if (skid && i === hit2.a) P[i] -= hit2.acc * Math.max(0, t - hit2.t0 - 0.5) ** 2 / 2;
        if (P[i] >= TOTAL && !crashed[i]) { cross[i] = t; brake[i] = { v: V, wait: i === winner ? 0.6 : 0 }; }
      } else {
        const b = brake[i];
        if (b.wait > 0) b.wait -= DT; else b.v = Math.max(0, b.v - decel[i] * DT);
        P[i] += b.v * DT;
        if (i === winner && !b.stop && b.v === 0) b.stop = t;
      }
      if (skid && i === hit2.a) { L[i] = hit2.la + (hit2.lb - hit2.la) * smooth((f - hit2.f0) / (SKID - 6)); continue; }
      if (skid && i === hit2.b) continue;
      const led = guided(i, t); if (led != null) { L[i] = led; continue; }
      const go = Math.min(1, t / 6), side = stall >= 0 && t > 6 ? around(i) : last && hit2 && !skid && i === winner ? dodge(i, t) : null, rate = side == null ? 1.6 : last ? 5 : 2.6;
      const target = side ?? (t > FINISH_T ? L[i] : (wob[i].c + wob[i].a * sin(t * wob[i].f * 6.28 + wob[i].p)) * go + GRID[place[i]][1] * (1 - go));
      L[i] += Math.max(-rate * DT, Math.min(rate * DT, target - L[i]));
    }
    // --- рядом идущие машины расходятся по рядам
    for (let it = 0; it < 6; it++) {
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
        if (wreck[i] || wreck[j]) continue;
        const need = 2.85 * (1 - smooth((Math.abs(P[i] - P[j]) - 6.5) / 11));
        const dl = L[i] - L[j];
        if (Math.abs(dl) >= need) continue;
        if (skid && i + j === hit2.a + hit2.b) continue;
        const push = ((need - Math.abs(dl)) / 2) * (dl > 0 || (dl === 0 && i > j) ? 1 : -1);
        const gi = inc && guided(i, t) != null, gj = inc && guided(j, t) != null;
        if (gi || gj) { if (!gi) L[i] += push * 2; else if (!gj) L[j] -= push * 2; } else if (!skid) { L[i] += push; L[j] -= push; } else if (i === hit2.a || i === hit2.b) L[j] -= push * 2; else L[i] += push * 2;
      }
      for (let i = 0; i < 3; i++) if (!wreck[i] && !(inc && guided(i, t) != null)) L[i] = Math.max(LAT_MIN, Math.min(LAT_MAX, L[i]));
    }
    // --- авария: когда подошло время и есть свободная сторона
    for (let i = 0; i < 3; i++) {
      if (wreck[i] || t < want[i] || pile) continue;
      if (t > FINISH_T - 1.8) return null;
      if (inc && (i === inc.by || inc.kind === 'dent') && t < inc.t + 2) continue;
      if (i === brakes) {                        // отказали тормоза: в вираж не вписалась
        if (fromTurn(P[i]) > 70 || ![0, 1, 2].every((j) => j === i || wreck[j] || P[j] - P[i] > 9 || P[j] - P[i] < -19 || L[j] < L[i])) continue;
        const flips = r() < 0.35 ? 1 : 0; wreck[i] = { kind: 'brakes', t, out: t + 0.75, side: 1, s0: P[i], l0: L[i], v0: (P[i] - s[i][f - 1]) / DT, hit: 0.75, flips, roof: flips > 0 && r() < 0.5, spin: (r() < 0.5 ? 1 : -1) * (0.7 + r()), rest: -14.5 - r() * 4, fire: r() < 0.65 };
        continue;
      }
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
    if (inc && f) for (let i = 0; i < 3; i++) if (!wreck[i] && (Math.abs(L[i] - lat[i][f - 1]) > 0.4 || P[i] - s[i][f - 1] > 1.95)) return null;      // без рывков вбок и без сверхскорости, когда навёрстывает
    for (let i = 0; i < 3; i++) { s[i][f] = P[i]; lat[i][f] = L[i]; }
    // --- проверка: никто ни через кого не проезжает
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) {
      const ds = Math.abs(P[i] - P[j]), dl = Math.abs(L[i] - L[j]);
      const wi = wreck[i] && t - wreck[i].t > 0.4, wj = wreck[j] && t - wreck[j].t > 0.4;
      // обломки проверяются по месту на круге: их проезжают и на следующих кругах
      if (wreck[i]?.kind === 'stall' || wreck[j]?.kind === 'stall') { const m = ds % LAP; if (Math.min(m, LAP - m) < 5.8 && dl < 2.5) return null; continue; }
      if (hit2 && i + j === hit2.a + hit2.b && f < hit2.f0 + SKID + 110) continue;      // эти двое и должны столкнуться
      if (inc?.kind === 'spin' && i + j === inc.car + inc.by && t < inc.t + 2) { if (ds < 4.3 && dl < 1.25 || t > inc.t + 0.35 && ds < 5 && dl < 2.7) return null; continue; }      // толчок: касаются, но не проезжают насквозь
      const dm = wi || wj ? Math.min(ds % LAP, LAP - (ds % LAP)) : ds;
      if (dm < 5.6 && dl < (wi && wj ? 5.6 : wi || wj ? 3.3 : 2.15)) return null;
    }
  }

  if ((pile && !hit2) || (incKind && !inc) || (brakes >= 0 && !wreck[brakes])) return null;

  // --- «едва удержал»: машину ведёт юзом, но она остаётся в гонке
  const slips = [];
  for (let k = 0, m = 1 + Math.floor(r() * 3); k < m; k++) {
    const car = Math.floor(r() * 3), t = 7 + r() * (FINISH_T - 11);
    if (inc && (car === inc.car || car === inc.by) && t > inc.t - 3 && t < inc.t + 5) continue;
    if (!wreck[car] || t < wreck[car].t - (hit2 ? 4 : 2.5)) slips.push({ car, t, dir: r() < 0.5 ? 1 : -1 });
  }

  const events = [];
  wreck.forEach((w, car) => {
    if (!w) return;
    if (w.kind === 'stall') { events.push({ t: w.out, type: 'stall', car }); return; }
    events.push(...(w.kind === 'pile' ? [] : [{ t: w.t, type: w.kind ?? 'blow', car }]), { t: w.t + w.hit, type: 'hit', car });
    if (w.flips) { let x = w.hit; for (const [dur] of BOUNCE) { x += dur; events.push({ t: w.t + x, type: 'land', car }); } }
  });
  slips.forEach((e) => events.push({ t: e.t, type: 'slip', car: e.car }));
  if (inc) {
    const { kind, car, by, t } = inc; slips.push({ car, t, kind });
    if (kind === 'dent') events.push({ t, type: 'brakes', car }, { t: t + 0.6, type: 'dent', car }); else events.push({ t: t - HITCH * DT, type: 'nudge', car, by }, { t, type: 'spin', car, by });
  }
  if (hit2) {
    const { a, b, t0, dir } = hit2; slips.push({ car: a, t: t0, dir, spin: SKID * DT });
    events.push({ t: t0, type: 'skid', car: a, by: b }, { t: wreck[a].t, type: 'bump', car: a, by: b });
  }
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
      if (e.spin) {                              // занос: виляет всё сильнее, потом разворачивает боком
        const x = t - e.t; if (x > 0) { out.slip = Math.min(1, x * 2.5); out.yaw += e.dir * (0.3 * Math.sin(-x * 7.5) * smooth(x / 0.35) * (1 - smooth((x - 0.75) / 0.35)) + 1.25 * smooth((x - 0.7) / 0.8)); }
        continue;
      }
      if (e.kind) {
        const x = t - e.t; if (x <= 0) continue;
        if (e.kind === 'spin') { if (x < 3) { out.slip = 1; out.yaw += -2 * Math.PI * smooth(x / 2.3); } }                     // полный оборот носом к стене
        else if (x < 3) { out.slip = x > 0.6 && x < 2 ? 0.6 : 0; out.yaw += x < 0.6 ? -0.12 * smooth(x / 0.6) : 0.3 * Math.sin((x - 0.6) * 8) * Math.exp((0.6 - x) * 1.9) - 0.12 * (1 - smooth((x - 0.6) / 0.2)); }
        continue;
      }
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
  plan.standings = (t) => [0, 1, 2].map((i) => ({ i, s: plan.sample(i, t).s, out: !!(wreck[i] && t >= (wreck[i].out ?? wreck[i].t)), t: wreck[i]?.t, cross: cross[i] <= t ? cross[i] : Infinity }))
    .sort((a, b) => a.out - b.out || (a.out ? b.t - a.t || b.s - a.s : a.cross !== b.cross ? a.cross - b.cross : b.s - a.s));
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
  const slow = events.filter((e) => (e.type === 'hit' && wreck[e.car].kind !== 'pile') || e.type === 'bump' || e.type === 'spin' || e.type === 'dent' || (e.type === 'cross' && e.car === winner)).map((e) => [e.t, e.t + (e.type === 'cross' ? 0.45 : e.type === 'spin' || e.type === 'dent' ? 1 : 1.5)]);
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
  if (w.kind === 'stall') return { s: w.s0 + 0.45 * smooth(x / 0.35), lat: w.l0, v: 0, h: 0, yaw: 0, roll: 0, after: x };      // дёрнулась и заглохла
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
  if (w.yaw0) out.yaw += w.yaw0;
  out.after = u;
  return out;
}
