// Модели «Глубины»: жёлтая подлодка и обитатели глубин. Всё строится из примитивов, без файлов.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const MAT = {
  hull: new THREE.MeshStandardMaterial({ color: 0xffbf12, roughness: 0.42, metalness: 0.25 }),
  hullDark: new THREE.MeshStandardMaterial({ color: 0xd99a00, roughness: 0.5, metalness: 0.25 }),
  black: new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.6, metalness: 0.3 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.35, metalness: 0.85 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc8963e, roughness: 0.3, metalness: 0.9 }),
  porthole: new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xffb35a, emissiveIntensity: 2.2, roughness: 0.1 }),
  lamp: new THREE.MeshBasicMaterial({ color: 0xfff4d6, toneMapped: false }),
  red: new THREE.MeshBasicMaterial({ color: 0xff3030, toneMapped: false }),
  dome: new THREE.MeshPhysicalMaterial({ color: 0x9fdcff, roughness: 0.05, metalness: 0, transmission: 0, transparent: true, opacity: 0.35, emissive: 0x1d4a66, emissiveIntensity: 0.6, depthWrite: false }),
  ballast: new THREE.MeshStandardMaterial({ color: 0x3a3f47, roughness: 0.8, metalness: 0.4 }),
};

// ---------- Подлодка ----------
// Нос смотрит в +x. Длина ≈ 6.6, радиус корпуса 1.1.
export function createSub() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // корпус — тело вращения вокруг оси x
  const prof = [
    [0.001, -3.35], [0.32, -3.3], [0.62, -3.0], [0.86, -2.55], [1.02, -1.9], [1.1, -1.1],
    [1.1, 0.8], [1.07, 1.5], [1.0, 2.0], [0.94, 2.2],
  ].map(([r, h]) => new THREE.Vector2(r, h));
  // профиль сглажен и густо разбит по длине — чтобы корпус мог сминаться гармошкой
  const hullGeo = new THREE.LatheGeometry(new THREE.SplineCurve(prof).getPoints(72), 56);
  hullGeo.rotateZ(-Math.PI / 2);
  hullGeo.computeVertexNormals();
  const hull = new THREE.Mesh(hullGeo, MAT.hull);
  body.add(hull);

  // чёрная полоса и кольца-шпангоуты
  for (const [x, r, m] of [[-2.25, 0.95, MAT.black], [-0.2, 1.115, MAT.hullDark], [1.0, 1.105, MAT.hullDark]]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, x < -2 ? 0.09 : 0.04, 8, 40), m);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = x;
    body.add(ring);
  }

  // носовой обзорный купол
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.95, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), MAT.dome);
  dome.rotation.z = -Math.PI / 2;
  dome.position.x = 2.2;
  dome.renderOrder = 2;
  const domeRing = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.08, 10, 40), MAT.brass);
  domeRing.rotation.y = Math.PI / 2;
  domeRing.position.x = 2.2;
  // кабина за куполом: пульт с огоньками и кресло
  const cabin = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), new THREE.MeshStandardMaterial({ color: 0x0b1820, emissive: 0x0e2a35, emissiveIntensity: 0.8 }));
  cabin.rotation.y = Math.PI / 2;
  cabin.position.x = 2.18;
  const consoleM = new THREE.MeshBasicMaterial({ color: 0x46ffd2, toneMapped: false });
  const panel = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.9), consoleM);
  panel.position.set(2.35, -0.45, 0);
  const seat = new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.7, 0.5, 2, 0.08), MAT.black);
  seat.position.set(2.32, -0.1, 0);
  body.add(cabin, panel, seat, dome, domeRing);

  // боковые иллюминаторы
  const portholes = [];
  for (const side of [1, -1]) {
    for (const x of [-1.3, -0.3, 0.7]) {
      const g = new THREE.Group();
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.06, 8, 24), MAT.brass);
      const glass = new THREE.Mesh(new THREE.CircleGeometry(0.24, 20), MAT.porthole);
      glass.position.z = 0.01;
      g.add(ring, glass);
      g.position.set(x, 0.2, side * 1.07);
      g.rotation.y = side > 0 ? 0 : Math.PI;
      body.add(g);
      portholes.push(glass);
    }
  }

  // рубка с люком и перископом
  const sail = new THREE.Mesh(new RoundedBoxGeometry(1.7, 0.9, 0.72, 3, 0.28), MAT.hull);
  sail.position.set(0.2, 1.25, 0);
  const sailTop = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.3, 0.14, 16), MAT.hullDark);
  sailTop.position.set(-0.1, 1.74, 0);
  const hatchRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 16), MAT.brass);
  hatchRing.rotation.x = Math.PI / 2;
  hatchRing.position.set(-0.1, 1.81, 0);
  const peri = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.8, 8), MAT.steel);
  peri.position.set(0.6, 1.95, 0);
  const periHead = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.12), MAT.steel);
  periHead.position.set(0.68, 2.36, 0);
  const periEye = new THREE.Mesh(new THREE.CircleGeometry(0.045, 10), MAT.lamp);
  periEye.rotation.y = Math.PI / 2;
  periEye.position.set(0.83, 2.36, 0);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), MAT.red.clone());
  beacon.position.set(-0.45, 1.78, 0);
  // поручни
  const railM = MAT.steel;
  for (const z of [0.42, -0.42]) {
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.4, 6), railM);
    rail.rotation.z = Math.PI / 2;
    rail.position.set(-1.6, 1.15, z);
    body.add(rail);
    for (const x of [-2.6, -1.6, -0.7]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.28, 5), railM);
      post.position.set(x, 1.02 + (x < -2 ? -0.08 : 0), z);
      body.add(post);
    }
  }
  body.add(sail, sailTop, hatchRing, peri, periHead, periEye, beacon);

  // кормовой винт в насадке и рули
  const duct = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 10, 32), MAT.hullDark);
  duct.rotation.y = Math.PI / 2;
  duct.position.x = -3.45;
  const ductIn = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.42, 32, 1, true), new THREE.MeshStandardMaterial({ color: 0x7a5a00, side: THREE.DoubleSide, roughness: 0.6 }));
  ductIn.rotation.z = Math.PI / 2;
  ductIn.position.x = -3.45;
  const prop = new THREE.Group();
  prop.position.x = -3.45;
  const hub = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), MAT.brass);
  prop.add(hub);
  for (let i = 0; i < 5; i++) {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.5, 0.2), MAT.brass);
    blade.position.y = 0.3;
    const piv = new THREE.Group();
    piv.rotation.x = (i / 5) * Math.PI * 2;
    blade.rotation.y = 0.5;
    piv.add(blade);
    prop.add(piv);
  }
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8), MAT.steel);
  shaft.rotation.z = Math.PI / 2;
  shaft.position.x = -3.2;
  body.add(ductIn, duct, prop, shaft);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.06, 0.5), MAT.hullDark);
    const piv = new THREE.Group();
    piv.position.x = -2.95;
    piv.rotation.x = (i / 4) * Math.PI * 2 + Math.PI / 4;
    fin.position.z = 0.55;
    fin.rotation.x = Math.PI / 2;
    piv.add(fin);
    body.add(piv);
  }

  // боковые подруливающие моторы
  const thrusters = [];
  for (const side of [1, -1]) {
    const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.55, 4, 12), MAT.hullDark);
    pod.rotation.z = Math.PI / 2;
    pod.position.set(-1.6, -0.35, side * 1.25);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.08, 0.25), MAT.steel);
    strut.position.set(-1.6, -0.3, side * 1.08);
    const tp = new THREE.Group();
    tp.position.set(-2.05, -0.35, side * 1.25);
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.3, 0.1), MAT.brass);
      b.position.y = 0.12;
      const pv = new THREE.Group();
      pv.rotation.x = (i / 3) * Math.PI * 2;
      pv.add(b);
      tp.add(pv);
    }
    body.add(pod, strut, tp);
    thrusters.push(tp);
  }

  // полозья и балласт
  for (const z of [0.62, -0.62]) {
    const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 4.2, 8), MAT.steel);
    skid.rotation.z = Math.PI / 2;
    skid.position.set(-0.2, -1.32, z);
    body.add(skid);
    for (const x of [-1.6, 0.2, 1.4]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.45, 6), MAT.steel);
      s.position.set(x, -1.12, z * 0.92);
      body.add(s);
    }
  }
  const ballast = [];
  for (const x of [-0.9, 0.7]) {
    const b = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.42, 0.9, 2, 0.08), MAT.ballast);
    b.position.set(x, -1.12, 0);
    body.add(b);
    ballast.push(b);
  }

  // манипулятор под носом
  const arm = new THREE.Group();
  arm.position.set(1.75, -0.85, 0.35);
  const a1 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.7, 8), MAT.steel);
  a1.rotation.z = -1.1; a1.position.set(0.3, -0.15, 0);
  const a2 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.6, 8), MAT.steel);
  a2.rotation.z = 0.5; a2.position.set(0.72, -0.2, 0);
  const claw1 = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.22, 0.05), MAT.black);
  claw1.position.set(0.86, -0.5, 0.05); claw1.rotation.z = 0.3;
  const claw2 = claw1.clone(); claw2.position.z = -0.05; claw2.rotation.z = -0.3; claw2.position.x = 0.92;
  const joint = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), MAT.hullDark);
  joint.position.set(0.55, -0.32, 0);
  arm.add(a1, a2, claw1, claw2, joint);
  body.add(arm);

  // прожекторы
  const lamps = [];
  for (const z of [0.72, -0.72]) {
    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.3, 14), MAT.black);
    housing.rotation.z = Math.PI / 2;
    housing.position.set(1.85, -0.62, z);
    const face = new THREE.Mesh(new THREE.CircleGeometry(0.15, 14), MAT.lamp.clone());
    face.rotation.y = Math.PI / 2;
    face.position.set(2.01, -0.62, z);
    body.add(housing, face);
    lamps.push(face);
  }

  // номер на борту
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.4), new THREE.MeshBasicMaterial({ map: textTexture(['Д-7'], { w: 256, h: 80, color: '#111', font: '700 64px Oswald, Arial' }), transparent: true }));
  plate.position.set(0.2, 1.28, 0.365);
  const plate2 = plate.clone();
  plate2.position.z = -0.365;
  plate2.rotation.y = Math.PI;
  body.add(plate, plate2);

  body.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
  return { root, body, hull, prop, thrusters, ballast, lamps, portholes, beacon, dome, consoleM };
}

