// Физика броска на cannon-es. Бросок просчитывается заранее целиком (≈2–4 с за единицы
// миллисекунд), записывается покадрово и затем проигрывается. Так можно проверить, что все
// кости легли ровно на грань, и повернуть грани так, чтобы сверху оказался выпавший результат.
import * as CANNON from 'cannon-es';
import * as THREE from 'three';

export const TABLE = { hw: 6.4, hd: 4.1 }; // половина ширины и глубины игрового поля
export const FPS = 60;                     // частота записи кадров
const SUB = 2;                             // шагов физики на кадр (шаг 1/120 с)

// какая грань смотрит вдоль какой локальной оси (сумма противоположных граней = 7)
export const FACE_NORMALS = {
  1: new THREE.Vector3(0, 1, 0), 6: new THREE.Vector3(0, -1, 0),
  2: new THREE.Vector3(1, 0, 0), 5: new THREE.Vector3(-1, 0, 0),
  3: new THREE.Vector3(0, 0, 1), 4: new THREE.Vector3(0, 0, -1),
};

const _q = new THREE.Quaternion(), _v = new THREE.Vector3();
// Какая грань сверху при данной ориентации и насколько ровно лежит кость (1 — идеально)
export function faceUp(q) {
  _q.set(q[0], q[1], q[2], q[3]);
  let best = 0, bestY = -2;
  for (const [f, n] of Object.entries(FACE_NORMALS)) {
    const y = _v.copy(n).applyQuaternion(_q).y;
    if (y > bestY) { bestY = y; best = Number(f); }
  }
  return { face: best, flat: bestY };
}

// mouth — точка вылета из стакана, dir — направление броска
export function simulateThrow({ mouth, dir, rand = Math.random }) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -42, 0) });
  world.allowSleep = true;
  world.solver.iterations = 14;
  const mDie = new CANNON.Material('die'), mFloor = new CANNON.Material('floor'), mWall = new CANNON.Material('wall');
  world.addContactMaterial(new CANNON.ContactMaterial(mDie, mFloor, { friction: 0.28, restitution: 0.34 }));
  world.addContactMaterial(new CANNON.ContactMaterial(mDie, mWall, { friction: 0.1, restitution: 0.55 }));
  world.addContactMaterial(new CANNON.ContactMaterial(mDie, mDie, { friction: 0.15, restitution: 0.45 }));

  const floor = new CANNON.Body({ mass: 0, material: mFloor, shape: new CANNON.Plane() });
  floor.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  floor.userData = 'floor';
  world.addBody(floor);
  // борта — плоскости, смотрящие внутрь поля
  const walls = [
    [TABLE.hw, 0, 0, 0, -Math.PI / 2], [-TABLE.hw, 0, 0, 0, Math.PI / 2],
    [0, 0, TABLE.hd, 0, Math.PI], [0, 0, -TABLE.hd, 0, 0],
  ];
  for (const [x, y, z, rx, ry] of walls) {
    const b = new CANNON.Body({ mass: 0, material: mWall, shape: new CANNON.Plane() });
    b.position.set(x, y, z);
    b.quaternion.setFromEuler(rx, ry, 0);
    b.userData = 'wall';
    world.addBody(b);
  }

  const d = new CANNON.Vec3(dir.x, dir.y, dir.z);
  d.normalize();
  // три кости треугольником у края стакана
  const side = new CANNON.Vec3(-d.z, 0, d.x);
  const offsets = [[0, 0, 0], [-0.75, 0.55, 1.1], [-0.75, -0.55, -1.1]]; // [назад, вверх, вбок]
  const dice = offsets.map(([back, up, s]) => {
    const body = new CANNON.Body({ mass: 1, material: mDie, shape: new CANNON.Box(new CANNON.Vec3(0.5, 0.5, 0.5)) });
    body.position.set(mouth.x + d.x * back + side.x * s * 0.55, mouth.y + up, mouth.z + d.z * back + side.z * s * 0.55);
    body.quaternion.setFromEuler(rand() * 6.28, rand() * 6.28, rand() * 6.28);
    const speed = 15 + rand() * 4;
    body.velocity.set(d.x * speed + (rand() - 0.5) * 2, d.y * speed + 2 + rand() * 2, d.z * speed + (rand() - 0.5) * 2);
    body.angularVelocity.set((rand() - 0.5) * 40, (rand() - 0.5) * 40, (rand() - 0.5) * 40);
    body.linearDamping = 0.08;
    body.angularDamping = 0.12;
    body.sleepSpeedLimit = 0.12;
    body.sleepTimeLimit = 0.25;
    body.userData = 'die';
    world.addBody(body);
    return body;
  });

  const frames = [];
  const impacts = [];
  let frame = 0;
  for (const b of dice) {
    b.addEventListener('collide', (e) => {
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v > 0.8) impacts.push({ f: frame, v, kind: e.body.userData });
    });
  }
  const snap = () => frames.push(dice.map((b) => [b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w]));
  snap();
  let still = 0;
  for (frame = 1; frame < FPS * 8; frame++) {
    for (let s = 0; s < SUB; s++) world.step(1 / (FPS * SUB));
    snap();
    const moving = dice.some((b) => b.sleepState !== CANNON.Body.SLEEPING && (b.velocity.length() > 0.08 || b.angularVelocity.length() > 0.15));
    still = moving ? 0 : still + 1;
    if (still > FPS * 0.25) break;
  }
  const last = frames[frames.length - 1];
  const result = last.map((s) => faceUp([s[3], s[4], s[5], s[6]]));
  // годится только бросок, где все кости ровно лежат на столе (не на ребре, не друг на друге) и он не затянулся
  const ok = result.every((r) => r.flat > 0.995) && last.every((s) => s[1] < 0.62) && frames.length < FPS * 5;
  return { frames, impacts, faces: result.map((r) => r.face), ok };
}

// Бросок, который гарантированно закончился ровно лежащими костями (иначе — перебросить)
export function goodThrow(opts) {
  for (let i = 0; i < 20; i++) {
    const t = simulateThrow(opts);
    if (t.ok) return t;
  }
  return simulateThrow(opts);
}

// Поворот «внутри» кости, после которого сверху окажется нужное число.
// Это поворот из группы симметрий куба, поэтому форма кости не меняется — только грани.
export function faceFix(physicalUp, wanted) {
  return new THREE.Quaternion().setFromUnitVectors(FACE_NORMALS[wanted], FACE_NORMALS[physicalUp]);
}
