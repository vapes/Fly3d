// Модели «Глубины»: жёлтая подлодка и обитатели глубин. Всё строится из примитивов, без файлов.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const MAT = {
  hull: new THREE.MeshStandardMaterial({ color: 0xffbf12, roughness: 0.42, metalness: 0.25 }),
  hullDark: new THREE.MeshStandardMaterial({ color: 0xd99a00, roughness: 0.5, metalness: 0.25 }),
  black: new THREE.MeshStandardMaterial({ color: 0x1b1d22, roughness: 0.6, metalness: 0.3 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.35, metalness: 0.85 }),
  brass: new THREE.MeshStandardMaterial({ color: 0xc8963e, roughness: 0.3, metalness: 0.9 }),
  porthole: new THREE.MeshStandardMaterial({ color: 0x331a00, emissive: 0xffb35a, emissiveIntensity: 3.6, roughness: 0.1 }),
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

// ---------- Акула ----------
// Нос в +x. Три звена (голова, хвостовой стебель, хвост) машут вбок; окраска — тёмная спина, белое брюхо.
const SHARK_DARK = new THREE.Color(0x46525e), SHARK_BELLY = new THREE.Color(0xa9b2ba);
function sharkLathe(prof, flat = 0.82) {
  const geo = new THREE.LatheGeometry(new THREE.SplineCurve(prof.map(([r, h]) => new THREE.Vector2(r, h))).getPoints(24), 20);
  geo.rotateZ(-Math.PI / 2);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i), r = Math.hypot(y, z) || 1;
    p.setZ(i, z * flat);
    const k = THREE.MathUtils.smoothstep(y / r, -0.45, 0.05);
    c.copy(SHARK_BELLY).lerp(SHARK_DARK, k);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}
function finGeo(pts) {
  const sh = new THREE.Shape();
  sh.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) sh.lineTo(x, y);
  return new THREE.ShapeGeometry(sh);
}
export function createShark({ tint = 0x46525e, scale = 1 } = {}) {
  SHARK_DARK.setHex(tint);
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 });
  const finM = new THREE.MeshStandardMaterial({ color: tint, roughness: 0.6, side: THREE.DoubleSide });
  const g = new THREE.Group();
  g.rotation.order = 'YZX';
  // голова и туловище (тоже чуть покачиваются — акула плывёт всем телом)
  const fr = new THREE.Group();
  g.add(fr);
  const front = new THREE.Mesh(sharkLathe([[0.42, -0.6], [0.55, 0.2], [0.52, 1.0], [0.38, 1.7], [0.2, 2.15], [0.001, 2.4]]), skin);
  fr.add(front);
  const dorsal = new THREE.Mesh(finGeo([[0.55, 0], [-0.25, 0], [-0.35, 0.85]]), finM);
  dorsal.position.set(0, 0.48, 0);
  const pecL = new THREE.Mesh(finGeo([[0.35, 0], [-0.35, 0], [-0.6, -0.75]]), finM);
  pecL.rotation.x = -1.1; pecL.position.set(0.8, -0.28, 0.35);
  const pecR = pecL.clone(); pecR.rotation.x = Math.PI + 1.1; pecR.position.z = -0.35;
  const eyeM = new THREE.MeshBasicMaterial({ color: 0x050505 });
  const eyeL = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), eyeM); eyeL.position.set(1.75, 0.1, 0.24);
  const eyeR = eyeL.clone(); eyeR.position.z = -0.24;
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 4, 12, Math.PI * 0.9), eyeM);
  mouth.rotation.set(Math.PI / 2, 0, Math.PI * 0.55); mouth.position.set(1.72, -0.22, 0);
  fr.add(dorsal, pecL, pecR, eyeL, eyeR, mouth);
  for (const s of [1, -1]) for (let i = 0; i < 5; i++) {
    const gill = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.26, 0.01), eyeM);
    gill.position.set(1.25 - i * 0.1, -0.02, s * 0.38);
    fr.add(gill);
  }
  // хвостовой стебель
  const rear = new THREE.Group();
  rear.position.x = -0.6;
  const stem = new THREE.Mesh(sharkLathe([[0.12, -1.45], [0.18, -1.2], [0.32, -0.6], [0.42, 0], [0.5, 0.4]]), skin);
  const fin2 = new THREE.Mesh(finGeo([[0.15, 0], [-0.2, 0], [-0.25, 0.3]]), finM);
  fin2.position.set(-0.75, 0.2, 0);
  const anal = new THREE.Mesh(finGeo([[0.15, 0], [-0.2, 0], [-0.25, -0.25]]), finM);
  anal.position.set(-0.8, -0.17, 0);
  rear.add(stem, fin2, anal);
  // хвост: верхняя лопасть больше нижней
  const tail = new THREE.Group();
  tail.position.x = -1.4;
  const lobes = new THREE.Mesh(finGeo([[0.1, 0], [-0.55, 1.05], [-0.75, 1.0], [-0.25, 0.05], [-0.55, -0.6], [-0.4, -0.62], [0.05, -0.05]]), finM);
  tail.add(lobes);
  rear.add(tail);
  g.add(rear);
  g.scale.setScalar(scale);
  g.userData = { rear, tail, front: fr, ph: Math.random() * 6 };
  return g;
}
export function animateShark(sh, t, speed = 1) {
  const { rear, tail, ph } = sh.userData;
  const w = t * 5.5 * speed + ph;
  rear.rotation.y = Math.sin(w) * 0.22;
  tail.rotation.y = Math.sin(w - 0.9) * 0.4;
  if (sh.userData.front) sh.userData.front.rotation.y = Math.sin(w + 1.2) * 0.06;
}

