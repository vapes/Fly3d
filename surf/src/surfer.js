// Серфер: модель человека со скелетом (CC BY, см. README). Суставы — точки: позы задают таз, грудь и кисти,
// колени и локти считает двухзвенная IK, затем кости модели доворачиваются к этим точкам.
// При падении те же точки становятся верле-куклой. Оси доски: x — к носу, y — вверх, z — вправо (к камере).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), UP = V(0, 1, 0);
const SCALE = 0.95, DECK = 0.062;

// pelvis, chest — точки; yaw — поворот плеч; hf/hb — кисти передней и задней руки; look — куда голова
const POSES = {
  cruise: { pelvis: [-0.08, 0.78, -0.1], chest: [0.04, 1.24, 0.1], yaw: 0.4, hf: [0.6, 1.02, 0.34], hb: [-0.58, 1.06, 0.12], look: 0.95 },
  low: { pelvis: [-0.1, 0.56, -0.2], chest: [0.08, 0.95, 0.12], yaw: 0.55, hf: [0.68, 0.82, 0.36], hb: [-0.5, 0.78, 0.34], look: 1.0 },
  coil: { pelvis: [-0.12, 0.47, -0.24], chest: [0.1, 0.84, 0.1], yaw: 0.8, hf: [0.6, 0.9, 0.3], hb: [-0.52, 0.86, -0.1], look: 1.15 },
  snap: { pelvis: [-0.16, 0.62, -0.14], chest: [-0.04, 1.06, 0.12], yaw: -0.4, hf: [0.42, 1.1, 0.6], hb: [-0.7, 1.22, 0.05], look: 0.25 },
  grab: { pelvis: [-0.04, 0.45, -0.2], chest: [0.02, 0.8, 0.14], yaw: 0.1, hf: [0.52, 1.18, 0.35], hb: [-0.12, 0.14, 0.34], look: 0.6 },
  float: { pelvis: [-0.02, 0.62, -0.12], chest: [0.02, 1.08, 0.08], yaw: 0.1, hf: [0.64, 1.22, 0.24], hb: [-0.66, 1.2, 0.15], look: 0.5 },
  tube: { pelvis: [-0.16, 0.42, -0.2], chest: [0.08, 0.76, 0.1], yaw: 0.7, hf: [0.66, 0.68, 0.36], hb: [-0.42, 0.9, -0.42], look: 1.2 },
  land: { pelvis: [-0.08, 0.42, -0.22], chest: [0.06, 0.78, 0.16], yaw: 0.3, hf: [0.66, 0.9, 0.35], hb: [-0.62, 0.92, 0.25], look: 0.9 },
  joy: { pelvis: [-0.06, 0.8, -0.06], chest: [-0.02, 1.28, 0.02], yaw: 0.2, hf: [0.42, 1.95, 0.16], hb: [-0.5, 1.72, 0.12], look: 0.3 },
};
const KEYS = ['pelvis', 'chest', 'hf', 'hb'];

