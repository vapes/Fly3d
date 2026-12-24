import * as THREE from 'three';

// Бесконечность или NaN в одной точке свечение размазывает в чёрное пятно на пол-экрана, а появляются они
// по-разному на разных видеочипах (на Apple — чаще). Проверяем биты числа: обычное сравнение с NaN
// компилятор шейдеров вправе выбросить.
export const SAFE = `
  float safe1(float x) { return (floatBitsToUint(x) & 0x7f800000u) == 0x7f800000u ? 0. : x; }
  vec3 safe3(vec3 c) { return clamp(vec3(safe1(c.r), safe1(c.g), safe1(c.b)), 0., 150.); }
`;
// Последний кусок всех стандартных материалов: действует и на кадр, и на отражения в асфальте, и на карту окружения
THREE.ShaderChunk.common += SAFE;
THREE.ShaderChunk.dithering_fragment += '\ngl_FragColor = vec4(safe3(gl_FragColor.rgb), clamp(safe1(gl_FragColor.a), 0., 1.));';
