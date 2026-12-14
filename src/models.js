import * as THREE from 'three';

const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, flatShading: true, ...extra });

function shadowAll(obj) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  return obj;
}

// ---------- Самолёт: красный биплан ----------
export function createPlane() {
  const g = new THREE.Group();
  const red = std(0xd62828, { roughness: 0.45 });
  const redDark = std(0xa51d1d, { roughness: 0.5 });
  const cream = std(0xf4ead5);
  const dark = std(0x23262d);
  const wood = std(0x8a5a2b);
  const metal = std(0xb9bec6, { metalness: 0.6, roughness: 0.35 });

  // фюзеляж
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.38, 6.2, 12), red);
  fus.rotation.z = Math.PI / 2;
  g.add(fus);

  // капот двигателя
  const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.78, 1.0, 14), metal);
  cowl.rotation.z = Math.PI / 2;
  cowl.position.x = 3.4;
  g.add(cowl);
  const cowlRing = new THREE.Mesh(new THREE.TorusGeometry(0.8, 0.09, 6, 16), dark);
  cowlRing.rotation.y = Math.PI / 2;
  cowlRing.position.x = 3.9;
  g.add(cowlRing);

  const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.7, 12), cream);
  spinner.rotation.z = -Math.PI / 2;
  spinner.position.x = 4.25;
  g.add(spinner);

  // деревянный двухлопастный винт
  const prop = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const holder = new THREE.Group();
    holder.rotation.x = i * Math.PI;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.28), wood);
    blade.position.y = 0.8;
    holder.add(blade);
    prop.add(holder);
  }
  prop.position.x = 4.05;
  g.add(prop);
  g.userData.prop = prop;

  // два крыла: верхнее и нижнее
  const upper = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 10), red);
  upper.position.set(0.9, 1.55, 0);
  g.add(upper);
  const lower = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.14, 9), red);
  lower.position.set(0.7, -0.45, 0);
  g.add(lower);
  // кремовые полосы на концах крыльев
  for (const s of [-1, 1]) {
    const tu = new THREE.Mesh(new THREE.BoxGeometry(1.72, 0.16, 0.6), cream);
    tu.position.set(0.9, 1.55, s * 4.4);
    g.add(tu);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.16, 0.6), cream);
    tl.position.set(0.7, -0.45, s * 3.9);
    g.add(tl);
  }

  // стойки между крыльями
  for (const s of [-1, 1]) {
    for (const dx of [0.35, 1.25]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.0, 0.1), dark);
      strut.position.set(dx, 0.55, s * 3.3);
      g.add(strut);
    }
    // кабановые стойки над фюзеляжем
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.1, 0.09), dark);
    cab.position.set(1.0, 1.0, s * 0.55);
    cab.rotation.x = s * 0.25;
    g.add(cab);
    // растяжки (диагональ)
    const wire = new THREE.Mesh(new THREE.BoxGeometry(0.04, 2.3, 0.04), dark);
    wire.position.set(0.8, 0.55, s * 2.0);
    wire.rotation.x = s * 1.0;
    g.add(wire);
  }

  // хвост
  const stab = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 3.4), redDark);
  stab.position.set(-2.9, 0.15, 0);
  g.add(stab);
  const fin = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.6, 0.14), redDark);
  fin.position.set(-2.95, 0.9, 0);
  fin.rotation.z = -0.3;
  g.add(fin);
  const finStripe = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.0, 0.16), cream);
  finStripe.position.set(-3.25, 1.05, 0);
  finStripe.rotation.z = -0.3;
  g.add(finStripe);

  // открытая кабина с козырьком
  const cockpit = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 12), dark);
  cockpit.position.set(-0.4, 0.62, 0);
  g.add(cockpit);
  const shield = new THREE.Mesh(
    new THREE.BoxGeometry(0.06, 0.4, 0.75),
    new THREE.MeshStandardMaterial({ color: 0x9fdcff, roughness: 0.1, metalness: 0.3, transparent: true, opacity: 0.6 })
  );
  shield.position.set(0.1, 0.85, 0);
  shield.rotation.z = -0.4;
  g.add(shield);
  const pilot = new THREE.Mesh(new THREE.SphereGeometry(0.3, 10, 8), std(0x5a3b22));
  pilot.position.set(-0.45, 0.9, 0);
  g.add(pilot);

  // кремовая полоса на фюзеляже
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.58, 0.45, 12), cream);
  band.rotation.z = Math.PI / 2;
  band.position.x = -1.6;
  g.add(band);

  // шасси
  for (const s of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.85, 0.12), dark);
    leg.position.set(1.3, -0.85, s * 0.75);
    leg.rotation.x = s * -0.25;
    g.add(leg);
    const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.2, 12), dark);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(1.3, -1.3, s * 0.9);
    g.add(wheel);
  }
  const axle = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.8), dark);
  axle.position.set(1.3, -1.3, 0);
  g.add(axle);
  const tailWheel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.12, 8), dark);
  tailWheel.rotation.x = Math.PI / 2;
  tailWheel.position.set(-2.8, -0.7, 0);
  g.add(tailWheel);

  return shadowAll(g);
}