// ---------- доска ----------
function boardTexture() {
  const W = 2048, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#ece6d6'; g.fillRect(0, 0, W, H);
  const band = (x, w, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + w, 0); g.lineTo(x + w - 170, H); g.lineTo(x - 170, H); g.fill(); };
  band(1420, 120, '#b8361f'); band(1566, 34, '#1d2c3a'); band(300, 60, '#b8361f');
  // стрингер — деревянная рейка
  for (let y = -5; y < 5; y++) { g.fillStyle = `rgb(${120 + Math.random() * 30},${82 + Math.random() * 20},${48})`; g.fillRect(0, H / 2 + y, W, 1); }
  g.fillStyle = '#1d2c3a'; g.font = '700 92px Oswald, sans-serif'; g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillText('IX', 1240, H / 2 - 92);
  // воск под ногами, пожелтение, царапины
  for (let i = 0; i < 9000; i++) { const x = 420 + Math.random() * 920, y = 60 + Math.random() * 392; g.fillStyle = `rgba(255,253,244,${Math.random() * 0.22})`; g.beginPath(); g.arc(x, y, 1 + Math.random() * 4, 0, 7); g.fill(); }
  for (let i = 0; i < 260; i++) { g.strokeStyle = `rgba(70,60,45,${Math.random() * 0.12})`; g.lineWidth = 0.6 + Math.random(); const x = Math.random() * W, y = Math.random() * H; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (Math.random() - 0.5) * 130, y + (Math.random() - 0.5) * 30); g.stroke(); }
  const v = g.createLinearGradient(0, 0, 0, H); v.addColorStop(0, 'rgba(120,95,50,.22)'); v.addColorStop(0.2, 'rgba(120,95,50,0)'); v.addColorStop(0.8, 'rgba(120,95,50,0)'); v.addColorStop(1, 'rgba(120,95,50,.22)'); g.fillStyle = v; g.fillRect(0, 0, W, H);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function buildBoard() {
  const g = new THREE.Group(), L = 1.9, n = 72, k = 24, pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = (t - 0.5) * L;
    const w = Math.max(0.002, 0.245 * Math.min(1, (t / 0.2 + 0.2) ** 0.55) * Math.max(0, 1 - Math.max(0, (t - 0.42) / 0.58) ** 2.4) ** 0.75);
    const rock = 0.14 * Math.max(0, (t - 0.5) / 0.5) ** 2.6 + 0.04 * Math.max(0, (0.3 - t) / 0.3) ** 2;
    const th = 0.03 * Math.min(1, 5 * Math.min(t + 0.05, 1.02 - t));
    for (let j = 0; j < k; j++) {
      const a = j / k * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(x, Math.sign(s) * Math.abs(s) ** 0.8 * th + rock + 0.03, c * w); uv.push(t, 0.5 + c * w / 0.5);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) { const a = i * k + j, b = i * k + (j + 1) % k; idx.push(a, b, a + k, b, b + k, a + k); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx); geo.computeVertexNormals();
  const pad = new THREE.Shape(); pad.moveTo(-0.15, -0.13); pad.quadraticCurveTo(-0.17, 0, -0.15, 0.13); pad.lineTo(0.12, 0.155); pad.quadraticCurveTo(0.17, 0, 0.12, -0.155);
  const fs = new THREE.Shape(); fs.moveTo(0, 0); fs.quadraticCurveTo(-0.05, -0.09, -0.14, -0.13); fs.quadraticCurveTo(-0.1, -0.05, -0.11, 0);
  const fin = new THREE.ExtrudeGeometry(fs, { depth: 0.006, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2 });
  g.add(
    new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map: boardTexture(), roughness: 0.32, clearcoat: 0.8, clearcoatRoughness: 0.12, side: THREE.DoubleSide })),
    new THREE.Mesh(new THREE.ExtrudeGeometry(pad, { depth: 0.006, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(-0.7, 0.068, 0), new THREE.MeshStandardMaterial({ color: 0x1b1f22, roughness: 0.9 })),
    new THREE.Mesh(mergeGeometries([[-0.76, -0.003], [-0.6, -0.16], [-0.6, 0.155]].map(([x, z]) => fin.clone().translate(x, 0.02, z))), new THREE.MeshPhysicalMaterial({ color: 0x20262b, roughness: 0.25, clearcoat: 0.6 })),
  );
  return g;
}

// ---------- материалы модели ----------
// Короткий гидрокостюм надет прямо на тело: граница считается по координатам в исходной позе
const SUIT_V = `attribute vec3 aBind; varying vec3 vB;
float suitD(vec3 p) { // > 0 внутри костюма, метры до края
  float neck = 1.435 - p.y - max(0.0, 0.11 - abs(p.x)) * 0.25;
  float leg = p.y - 0.53, arm = 0.40 - abs(p.x);
  return min(min(neck + step(0.16, abs(p.x)) * 1.0, leg), arm); }`;