// ---------- Гигантский кальмар ----------
// Мантия смотрит в +x, щупальца тянутся в −x. Плывёт рывками: мантия сжимается — выстрел водой.
export function createSquid(scale = 1) {
  const g = new THREE.Group();
  const skinM = new THREE.MeshStandardMaterial({ color: 0xa8382a, roughness: 0.5, metalness: 0.05, emissive: 0x5a140e, emissiveIntensity: 1 });
  const mantleGeo = new THREE.LatheGeometry(new THREE.SplineCurve([[0.001, 3.2], [0.3, 2.9], [0.6, 2.0], [0.72, 1.0], [0.68, 0.2], [0.55, 0]].map(([r, h]) => new THREE.Vector2(r, h))).getPoints(24), 20);
  mantleGeo.rotateZ(-Math.PI / 2);
  const mantle = new THREE.Mesh(mantleGeo, skinM);
  g.add(mantle);
  // ромбовидный плавник на кончике мантии
  const fin = new THREE.Mesh(finGeo([[3.3, 0], [2.3, 0.9], [1.9, 0], [2.3, -0.9]]), new THREE.MeshStandardMaterial({ color: 0x7a2a20, roughness: 0.6, side: THREE.DoubleSide, emissive: 0x1a0504 }));
  fin.rotation.x = Math.PI / 2;
  g.add(fin);
  // голова и огромные глаза
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), skinM);
  head.scale.set(1.1, 0.9, 1);
  head.position.x = -0.35;
  g.add(head);
  const eyeWhite = new THREE.MeshStandardMaterial({ color: 0xd8e6ea, roughness: 0.2, emissive: 0x3a5a66, emissiveIntensity: 0.6 });
  const pupilM = new THREE.MeshBasicMaterial({ color: 0x020202 });
  const glowM = new THREE.MeshBasicMaterial({ color: 0x5ff0ff, toneMapped: false });
  for (const s of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.24, 14, 10), eyeWhite);
    eye.position.set(-0.3, 0.12, s * 0.45);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), pupilM);
    pupil.position.set(-0.3, 0.12, s * 0.6);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.025, 6, 20), glowM);
    ring.position.set(-0.3, 0.12, s * 0.55);
    g.add(eye, pupil, ring);
  }
  // светящиеся точки-фотофоры на мантии
  const dotGeo = new THREE.SphereGeometry(0.05, 6, 4);
  for (let i = 0; i < 14; i++) {
    const a = Math.random() * Math.PI * 2, x = 0.3 + Math.random() * 2.2;
    const r = 0.7 - Math.max(0, x - 1.5) * 0.25;
    const d = new THREE.Mesh(dotGeo, glowM);
    d.position.set(x, Math.cos(a) * r, Math.sin(a) * r);
    mantle.add(d); // точки дышат вместе с мантией
  }
  // 8 рук и 2 длинных ловчих щупальца с булавами
  const arms = [];
  for (let i = 0; i < 10; i++) {
    const long = i >= 8;
    const L = long ? 6.5 : 2.8;
    const geo = new THREE.CylinderGeometry(0.02, long ? 0.07 : 0.13, L, 6, long ? 26 : 14);
    geo.translate(0, -L / 2, 0);
    geo.rotateZ(-Math.PI / 2); // основание в 0, кончик в −x
    if (long) {
      // булава на конце
      const p = geo.attributes.position;
      for (let k = 0; k < p.count; k++) {
        const u = -p.getX(k) / L;
        const club = u > 0.82 ? 1 + 1.6 * Math.sin(((u - 0.82) / 0.18) * Math.PI) : 1;
        p.setY(k, p.getY(k) * club); p.setZ(k, p.getZ(k) * club);
      }
    }
    const arm = new THREE.Mesh(geo, skinM);
    const a = (i / 8) * Math.PI * 2;
    const r = long ? 0.15 : 0.32;
    arm.position.set(-0.75, long ? (i === 8 ? 0.12 : -0.12) : Math.cos(a) * r, long ? 0 : Math.sin(a) * r);
    arm.userData = { base: geo.attributes.position.array.slice(), L, a: long ? (i === 8 ? 0.3 : -0.3) : a, long, ph: Math.random() * 6 };
    g.add(arm);
    arms.push(arm);
  }
  g.scale.setScalar(scale);
  g.userData = { mantle, arms };
  return g;
}
// pulse 0..1 — фаза выстрела водой (1 — мантия сжата, руки собраны)
export function animateSquid(sq, t, pulse) {
  const { mantle, arms } = sq.userData;
  mantle.scale.set(1, 1 - pulse * 0.16, 1 - pulse * 0.16);
  for (const arm of arms) {
    const { base, L, a, long, ph } = arm.userData;
    const p = arm.geometry.attributes.position;
    const spread = (long ? 0.25 : 0.9) * (1 - pulse * 0.8);
    const cy = Math.cos(a), cz = Math.sin(a);
    for (let k = 0; k < p.count; k++) {
      const x = base[k * 3], u = -x / L;
      const wave = Math.sin(t * (long ? 1.6 : 2.4) - u * 5 + ph) * u * u * (long ? 1.3 : 0.7);
      const curl = Math.sin(t * 0.9 + ph) * u * u * u * (long ? 0.8 : 0.5);
      p.setXYZ(k,
        x * (1 - pulse * 0.05),
        base[k * 3 + 1] + cy * spread * u + wave * cy + curl,
        base[k * 3 + 2] + cz * spread * u + wave * cz * 0.6 - curl * cy);
    }
    p.needsUpdate = true;
    arm.geometry.computeVertexNormals();
  }
}

