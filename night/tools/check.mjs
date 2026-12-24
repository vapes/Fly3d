// Проверка гаража: любые данные игрока приводятся к допустимым, внешний вид не попадает в расчёт ставок.
// Ставки и сценарии гонок общие с «Большим овалом»: их проверяет oval/tools/check.mjs.
import { clean, face, DEFAULT, RIVALS, PAINTS, LIGHTS, FINISH, LIVERY, WINGS, RIMS, GLOWS } from '../src/config.js';
import { readFileSync } from 'node:fs';
const fail = (m) => { console.error('ОШИБКА: ' + m); process.exit(1); }, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sizes = { paint: PAINTS, light: LIGHTS, finish: FINISH, livery: LIVERY, wing: WINGS, rim: RIMS, glow: GLOWS };
for (const bad of [null, undefined, 5, 'x', [], {}, { num: '<b>' }, { num: '123' }, { num: '' }, { paint: 99 }, { paint: -1 }, { paint: 1.5 }, { rim: '2' }, { glow: NaN }, { splitter: 'да' }, { __proto__: { paint: 77 } }]) if (!same(clean(bad), DEFAULT)) fail('пропущены неверные данные: ' + JSON.stringify(bad));
for (const c of [DEFAULT, ...RIVALS]) if (!same(clean(c), { ...DEFAULT, ...c })) fail('испорчена верная машина ' + c.num);
let n = 0; for (const [k, list] of Object.entries(sizes)) for (let i = 0; i < list.length; i++, n++) if (clean({ ...DEFAULT, [k]: i })[k] !== i) fail(`вариант ${k}=${i} недоступен`);
for (let i = 0; i < PAINTS.length; i++) if (!/^#[0-9a-f]{6}$/.test(face({ ...DEFAULT, paint: i }, '', '').css)) fail('цвет плашки ' + i);
if (/makeCard\([^)]*car|drawOutcome\([^)]*store/.test(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'))) fail('внешний вид попал в расчёт исхода');
console.log(`гараж: вариантов ${n}, OK`);
