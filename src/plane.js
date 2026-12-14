import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Детализированный красный биплан.
// Оси: +X — нос, +Y — верх, +Z — правое крыло (левое — -Z).
// Низ колёс на y = -1.3 (на это рассчитана посадка на палубу).

const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1, ...o });

const M = {
  red: mat(0xc81e24, { roughness: 0.42 }),
  redDark: mat(0x9c161b, { roughness: 0.5 }),
  rib: mat(0xa8191e, { roughness: 0.55 }),
  cream: mat(0xf3e9d2, { roughness: 0.55 }),
  navy: mat(0x1b2a4a, { roughness: 0.5 }),
  dark: mat(0x1d2026, { roughness: 0.6 }),
  steel: mat(0x9aa1ab, { metalness: 0.75, roughness: 0.3 }),
  brass: mat(0xc9a14a, { metalness: 0.8, roughness: 0.3 }),
  exhaust: mat(0x5b4a3e, { metalness: 0.6, roughness: 0.55 }),
  wood: mat(0x8a5428, { roughness: 0.45 }),
  rubber: mat(0x16171a, { roughness: 0.9 }),
  leather: mat(0x5a3418, { roughness: 0.8 }),
  skin: mat(0xe0b08c, { roughness: 0.8 }),
  wire: mat(0x2a2d33, { metalness: 0.6, roughness: 0.4 }),
  scarf: mat(0xf7f2e8, { roughness: 0.9, side: THREE.DoubleSide }),
  glass: new THREE.MeshStandardMaterial({ color: 0xa8defa, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.45 }),
  black: mat(0x0b0b0d, { roughness: 1 }),
};

const Y = new THREE.Vector3(0, 1, 0);

// Цилиндр между двумя точками (стойки, тросы, трубы). sx — «сплющивание» для профилированных стоек.
function rod(a, b, r, material, sx = 1) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(r, r, len, 8);
  if (sx !== 1) geo.scale(sx, 1, 1);
  const m = new THREE.Mesh(geo, material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(Y, dir.normalize());
  return m;
}
const v = (x, y, z) => new THREE.Vector3(x, y, z);

// Плоская форма в плоскости (хорда X, размах Y) → объёмная деталь с закруглёнными кромками,
// лежащая в плоскости XZ (размах вдоль Z).
let HI = true; // уровень детализации текущей сборки (см. createPlane)
const ext = (bevel) => ({ bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: HI ? 3 : 1, curveSegments: HI ? 10 : 4 });

