import * as THREE from 'three';
import { rng } from '../../oval/src/game.js';

// Все частицы — чистая функция времени: кадр с одним и тем же t всегда одинаковый.
// Водяная пыль из-под колёс, искры из-под днища, ореолы ламп.
const quadVS = (body) => `attribute vec4 aP; attribute vec4 aC; attribute vec4 aV; varying vec2 vQ; varying vec4 vC; varying float vK; uniform float aspect;
  void main(){ vQ = position.xy * 2.; vC = aC; vK = aV.w; vec4 m = viewMatrix * vec4(aP.xyz, 1.); ${body} gl_Position = projectionMatrix * m; }`;

function quads(max, vs, fs, blend, order) {
  const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(1, 1); g.index = q.index; g.setAttribute('position', q.attributes.position);
  const A = {}; for (const k of ['aP', 'aC', 'aV']) { A[k] = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, A[k]); }
  const uniforms = { puff: { value: null } };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms, vertexShader: vs, fragmentShader: fs, transparent: true, depthWrite: false, toneMapped: false, ...blend }));
  m.frustumCulled = false; m.renderOrder = order; let n = 0;
  return { mesh: m, uniforms, begin() { n = 0; }, add(p, c, v) { if (n >= max) return; A.aP.array.set(p, n * 4); A.aC.array.set(c, n * 4); A.aV.array.set(v, n * 4); n++; }, end() { g.instanceCount = n; for (const k in A) A[k].needsUpdate = true; } };
}
const KEEP = { blending: THREE.CustomBlending, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor, blendSrc: THREE.OneFactor };
const ADD = { ...KEEP, blendDst: THREE.OneFactor }, PRE = { ...KEEP, blendDst: THREE.OneMinusSrcAlphaFactor };

export function createFx(tex, low = false) {
  const spray = quads(1400, quadVS('m.xyz *= 1. - min(.5, aP.w * .5 / length(m.xyz)); float c = cos(aV.x), s = sin(aV.x); m.xy += mat2(c, s, -s, c) * position.xy * aP.w;'),
    `precision highp float; varying vec2 vQ; varying vec4 vC; varying float vK; uniform sampler2D puff;
     void main(){ vec2 o = vec2(mod(vK, 2.), floor(vK / 2.)) * .5; float a = texture2D(puff, (vQ * .5 + .5) * .5 + o).a * vC.a * (1. - smoothstep(.55, 1., length(vQ))); gl_FragColor = vec4(vC.rgb * a, a * .55); }`, PRE, 20);
  spray.uniforms.puff.value = tex.puff;
  // искра — полоска вдоль скорости, повёрнутая к камере
  const sparks = quads(700, quadVS('vec3 v = mat3(viewMatrix) * aV.xyz; vec3 s = normalize(cross(v, m.xyz) + vec3(1e-5, 2e-5, 0.)); vC.rgb *= smoothstep(2.5, 6., -m.z); m.xyz += v * position.x + s * position.y * aP.w;'),
    'precision highp float; varying vec2 vQ; varying vec4 vC; void main(){ float a = max(0., 1. - vQ.y * vQ.y) * smoothstep(-1., .8, vQ.x) * (1. - smoothstep(.8, 1., vQ.x)); gl_FragColor = vec4(vC.rgb * a * vC.a, a); }', ADD, 21);
  const halo = quads(200, quadVS('m.xyz *= 1. - min(.02, 1.2 / length(m.xyz)); m.xy += position.xy * aP.w;'),
    'precision highp float; varying vec2 vQ; varying vec4 vC; void main(){ float r = length(vQ), a = pow(max(0., 1. - r), 3.) + .5 * exp(-r * r * 90.); gl_FragColor = vec4(vC.rgb * a, 1.); }', ADD, 22);
  const group = new THREE.Group(); group.add(spray.mesh, sparks.mesh, halo.mesh);
  const N = low ? 90 : 230, S = low ? 70 : 150, r = rng(77), R = Array.from({ length: 1000 }, () => [r(), r(), r(), r(), r()]);
  return {
    group, spray, sparks, halo,
    // cars: [{ at(time) → {p, f, n: Vector3, v: скорость, on: едет}, sparks }], v0 — крейсерская скорость
    update(t, cars, shutter, v0) {
      spray.begin(); sparks.begin();
      cars.forEach((c, ci) => {
        for (let i = 0; i < N; i++) {
          const life = 0.62, age = (((t / life + i / N) % 1) + 1) % 1, cyc = Math.floor(t / life + i / N), q = R[(i * 7 + cyc * 13 + ci * 331 + 5000) % 1000], a = age * life, o = c.at(t - a), pw = o.on ? Math.min(1, o.v / v0) : 0, back = i % 3 ? -1.75 : 1.15, side = i & 1 ? 1 : -1;
          if (pw < 0.06) continue;
          const vx = o.v * 0.42 * (1 - Math.exp(-a * 2.4)) / 2.4 * 2, up = 0.12 + a * (0.5 + q[0] * 2.1) * (back < 0 ? 1 : 0.35), out = side * (0.95 + a * (0.5 + q[1] * 1.4));
          const x = o.p.x + o.f.x * (back + vx) + o.n.x * out, y = o.p.y + up, z = o.p.z + o.f.z * (back + vx) + o.n.z * out, al = Math.min(1, age * 9) * (1 - age) ** 1.6 * 0.095 * (back < 0 ? 1 : 0.6) * pw * pw;
          spray.add([x, y, z, 0.45 + a * 3.6 * (0.6 + q[2] * 0.7)], [0.62, 0.72, 0.92, al], [q[3] * 6.28, 0, 0, Math.floor(q[4] * 4)]);
        }
        if (!c.sparks) return;
        for (let i = 0; i < S; i++) {
          const life = 0.2 + R[i][4] * 0.45, k = t / life + i / S, age = ((k % 1) + 1) % 1, q = R[(i * 11 + Math.floor(k) * 17 + ci * 97 + 5000) % 1000], a = age * life, t0 = t - a, on = Math.sin(t0 * 23 + ci * 2) + Math.sin(t0 * 2.3 + ci * 1.7) > 1.05;
          if (!on) continue;
          const o = c.at(t0); if (!o.on || o.v < v0 * 0.6) continue;
          const vf = o.v * (0.35 + q[0] * 0.45), vy = 0.8 + q[1] * 5.2, vs = (q[2] - 0.5) * 5.5, y = 0.05 + vy * a - 4.9 * a * a, Y = Math.abs(y), dy = (y < 0 ? -0.5 : 1) * (vy - 9.8 * a);
          const wx = o.f.x * vf + o.n.x * vs, wz = o.f.z * vf + o.n.z * vs, rel = shutter * 2.2;
          // длина следа — в системе летящей камеры: машина уходит вперёд, искры отстают
          const vX = wx - o.f.x * o.v, vZ = wz - o.f.z * o.v, h = (1 - age) ** 1.3;
          sparks.add([o.p.x + o.f.x * -2.0 + wx * a + o.n.x * (q[3] - 0.5) * 1.1, o.p.y + Y, o.p.z + o.f.z * -2.0 + wz * a + o.n.z * (q[3] - 0.5) * 1.1, 0.011 + q[4] * 0.012], [34 * h, (13 * h + 2) * h, 3.4 * h * h, 1], [vX * rel, dy * rel, vZ * rel, 0]);
        }
      });
      spray.end(); sparks.end();
    },
  };
}
