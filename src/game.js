// Чистая игровая логика: генерация раунда. Не зависит от Three.js,
// поэтому её можно запускать в Node (см. tools/rtp-sim.mjs).

export const SPEEDS = {
  slow:   { label: 'Медленно', worldSpeed: 20, rocket: 0.14, bigBonus: 0.04, rtpTarget: 0.97 },
  normal: { label: 'Нормально', worldSpeed: 28, rocket: 0.18, bigBonus: 0.06, rtpTarget: 0.97 },
  fast:   { label: 'Быстро',   worldSpeed: 38, rocket: 0.23, bigBonus: 0.09, rtpTarget: 0.97 },
  turbo:  { label: 'Турбо',    worldSpeed: 52, rocket: 0.28, bigBonus: 0.13, rtpTarget: 0.97 },
};

// Геометрия маршрута (мировые единицы)
export const STEP = 18;           // расстояние между событиями
export const FIRST_EVENT_X = 70;  // где появляется первое событие
export const START_ALT = 14;      // высота после взлёта
export const DECK_Y = 4;          // высота полётной палубы над морем
export const MAX_STEPS = 70;
export const MAX_MULT = 250;      // потолок выигрыша
export const MISS_CHANCE = 1;     // на пустом участке всегда летит ракета, от которой самолёт уворачивается
export const MID_MISS_CHANCE = 0.4; // доп. ракета-промах между кольцами (на исход не влияет)

// Детерминированный ГПСЧ (mulberry32)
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
  if (globalThis.crypto?.getRandomValues) {
    const a = new Uint32Array(1);
    globalThis.crypto.getRandomValues(a);
    return a[0];
  }
  return Math.floor(Math.random() * 2 ** 32);
}

function pickBonus(r, cfg) {
  const u = r();
  if (u < cfg.bigBonus) {
    const v = r();
    if (v < 0.55) return { kind: 'mul', value: 2 };
    if (v < 0.85) return { kind: 'mul', value: 3 };
    if (v < 0.97) return { kind: 'mul', value: 4 };
    return { kind: 'mul', value: 5 };
  }
  const v = r();
  if (v < 0.45) return { kind: 'add', value: 0.2 };
  if (v < 0.75) return { kind: 'add', value: 0.5 };
  if (v < 0.93) return { kind: 'add', value: 1 };
  if (v < 0.99) return { kind: 'add', value: 2 };
  return { kind: 'add', value: 5 };
}

const round2 = (x) => Math.round(x * 100) / 100;

// Траектория и события раунда без учёта исхода (исход решается отдельно).
export function simulateFlight(r, cfg) {
  const events = [];
  let alt = START_ALT;
  let mult = 1;
  let x = FIRST_EVENT_X;

  for (let i = 0; i < MAX_STEPS; i++) {
    const altBefore = alt;
    const u = r();
    let ev = null;

    if (u < cfg.rocket) {
      mult = round2(mult / 2);
      alt -= 3.2;
      ev = { type: 'rocket' };
    } else if (u < cfg.rocket + 0.62) {
      const b = pickBonus(r, cfg);
      mult = b.kind === 'add' ? round2(mult + b.value) : round2(mult * b.value);
      if (mult > MAX_MULT) mult = MAX_MULT;
      alt += b.kind === 'mul' ? 5.5 : 3.6;
      ev = { type: 'bonus', ...b };
    } else {
      // пустой участок: иногда ракета летит, но самолёт уворачивается (на счётчик не влияет)
      const m = r();
      if (m < MISS_CHANCE) ev = { type: 'miss', side: m < MISS_CHANCE / 2 ? 1 : -1 };
    }
    if (alt > 26) alt = 26;

    if (ev) events.push({ ...ev, x, y: altBefore + DECK_Y, altAfter: alt, mult });

    // снижение до следующей точки
    alt -= 2.3 + r() * 1.6;
    if (alt <= 0 || i === MAX_STEPS - 1) {
      // точка касания: где высота пересекла ноль
      const last = events[events.length - 1];
      const after = last && last.x === x ? last.altAfter : altBefore;
      const frac = Math.min(1, Math.max(0.35, after / Math.max(0.01, after - alt)));
      return { events, finalMult: mult, landX: x + STEP * frac };
    }
    x += STEP;
  }
  return { events, finalMult: mult, landX: x };
}

// Ожидаемый множитель для режима (для расчёта шанса посадки) — считаем один раз.
const expCache = {};
export function expectedMultiplier(speedKey, n = 150000) {
  if (expCache[speedKey]) return expCache[speedKey];
  const cfg = SPEEDS[speedKey];
  const r = rng(12345);
  let s = 0;
  for (let i = 0; i < n; i++) s += simulateFlight(r, cfg).finalMult;
  return (expCache[speedKey] = s / n);
}