// ---------- Китообразные: дельфин, касатка, кашалот ----------
// Нос в +x. Хвостовой стебель и лопасти хвоста машут вверх-вниз (как у настоящих китов).
function bodyLathe(prof, flat, colorFn) {
  const geo = new THREE.LatheGeometry(new THREE.SplineCurve(prof.map(([r, h]) => new THREE.Vector2(r, h))).getPoints(28), 22);
  geo.rotateZ(-Math.PI / 2);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), r = Math.hypot(y, z) || 1;
    p.setZ(i, z * flat);
    const c = colorFn(x, y / r, z / r);
    col.set([c.r, c.g, c.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}
function flukeMesh(span, len, mat) {
  const m = new THREE.Mesh(finGeo([[0.05, 0], [-len * 0.7, span], [-len, span * 0.92], [-len * 0.55, 0], [-len, -span * 0.92], [-len * 0.7, -span]]), mat);
  m.rotation.x = Math.PI / 2; // лопасти лежат горизонтально
  return m;
}
function cetacean({ front, rear, flat = 0.9, colorFn, finColor, fluke, dorsal, pecs, eye, rearAt = -0.4, extra = null, scale = 1, rough = 0.45 }) {
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: 0.05 });
  const finM = new THREE.MeshStandardMaterial({ color: finColor, roughness: rough, side: THREE.DoubleSide });
  const g = new THREE.Group();
  g.rotation.order = 'YZX';
  const body = new THREE.Group();
  g.add(body);
  body.add(new THREE.Mesh(bodyLathe(front, flat, colorFn), skin));
  if (dorsal) { const d = new THREE.Mesh(finGeo(dorsal.pts), finM); d.position.set(dorsal.x, dorsal.y, 0); body.add(d); }
  if (pecs) for (const s of [1, -1]) {
    const pf = new THREE.Mesh(finGeo(pecs.pts), finM);
    pf.position.set(pecs.x, pecs.y, s * pecs.z);
    pf.rotation.x = s * -1.2;
    pf.rotation.y = s * 0.3;
    body.add(pf);
  }
  if (eye) for (const s of [1, -1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(eye.r, 8, 6), new THREE.MeshBasicMaterial({ color: 0x050505 }));
    e.position.set(eye.x, eye.y, s * eye.z);
    body.add(e);
  }
  const rearG = new THREE.Group();
  rearG.position.x = rearAt;
  rearG.add(new THREE.Mesh(bodyLathe(rear, flat, (x, ny, nz) => colorFn(x + rearAt, ny, nz)), skin));
  const tail = new THREE.Group();
  tail.position.x = rear[0][1];
  tail.add(flukeMesh(fluke.span, fluke.len, finM));
  rearG.add(tail);
  body.add(rearG);
  if (extra) extra(body, skin, finM);
  g.scale.setScalar(scale);
  g.userData = { rear: rearG, tail, body, ph: Math.random() * 6 };
  return g;
}
export function animateCetacean(o, t, speed = 1) {
  const { rear, tail, body, ph } = o.userData;
  const w = t * 3.2 * speed + ph;
  rear.rotation.z = Math.sin(w) * 0.16;
  tail.rotation.z = Math.sin(w - 1.0) * 0.32;
  body.rotation.z = Math.sin(w + 0.8) * 0.03;
}
const C = (hex) => new THREE.Color(hex);
const mix = (a, b, k) => a.clone().lerp(b, Math.min(1, Math.max(0, k)));

