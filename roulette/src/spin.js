// Траектория шарика на один запуск. Число уже выбрано в game.js — здесь подбирается
// правдоподобный путь, который приводит шарик точно в нужную лунку. Без Three.js: проверяется в Node.
//
// Фаза A — шарик бежит по борту чаши против вращения колеса и, теряя скорость, через отбойник
// скатывается к ротору; фаза B — прыгает по перегородкам лунок и замирает в целевой.
import { WHEEL } from './game.js';

const TAU = Math.PI * 2;
export const PW = TAU / 37;
export const SPIN = {
  wW: 0.55,       // скорость ротора, рад/с (против часовой сверху)
  TA: 5.0,        // фаза A
  w0: 9.5, we: 1.5, // скорость шарика: в начале w0+we, к концу фазы A — we (по часовой)
};
const mod = (x, m) => ((x % m) + m) % m;
const ease3 = (u) => 1 - (1 - u) ** 3;
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// D, surfaceY — размеры из dims.js
export function planSpin(number, { W0, D, surfaceY, rand = Math.random }) {
  const { wW, TA, w0, we } = SPIN;
  const W = (t) => W0 + wW * t;
  const phiT = WHEEL.indexOf(number) * PW;
  const k = 4.5 + rand() * 5;                 // сколько лунок шарик проскачет относительно ротора
  const phiLand = phiT + k * PW;
  const TB = (3 * k * PW) / (we + wW);        // скорость на входе в лунки совпадает с концом фазы A
  const TBend = TA + TB;
  const uh = 0.7 + rand() * 0.1, kick = (rand() < 0.5 ? -1 : 1) * (0.05 + rand() * 0.06);
  const Bint = (t) => { const u = Math.min(1, t / TA); return -(w0 * TA * (1 - (1 - u) ** 3) / 3 + we * t) + kick * smooth(uh, uh + 0.05, u); };
  const B0 = W(TA) + phiLand - Bint(TA);
  const ball = D.ball;
  const fretBump = (rel, amp) => { const f = mod(rel / PW, 1); return amp * Math.max(0, 1 - Math.abs(f - 0.5) / 0.22); };

  const plan = { number, phiT, TA, TBend, end: TBend + 0.5, W };
  plan.restA = W(TBend) + phiT;   // где шарик замрёт (угол в мире в момент остановки)
  plan.events = [{ t: uh * TA, e: 'deflect' }, { t: TA, e: 'land' }, { t: TBend, e: 'settle' }];

  // Положение шарика: угол (против часовой сверху), радиус, высота; rel — угол относительно ротора
  plan.at = (t) => {
    if (t < TA) {
      const u = t / TA;
      const r = u < 0.6 ? D.trackR : u < 0.84 ? D.trackR + (4.1 - D.trackR) * smooth(0.6, 0.84, u) : 4.1 + (3.85 - 4.1) * smooth(0.84, 1, u);
      let y = D.trackY + (surfaceY(r) + ball - D.trackY) * smooth(0.6, 0.7, u);
      if (u > uh && u < uh + 0.07) y += 0.28 * Math.sin((Math.PI * (u - uh)) / 0.07);
      return { a: B0 + Bint(t), r, y: D.y0 + y, where: 'track' };
    }
    const u = Math.min(1, (t - TA) / TB);
    const rel = phiLand - k * PW * ease3(u);
    const spd = (1 - u) ** 2;
    const r = 3.85 + (D.pocketR - 3.85) * smooth(0, 0.3, u);
    const inPockets = smooth(D.ringMid + 0.1, D.ringMid - 0.15, r);
    let y = (r > D.ringMid ? surfaceY(r) + ball : D.pocketY) + inPockets * fretBump(rel, (D.fretTop + 0.08) * Math.min(1, spd * 2.2));
    y += 0.18 * spd * inPockets * Math.abs(Math.sin(u * 14));
    if (r > D.ringMid) y = Math.max(y, surfaceY(r) + ball);
    return { a: W(t) + rel, r, y: D.y0 + y, where: 'pockets', rel };
  };
  return plan;
}
