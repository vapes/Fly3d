// Небо — фотография (Poly Haven, CC0), верхняя половина панорамы в sqrt-кодировке. Одна функция
// sampleSky красит купол, отражения в воде и дымку у горизонта, поэтому всё сходится по цвету.
import * as THREE from 'three';
const SUN_U = 0.5951, EL = 47.86 * Math.PI / 180, AZ = Math.atan2(0.5, -0.45);
export const SUN = new THREE.Vector3(Math.cos(EL) * Math.cos(AZ), Math.sin(EL), Math.cos(EL) * Math.sin(AZ));
export const SKY = { uSky: { value: null } };
export const SKY_GLSL = /* glsl */`
uniform sampler2D uSky;
const vec3 SUN = vec3(${SUN.toArray().map((v) => v.toFixed(5)).join(',')});
const vec3 SUN_COL = vec3(2.9, 2.65, 2.3);
vec3 sampleSky(vec3 d, float lod) {
  vec2 uv = vec2(atan(d.z, d.x) * 0.1591549 + ${(SUN_U - AZ / (2 * Math.PI)).toFixed(5)}, clamp(asin(clamp(d.y, 0.0, 1.0)) * 0.6366198, 0.004, 0.996));
  vec3 c = textureLod(uSky, uv, lod).rgb;
  return c * c * 4.0;
}`;
export async function loadSky() {
  const t = await new THREE.TextureLoader().loadAsync(new URL('../assets/sky.webp', import.meta.url).href);
  t.wrapS = THREE.RepeatWrapping; t.colorSpace = THREE.NoColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4;
  SKY.uSky.value = t;
}
export function buildSky() {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms: SKY,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(cameraPosition + position * 700.0, 1.0); }',
    fragmentShader: `varying vec3 vD; ${SKY_GLSL}
void main() { vec3 d = normalize(vD); gl_FragColor = vec4(sampleSky(d, 0.0) * vec3(1.22, 1.34, 1.38), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m);
  s.frustumCulled = false; s.renderOrder = -10;
  return s;
}
// Гористый остров вдали: рельеф из хребтового шума, лес, скалы и воздушная дымка
export function buildIslands() {
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  const ridge = (x, y) => { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 6; o++) { const n = 1 - Math.abs(noise(x * f + o * 17, y * f) * 2 - 1); s += n * n * a; a *= 0.5; f *= 2.05; } return s; };
  const g = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    uniforms: SKY,
    vertexShader: 'varying vec3 vW, vN; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 vW, vN; ${SKY_GLSL}
void main() { vec3 n = normalize(vN);
  vec3 a = mix(vec3(0.16, 0.13, 0.10), vec3(0.035, 0.07, 0.025), smoothstep(0.45, 0.7, n.y));
  a = mix(vec3(0.42, 0.36, 0.26), a, smoothstep(0.5, 2.5, vW.y));
  vec3 c = a * (SUN_COL * max(dot(n, SUN), 0.0) + sampleSky(normalize(n + vec3(0.0, 0.4, 0.0)), 7.0) * 1.1);
  vec3 d = normalize(vW - cameraPosition);
  gl_FragColor = vec4(mix(c, sampleSky(vec3(d.x, 0.02, d.z), 5.0), 0.62), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}` });
  const isle = (x, z, w, h, seed) => {
    const geo = new THREE.PlaneGeometry(w, w * 0.45, 220, 90).rotateX(-Math.PI / 2), p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) / w * 2, v = p.getZ(i) / (w * 0.45) * 2, e = Math.max(0, 1 - Math.hypot(u, v) ** 1.6);
      p.setY(i, h * (e ** 0.8 * (0.25 + 1.25 * ridge(u * 2.2 + seed, v * 1.2 + seed))) - 3);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.position.set(x, 0, z); m.rotation.y = Math.atan2(x, z); g.add(m);
  };
  isle(-560, -200, 380, 40, 3.3); isle(-330, -600, 280, 24, 9.1);
  return g;
}
