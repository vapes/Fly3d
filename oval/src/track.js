// Геометрия овала: по пройденному пути s и смещению lat (＋ наружу, к стене) — точка на полотне.
export const HALF = 120;      // половина прямой
export const R = 70;          // радиус виража по осевой
export const TURN = Math.PI * R;
export const LAP = 4 * HALF + 2 * TURN;
export const LINE_X = -80;    // линия старта-финиша на главной прямой
export const IN = -8, OUT = 9, APRON = -12;   // внутренняя бровка, стена, край обочины

const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const mod = (a, n) => ((a % n) + n) % n;
const B0 = (7 * Math.PI) / 180, B1 = (22 * Math.PI) / 180;

function bankAt(u) {
  // расстояние вглубь виража от его ближайшего края (вне виража — отрицательное)
  const half = 2 * HALF + TURN;
  const v = mod(u, half) - 2 * HALF;
  const inside = v >= 0 ? Math.min(v, TURN - v) : Math.max(v, -(v + 2 * HALF));
  return B0 + (B1 - B0) * smooth((inside + 30) / 60);
}

// out: x, y, z; fx, fz — направление движения; nx, nz — наружу; bank — уклон
export function trackAt(s, lat = 0, out = {}) {
  const u = mod(s + LINE_X + HALF, LAP);
  let cx, cz, a;
  if (u < 2 * HALF) { cx = -HALF + u; cz = 0; a = 0; }
  else if (u < 2 * HALF + TURN) { cx = HALF; cz = 0; a = (u - 2 * HALF) / R; }
  else if (u < 4 * HALF + TURN) { cx = HALF - (u - 2 * HALF - TURN); cz = 0; a = Math.PI; }
  else { cx = -HALF; cz = 0; a = Math.PI + (u - 4 * HALF - TURN) / R; }
  out.nx = Math.sin(a); out.nz = Math.cos(a);
  out.fx = Math.cos(a); out.fz = -Math.sin(a);
  out.bank = lat < IN ? 0 : bankAt(u);
  out.x = cx + out.nx * (R + lat);
  out.z = cz + out.nz * (R + lat);
  out.y = lat < IN ? 0 : (lat - IN) * Math.tan(out.bank);
  return out;
}