// ---------- Корабль-площадка ----------
export function createShip(isLaunch = false) {
  const g = new THREE.Group();
  const hullMat = std(isLaunch ? 0x55606e : 0x4a5563);
  const hull = new THREE.Mesh(new THREE.BoxGeometry(46, 4, 11), hullMat);
  hull.position.y = -0.2;
  g.add(hull);

  const bow = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 4, 3, 1, false, 0, Math.PI), hullMat);
  bow.rotation.y = Math.PI / 2;
  bow.scale.set(1, 1, 1.4);
  bow.position.set(23, -0.2, 0);
  g.add(bow);

  const redLine = new THREE.Mesh(new THREE.BoxGeometry(46.2, 0.7, 11.2), std(0xb3322f));
  redLine.position.y = -1.6;
  g.add(redLine);

  const deck = new THREE.Mesh(new THREE.BoxGeometry(48, 0.3, 11.6), std(0x2b2f36));
  deck.position.set(1, DECK_TOP - 0.15, 0);
  g.add(deck);

  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf5f5f5 });
  for (let i = -20; i < 24; i += 5) {
    const dash = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 0.35), lineMat);
    dash.position.set(i, DECK_TOP + 0.02, 0);
    g.add(dash);
  }
  const yellow = new THREE.MeshBasicMaterial({ color: 0xffc83d });
  for (const s of [-1, 1]) {
    const edge = new THREE.Mesh(new THREE.BoxGeometry(46, 0.05, 0.2), yellow);
    edge.position.set(1, DECK_TOP + 0.02, s * 5.2);
    g.add(edge);
  }

  const tower = new THREE.Mesh(new THREE.BoxGeometry(6, 6, 2.6), std(0x6b7685));
  tower.position.set(-2, DECK_TOP + 3, -6.3);
  g.add(tower);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1, 2.9), std(0x1d2733, { emissive: 0x0b4a6e, emissiveIntensity: 0.6 }));
  bridge.position.set(-2, DECK_TOP + 5, -6.3);
  g.add(bridge);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4, 6), std(0x999999));
  mast.position.set(-2, DECK_TOP + 8, -6.3);
  g.add(mast);

  // мигающие огни по краю палубы
  const lights = [];
  for (let i = -20; i <= 24; i += 4) {
    for (const s of [-1, 1]) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 4), new THREE.MeshBasicMaterial({ color: 0x3dff8a }));
      l.position.set(i, DECK_TOP + 0.2, s * 5.6);
      g.add(l);
      lights.push(l);
    }
  }
  g.userData.lights = lights;

  shadowAll(g);
  return g;
}
export const DECK_TOP = 2; // совпадает с DECK_Y в game.js

// ---------- Бонус ----------
export function makeLabelTexture(text, color, size = 256) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size / 2;
  const ctx = c.getContext('2d');
  ctx.font = `900 ${size * 0.3}px "Segoe UI", Roboto, Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = size * 0.045;
  ctx.strokeStyle = 'rgba(0,0,0,0.55)';
  ctx.strokeText(text, size / 2, size / 4);
  ctx.fillStyle = color;
  ctx.fillText(text, size / 2, size / 4);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createBonus(ev) {
  const g = new THREE.Group();
  const isMul = ev.kind === 'mul';
  const color = isMul ? 0xffc23d : 0x37e6a0;
  const text = isMul ? `x${ev.value}` : `+${ev.value}`;

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(2.6, 0.3, 10, 32),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.4 })
  );
  ring.rotation.y = Math.PI / 2;
  g.add(ring);

  const core = new THREE.Mesh(
    new THREE.CircleGeometry(2.35, 32),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.18, side: THREE.DoubleSide, depthWrite: false })
  );
  core.rotation.y = Math.PI / 2;
  g.add(core);

  const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeLabelTexture(text, isMul ? '#ffd76a' : '#7dffc6'), depthWrite: false }));
  label.scale.set(5, 2.5, 1);
  label.position.y = 4.2;
  g.add(label);

  g.userData = { ring, core, label };
  return g;
}

// ---------- Ракета ----------
export function createRocket() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 2.6, 8), std(0xeeeeee));
  body.rotation.z = Math.PI / 2;
  g.add(body);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.9, 8), std(0xd8342c));
  tip.rotation.z = -Math.PI / 2;
  tip.position.x = 1.75;
  g.add(tip);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.9), std(0xd8342c));
    const h = new THREE.Group();
    h.rotation.x = (i * Math.PI) / 2;
    f.position.set(-1.0, 0, 0.5);
    h.add(f);
    g.add(h);
  }
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(0.32, 1.6, 8),
    new THREE.MeshBasicMaterial({ color: 0xffa531, transparent: true, opacity: 0.9 })
  );
  flame.rotation.z = Math.PI / 2;
  flame.position.x = -2.1;
  g.add(flame);
  g.userData.flame = flame;
  return shadowAll(g);
}

// ---------- Облако ----------
export function createCloud(r) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xb8c8d8, emissiveIntensity: 0.55, roughness: 1, transparent: true, opacity: 0.95 });
  const n = 4 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const s = 2 + r() * 3.5;
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(s, 2), mat);
    m.position.set(i * 2.8 - n * 1.4 + r() * 1.5, r() * 1.8, (r() - 0.5) * 3);
    g.add(m);
  }
  return g;
}
