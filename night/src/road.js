import * as THREE from 'three';

// Мокрый асфальт: зеркальный кадр сцены снизу, лужи, смаз рисунка дороги в движении
export const LAMPS = (low) => (low ? 8 : 18);
export function wetRoad(src, tex, U, low) {
  const m = new THREE.MeshStandardMaterial({ map: src.map, color: src.color, normalMap: src.normalMap, normalScale: new THREE.Vector2(0.9, 0.9), roughness: 0.8, envMapIntensity: 0 });
  m.defines = { ...m.defines, LAMPS: LAMPS(low) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, { grain: { value: tex.asphalt } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat4 uRM; varying vec4 vR; varying vec3 vWp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.)).xyz; vR = uRM * vec4(vWp, 1.);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D grain, tRefl; uniform float uBlur, uRun; uniform mat4 uCar[3]; uniform vec3 uGlow[3]; uniform vec4 uLampP[LAMPS]; uniform vec3 uLampD[LAMPS]; varying vec4 vR; varying vec3 vWp; float wet, pud, under = 1., nearCar = 1.; vec3 glow = vec3(0.);
        uniform vec4 uHeadP[6]; uniform vec3 uHeadD[6]; uniform vec4 uPl;
        // блик одного источника на шероховатой мокрой поверхности (GGX); размер светильника добавляется к шероховатости
        float glint(vec4 P, vec3 dir, float size, float cone, float rough, vec3 N, vec3 G, vec3 V, float nV, out vec3 L) {
          vec3 D = P.xyz - vWp; float d2 = max(dot(D, D), .05), dl = sqrt(d2); L = D / dl; float nL = dot(G, L), face = dot(-L, dir);
          if (nL <= 0. || P.w <= 0. || face <= 0.) return 0.;
          vec3 Hw = normalize(L + V); float nH = clamp(dot(N, Hw), 0., 1.), vH = clamp(dot(V, Hw), 0., 1.);
          float a = min(rough + size / dl, 1.), a2 = a * a, q = nH * nH * (a2 - 1.) + 1., b2 = .1, w = nH * nH * (b2 - 1.) + 1.;
          float lobe = a2 / (3.1416 * q * q) + .05 * b2 / (3.1416 * w * w);
          float vis = .5 / (nL * sqrt(nV * nV * (1. - a2) + a2) + nV * sqrt(nL * nL * (1. - a2) + a2)), fr = .03 + .97 * pow(1. - vH, 5.);
          return lobe * vis * fr * nL * pow(face, cone) * P.w / d2 * exp(-dl * .006); }`)
      .replace('#include <map_fragment>', `
        // плотная тень под днищем и чёткое пятно под каждым колесом: без них машина «парит»
        for (int i = 0; i < 3; i++) { vec3 l = (uCar[i] * vec4(vWp, 1.)).xyz; if (abs(l.x) > 5. || abs(l.z) > 6.) continue;
          vec2 q = abs(l.xz - vec2(0., .1)) - vec2(.84, 1.9); float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.), h = smoothstep(.0, .5, abs(l.y));
          under *= mix(mix(.05, 1., smoothstep(-.35, .22, d)), 1., h); nearCar = min(nearCar, smoothstep(-.1, 2.2, d));
          vec2 w = vec2(abs(l.x) - .98, min(abs(l.z - 1.485), abs(l.z + 1.314))); w = max(abs(w) - vec2(.1, .07), 0.) / vec2(.11, .2);
          under *= mix(mix(.02, 1., smoothstep(0., 1., length(w))), 1., h);
          glow += uGlow[i] * exp(-max(d, 0.) * 2.6) * (1. - h) * (.35 + .65 * smoothstep(-.7, .0, d)); }
        // лужи: крупный шум из той же карты зерна, сильно растянутой вдоль трассы
        float w1 = textureLod(grain, vWp.xz * vec2(.0035, .011), 1.).r, w2 = textureLod(grain, vWp.zx * vec2(.041, .017) + .37, 2.).r;
        float base = textureLod(grain, vec2(.5), 12.).r;
        pud = .6 * smoothstep(.05, .2, w1 * .6 + w2 * .4 - base * 1.03);      // влажный асфальт: луж мало, и они неглубокие
        // Камера едет вместе с машинами: дорога за кадр уходит на метр с лишним, и глаз видит не отдельные лужи и зёрна,
        // а их среднее вдоль пути. Без усреднения каждый кадр блик складывается заново и мерцает
        if (uRun > 0.) { float w0 = textureLod(grain, vWp.xz * vec2(.0035, .011), 3.5).r; pud = mix(pud, .2 * smoothstep(-.02, .16, w0 - base), uRun); }
        wet = mix(.36, 1., pud);
        vec3 alb = vec3(0.); float gr = 0.;
        for (int i = 0; i < 8; i++) { float o = (float(i) / 7. - .5) * uBlur;
          
          #ifdef USE_MAP
            alb += texture2D(map, vMapUv + vec2(o / 40., 0.)).rgb;
          #else
            alb += vec3(1.);
          #endif
          gr += texture2D(grain, vNormalMapUv + vec2(o * .4, 0.), 1.).r; }
        alb /= 8.; gr = mix(gr / 8., base, uRun * .85);
        diffuseColor.rgb *= alb * (.06 + gr * 1.55) * mix(.8, .26, wet) * under;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(mix(.62, .4, gr), .1, pud);')
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = vec3(0.); for (int i = 0; i < 4; i++) mapN += texture2D(normalMap, vNormalMapUv + vec2((float(i) / 3. - .5) * uBlur * .4, 0.), 1.).xyz * 2. - 1.;
        mapN /= 4.; float nLen = clamp(length(mapN), .5, 1.); mapN.xy *= normalScale * (1. - .93 * pud) * (1. - .9 * uRun); normal = normalize(tbn * mapN);`)
      .replace('#include <opaque_fragment>', `
        outgoingLight -= reflectedLight.directSpecular;
        vec3 geoV = normalize(vViewPosition); float nv = clamp(dot(geoV, nonPerturbedNormal), 0., 1.);
        float F = .045 + .955 * pow(1. - nv, 5.), rr = mix(mix(.6, .06, pud), .55, uRun) * mix(.16, 1., nearCar);
        // зеркальный кадр: машины, стена, трибуны. Прожекторов в нём нет, их блики считаются ниже
        vec2 ru = vR.xy / vR.w + mapN.xy * vec2(.02, .05);
        vec3 R = vec3(0.); float ws = 0., jit = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
        for (int i = -8; i <= 8; i++) { float q = (float(i) + jit) / 8., k = exp(-q * q * 2.6); vec2 o = vec2(sin(float(i) * 2.4) * rr * .016, q * rr * .42);
          R += min(safe3(textureLod(tRefl, ru + o, rr * 5.).rgb), vec3(mix(12., 6., uRun))) * k; ws += k; }
        R *= 1. - smoothstep(.4, 2.2, abs(dot(uPl.xyz, vWp) - uPl.w));      // зеркало верно только в своей плоскости, не на вираже вдали
        outgoingLight += R / ws * F * mix(.7, 1., under) * mix(.42, 1.2, pud);

        // блики прожекторов: отражение от шероховатой мокрой поверхности (GGX) с зерном асфальта.
        // Дорожка к зрителю вытягивается сама, как у настоящего фонаря, а в лужах сужается
        vec3 Nw = inverseTransformDirection(normal, viewMatrix), Gw = inverseTransformDirection(nonPerturbedNormal, viewMatrix), Vw = normalize(cameraPosition - vWp), Lsum = vec3(0.);
        float far = smoothstep(12., 70., length(vViewPosition)), rough = mix(mix(.13, .27, smoothstep(.25, .75, gr)), .05, pud), nV = max(dot(Gw, Vw), .02);
        rough = mix(rough, max(rough, .17), far);
        // рельеф мельче пикселя переходит в шероховатость, иначе отдельные точки вспыхивают при движении камеры
        vec3 dx = dFdx(normal), dy = dFdy(normal); float var = (1. - nLen) / nLen * (1. - pud) + min(.5 * (dot(dx, dx) + dot(dy, dy)), .03);
        rough = sqrt(rough * rough + var * .1 + uRun * .003);
        for (int i = 0; i < LAMPS; i++) {
          vec3 Lw; float s = glint(uLampP[i], uLampD[i], .7, 1., rough, Nw, Gw, Vw, nV, Lw);
          if (s < .002) continue;
          for (int k = 0; k < 3; k++) {                    // машина загораживает прожектор
            vec3 o = (uCar[k] * vec4(vWp, 1.)).xyz; if (dot(o, o) > 90.) continue;
            vec3 r = mat3(uCar[k]) * Lw; r = mix(r, vec3(1e-4), lessThan(abs(r), vec3(1e-4)));
            vec3 t1 = (vec3(-.98, .12, -1.9) - o) / r, t2 = (vec3(.98, .98, 2.2) - o) / r, lo = min(t1, t2), hi = max(t1, t2);
            float en = max(max(lo.x, lo.y), lo.z), ex = min(min(hi.x, hi.y), hi.z); if (ex > 0.) s *= 1. - smoothstep(-.02, .28, ex - max(en, 0.));
          }
          Lsum += min(s, 6.) * vec3(.92, 1., 1.16);
        }
        // фары: в зеркальном кадре они тоньше пикселя и мигают, поэтому их блик тоже считается напрямую
        for (int i = 0; i < 6; i++) { vec3 Lw; Lsum += min(glint(uHeadP[i], uHeadD[i], .1, 1.5, rough, Nw, Gw, Vw, nV, Lw), 5.) * vec3(.86, .95, 1.16); }
        outgoingLight += Lsum * mix(.35, 1., under) * mix(.6, 1., pud);
        outgoingLight += glow * (alb * 1.4 + .06);
        #include <opaque_fragment>`)
      .replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a = 0.;');      // альфа 0 = полотно: его смаз делает этот материал
  };
  return m;
}