export function landingChance(speedKey) {
  const cfg = SPEEDS[speedKey];
  return Math.min(0.95, cfg.rtpTarget / expectedMultiplier(speedKey));
}

// Полный раунд: события + исход + расположение кораблей.
// layout: false — только исход (для быстрой проверки математики), без расстановки кораблей и колец.
export function generateRound(speedKey, seed = randomSeed(), { layout = true } = {}) {
  const cfg = SPEEDS[speedKey];
  const r = rng(seed);
  const flight = simulateFlight(r, cfg);
  // перед посадкой самолёт не маневрирует — убираем промахи рядом с точкой касания (на выигрыш не влияют)
  flight.events = flight.events.filter((e) => e.type !== 'miss' || e.x < flight.landX - 30);
  const win = r() < landingChance(speedKey);
  if (!layout) return { seed, speed: speedKey, events: flight.events, finalMult: flight.finalMult, landX: flight.landX, win, payoutMult: win ? flight.finalMult : 0 };

  // Дополнительные ракеты-промахи посередине между событиями. Добавляются после того,
  // как исход решён, поэтому на множитель и шанс выигрыша не влияют.
  const busy = new Set(flight.events.filter((e) => e.type !== 'bonus').map((e) => e.x));
  for (let x = FIRST_EVENT_X; x + STEP / 2 < flight.landX - 30; x += STEP) {
    if (busy.has(x)) continue; // сразу после ракеты не добавляем — манёвры наложились бы
    if (r() < MID_MISS_CHANCE) flight.events.push({ type: 'miss', side: r() < 0.5 ? 1 : -1, quick: true, x: x + STEP / 2 });
  }
  flight.events.sort((a, b) => a.x - b.x);

  // Корабли. Цепочка авианосцев идёт без разрывов до горизонта и дальше точки финала,
  // чтобы по кораблям нельзя было заранее понять исход: самолёт всегда «тянет» к следующему.
  // Расстановка делается после розыгрыша исхода и на него не влияет.
  const ships = [];
  const SHIP_STERN = 24, SHIP_BOW = 29;  // протяжённость корабля от его центра
  const gap = () => 110 + r() * 45;       // расстояние между соседними кораблями
  const finalX = win
    ? flight.landX + 14                    // касание в зоне аэрофинишёров
    : flight.landX + 30 + r() * 40;        // самолёт не дотянул до ближайшего корабля
  ships.push({ x: finalX, landing: win });
  // впереди — ещё корабли, чтобы горизонт не «заканчивался»
  for (let x = finalX + gap(); x < finalX + 480; x += gap()) ships.push({ x, landing: false });
  // позади — корабли, над которыми самолёт пролетает высоко
  const y = pathSampler({ events: flight.events, win, landX: flight.landX });
  const clear = (x) => {
    for (let t = x - SHIP_STERN - 4; t <= x + SHIP_BOW + 4; t += 3) {
      // над надстройкой с мачтой (сбоку от оси, а самолёт смещается вбок) нужен больший запас
      const need = t > x - 5 && t < x + 9 ? 13 : 6.5;
      if (y(t) - DECK_Y < need) return false;
    }
    return true;
  };
  const FIRST_SHIP = 12 + 125;             // не слишком близко к стартовому кораблю
  for (let x = finalX - gap(); x > FIRST_SHIP; ) {
    if (clear(x)) { ships.push({ x, landing: false }); x -= gap(); }
    else x -= 6;                           // самолёт здесь слишком низко — сдвигаем корабль назад
  }
  ships.sort((a, b) => a.x - b.x);

  // Боковое смещение маршрута: кольца не на одной линии, самолёт плавно перекладывается
  // от кольца к кольцу. К финалу возвращается на ось кораблей (и при выигрыше, и при проигрыше).
  const lane = [[FIRST_EVENT_X - 18, 0]];
  let lz = 0;
  for (let x = FIRST_EVENT_X; x < flight.landX - 45; x += STEP) {
    lz = Math.max(-6.5, Math.min(6.5, lz + (r() - 0.5) * 9));
    lane.push([x, Math.round(lz * 100) / 100]);
  }
  lane.push([Math.max(lane[lane.length - 1][0] + 12, flight.landX - 30), 0]);
  const z = laneSampler(lane);
  for (const e of flight.events) if (e.type === 'bonus') e.z = z(e.x);
  const decoyZ = (x) => Math.max(-10, Math.min(10, z(x) + (r() < 0.5 ? -1 : 1) * (3 + r() * 5)));

  // Кольца-обманки: рядом с частью колец висит второе — выше или ниже траектории (50/50),
  // так что по кольцам заранее не понять, куда полетит самолёт. Самолёт их не задевает.
  const decoys = [];
  const overShip = (x) => ships.some((s) => x > s.x - SHIP_STERN - 4 && x < s.x + SHIP_BOW + 4) || x < 12 + SHIP_BOW + 4;
  const minY = (x) => (overShip(x) ? DECK_Y + 4.5 : 3.6);  // над водой кольцо может висеть низко
  const MAX_Y = DECK_Y + 28;
  const bonusAt = new Set(flight.events.filter((e) => e.type === 'bonus').map((e) => e.x));
  const endX = flight.landX - 20;                          // дальше траектория уходит вниз на посадку
  let fakeY = y(endX);                                     // «продолжение» маршрута за точкой финала
  for (let x = FIRST_EVENT_X; x < flight.landX + 130; x += STEP) {
    const isBonus = bonusAt.has(x);
    const chance = isBonus ? 0.65 : 0.35;
    if (x >= endX) {
      // за финалом кольца продолжают «маршрут», как будто полёт идёт дальше
      fakeY = Math.min(MAX_Y - 4, Math.max(minY(x) + 2, fakeY + (r() - 0.6) * 7));
      if (r() < 0.75) decoys.push({ x, y: fakeY, z: (r() - 0.5) * 14, ...pickBonus(r, cfg), decoy: true });
      continue;
    }
    if (r() >= chance) continue;
    const ys = [x - 3, x, x + 3].map(y);
    const lo = Math.min(...ys), hi = Math.max(...ys);
    const below = lo - 5.5 - r() * 3.5, above = hi + 6.5 + r() * 3.5; // ниже/выше траектории с запасом
    const canBelow = below >= minY(x), canAbove = above <= MAX_Y;
    // сторона 50/50; когда самолёт низко и снизу места нет, обманку сверху ставим реже,
    // иначе «самолёт всегда в нижнем кольце» снова стало бы правилом
    const up = canBelow ? r() < 0.5 : r() < 0.12;
    if (up ? canAbove : canBelow) decoys.push({ x, y: up ? above : below, z: decoyZ(x), ...pickBonus(r, cfg), decoy: true });
  }

  return {
    seed,
    speed: speedKey,
    worldSpeed: cfg.worldSpeed,
    events: flight.events,
    finalMult: flight.finalMult,
    landX: flight.landX,
    win,
    payoutMult: win ? flight.finalMult : 0,
    ships,
    decoys,
    lane,
  };
}

