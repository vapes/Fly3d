// Размеры колеса и стола — общие для моделей (models.js), траектории шарика (spin.js) и раскладки ставок.
export const DIM = {
  y0: 0,              // колесо стоит в центре координат, стол вокруг
  ball: 0.15,         // радиус шарика
  trackR: 4.63,       // по этому радиусу шарик бежит вдоль борта
  trackY: 0.5,        // высота центра шарика на дорожке
  pocketR: 3.2,       // центр лунки
  pocketY: 0.1,       // центр шарика в лунке
  fretTop: 0.17,
  ringIn: 2.85, ringMid: 3.55, ringOut: 4.0,
  tableY: 0.62,       // сукно стола
};
// высота поверхности чаши/ротора на радиусе r — по ней катится шарик
export function surfaceY(r) {
  if (r > 4.55) return 0.35;
  if (r > DIM.ringOut) return 0.12 + ((r - DIM.ringOut) / (4.55 - DIM.ringOut)) * 0.21;
  if (r > DIM.ringMid) return 0.11;
  return -0.05;
}

// Раскладка ставок на сукне справа от колеса (в мировых координатах, вид со стороны +Z).
// Ряды: верхний (дальний) — 3, 6, 9…; нижний (ближний) — 1, 4, 7…
export const LAYOUT = { x0: 7.2, zw: 1.2, cw: 1.0, ch: 1.25, z0: -3.3, colW: 1.2, rowH: 0.95 };
const L = LAYOUT;
export const numXZ = (n) => {
  if (n === 0) return [L.x0 + L.zw / 2, L.z0 + 1.5 * L.ch];
  const c = Math.ceil(n / 3), r = 3 - ((n - 1) % 3);
  return [L.x0 + L.zw + (c - 0.5) * L.cw, L.z0 + (r - 0.5) * L.ch];
};
// прямоугольники полей (x, z, ширина, глубина)
export function cellRect(key) {
  const gx = L.x0 + L.zw, gz = L.z0 + 3 * L.ch;
  if (key === 'n0') return [L.x0, L.z0, L.zw, 3 * L.ch];
  if (key[0] === 'n') { const [x, z] = numXZ(Number(key.slice(1))); return [x - L.cw / 2, z - L.ch / 2, L.cw, L.ch]; }
  if (key[0] === 'c') { const r = 4 - Number(key[1]); return [gx + 12 * L.cw, L.z0 + (r - 1) * L.ch, L.colW, L.ch]; }
  if (key[0] === 'd') return [gx + (Number(key[1]) - 1) * 4 * L.cw, gz, 4 * L.cw, L.rowH];
  const i = ['low', 'even', 'red', 'black', 'odd', 'high'].indexOf(key);
  return [gx + i * 2 * L.cw, gz + L.rowH, 2 * L.cw, L.rowH];
}
// где лежат фишки ставки: центр поля, а у внутренних ставок — граница или угол между числами
export function betXZ(key, nums) {
  if (key[0] !== 'i') { const [x, z, w, d] = cellRect(key); return [x + w / 2, z + d / 2]; }
  const nz = nums.filter((n) => n > 0);
  const mx = nz.reduce((s, n) => s + numXZ(n)[0], 0) / nz.length;
  const mz = nz.reduce((s, n) => s + numXZ(n)[1], 0) / nz.length;
  const bottom = L.z0 + 3 * L.ch;
  if (nums[0] === 0) return [L.x0 + L.zw, nums.length === 4 ? bottom : mz];
  if (nums.length === 3 || nums.length === 6) return [mx, bottom];
  return [mx, mz];
}