function planform(shape, thick = 0.06, bevel = 0.05) {
  const geo = new THREE.ExtrudeGeometry(shape, { depth: thick, ...ext(bevel) });
  geo.translate(0, 0, -thick / 2);
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function wingShape(half, { notch = null, cutout = false } = {}) {
  const LE = 0.85, TE = -0.85;
  const s = new THREE.Shape();
  s.moveTo(LE, -half + 0.55);
  s.lineTo(LE, half - 0.55);
  s.quadraticCurveTo(LE - 0.02, half, 0.15, half);
  s.lineTo(-0.45, half);
  s.quadraticCurveTo(TE, half, TE, half - 0.42);
  const edge = (y, x) => s.lineTo(x, y);
  if (notch) {
    edge(notch[1], TE); edge(notch[1], notch[2]); edge(notch[0], notch[2]); edge(notch[0], TE);
  }
  if (cutout) {
    edge(0.75, TE);
    s.quadraticCurveTo(-0.05, 0, TE, -0.75);
  }
  if (notch) {
    edge(-notch[0], TE); edge(-notch[0], notch[2]); edge(-notch[1], notch[2]); edge(-notch[1], TE);
  }
  s.lineTo(TE, -half + 0.42);
  s.quadraticCurveTo(TE, -half, -0.45, -half);
  s.lineTo(0.15, -half);
  s.quadraticCurveTo(LE - 0.02, -half, LE, -half + 0.55);
  return s;
}

function roundel(radius) {
  const g = new THREE.Group();
  const rings = HI ? [[1, M.cream], [0.72, M.navy], [0.38, M.cream]] : [[1, M.cream], [0.6, M.navy]];
  rings.forEach(([k, m], i) => {
    const c = new THREE.Mesh(new THREE.CircleGeometry(radius * k, HI ? 28 : 14), m);
    c.position.z = i * 0.004;
    g.add(c);
  });
  return g;
}

function numberTexture(text) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.font = '900 86px "Segoe UI", Arial, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.lineWidth = 10; x.strokeStyle = '#1b2a4a';
  x.strokeText(text, 64, 68);
  x.fillStyle = '#f3e9d2';
  x.fillText(text, 64, 68);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// lod: 'high' — полная модель, 'low' — облегчённая для телефонов
export function createPlane({ lod = 'high' } = {}) {
  HI = lod !== 'low';
  const SEG = HI ? 28 : 14;
  const plane = new THREE.Group();
  const ud = plane.userData;

  // ---------- Фюзеляж (тело вращения) ----------
  const prof = [
    [0.0, -3.75], [0.1, -3.7], [0.2, -3.4], [0.34, -2.8], [0.5, -2.0], [0.63, -1.1],
    [0.72, -0.2], [0.77, 0.8], [0.79, 1.9], [0.8, 2.75], [0.72, 2.95], [0.0, 2.96],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const fusGeo = new THREE.LatheGeometry(prof, SEG);
  fusGeo.rotateZ(-Math.PI / 2);
  const fus = new THREE.Mesh(fusGeo, M.red);
  fus.scale.set(1, 1, 0.92);
  plane.add(fus);

  // кремовая продольная полоса вдоль борта
  for (const s of [-1, 1]) {
    const stripeGeo = new THREE.LatheGeometry(
      [[0.0, -3.0], [0.37, -2.7], [0.55, -1.9], [0.68, -1.0], [0.76, 0], [0.8, 1.2], [0.81, 2.7]].map(([r, y]) => new THREE.Vector2(r + 0.006, y)),
      HI ? 10 : 4, s > 0 ? -0.75 : Math.PI + 0.45, 0.3
    );
    stripeGeo.rotateZ(-Math.PI / 2);
    const stripe = new THREE.Mesh(stripeGeo, M.cream);
    stripe.scale.set(1, 1, 0.92);
    plane.add(stripe);
  }

  // гаргрот за кабиной
  const fairing = new THREE.Mesh(new THREE.SphereGeometry(0.32, HI ? 16 : 10, HI ? 10 : 5, 0, Math.PI * 2, 0, Math.PI / 2), M.red);
  fairing.scale.set(4.2, 0.9, 0.85);
  fairing.position.set(-2.0, 0.5, 0);
  plane.add(fairing);

  // ---------- Двигатель: капот, звездообразный мотор, выхлоп ----------
  const cowlGeo = new THREE.LatheGeometry(
    [[0.62, 0], [0.84, 0.04], [0.9, 0.25], [0.88, 0.52], [0.82, 0.62], [0.78, 0.6], [0.8, 0.3], [0.74, 0.05]].map(([r, y]) => new THREE.Vector2(r, y)),
    HI ? 32 : 16
  );
  cowlGeo.rotateZ(-Math.PI / 2);
  const cowl = new THREE.Mesh(cowlGeo, M.steel);
  cowl.position.x = 2.9;
  plane.add(cowl);

  const crank = new THREE.Mesh(new THREE.SphereGeometry(0.34, HI ? 18 : 10, HI ? 12 : 6), M.dark);
  crank.scale.set(0.7, 1, 1);
  crank.position.x = 3.3;
  plane.add(crank);
  for (let i = 0; i < 7; i++) {
    const h = new THREE.Group();
    h.position.x = 3.28;
    h.rotation.x = (i / 7) * Math.PI * 2;
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(HI ? 0.12 : 0.15, HI ? 0.12 : 0.15, 0.42, HI ? 10 : 6), M.dark);
    cyl.position.y = 0.48;
    h.add(cyl);
    for (let f = 0; f < (HI ? 4 : 0); f++) {
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.025, 12), M.steel);
      fin.position.y = 0.33 + f * 0.09;
      h.add(fin);
    }
    if (HI) {
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.1, 0.18), M.steel);
      head.position.y = 0.72;
      h.add(head);
    }
    plane.add(h);
  }

  ud.exhaust = [];
  for (const s of [-1, 1]) {
    const a = v(3.05, -0.45, s * 0.55), b = v(2.3, -0.72, s * 0.62), c = v(0.9, -0.78, s * 0.6);
    plane.add(rod(a, b, 0.07, M.exhaust), rod(b, c, 0.07, M.exhaust));
    const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.07, 0.12, 10), M.dark);
    tip.position.copy(c);
    tip.rotation.z = Math.PI / 2;
    plane.add(tip);
    ud.exhaust.push(c.clone().add(v(-0.1, 0, 0)));
  }

  // крышка бензобака
  if (HI) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.05, 12), M.brass);
    cap.position.set(1.9, 0.74, 0);
    plane.add(cap);
  }

  // ---------- Винт ----------
  const prop = new THREE.Group();
  prop.position.x = 3.62;
  const spinnerGeo = new THREE.LatheGeometry(
    [[0, 0.42], [0.1, 0.38], [0.2, 0.28], [0.26, 0.12], [0.28, 0]].map(([r, y]) => new THREE.Vector2(r, y)), HI ? 20 : 10
  );
  spinnerGeo.rotateZ(-Math.PI / 2);
  prop.add(new THREE.Mesh(spinnerGeo, M.cream));

  const blade = new THREE.Shape();
  blade.moveTo(-0.07, 0.12);
  blade.quadraticCurveTo(-0.17, 0.7, -0.12, 1.3);
  blade.quadraticCurveTo(-0.07, 1.58, 0.03, 1.56);
  blade.quadraticCurveTo(0.15, 1.45, 0.14, 0.95);
  blade.quadraticCurveTo(0.12, 0.4, 0.07, 0.12);
  const bladeGeo = new THREE.ExtrudeGeometry(blade, { depth: 0.04, ...ext(0.02) });
  bladeGeo.translate(0, 0, -0.02);
  bladeGeo.rotateY(Math.PI / 2);
  for (let i = 0; i < 2; i++) {
    const holder = new THREE.Group();
    holder.rotation.x = i * Math.PI;
    const b = new THREE.Mesh(bladeGeo, M.wood);
    b.rotation.y = 0.35; // шаг винта
    holder.add(b);
    const tipPaint = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.26), M.cream);
    tipPaint.position.set(0, 1.45, 0);
    tipPaint.rotation.y = 0.35;
    holder.add(tipPaint);
    prop.add(holder);
  }
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(1.58, 40),
    new THREE.MeshBasicMaterial({ color: 0x3b2614, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
  );
  disc.rotation.y = Math.PI / 2;
  disc.position.x = 3.6;
  plane.add(disc);
  plane.add(prop);
  ud.prop = prop;
  ud.propDisc = disc;
  ud.propBlades = prop.children.slice(1);

  // ---------- Крылья ----------
  const UPPER_Y = 1.6, LOWER_Y = -0.45, UPPER_X = 0.95, LOWER_X = 0.6;
  const upperHalf = 5.1, lowerHalf = 4.6;
  const upper = new THREE.Mesh(planform(wingShape(upperHalf, { notch: [2.2, 4.45, -0.42], cutout: true })), M.red);
  upper.position.set(UPPER_X, UPPER_Y, 0);
  plane.add(upper);
  const lower = new THREE.Mesh(planform(wingShape(lowerHalf)), M.red);
  lower.position.set(LOWER_X, LOWER_Y, 0);
  plane.add(lower);

  // нервюры (обтянутое полотно)
  const ribGeo = new THREE.BoxGeometry(1.2, 0.012, 0.035);
  const addRibs = (x, y, half, skip) => {
    for (let z = -half + 0.4; z <= half - 0.35; z += 0.5) {
      if (Math.abs(z) < skip) continue;
      for (const side of [1, -1]) {
        const r = new THREE.Mesh(ribGeo, M.rib);
        r.position.set(x + 0.18, y + side * 0.108, z);
        plane.add(r);
      }
    }
  };
  if (HI) {
    addRibs(UPPER_X, UPPER_Y, upperHalf, 0.8);
    addRibs(LOWER_X, LOWER_Y, lowerHalf, 0.85);
  }

  // элероны на верхнем крыле
  ud.ailerons = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(UPPER_X - 0.42, UPPER_Y, s * 3.33);
    const geo = new THREE.BoxGeometry(0.42, 0.07, 2.2);
    geo.translate(-0.23, 0, 0);
    const ail = new THREE.Mesh(geo, M.redDark);
    pivot.add(ail);
    if (HI) {
      const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 2.2, 8), M.redDark);
      hinge.rotation.x = Math.PI / 2;
      pivot.add(hinge);
    }
    plane.add(pivot);
    ud.ailerons.push({ pivot, side: s });
  }

  // опознавательные знаки
  for (const s of [-1, 1]) {
    const top = roundel(0.6);
    top.rotation.x = -Math.PI / 2;
    top.position.set(UPPER_X + 0.05, UPPER_Y + 0.115, s * 3.55);
    plane.add(top);
    if (HI) {
      const bottom = roundel(0.55);
      bottom.rotation.x = Math.PI / 2;
      bottom.position.set(LOWER_X + 0.05, LOWER_Y - 0.115, s * 3.2);
      plane.add(bottom);
    }
    const side = roundel(0.3);
    side.position.set(-1.45, -0.08, s * 0.57);
    if (s < 0) side.rotation.y = Math.PI;
    plane.add(side);
  }

  // навигационные огни (левое — красный, правое — зелёный)
  for (const [s, color] of [[-1, 0xff3030], [1, 0x30ff70]]) {
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color }));
    l.position.set(UPPER_X + 0.1, UPPER_Y, s * (upperHalf + 0.03));
    plane.add(l);
  }

  // ---------- Стойки и расчалки ----------
  const UB = UPPER_Y - 0.1, LT = LOWER_Y + 0.1;
  for (const s of [-1, 1]) {
    // межкрыльевые N-стойки
    const zf = s * 3.4;
    const f1 = v(1.35, LT, zf), r1 = v(0.4, LT, zf);
    const f2 = v(1.6, UB, zf), r2 = v(0.7, UB, zf);
    plane.add(rod(f1, f2, 0.045, M.dark, 2.2), rod(r1, r2, 0.045, M.dark, 2.2));
    if (HI) plane.add(rod(r1, f2, 0.03, M.dark, 1.6));
    // кабановые стойки
    plane.add(
      rod(v(1.5, 0.62, s * 0.32), v(1.6, UB, s * 0.62), 0.04, M.dark, 2),
      rod(v(0.55, 0.66, s * 0.3), v(0.75, UB, s * 0.62), 0.04, M.dark, 2)
    );
    // расчалки (на телефонах — только по одной диагонали)
    if (HI) plane.add(rod(v(0.55, 0.66, s * 0.3), v(1.6, UB, s * 0.62), 0.025, M.dark));
    if (!HI) {
      plane.add(rod(v(1.45, UB, zf), v(1.2, LT + 0.02, s * 0.75), 0.016, M.wire));
      continue;
    }
    plane.add(
      rod(v(1.45, UB, zf), v(1.2, LT + 0.02, s * 0.75), 0.013, M.wire),
      rod(v(1.0, UB, s * 0.75), v(1.25, LT, zf), 0.013, M.wire),
      rod(v(0.6, UB, zf), v(0.45, LT + 0.02, s * 0.75), 0.013, M.wire),
      rod(v(0.55, UB, s * 0.75), v(0.5, LT, zf), 0.013, M.wire)
    );
  }
  // ПВД на левой стойке
  if (HI) plane.add(rod(v(1.4, 0.4, -3.4), v(2.1, 0.4, -3.4), 0.02, M.steel));

  // ---------- Хвостовое оперение ----------
  const stabShape = new THREE.Shape();
  stabShape.moveTo(0, -0.35);
  stabShape.lineTo(-0.22, -1.65);
  stabShape.quadraticCurveTo(-0.32, -1.85, -0.7, -1.8);
  stabShape.lineTo(-0.7, 1.8);
  stabShape.quadraticCurveTo(-0.32, 1.85, -0.22, 1.65);
  stabShape.lineTo(0, 0.35);
  const stab = new THREE.Mesh(planform(stabShape, 0.04, 0.035), M.red);
  stab.position.set(-2.75, 0.12, 0);
  plane.add(stab);

  ud.elevators = [];
  for (const s of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(-3.45, 0.12, s * 0.97);
    const sh = new THREE.Shape();
    sh.moveTo(0, -0.82);
    sh.lineTo(0, 0.82);
    sh.quadraticCurveTo(-0.45, 0.85, -0.5, 0.4);
    sh.lineTo(-0.5, -0.82);
    const geo = planform(sh, 0.03, 0.025);
    if (s < 0) geo.scale(1, 1, -1);
    pivot.add(new THREE.Mesh(geo, M.redDark));
    plane.add(pivot);
    ud.elevators.push(pivot);
  }

  const finShape = new THREE.Shape();
  finShape.moveTo(-2.35, 0.35);
  finShape.quadraticCurveTo(-3.05, 1.2, -3.3, 1.62);
  finShape.quadraticCurveTo(-3.45, 1.78, -3.58, 1.66);
  finShape.lineTo(-3.58, 0.15);
  const finGeo = new THREE.ExtrudeGeometry(finShape, { depth: 0.04, ...ext(0.035) });
  finGeo.translate(0, 0, -0.02);
  plane.add(new THREE.Mesh(finGeo, M.red));

  const rudder = new THREE.Group();
  rudder.position.set(-3.6, 0, 0);
  const rs = new THREE.Shape();
  rs.moveTo(0, 1.66);
  rs.quadraticCurveTo(-0.3, 1.8, -0.5, 1.3);
  rs.lineTo(-0.6, 0.25);
  rs.quadraticCurveTo(-0.55, -0.22, -0.18, -0.25);
  rs.lineTo(0, -0.2);
  const rGeo = new THREE.ExtrudeGeometry(rs, { depth: 0.03, ...ext(0.025) });
  rGeo.translate(0, 0, -0.015);
  rudder.add(new THREE.Mesh(rGeo, M.redDark));
  // кремовые полосы на руле направления
  for (let i = 0; i < 3; i++) {
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.55 - i * 0.25, 0.09), i % 2 ? M.navy : M.cream);
    st.position.set(-0.13 - i * 0.13, 0.7 - i * 0.04, 0);
    rudder.add(st);
  }
  plane.add(rudder);
  ud.rudder = rudder;

  // бортовой номер на киле
  const numTex = numberTexture('07');
  for (const s of [-1, 1]) {
    const n = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshStandardMaterial({ map: numTex, transparent: true, roughness: 0.6 }));
    n.position.set(-3.05, 0.85, s * 0.065);
    if (s < 0) n.rotation.y = Math.PI;
    plane.add(n);
  }

  // ---------- Кабина и пилот ----------
  const coaming = new THREE.Mesh(new THREE.TorusGeometry(0.4, 0.06, 8, 24), M.leather);
  coaming.rotation.x = Math.PI / 2;
  coaming.scale.set(1.35, 1, 1);
  coaming.position.set(-0.55, 0.7, 0);
  plane.add(coaming);
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24), M.black);
  hole.rotation.x = -Math.PI / 2;
  hole.scale.set(1.35, 1, 1);
  hole.position.set(-0.55, 0.69, 0);
  plane.add(hole);

  const screen = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.34, 16, 1, true, -Math.PI * 0.8, Math.PI * 0.6), M.glass);
  screen.rotation.z = 0.35;
  screen.position.set(-0.2, 0.9, 0);
  screen.scale.set(0.5, 1, 1);
  plane.add(screen);
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.018, 6, 16, Math.PI * 0.6), M.brass);
  frame.rotation.set(Math.PI / 2, 0, Math.PI * 0.2);
  frame.scale.set(0.5, 1, 1);
  frame.position.set(-0.14, 1.06, 0);
  if (HI) plane.add(frame);

  const pilot = new THREE.Group();
  pilot.position.set(-0.6, 0.72, 0);
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.4, 12), M.leather);
  torso.position.y = 0.12;
  pilot.add(torso);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), M.skin);
  head.position.y = 0.48;
  pilot.add(head);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.185, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), M.leather);
  helmet.position.y = 0.5;
  helmet.rotation.z = 0.25;
  pilot.add(helmet);
  for (const s of HI ? [-1, 1] : []) {
    const flap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.16, 0.04), M.leather);
    flap.position.set(-0.02, 0.4, s * 0.17);
    pilot.add(flap);
    const lens = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.018, 6, 12), M.brass);
    lens.rotation.y = Math.PI / 2;
    lens.position.set(0.15, 0.56, s * 0.065);
    pilot.add(lens);
    const glassL = new THREE.Mesh(new THREE.CircleGeometry(0.045, 12), M.glass);
    glassL.rotation.y = Math.PI / 2;
    glassL.position.set(0.16, 0.56, s * 0.065);
    pilot.add(glassL);
  }
  const strap = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.015, 6, 20), M.dark);
  strap.position.y = 0.56;
  strap.rotation.x = Math.PI / 2;
  if (HI) pilot.add(strap);
  plane.add(pilot);

  // шарф, развевающийся на ветру
  ud.scarf = [];
  let parent = pilot;
  const seg = HI ? 0.2 : 0.4;
  for (let i = 0; i < (HI ? 6 : 3); i++) {
    const node = new THREE.Group();
    node.position.set(i === 0 ? -0.1 : -seg, i === 0 ? 0.33 : 0, i === 0 ? 0.08 : 0);
    const piece = new THREE.Mesh(new THREE.PlaneGeometry(seg + 0.02, 0.1 - i * 0.008), M.scarf);
    piece.position.x = -seg / 2;
    node.add(piece);
    parent.add(node);
    ud.scarf.push(node);
    parent = node;
  }

  // ---------- Шасси ----------
  const AX = 1.3, WY = -0.91, WZ = 0.95;
  for (const s of [-1, 1]) {
    const axle = v(AX, WY, s * (WZ - 0.12));
    plane.add(
      rod(v(2.0, -0.55, s * 0.32), axle, 0.045, M.dark, 1.8),
      rod(v(0.75, -0.6, s * 0.32), axle, 0.045, M.dark, 1.8)
    );
    const wheel = new THREE.Group();
    wheel.position.set(AX, WY, s * WZ);
    const tire = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.1, HI ? 10 : 6, HI ? 24 : 12), M.rubber);
    wheel.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.1, 20), M.cream);
    hub.rotation.x = Math.PI / 2;
    wheel.add(hub);
    if (HI) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.12, 14), M.steel);
      cone.rotation.x = (s * Math.PI) / 2;
      cone.position.z = s * 0.1;
      wheel.add(cone);
    }
    plane.add(wheel);
  }
  plane.add(rod(v(AX, WY, -WZ + 0.1), v(AX, WY, WZ - 0.1), 0.04, M.steel));
  // хвостовой костыль
  plane.add(rod(v(-3.1, -0.2, 0), v(-3.45, -0.72, 0), 0.04, M.dark, 1.5));
  const skidShoe = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), M.steel);
  skidShoe.position.set(-3.45, -0.74, 0);
  plane.add(skidShoe);

  // подвижные части не трогаем, всё остальное склеиваем по материалам
  const moving = new Set([prop, disc, rudder, ...ud.elevators, ...ud.ailerons.map((a) => a.pivot), ud.scarf[0]]);
  mergeStatic(plane, moving);

  plane.traverse((o) => {
    if (o.isMesh && o !== disc) { o.castShadow = true; o.receiveShadow = HI; }
  });
  return plane;
}