export function createDolphin(scale = 1) {
  const back = C(0x56636f), belly = C(0xd5dadf);
  return cetacean({
    front: [[0.3, -0.4], [0.42, 0.2], [0.45, 0.6], [0.4, 0.95], [0.33, 1.15], [0.13, 1.3], [0.07, 1.58], [0.001, 1.64]],
    rear: [[0.06, -1.25], [0.12, -1.0], [0.24, -0.5], [0.33, 0], [0.38, 0.3]],
    flat: 0.88,
    colorFn: (x, ny) => mix(belly, back, THREE.MathUtils.smoothstep(ny, -0.5, 0.15)),
    finColor: 0x56636f,
    fluke: { span: 0.45, len: 0.42 },
    dorsal: { x: -0.05, y: 0.38, pts: [[0.25, 0], [-0.2, 0], [-0.32, 0.4], [-0.1, 0.22]] },
    pecs: { x: 0.6, y: -0.22, z: 0.3, pts: [[0.12, 0], [-0.12, 0], [-0.3, -0.32]] },
    eye: { r: 0.035, x: 1.05, y: 0.06, z: 0.3 },
    scale,
  });
}

export function createOrca(scale = 2) {
  const black = C(0x101215), white = C(0xf2f3f0), saddle = C(0x6e7378);
  return cetacean({
    front: [[0.42, -0.4], [0.56, 0.3], [0.58, 0.8], [0.52, 1.2], [0.38, 1.5], [0.18, 1.66], [0.001, 1.72]],
    rear: [[0.07, -1.3], [0.14, -1.05], [0.3, -0.5], [0.42, 0], [0.45, 0.3]],
    flat: 0.9,
    colorFn: (x, ny, nz) => {
      if (ny < -0.5 && x > -0.9 && x < 1.55) return white.clone();                    // белое брюхо
      if (x > 0.85 && x < 1.3 && ny > -0.05 && ny < 0.5 && Math.abs(nz) > 0.6) return white.clone(); // пятно за глазом
      if (ny > 0.75 && x > -0.75 && x < -0.15) return saddle.clone();                // серое «седло»
      return black.clone();
    },
    finColor: 0x101215,
    fluke: { span: 0.55, len: 0.45 },
    dorsal: { x: 0.25, y: 0.52, pts: [[0.25, 0], [-0.25, 0], [-0.08, 1.0]] },
    pecs: { x: 0.85, y: -0.35, z: 0.38, pts: [[0.12, 0], [-0.14, 0], [-0.22, -0.42], [0.02, -0.4]] },
    eye: { r: 0.04, x: 1.25, y: 0.05, z: 0.4 },
    scale,
  });
}

