// Траектория шарика на один запуск. Исход (число, люки, сектор) уже выбран в game.js —
// здесь подбирается правдоподобный путь, который приводит шарик точно в нужную лунку.
// Без Three.js: проверяется в Node (tools/check.mjs).
//
// Фазы: A — шарик бежит по борту чаши и, теряя скорость, скатывается к ротору;
// B — прыгает по перегородкам лунок и замирает в целевой; затем, если лунка с двойным дном,
// D — люк открывается, шарик падает на нижнее колесо и катится по нему до сектора-множителя.
import { WHEEL, LOWER } from './game.js';

const TAU = Math.PI * 2;
export const PW = TAU / 37, SW = TAU / LOWER.length;
export const SPIN = {
  wW: 0.8,        // скорость ротора, рад/с (против часовой)
  wL: -0.65,      // нижнее колесо крутится в другую сторону
  TA: 4.6,        // фаза A
  w0: 9.0, we: 1.4, // скорость шарика: в начале w0+we, к концу фазы A — we (по часовой)
};
const mod = (x, m) => ((x % m) + m) % m;
const ease3 = (u) => 1 - (1 - u) ** 3;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// D — размеры колеса из models.js (передаются, чтобы не тянуть Three.js)
export function planSpin({ number, dropped, sector }, { W0, L0, D, surfaceY, rand = Math.random }) {
  const { wW, wL, TA, w0, we } = SPIN;
  const W = (t) => W0 + wW * t;
  const L = (t) => L0 + wL * t;
  const idx = WHEEL.indexOf(number);
  const phiT = idx * PW;
  // фаза B: сколько лунок шарик проскачет относительно ротора
  const k = 4.5 + rand() * 4.5;
  const phiLand = phiT + k * PW;
  const vRel = we + wW;                      // относительная скорость на входе в лунки
  const TB = (3 * k * PW) / vRel;
  const TBend = TA + TB;
  // отбойник на скате
  const uh = 0.7 + rand() * 0.1, kick = (rand() < 0.5 ? -1 : 1) * (0.05 + rand() * 0.06);
  const Bint = (t) => { const u = Math.min(1, t / TA); return -(w0 * TA * (1 - (1 - u) ** 3) / 3 + we * t) + kick * smooth(uh, uh + 0.05, u); };
  const B0 = W(TA) + phiLand - Bint(TA);

  const yb = D.y0, ball = D.ball;
  const fretBump = (rel, amp) => { const f = mod(rel / PW, 1); return amp * Math.max(0, 1 - Math.abs(f - 0.5) / 0.22); };

  const plan = { number, dropped, sector, phiT, TA, TBend, events: [] };
  plan.events.push({ t: 0, e: 'launch' }, { t: uh * TA, e: 'deflect' }, { t: TA, e: 'land' }, { t: TBend, e: 'settle' });
  let end = TBend + 0.4;
  let Td = 0, Tf0 = 0, Tf1 = 0, psiLand = 0, D2 = 0, TD = 0, fallA0 = 0;
  const g = 22;
  if (dropped) {
    Td = TBend + 0.9;            // люк начинает открываться
    Tf0 = Td + 0.12;             // шарик отрывается
    const H = yb + D.pocketY - (D.lowerY + ball);
    Tf1 = Tf0 + Math.sqrt((2 * H) / g);
    fallA0 = W(Tf0) + phiT;
    const aLand = fallA0 + wW * (Tf1 - Tf0);
    psiLand = aLand - L(Tf1);
    const psiT = sector * SW;
    D2 = mod(psiT - psiLand, TAU);
    if (D2 < 1.5 * SW) D2 += TAU;
    TD = 1.6 + D2 * 0.32;
    end = Tf1 + TD + 0.3;
    plan.lowerEndA = L(Tf1 + TD) + psiT;   // где шарик замрёт на нижнем колесе (угол в мире)
    plan.events.push({ t: Td, e: 'door' }, { t: Tf0, e: 'drop' }, { t: Tf1, e: 'lowerLand' }, { t: Tf1 + TD, e: 'lowerSettle' });
  }
  Object.assign(plan, { Td, Tf0, Tf1, end, W, L });
  plan.events.sort((a, b) => a.t - b.t);

  // Положение шарика в мире: угол (против часовой сверху), радиус, высота.
  // where: 'track' | 'pockets' | 'fall' | 'lower'; rel — угол относительно колеса, на котором шарик (для звука перегородок)
  plan.at = (t) => {
    if (t < TA) {
      const u = t / TA;
      const r = u < 0.6 ? D.trackR : u < 0.84 ? D.trackR + (4.1 - D.trackR) * smooth(0.6, 0.84, u) : 4.1 + (3.85 - 4.1) * smooth(0.84, 1, u);
      let y = surfaceY(r) + ball;
      if (u < 0.6) y = D.trackY;
      else y = D.trackY + (y - D.trackY) * smooth(0.6, 0.7, u);
      if (u > uh && u < uh + 0.07) y += 0.28 * Math.sin((Math.PI * (u - uh)) / 0.07);
      return { a: B0 + Bint(t), r, y: yb + y, where: 'track' };
    }
    if (t < TBend || !dropped || t < Tf0) {
      const u = Math.min(1, (t - TA) / TB);
      const rel = phiLand - k * PW * ease3(u);
      const spd = (1 - u) ** 2;               // относительная скорость, 1 → 0
      const r = 3.85 + (D.pocketR - 3.85) * smooth(0, 0.3, u);
      const inPockets = smooth(D.ringMid + 0.1, D.ringMid - 0.15, r);   // 0 на номерном кольце, 1 в лунках
      let y = (r > D.ringMid ? surfaceY(r) + ball : D.pocketY) + inPockets * fretBump(rel, (D.fretTop + 0.08) * Math.min(1, spd * 2.2));
      y += 0.18 * spd * inPockets * Math.abs(Math.sin(u * 14));     // подскоки
      if (r > D.ringMid) y = Math.max(y, surfaceY(r) + ball);
      return { a: W(t) + rel, r, y: yb + y, where: 'pockets', rel };
    }
    if (t < Tf1) {
      const tau = t - Tf0;
      return { a: fallA0 + wW * tau, r: D.pocketR + tau * 0.15, y: yb + D.pocketY - 0.5 * g * tau * tau, where: 'fall' };
    }
    const u = Math.min(1, (t - Tf1) / TD);
    const psi = psiLand + D2 * ease3(u);
    const spd = (1 - u) ** 2;
    const r = D.pocketR + 0.15 * (Tf1 - Tf0) + (((D.lowerIn + D.lowerOut) / 2) - D.pocketR) * smooth(0, 0.4, u);
    const tl = t - Tf1;
    let y = D.lowerY + ball + 0.55 * Math.exp(-tl * 5) * Math.abs(Math.sin(tl * 9));
    const f = mod(psi / SW, 1);
    y += 0.22 * Math.min(1, spd * 3) * smooth(0, 0.2, tl) * Math.max(0, 1 - Math.abs(f - 0.5) / 0.12);
    return { a: L(t) + psi, r, y, where: 'lower', rel: psi };
  };
  return plan;
}
