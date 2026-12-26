// Небо раннего вечера: солнце низко за волной. Одна и та же функция красит купол, отражения и дымку.
import * as THREE from 'three';
export const SUN = new THREE.Vector3(-0.5, 0.3, -0.81).normalize();
export const SKY_GLSL = /* glsl */`
const vec3 SUN = vec3(${SUN.toArray().map((v) => v.toFixed(5)).join(',')});
vec3 skyColor(vec3 d, float disk) {
  float h = max(d.y, 0.0), s = max(dot(d, SUN), 0.0);
  vec3 c = mix(vec3(1.0, 0.62, 0.36), vec3(0.42, 0.64, 0.74), smoothstep(0.0, 0.26, h));
  c = mix(c, vec3(0.07, 0.27, 0.52), smoothstep(0.16, 0.85, h));
  c = mix(c, vec3(0.50, 0.62, 0.70), (1.0 - smoothstep(-0.2, 0.75, dot(normalize(d.xz + 1e-5), normalize(SUN.xz)))) * (1.0 - smoothstep(0.0, 0.3, h)) * 0.75);
  c += vec3(1.0, 0.55, 0.22) * pow(s, 7.0) * 0.38 + vec3(1.0, 0.8, 0.5) * pow(s, 90.0) * 0.8;
  c += disk * vec3(1.0, 0.9, 0.7) * smoothstep(0.9988, 0.9993, s) * 8.0;
  return c;
}`;
export function buildSky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 500.0, 1.0); gl_Position = p; }',
    fragmentShader: /* glsl */`
varying vec3 vD; ${SKY_GLSL}
float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+1.0), f.x), f.y); }
float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a*n2(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vD);
  vec3 c = skyColor(d, 1.0);
  if (d.y > 0.0) {
    vec2 p = d.xz / (d.y + 0.16);
    float k = fbm(p * vec2(1.1, 2.4) + 3.0), k2 = fbm(p * vec2(1.1, 2.4) + 3.0 + SUN.xz * 0.22);
    float cl = smoothstep(0.5, 0.78, k) * smoothstep(0.02, 0.14, d.y);
    vec3 cc = mix(vec3(0.62, 0.52, 0.58), vec3(1.0, 0.80, 0.60), clamp(0.55 + (k - k2) * 3.5, 0.0, 1.0));
    c = mix(c, cc + pow(max(dot(d, SUN), 0.0), 12.0) * vec3(0.5, 0.3, 0.12), cl * 0.8);
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), m);
  s.frustumCulled = false; s.renderOrder = -10;
  return s;
}
// Острова в дымке: силуэты с хребтами, цвет — почти цвет горизонта
export function buildIslands() {
  const g = new THREE.Group();
  const isle = (x, z, w, h, seed, tint) => {
    const n = 90, pos = [], idx = [];
    const hs = (k) => {
      const e = Math.sin(Math.PI * k) ** 0.8;
      return e * h * (0.5 + 0.3 * Math.sin(k * 7 + seed) + 0.12 * Math.sin(k * 19 + seed * 2) + 0.05 * Math.sin(k * 47 + seed * 3) + 0.03 * Math.sin(k * 113 + seed));
    };
    for (let i = 0; i <= n; i++) { const k = i / n; pos.push((k - 0.5) * w, -3, 0, (k - 0.5) * w, Math.max(0, hs(k)), 0); if (i < n) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: tint, side: THREE.DoubleSide }));
    m.position.set(x, 0, z); m.lookAt(0, 0, 0); g.add(m);
  };
  isle(-420, -130, 210, 62, 1.3, 0x8d8f9b); isle(-390, -60, 130, 34, 4.1, 0x70808c); isle(-60, -460, 170, 30, 2.2, 0xb08f7c);
  return g;
}