// ---------- Сминание «как пивная банка» ----------
// Все детали подлодки деформируются одной функцией в координатах корпуса (ось — x):
// корпус укорачивается гармошкой, стенки проваливаются ромбами (как у смятой банки),
// середина пережимается, корпус гнётся и закручивается.
const X0 = -0.5, HALF = 3.4;
function crushPoint(v, a, c) {
  const r = Math.hypot(v.y, v.z);
  let th = Math.atan2(v.z, v.y);
  const u = (v.x + HALF) / (HALF * 2);                   // 0 — корма, 1 — нос
  const fold = Math.sin(u * Math.PI * c.folds + c.ph);    // складки гармошки
  const diamond = 0.5 + 0.5 * Math.cos(c.lobes * th + u * Math.PI * c.folds + c.ph2); // ромбы
  const pinch = Math.exp(-(((v.x - c.px) / 1.5) ** 2));
  const inward = a * (0.1 + 0.34 * diamond * (0.55 + 0.45 * fold) + 0.26 * pinch);
  const k = Math.max(0.18, 1 - inward);
  th += a * c.twist * (v.x - X0) / HALF;
  const rr = r * k;
  let x = X0 + (v.x - X0) * (1 - c.squash * a) + a * 0.1 * fold * Math.min(1, r);
  let y = rr * Math.cos(th);
  const z = rr * Math.sin(th);
  // изгиб: нос и корма загибаются
  const e = (v.x - X0) / HALF;
  y += a * c.bend * (e * e - 0.4);
  x += a * c.shear * y * 0.15;
  v.set(x, y, z);
}
export function prepareCrush(sub) {
  sub.body.updateMatrixWorld(true);
  const inv = sub.body.matrixWorld.clone().invert();
  const list = [];
  sub.body.traverse((o) => {
    if (!o.isMesh || o.userData.noCrush) return;
    if (!o.userData.crushBase) {
      o.geometry = o.geometry.clone();
      o.userData.crushBase = {
        pos: o.geometry.attributes.position.array.slice(),
        nor: o.geometry.attributes.normal ? o.geometry.attributes.normal.array.slice() : null,
      };
    }
    const M = inv.clone().multiply(o.matrixWorld);
    list.push({ o, M, Minv: M.clone().invert() });
  });
  const R = Math.random;
  sub.crush = {
    list,
    c: { folds: 7 + Math.floor(R() * 3), lobes: 3 + Math.floor(R() * 2), ph: R() * 6, ph2: R() * 6, px: -1 + R() * 1.6, twist: (R() - 0.5) * 0.7, bend: (R() < 0.5 ? -1 : 1) * (0.25 + R() * 0.25), squash: 0.22 + R() * 0.08, shear: (R() - 0.5) * 2 },
  };
}
export function crushSub(sub, a) {
  const { list, c } = sub.crush;
  const v = new THREE.Vector3();
  for (const { o, M, Minv } of list) {
    const pos = o.geometry.attributes.position;
    const base = o.userData.crushBase.pos;
    for (let i = 0; i < pos.count; i++) {
      v.set(base[i * 3], base[i * 3 + 1], base[i * 3 + 2]).applyMatrix4(M);
      crushPoint(v, a, c);
      v.applyMatrix4(Minv);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    o.geometry.computeVertexNormals();
  }
}
export function uncrushSub(sub) {
  sub.body.traverse((o) => {
    const b = o.userData?.crushBase;
    if (!b) return;
    o.geometry.attributes.position.array.set(b.pos);
    o.geometry.attributes.position.needsUpdate = true;
    if (b.nor) { o.geometry.attributes.normal.array.set(b.nor); o.geometry.attributes.normal.needsUpdate = true; }
  });
}

// ---------- Текст на канвасе ----------
export function textTexture(lines, { w = 512, h = 128, color = '#fff', glowColor = null, font = '700 56px Oswald, Arial', bg = null } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.font = font;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  if (glowColor) { g.shadowColor = glowColor; g.shadowBlur = 18; }
  lines.forEach((l, i) => g.fillText(l, w / 2, (h / (lines.length + 1)) * (i + 1)));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// ---------- Световой конус прожектора ----------
export function createBeamCone(length = 26, radius = 7, color = 0xfff1c9) {
  const geo = new THREE.ConeGeometry(radius, length, 32, 1, true);
  geo.translate(0, -length / 2, 0);
  geo.rotateZ(Math.PI / 2); // вершина в начале координат, конус смотрит в +x
  const mat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0.22 }, uLen: { value: length } },
    vertexShader: `
      varying float vAlong; varying vec3 vN; varying vec3 vView;
      uniform float uLen;
      void main() {
        vAlong = position.x / uLen;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uOpacity;
      varying float vAlong; varying vec3 vN; varying vec3 vView;
      void main() {
        float rim = pow(abs(dot(normalize(vN), normalize(vView))), 1.6);
        float a = uOpacity * rim * pow(1.0 - clamp(vAlong, 0.0, 1.0), 1.7) * smoothstep(0.0, 0.06, vAlong);
        gl_FragColor = vec4(uColor * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = 3;
  m.frustumCulled = false;
  return m;
}

// ---------- Рыбы (стая) ----------
export function fishGeometry() {
  // плоская рыбка: тело-ромб + хвост, нос в +x
  const g = new THREE.BufferGeometry();
  const v = [
    0.5, 0, 0, 0, 0.16, 0, -0.35, 0, 0.0,
    0.5, 0, 0, -0.35, 0, 0, 0, -0.14, 0,
    0.5, 0, 0, 0, 0.16, 0, 0, 0, 0.07,
    0.5, 0, 0, 0, 0, 0.07, 0, -0.14, 0,
    -0.3, 0, 0, -0.55, 0.14, 0, -0.55, -0.14, 0,
  ];
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.computeVertexNormals();
  return g;
}

// ---------- Медуза ----------
export function createJelly(hue = 0.55, scale = 1) {
  const g = new THREE.Group();
  const col = new THREE.Color().setHSL(hue, 0.9, 0.6);
  const bellMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.38, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
  const bell = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), bellMat);
  const coreMat = new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.6), transparent: true, opacity: 0.8, toneMapped: false });
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 8), coreMat);
  core.position.y = 0.25;
  g.add(bell, core);
  const tentMat = new THREE.LineBasicMaterial({ color: col, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const tentacles = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const pts = [];
    for (let k = 0; k <= 10; k++) pts.push(new THREE.Vector3(Math.cos(a) * 0.7, -k * 0.32, Math.sin(a) * 0.7));
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const line = new THREE.Line(geo, tentMat);
    line.userData = { a, base: pts.map((p) => p.clone()) };
    g.add(line);
    tentacles.push(line);
  }
  g.scale.setScalar(scale);
  g.userData = { bell, tentacles, phase: Math.random() * 6 };
  return g;
}
export function animateJelly(j, t) {
  const { bell, tentacles, phase } = j.userData;
  const p = Math.sin(t * 2.2 + phase);
  bell.scale.set(1 + p * 0.1, 1 - p * 0.14, 1 + p * 0.1);
  for (const line of tentacles) {
    const pos = line.geometry.attributes.position;
    const base = line.userData.base;
    for (let k = 0; k < base.length; k++) {
      const w = Math.sin(t * 2 + k * 0.6 + line.userData.a * 2 + phase) * 0.06 * k;
      pos.setXYZ(k, base[k].x * (1 + p * 0.08) + w, base[k].y, base[k].z * (1 + p * 0.08) + w * 0.6);
    }
    pos.needsUpdate = true;
  }
}

// ---------- Удильщик ----------
export function createAngler() {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x2b2420, roughness: 0.7, metalness: 0.1 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), skin);
  body.scale.set(1.25, 1, 0.9);
  // пасть с зубами
  const jaw = new THREE.Mesh(new THREE.SphereGeometry(0.95, 20, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.32), skin);
  jaw.scale.set(1.1, 0.9, 0.85);
  jaw.position.set(0.45, -0.1, 0);
  jaw.rotation.z = 0.35;
  const mouth = new THREE.Mesh(new THREE.CircleGeometry(0.62, 20), new THREE.MeshBasicMaterial({ color: 0x080303 }));
  mouth.position.set(1.18, -0.15, 0);
  mouth.rotation.y = Math.PI / 2;
  mouth.scale.set(0.8, 0.55, 1);
  g.add(body, jaw, mouth);
  const toothM = new THREE.MeshStandardMaterial({ color: 0xeeeedd, roughness: 0.3 });
  for (let i = 0; i < 12; i++) {
    const a = -0.9 + (i / 11) * 1.8;
    const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.28, 5), toothM);
    tooth.position.set(1.15, -0.15 + (i % 2 ? 0.27 : -0.3), Math.sin(a) * 0.45);
    tooth.rotation.z = i % 2 ? Math.PI : 0;
    g.add(tooth);
  }
  // глаз
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: 0xc8f2ff, toneMapped: false }));
  eye.position.set(0.75, 0.35, 0.55);
  const eye2 = eye.clone(); eye2.position.z = -0.55;
  g.add(eye, eye2);
  // хвост и плавники
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.6, 1.1, 4), skin);
  tail.rotation.z = Math.PI / 2;
  tail.scale.z = 0.25;
  tail.position.x = -1.65;
  g.add(tail);
  // удочка с приманкой
  const pts = [new THREE.Vector3(0.4, 0.9, 0), new THREE.Vector3(0.9, 1.9, 0), new THREE.Vector3(1.8, 2.0, 0), new THREE.Vector3(2.2, 1.45, 0)];
  const rod = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.035, 5), skin);
  const lure = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshBasicMaterial({ color: 0x9dffea, toneMapped: false }));
  lure.position.copy(pts[3]);
  g.add(rod, lure);
  g.userData = { tail, lure };
  return g;
}

// ---------- Сифонофора: цепочка светящихся бусин ----------
export function createSiphonophore(n = 26, hue = 0.82) {
  const g = new THREE.Group();
  const m = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(hue, 1, 0.62), toneMapped: false, transparent: true, opacity: 0.9 });
  const geo = new THREE.SphereGeometry(0.16, 8, 6);
  const beads = [];
  for (let i = 0; i < n; i++) {
    const b = new THREE.Mesh(geo, m);
    g.add(b);
    beads.push(b);
  }
  g.userData = { beads, phase: Math.random() * 6 };
  return g;
}
export function animateSiphonophore(s, t) {
  const { beads, phase } = s.userData;
  beads.forEach((b, i) => {
    b.position.set(i * 0.5, Math.sin(t * 0.8 + i * 0.35 + phase) * 0.9, Math.cos(t * 0.6 + i * 0.25) * 0.5);
    const f = 0.6 + 0.4 * Math.sin(t * 4 - i * 0.5);
    b.scale.setScalar(f);
  });
}

// ---------- Затонувший корабль ----------
export function createWreck() {
  const g = new THREE.Group();
  const rust = new THREE.MeshStandardMaterial({ color: 0x4a3a30, roughness: 0.95, metalness: 0.2 });
  const rust2 = new THREE.MeshStandardMaterial({ color: 0x5d4636, roughness: 0.9, metalness: 0.2 });
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-9, 2.2); hullShape.lineTo(9, 2.2); hullShape.lineTo(11, 3.2); hullShape.lineTo(8.5, -0.8);
  hullShape.lineTo(-8, -0.8); hullShape.lineTo(-9.5, 2.2);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 4.4, bevelEnabled: false });
  hullGeo.translate(0, 0, -2.2);
  const h = new THREE.Mesh(hullGeo, rust);
  g.add(h);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(6, 2.2, 3.4), rust2);
  deck.position.set(-3.5, 3.3, 0);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(3, 1.6, 3), rust2);
  bridge.position.set(-4.2, 5.2, 0);
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 3, 12), rust);
  funnel.position.set(0.5, 4.6, 0);
  funnel.rotation.z = -0.25;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 7, 6), rust);
  mast.position.set(5.5, 4.8, 0);
  mast.rotation.z = 0.5;
  g.add(deck, bridge, funnel, mast);
  // тёмные окна мостика
  const winM = new THREE.MeshBasicMaterial({ color: 0x050505 });
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.5), winM);
    w.position.set(-5.2 + i * 0.7, 5.4, 1.51);
    g.add(w);
  }
  // пробоина
  const hole = new THREE.Mesh(new THREE.CircleGeometry(1.1, 9), winM);
  hole.position.set(2.5, 0.6, 2.21);
  g.add(hole);
  g.rotation.z = 0.12;
  g.rotation.x = -0.18;
  return g;
}

// ---------- Скелет кита ----------
export function createWhaleBones() {
  const g = new THREE.Group();
  const bone = new THREE.MeshStandardMaterial({ color: 0xd9d2bf, roughness: 0.8 });
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 10), bone);
  skull.scale.set(2.2, 0.7, 1);
  skull.position.x = 8;
  g.add(skull);
  for (let i = 0; i < 24; i++) {
    const x = 6 - i * 0.6;
    const vert = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, 0.5), bone);
    vert.position.set(x, 0.3 + Math.sin(i * 0.3) * 0.15, 0);
    g.add(vert);
    if (i < 14) {
      for (const s of [1, -1]) {
        const rib = new THREE.Mesh(new THREE.TorusGeometry(1.6 - i * 0.05, 0.07, 5, 12, Math.PI * 0.6), bone);
        rib.position.set(x, 0.3, 0);
        rib.rotation.y = s > 0 ? 0 : Math.PI;
        rib.rotation.x = Math.PI / 2;
        rib.rotation.z = -0.3;
        g.add(rib);
      }
    }
  }
  return g;
}

// ---------- Чёрный курильщик (гидротермальный источник) ----------
export function createVent() {
  const g = new THREE.Group();
  const rock = new THREE.MeshStandardMaterial({ color: 0x24201e, roughness: 1, flatShading: true });
  const chimneys = [];
  for (const [x, z, h, r] of [[0, 0, 7, 1.1], [2.2, 1, 4.5, 0.8], [-1.8, -0.6, 3.5, 0.7]]) {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r, h, 7, 4), rock);
    const p = c.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) + Math.sin(p.getY(i) * 2.1 + x) * 0.15);
    c.geometry.computeVertexNormals();
    c.position.set(x, h / 2, z);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(r * 0.45, 10), new THREE.MeshBasicMaterial({ color: 0xff6a1a, toneMapped: false }));
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(x, h + 0.02, z);
    g.add(c, glow);
    chimneys.push(new THREE.Vector3(x, h, z));
  }
  g.userData = { chimneys };
  return g;
}

// ---------- Камни для уступов ----------
export function rockGeometry(seed = 1) {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.attributes.position;
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < p.count; i++) {
    const k = 0.75 + rnd() * 0.5;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.7, p.getZ(i) * k);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------- Кораллы и водоросли (мелководье) ----------
export function createCoral(seed = 1) {
  const g = new THREE.Group();
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const cols = [0xff6f61, 0xffa94d, 0xd65db1, 0x4ecdc4, 0xffd166];
  for (let i = 0; i < 6; i++) {
    const col = cols[Math.floor(rnd() * cols.length)];
    const m = new THREE.MeshStandardMaterial({ color: col, roughness: 0.8 });
    if (rnd() < 0.5) {
      // ветвистый коралл
      const br = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const c = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 1 + rnd(), 5), m);
        c.position.y = 0.5;
        c.rotation.set((rnd() - 0.5) * 1.2, 0, (rnd() - 0.5) * 1.2);
        br.add(c);
      }
      br.position.set((rnd() - 0.5) * 4, 0, (rnd() - 0.5) * 2);
      g.add(br);
    } else {
      // коралл-мозг / губка
      const b = new THREE.Mesh(new THREE.SphereGeometry(0.4 + rnd() * 0.5, 10, 8), m);
      b.scale.y = 0.6;
      b.position.set((rnd() - 0.5) * 4, 0.2, (rnd() - 0.5) * 2);
      g.add(b);
    }
  }
  // водоросли
  const kelpM = new THREE.MeshStandardMaterial({ color: 0x3f8f3a, roughness: 0.8, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) {
    const h = 3 + rnd() * 4;
    const k = new THREE.Mesh(new THREE.PlaneGeometry(0.35, h, 1, 8), kelpM);
    const p = k.geometry.attributes.position;
    for (let j = 0; j < p.count; j++) p.setX(j, p.getX(j) + Math.sin((p.getY(j) + h / 2) * 1.3) * 0.25);
    k.position.set((rnd() - 0.5) * 4, h / 2, (rnd() - 0.5) * 2);
    k.rotation.y = rnd() * 3;
    g.add(k);
  }
  return g;
}