// Зеркальная камера относительно плоскости полотна под машиной
export class Mirror {
  constructor(low = false) {
    this.rt = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: low ? 0 : 4 });
    this.cam = new THREE.PerspectiveCamera(); this.M = new THREE.Matrix4();
    this.U = { tRefl: { value: this.rt.texture }, uRM: { value: this.M }, uBlur: { value: 0 }, uRun: { value: 0 }, uCar: { value: [new THREE.Matrix4(), new THREE.Matrix4(), new THREE.Matrix4()] }, uGlow: { value: [new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0), new THREE.Color(0, 0, 0)] },
      uPl: { value: new THREE.Vector4() }, uHeadP: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, uHeadD: { value: Array.from({ length: 6 }, () => new THREE.Vector3()) },
      uLampP: { value: Array.from({ length: LAMPS(low) }, () => new THREE.Vector4()) }, uLampD: { value: Array.from({ length: LAMPS(low) }, () => new THREE.Vector3()) } };
  }
  render(renderer, scene, camera, point, normal, hide) {
    this.U.uPl.value.set(normal.x, normal.y, normal.z, normal.dot(point));
    const c = this.cam, view = new THREE.Vector3(), cw = camera.position;
    const refl = (v) => v.addScaledVector(normal, -2 * v.dot(normal));
    view.subVectors(cw, point); c.position.copy(refl(view)).add(point);
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion).add(cw).sub(point); refl(look).add(point);
    c.up.set(0, 1, 0).applyQuaternion(camera.quaternion); refl(c.up);
    c.lookAt(look); c.near = camera.near; c.far = camera.far; c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix);
    this.M.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // косая ближняя плоскость: всё, что ниже полотна, в отражение не попадает
    const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, point).applyMatrix4(c.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant + 0.02), e = c.projectionMatrix.elements;
    const q = new THREE.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    cp.multiplyScalar(2 / cp.dot(q)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    const au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(scene, c); renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = au; hide.forEach((o, i) => { o.visible = vis[i]; });
  }
}