// Боковое смещение маршрута в точке x (плавная интерполяция между точками).
export function laneSampler(lane) {
  return (x) => {
    if (!lane || !lane.length || x <= lane[0][0]) return 0;
    for (let i = 1; i < lane.length; i++) {
      const [x1, z1] = lane[i];
      if (x <= x1) {
        const [x0, z0] = lane[i - 1];
        const s = (1 - Math.cos(Math.PI * (x - x0) / (x1 - x0))) / 2;
        return z0 + (z1 - z0) * s;
      }
    }
    return lane[lane.length - 1][1];
  };
}

// Высота траектории в точке x (та же интерполяция, что и в рендере).
export function pathSampler(round) {
  const pts = buildPath(round);
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    for (let i = 1; i < pts.length; i++) {
      const [x1, y1] = pts[i];
      if (x <= x1) {
        const [x0, y0] = pts[i - 1];
        const s = (1 - Math.cos(Math.PI * (x - x0) / (x1 - x0))) / 2;
        return y0 + (y1 - y0) * s;
      }
    }
    return pts[pts.length - 1][1];
  };
}

// Ключевые точки траектории самолёта: [x, y]
export function buildPath(round) {
  const pts = [[0, DECK_Y + 1.2], [28, DECK_Y + 1.6], [FIRST_EVENT_X - 18, START_ALT + DECK_Y]];
  let cur = START_ALT + DECK_Y;
  let lastX = FIRST_EVENT_X - 18;
  for (const e of round.events) {
    if (e.type === 'miss') continue; // уклонение рисуется отдельно, высоту не меняет
    pts.push([e.x, e.y]);
    const bump = e.type === 'rocket' ? 5 : 6;
    pts.push([e.x + bump, e.altAfter + DECK_Y]);
    cur = e.altAfter + DECK_Y;
    lastX = e.x + bump;
  }
  const touchY = round.win ? DECK_Y + 1.2 : 0.6;
  pts.push([Math.max(lastX + 4, round.landX), touchY]);
  if (round.win) pts.push([round.landX + 26, DECK_Y + 1.2]);
  else pts.push([round.landX + 10, -3]);
  return pts;
}