function suit(m) {
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${SUIT_V}`)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vB = aBind; transformed += normalize(objectNormal) * uThick * smoothstep(-0.004, 0.008, suitD(aBind));').replace('void main() {', 'uniform float uThick;\nvoid main() {');
    s.uniforms.uThick = m.userData.thick;
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${SUIT_V.replace('attribute vec3 aBind; ', '')}\nfloat gSuit;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
  float sd = suitD(vB); gSuit = smoothstep(-0.0015, 0.0015, sd);
  float panel = (1.0 - smoothstep(0.0, 0.004, abs(abs(vB.x) - 0.125 + 0.05 * smoothstep(1.0, 1.4, vB.y)))) * step(0.75, vB.y) * step(vB.y, 1.42) * 0.6;
  float side = smoothstep(0.122, 0.128, abs(vB.x) + 0.05 * smoothstep(1.0, 1.4, vB.y)) * step(0.75, vB.y);
  vec3 neo = mix(vec3(0.010, 0.012, 0.015), vec3(0.012, 0.055, 0.075), side);
  neo = mix(neo, vec3(0.05), panel); neo = mix(neo, vec3(0.42, 0.06, 0.02), (1.0 - smoothstep(0.0, 0.002, abs(sd - 0.014) - 0.004)));
  diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.45, smoothstep(-0.02, 0.0, sd)), neo, gSuit);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.48, gSuit);');
    if (m.normalMap) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n normal = normalize(mix(normal, nonPerturbedNormal, gSuit * 0.65));');
  };
}

const PTS = ['pelvis', 'chest', 'head', 'hipF', 'hipB', 'knF', 'knB', 'ftF', 'ftB', 'shF', 'shB', 'elF', 'elB', 'haF', 'haB'];
const LINKS = [['pelvis', 'chest'], ['chest', 'head'], ['pelvis', 'hipF'], ['pelvis', 'hipB'], ['hipF', 'hipB'], ['hipF', 'knF'], ['knF', 'ftF'], ['hipB', 'knB'], ['knB', 'ftB'],
  ['chest', 'shF'], ['chest', 'shB'], ['shF', 'shB'], ['shF', 'pelvis'], ['shB', 'pelvis'], ['shF', 'hipF'], ['shB', 'hipB'], ['shF', 'elF'], ['elF', 'haF'], ['shB', 'elB'], ['elB', 'haB'], ['shF', 'head'], ['shB', 'head']];

// Базис по двум направлениям: x — вдоль a, y — b с поправкой на перпендикулярность
const basis = (a, b, out = Q()) => { const x = V().copy(a).normalize(), y = V().copy(b).addScaledVector(x, -b.dot(x)).normalize(); return out.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y))); };
// Анатомический базис: x — влево, y — вверх, z — вперёд
const anat = (left, up) => { const y = V().copy(up).normalize(), x = V().copy(left).addScaledVector(y, -left.dot(y)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, V().crossVectors(x, y))); };

export class Surfer {
  constructor() {
    this.group = new THREE.Group();
    this.pos = V(); this.quat = Q();                 // доска
    this.body = Q();                                 // тело относительно доски
    this.boardSpin = Q(); this.boardLift = 0;        // доска крутится отдельно (кикфлип)
    this.pose = this.copy(POSES.cruise); this.target = 'cruise';
    this.wobble = 0; this.t = 0; this.doll = null;
    this.p = Object.fromEntries(PTS.map((k) => [k, V()]));
    this.board = buildBoard(); this.group.add(this.board);
    this.lookDir = V(0, 0, 1); this.palm = { F: V(0, -1, 0), B: V(0, -1, 0) }; this.hinge = { F: V(0, -1, 0), B: V(0, 1, 0) };
  }
  async load() {
    const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(new URL('../assets/man.glb', import.meta.url).href);
    const B = this.b = {}, model = this.model = scene; model.scale.setScalar(SCALE); model.updateMatrixWorld(true);
    scene.traverse((o) => { if (o.isBone) B[o.name.replace(/^CC_Base_/, '').replace(/_0\d*$/, '')] = o; });
    this.bind = {}; this.bp = {};
    for (const k in B) { this.bind[k] = B[k].getWorldQuaternion(Q()); this.bp[k] = B[k].getWorldPosition(V()); }
    const thick = { value: 0.004 }, v = V();
    scene.traverse((o) => {
      if (!o.isSkinnedMesh) return;
      o.frustumCulled = false; o.castShadow = o.receiveShadow = true;
      const n = o.geometry.attributes.position.count, a = new Float32Array(n * 3), name = o.material.name;
      for (let i = 0; i < n; i++) { v.fromBufferAttribute(o.geometry.attributes.position, i); o.applyBoneTransform(i, v); v.applyMatrix4(o.matrixWorld).divideScalar(SCALE).toArray(a, i * 3); }
      o.geometry.setAttribute('aBind', new THREE.BufferAttribute(a, 3));
      const src = o.material;
      if (/Skin|Nails/.test(name)) {
        const m = o.material = new THREE.MeshPhysicalMaterial({ name, map: src.map, normalMap: src.normalMap, normalScale: src.normalScale, color: 0xf0c8a6, roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.3 });
        m.userData.thick = thick; if (/Body|Arm|Leg/.test(name)) suit(m);
        if (/Body|Arm|Leg/.test(name)) {           // толщина в единицах сетки
          const s = V(); o.matrixWorld.decompose(V(), Q(), s); const bs = V(); o.skeleton.bones[4].matrixWorld.clone().multiply(o.skeleton.boneInverses[4]).multiply(o.bindMatrix).decompose(V(), Q(), bs); thick.value = 0.0045 / Math.abs(bs.x || s.x);
        }
      } else if (/Hair/.test(name)) o.material = new THREE.MeshPhysicalMaterial({ map: src.map, color: 0x9a8068, roughness: 0.38, side: THREE.DoubleSide, clearcoat: 0.3, clearcoatRoughness: 0.35 });
      else o.material = new THREE.MeshPhysicalMaterial({ color: 0x3a2c22, roughness: 0.12 });
    });
    const d = (a, b) => this.bp[a].distanceTo(this.bp[b]);
    this.leg = [d('L_Thigh', 'L_Calf'), d('L_Calf', 'L_Foot')]; this.arm = [d('L_Upperarm', 'L_Forearm'), d('L_Forearm', 'L_Hand')];
    this.ankle = this.bp.L_Foot.y + 0.1128 * SCALE;
    this.torsoLen = d('Hip', 'NeckTwist01');
    this.relaxHands();
    this.group.add(model);
    this.group.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  }
  // Расслабленная кисть: пальцы чуть согнуты и разведены
  relaxHands() {
    for (const s of ['L', 'R']) for (const f of ['Index', 'Mid', 'Ring', 'Pinky', 'Thumb']) for (const i of [1, 2, 3]) {
      const k = `${s}_${f}${i}`, b = this.b[k]; if (!b) continue;
      const dir = V().subVectors(this.bp[`${s}_${f}2`], this.bp[`${s}_${f}1`]).normalize(), ax = V().crossVectors(dir, V(0, -1, 0)).normalize();
      const ang = (f === 'Thumb' ? 0.08 : 0.14 + i * 0.09 + (f === 'Ring' || f === 'Pinky' ? 0.08 : 0));
      const w = Q().setFromAxisAngle(ax, ang).multiply(this.bind[k]);
      b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(w));
      // родителей намеренно не обновляем: сгиб каждой фаланги складывается с предыдущими
    }
  }
  copy(p) { return { pelvis: V(...p.pelvis), chest: V(...p.chest), hf: V(...p.hf), hb: V(...p.hb), yaw: p.yaw, look: p.look }; }
  reset() { this.doll = null; this.wobble = 0; this.boardLift = 0; this.boardSpin.identity(); this.pose = this.copy(POSES.cruise); this.target = 'cruise'; }

  update(dt, rate = 7) {
    this.t += dt;
    if (this.doll) { this.stepDoll(dt); this.trunkFromPoints(); } else this.solve(dt, rate);
    this.limbs();
  }

  // Довернуть кость: R — поворот из исходной позы в мире
  turn(name, R) {
    const b = this.b[name]; b.parent.updateWorldMatrix(false, false);
    b.quaternion.copy(b.parent.getWorldQuaternion(this._q ??= Q()).invert()).multiply(R).multiply(this.bind[name]);
    b.updateWorldMatrix(false, false);
  }
  trunk(pelvis, Rp, Rc, Rh) {
    const hip = this.b.Hip; hip.parent.updateWorldMatrix(true, false); hip.position.copy(hip.parent.worldToLocal(V().copy(pelvis)));
    this.turn('Hip', Rp); this.turn('Pelvis', Rp);
    this.turn('Waist', Q().slerpQuaternions(Rp, Rc, 0.35)); this.turn('Spine01', Q().slerpQuaternions(Rp, Rc, 0.7)); this.turn('Spine02', Rc);
    this.turn('NeckTwist01', Q().slerpQuaternions(Rc, Rh, 0.3)); this.turn('NeckTwist02', Q().slerpQuaternions(Rc, Rh, 0.6)); this.turn('Head', Rh);
  }
  joint(name, out) { return out.setFromMatrixPosition(this.b[name].matrixWorld); }
  clavicle(s, target) {                              // ключица тянется за рукой
    const k = s === 'L_' ? 'F' : 'B', base = this.Rc.clone();
    const rest = V().subVectors(this.bp[s + 'Upperarm'], this.bp[s + 'Clavicle']).applyQuaternion(base).normalize();
    const to = V().subVectors(target, this.joint(s + 'Clavicle', V())).normalize();
    this.turn(s + 'Clavicle', Q().slerp(Q().setFromUnitVectors(rest, to), 0.22).multiply(base));
    this.joint(s + 'Upperarm', this.p['sh' + k]);
  }

  solve(dt, rate) {
    const k = 1 - Math.exp(-dt * rate), T = POSES[this.target], P = this.pose, t = this.t, w = this.wobble;
    for (const key of KEYS) P[key].lerp(V(...T[key]), k);
    P.yaw += (T.yaw - P.yaw) * k; P.look += (T.look - P.look) * k;
    const p = this.p, br = Math.sin(t * 2.3) * 0.008;
    p.pelvis.copy(P.pelvis); p.chest.copy(P.chest); p.pelvis.y += br; p.chest.y += br * 1.5;
    // постоянная мелкая балансировка
    p.pelvis.z += Math.sin(t * 1.7) * 0.012; p.chest.x += Math.sin(t * 1.3 + 1) * 0.02;
    // потеря равновесия: таз и грудь ходят в разные стороны, руки мельницей
    p.pelvis.z += Math.sin(t * 7.3) * 0.08 * w; p.chest.z += Math.sin(t * 7.3 + 2.2) * 0.2 * w; p.chest.x += Math.sin(t * 5.1) * 0.14 * w;
    const hf = p.haF.copy(P.hf), hb = p.haB.copy(P.hb);
    hf.y += Math.sin(t * 2.9) * 0.025 + Math.sin(t * 9) * 0.28 * w; hf.z += Math.cos(t * 9) * 0.26 * w;
    hb.y += Math.cos(t * 2.5) * 0.025 + Math.sin(t * 9 + 2.6) * 0.28 * w; hb.z += Math.cos(t * 9 + 2.6) * 0.26 * w;
    const toWorld = (q) => q.applyQuaternion(this.body).applyQuaternion(this.quat).add(this.pos);
    for (const q of [p.pelvis, p.chest, hf, hb]) toWorld(q);

    const rot = this.quat.clone().multiply(this.body), up = V(0, 1, 0).applyQuaternion(rot);
    const spine = V().subVectors(p.chest, p.pelvis).normalize();
    const yawed = (a) => V(Math.cos(a), 0, -Math.sin(a)).applyQuaternion(rot);
    const Rp = anat(yawed(P.yaw * 0.45), V().copy(spine).lerp(up, 0.3)), Rc = this.Rc = anat(yawed(P.yaw), V().copy(spine).lerp(up, 0.12));
    this.lookDir = V(Math.sin(P.look), -0.1, Math.cos(P.look)).applyQuaternion(rot);
    const hUp = V().copy(spine).lerp(UP, 0.65).normalize(), hz = V().copy(this.lookDir).addScaledVector(hUp, -this.lookDir.dot(hUp)).normalize();
    const Rh = anat(V().crossVectors(hUp, hz), hUp);
    this.trunk(p.pelvis, Rp, Rc, Rh);
    this.joint('L_Thigh', p.hipF); this.joint('R_Thigh', p.hipB); this.joint('NeckTwist01', p.chest); this.joint('Head', p.head);
    this.clavicle('L_', hf); this.clavicle('R_', hb);

    // ступни стоят поперёк доски, передняя развёрнута к носу
    const foot = (x, a, out) => { const f = V(Math.sin(a), 0, Math.cos(a)); this['toe' + (x > 0 ? 'F' : 'B')] = f.clone().applyQuaternion(this.quat); return out.set(x, DECK + this.ankle, 0).addScaledVector(f, -0.07).applyQuaternion(this.quat).add(this.pos); };
    foot(0.36, 0.6, p.ftF); foot(-0.42, 0.12, p.ftB);
    const dirW = (x, y, z) => V(x, y, z).applyQuaternion(this.quat), face = V(0, 0, 1).applyQuaternion(Rc);
    ik(p.hipF, p.ftF, this.leg, dirW(0.75, 0.2, 1), p.knF); ik(p.hipB, p.ftB, this.leg, dirW(0.25, 0.1, 1), p.knB);
    ik(p.shF, p.haF, this.arm, dirW(0.05, -1, -0.1).addScaledVector(face, -0.6), p.elF); ik(p.shB, p.haB, this.arm, dirW(-0.05, -1, -0.1).addScaledVector(face, -0.6), p.elB);

    this.board.quaternion.copy(this.quat).multiply(this.boardSpin);
    this.board.position.copy(V(0, this.boardLift, 0).applyQuaternion(this.quat)).add(this.pos);
  }

  // ---------- падение ----------
  fall(vel, spin, heightAt) {
    const p = this.p, vv = {}, c = p.pelvis.clone();
    for (const k of PTS) vv[k] = V().subVectors(p[k], c).cross(spin).multiplyScalar(-1).add(vel);
    this.doll = { v: vv, len: LINKS.map(([a, b]) => p[a].distanceTo(p[b])), heightAt, bv: vel.clone().add(V(1.5, 3.4, 1.8)), bs: V(4, 2.5, 7), t: 0, wet: false };
  }
  stepDoll(dt) {
    const D = this.doll, p = this.p; D.t += dt;
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n, old = {}, d = V();
    for (let s = 0; s < n; s++) {
      for (const k of PTS) {
        const v = D.v[k], q = p[k]; old[k] = (old[k] || V()).copy(q);
        const depth = D.heightAt(q.x, q.z) + 0.2 - q.y;
        if (depth > 0) { if (k === 'pelvis') D.wet = true; v.multiplyScalar(Math.exp(-h * 3.5)); v.y += (-9.8 + Math.min(1, depth * 3) * (k === 'head' ? 70 : k === 'chest' ? 40 : 13)) * h; v.x -= 5 * h; v.z += (Math.sin(D.t * 5 + q.x * 3) * 4 + 3) * h; } else v.y -= 9.8 * h;
        q.addScaledVector(v, h);
      }
      for (let it = 0; it < 8; it++) {
        LINKS.forEach(([a, b], i) => { d.subVectors(p[b], p[a]); const l = d.length() || 1e-4; d.multiplyScalar((l - D.len[i]) / l / 2); p[a].add(d); p[b].sub(d); });
        // суставы не складываются внутрь тела
        for (const [a, b, m] of [['hipF', 'ftF', 0.42], ['hipB', 'ftB', 0.42], ['shF', 'haF', 0.24], ['shB', 'haB', 0.24], ['knF', 'knB', 0.2], ['head', 'pelvis', 0.55], ['knF', 'chest', 0.38], ['knB', 'chest', 0.38]]) { d.subVectors(p[b], p[a]); const l = d.length() || 1e-4; if (l < m) { d.multiplyScalar((l - m) / l / 2); p[a].add(d); p[b].sub(d); } }
      }
      for (const k of PTS) D.v[k].subVectors(p[k], old[k]).divideScalar(h).clampLength(0, 16);
    }
    const B = this.board, hy = D.heightAt(B.position.x, B.position.z);
    D.bv.y -= 9.8 * dt;
    if (B.position.y < hy) { D.bv.y = Math.max(D.bv.y, 0) + (hy - B.position.y) * 14 * dt + 1.2 * dt * 9.8; D.bv.multiplyScalar(Math.exp(-dt * 2)); D.bv.x -= 7 * dt; D.bs.multiplyScalar(Math.exp(-dt * 2.5)); }
    B.position.addScaledVector(D.bv, dt);
    B.quaternion.premultiply(Q().setFromEuler(new THREE.Euler(D.bs.x * dt, D.bs.y * dt, D.bs.z * dt)));
    if (B.position.y < hy + 0.3) B.quaternion.premultiply(Q().slerp(Q().setFromUnitVectors(V(0, 1, 0).applyQuaternion(B.quaternion), UP), 1 - Math.exp(-dt * 5)));   // на воде доска ложится плашмя
  }
  trunkFromPoints() {
    const p = this.p, spine = V().subVectors(p.chest, p.pelvis), Rp = anat(V().subVectors(p.hipF, p.hipB), spine), Rc = this.Rc = anat(V().subVectors(p.shF, p.shB), spine);
    const Rh = anat(V().subVectors(p.shF, p.shB), V().subVectors(p.head, p.chest).normalize().lerp(spine.normalize(), 0.5));
    this.trunk(p.pelvis, Rp, Rc, Rh); this.turn('L_Clavicle', Rc); this.turn('R_Clavicle', Rc);
  }

  // ---------- руки и ноги: кости вдоль отрезков между точками ----------
  limbs() {
    const p = this.p, bp = this.bp, Z = V(0, 0, 1);
    for (const [s, k] of [['L_', 'F'], ['R_', 'B']]) {
      const dir = (a, b) => V().subVectors(p[b + k], p[a + k]).normalize(), bd = (a, b) => V().subVectors(bp[s + b], bp[s + a]).normalize();
      // нога: ось колена
      const th = dir('hip', 'kn'), sh = dir('kn', 'ft'), bth = bd('Thigh', 'Calf'), bsh = bd('Calf', 'Foot');
      let ax = V().crossVectors(th, sh); if (ax.length() < 0.05) ax = V(1, 0, 0).applyQuaternion(this.Rc); ax.normalize();
      const bax = V().crossVectors(bth, V(0, 0, -1)).normalize();
      this.turn(s + 'Thigh', basis(th, ax).multiply(basis(bth, bax).invert())); const Rs = basis(sh, ax).multiply(basis(bsh, bax).invert()); this.turn(s + 'Calf', Rs);
      if (this.doll) this.turn(s + 'Foot', Q().setFromAxisAngle(V().copy(ax), 0.7).multiply(Rs));
      else { const up = V(0, 1, 0).applyQuaternion(this.quat), toe = this['toe' + k]; this.turn(s + 'Foot', anat(V().crossVectors(up, toe), up)); }
      // рука: ось локтя
      const ua = dir('sh', 'el'), fa = dir('el', 'ha'), bua = bd('Upperarm', 'Forearm'), bfa = bd('Forearm', 'Hand');
      const hx = V().crossVectors(ua, fa); if (hx.length() > 0.06) this.hinge[k].copy(hx.normalize()); const h = this.hinge[k], bh = V().crossVectors(bua, Z).normalize();
      this.turn(s + 'Upperarm', basis(ua, h).multiply(basis(bua, bh).invert())); const Rf = basis(fa, h).multiply(basis(bfa, bh).invert()); this.turn(s + 'Forearm', Rf);
      // кисть ладонью вниз, предплечье скручивается постепенно
      const down = this.doll ? V(0, -1, 0).applyQuaternion(Rf) : V(0, -1, 0).lerp(V(0, 0, 1).applyQuaternion(this.Rc), 0.25);
      if (Math.abs(down.dot(fa)) > 0.9) down.copy(V(0, 0, 1).applyQuaternion(this.Rc));
      const Rw = basis(fa, down).multiply(basis(bfa, V(0, -1, 0)).invert());
      for (const [n, a] of [['ForearmTwist01', 0.35], ['ForearmTwist02', 0.75]]) if (this.b[s + n]) this.turn(s + n, Q().slerpQuaternions(Rf, Rw, a));
      const lift = V().crossVectors(fa, down).normalize(); this.turn(s + 'Hand', Q().setFromAxisAngle(lift, this.doll ? 0.25 : -0.22).multiply(Rw));
    }
  }
}
function ik(a, b, [l1, l2], pole, out) {
  const d = V().subVectors(b, a); let l = d.length(); const m = (l1 + l2) * 0.985;
  if (l > m) { b.copy(a).addScaledVector(d, m / l); l = m; }
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + l * l) / (2 * l), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const q = pole.addScaledVector(d, -pole.dot(d)).normalize();
  out.copy(a).addScaledVector(d, x).addScaledVector(q, h);
}