// Склеивает неподвижные детали в один меш на материал: вместо ~300 отрисовок остаётся ~25.
function mergeStatic(root, moving) {
  root.updateMatrixWorld(true);
  const byMat = new Map();
  const remove = [];
  const visit = (obj) => {
    for (const child of [...obj.children]) {
      if (moving.has(child)) continue;
      if (child.isMesh) {
        const g = (child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone()).applyMatrix4(child.matrixWorld);
        for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
        if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
        if (!byMat.has(child.material)) byMat.set(child.material, []);
        byMat.get(child.material).push(g);
        remove.push(child);
      }
      visit(child);
    }
  };
  visit(root);
  for (const m of remove) m.parent.remove(m);
  // пустые группы (колёса, знаки, пилот) больше не нужны
  for (const child of [...root.children]) if (child.isGroup && !moving.has(child) && child.children.length === 0) root.remove(child);
  for (const [material, geos] of byMat) {
    const merged = mergeGeometries(geos, false);
    root.add(new THREE.Mesh(merged, material));
  }
}

// Анимация подвижных частей.
// spin — обороты винта (рад/с), pitchCmd/rollCmd — «ручка» пилота (-1..1), wind — 0..1.
export function animatePlane(plane, dt, time, { spin = 8, pitchCmd = 0, rollCmd = 0, wind = 0 } = {}) {
  const ud = plane.userData;
  ud.prop.rotation.x += spin * dt;
  const blur = THREE.MathUtils.clamp((spin - 15) / 30, 0, 1);
  ud.propDisc.material.opacity = blur * 0.28;
  for (const b of ud.propBlades) b.visible = blur < 0.85 || Math.floor(time * 60) % 2 === 0;

  const k = Math.min(1, dt * 10);
  for (const e of ud.elevators) e.rotation.z = THREE.MathUtils.lerp(e.rotation.z, pitchCmd * 0.45, k);
  for (const a of ud.ailerons) a.pivot.rotation.z = THREE.MathUtils.lerp(a.pivot.rotation.z, rollCmd * 0.4 * a.side, k);
  ud.rudder.rotation.y = Math.sin(time * 0.7) * 0.08 * wind;

  ud.scarf.forEach((n, i) => {
    const amp = 0.08 + wind * 0.35;
    n.rotation.y = Math.sin(time * (6 + wind * 14) - i * 0.9) * amp * (i === 0 ? 0.3 : 1) + (i === 0 ? -0.2 : 0);
    n.rotation.z = i === 0 ? 1.1 - wind * 0.9 : Math.sin(time * 9 - i) * 0.15 * wind;
  });
}