export function createSpermWhale(scale = 2.4) {
  const skin = C(0x4a4642), scar = C(0x8a847c);
  return cetacean({
    // огромная тупая голова — треть длины тела
    front: [[0.9, -0.5], [1.12, 0.5], [1.18, 1.5], [1.15, 2.4], [1.1, 3.0], [0.98, 3.28], [0.55, 3.4], [0.001, 3.42]],
    rear: [[0.1, -2.6], [0.2, -2.2], [0.48, -1.2], [0.78, -0.3], [0.92, 0.1]],
    flat: 0.78,
    colorFn: (x, ny, nz) => {
      const n = Math.sin(x * 13.1 + nz * 7.3) * Math.sin(x * 5.7 - ny * 9.1);
      return n > 0.82 ? scar.clone() : skin.clone().multiplyScalar(0.92 + 0.08 * Math.sin(x * 3 + ny * 4));
    },
    finColor: 0x433f3b,
    fluke: { span: 1.25, len: 0.95 },
    dorsal: { x: -0.8, y: 0.8, pts: [[0.4, 0], [-0.4, 0], [-0.2, 0.28]] },
    pecs: { x: 1.4, y: -0.75, z: 0.7, pts: [[0.18, 0], [-0.18, 0], [-0.3, -0.45]] },
    eye: { r: 0.06, x: 1.75, y: -0.5, z: 0.82 },
    rearAt: -0.5,
    rough: 0.7,
    extra: (body) => {
      // узкая нижняя челюсть с зубами
      const jaw = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 1.9, 4, 10), new THREE.MeshStandardMaterial({ color: 0xcfcac0, roughness: 0.6 }));
      jaw.rotation.z = Math.PI / 2;
      jaw.position.set(2.25, -0.95, 0);
      body.add(jaw);
      const toothM = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.3 });
      for (let i = 0; i < 8; i++) for (const s of [1, -1]) {
        const tooth = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.12, 5), toothM);
        tooth.position.set(1.6 + i * 0.22, -0.82, s * 0.08);
        body.add(tooth);
      }
    },
    scale,
  });
}
