// Брызги (один пул точек) и пенный след доски на стенке.
import * as THREE from 'three';
export class Spray {
  constructor(max) {
    this.n = max; this.i = 0;
    this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3);
    this.dat = new Float32Array(max * 3);                    // размер, прозрачность, форма (0 — облако, 1 — капля)
    this.life = new Float32Array(max); this.age = new Float32Array(max).fill(9); this.size = new Float32Array(max); this.grav = new Float32Array(max); this.al = new Float32Array(max);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aD', new THREE.BufferAttribute(this.dat, 3));
    this.uniforms = { uScale: { value: 600 } };
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.uniforms, transparent: true, depthWrite: false,
      vertexShader: `attribute vec3 aD; uniform float uScale; varying vec3 vD; varying float vR;
void main(){ vec4 m = modelViewMatrix * vec4(position, 1.0); vD = aD; vR = fract(position.x * 0.37 + aD.x); gl_Position = projectionMatrix * m;
  float s = aD.x * uScale / max(0.1, -m.z); vD.y *= smoothstep(0.6, 2.5, -m.z); gl_PointSize = aD.y <= 0.0 ? 0.0 : clamp(s, 1.0, 220.0); }`,
      fragmentShader: `varying vec3 vD; varying float vR;
void main(){ vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0;
  float a = atan(p.y, p.x), edge = 1.0 - 0.16 * (sin(a * 3.0 + vR * 30.0) + 0.6 * sin(a * 7.0 + vR * 90.0)) * (1.0 - vD.z);
  float k = mix((1.0 - smoothstep(0.05, edge, r)) * 0.75, 1.0 - smoothstep(0.55, 1.0, r), vD.z) * vD.y;
  if (k < 0.01) discard;
  vec3 c = mix(vec3(0.62, 0.76, 0.84), vec3(1.0, 0.95, 0.88), clamp(0.75 - p.y * 0.9, 0.0, 1.0));
  gl_FragColor = vec4(c, k);
  #include <colorspace_fragment>
}` }));
    this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  add(x, y, z, vx, vy, vz, size, life, alpha = 0.6, drop = 0, grav = 9.8) {
    const i = this.i, j = i * 3; this.i = (i + 1) % this.n;
    this.pos[j] = x; this.pos[j + 1] = y; this.pos[j + 2] = z; this.vel[j] = vx; this.vel[j + 1] = vy; this.vel[j + 2] = vz;
    this.size[i] = size; this.life[i] = life; this.age[i] = 0; this.al[i] = alpha; this.dat[j + 2] = drop; this.grav[i] = grav;
  }
  burst(p, n, pow, size, vx = -2) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, r = Math.random() ** 0.5 * pow, drop = Math.random() < 0.45;
      this.add(p.x + Math.cos(a) * r * 0.16, p.y + Math.random() * 0.2, p.z + Math.sin(a) * r * 0.16, vx + Math.cos(a) * r * 0.6, (0.4 + Math.random()) * pow, Math.sin(a) * r * 0.6, drop ? 0.025 + Math.random() * 0.035 : size * (0.5 + Math.random()), 0.6 + Math.random() * 0.9, drop ? 0.9 : 0.55, drop ? 1 : 0);
    }
  }
  update(dt) {
    const { pos, vel, dat } = this;
    for (let i = 0; i < this.n; i++) {
      const j = i * 3, t = (this.age[i] += dt) / this.life[i];
      if (t >= 1) { dat[j + 1] = 0; continue; }
      vel[j + 1] -= this.grav[i] * dt; const k = 1 - dt * 0.9;
      vel[j] *= k; vel[j + 2] *= k;
      pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
      dat[j] = this.size[i] * (dat[j + 2] ? 1 : 0.6 + t * 1.6); dat[j + 1] = this.al[i] * Math.min(1, t * 10) * (1 - t);
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.aD.needsUpdate = true;
  }
}
export class Trail {
  constructor(n = 70) {
    this.n = n; this.list = [];
    this.pos = new Float32Array(n * 6); this.al = new Float32Array(n * 2); const uv = new Float32Array(n * 4), idx = [];
    for (let i = 0; i < n; i++) { uv.set([i * 0.25, 0, i * 0.25, 1], i * 4); if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('aA', new THREE.BufferAttribute(this.al, 1)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTex: { value: null }, uOff: { value: 0 } },
      vertexShader: 'attribute float aA; varying float vA; varying vec2 vU; void main(){ vA = aA; vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D uTex; uniform float uOff; varying float vA; varying vec2 vU;
void main(){ float e = 1.0 - abs(vU.y * 2.0 - 1.0); float w = texture2D(uTex, vec2(vU.x * 0.12 + uOff, vU.y * 0.16)).a;
  float a = vA * smoothstep(0.0, 0.45, e) * smoothstep(0.15, 0.7, w + vA * 0.5); gl_FragColor = vec4(vec3(0.95, 0.96, 0.95), a);
  #include <colorspace_fragment>
}` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.acc = 0;
  }
  clear() { this.list.length = 0; this.geo.setDrawRange(0, 0); }
  update(dt, wave, v, speed, on) {
    for (const q of this.list) { q.x -= speed * dt; q.v = Math.min(1.02, q.v + 0.1 * dt * q.v); q.w += dt * 0.22; }
    this.mesh.material.uniforms.uOff.value = (this.mesh.material.uniforms.uOff.value + dt * 0.02) % 1;
    this.acc += speed * dt;
    if (this.acc > 0.3 && v >= 0) { this.acc = 0; this.list.unshift({ x: -0.8, v, w: 0.12, on: on ? 1 : 0 }); if (this.list.length > this.n) this.list.pop(); }
    const P = this._p ??= new THREE.Vector3(), S = this._s ??= new THREE.Vector3(), N = this._n ??= new THREE.Vector3();
    this.list.forEach((q, i) => {
      wave.frame(q.x, q.v, P, S, N); P.addScaledVector(N, 0.07);
      this.pos.set([P.x - S.x * q.w, P.y - S.y * q.w, P.z - S.z * q.w, P.x + S.x * q.w, P.y + S.y * q.w, P.z + S.z * q.w], i * 6);
      this.al[i * 2] = this.al[i * 2 + 1] = q.on * 0.8 * (1 - i / this.n) ** 1.5 * (i ? 1 : 0.4);
    });
    this.geo.setDrawRange(0, Math.max(0, this.list.length - 1) * 6);
    this.geo.attributes.position.needsUpdate = this.geo.attributes.aA.needsUpdate = true;
  }
}
