// Размеры колёс — общие для моделей (models.js) и траектории шарика (spin.js).
// ---- Размеры (общие для моделей и анимации) ----
export const DIM = {
  y0: 3.3,            // высота верхнего колеса над столом
  ball: 0.15,         // радиус шарика
  trackR: 4.63,       // по этому радиусу шарик бежит вдоль борта
  trackY: 0.5,        // высота центра шарика на дорожке (от y0)
  pocketR: 3.2,       // центр лунки
  pocketY: 0.1,       // центр шарика в лунке (от y0)
  fretTop: 0.17,
  ringIn: 2.85, ringMid: 3.55, ringOut: 4.0,
  lowerY: 0.3,        // пол нижнего колеса
  lowerIn: 2.4, lowerOut: 4.25,
};
// высота поверхности чаши/ротора на радиусе r (от y0) — по ней катится шарик
export function surfaceY(r) {
  if (r > 4.55) return 0.35;
  if (r > DIM.ringOut) return 0.12 + ((r - DIM.ringOut) / (4.55 - DIM.ringOut)) * 0.21;
  if (r > DIM.ringMid) return 0.11;
  return -0.05;
}

