// Ссылка на повтор: короткий код, из которого гонка восстанавливается целиком — без сервера и базы.
// Вид: версия.номер.зерно.исход.машина.машина.машина.контроль — в исходе победитель, разбившиеся и места на старте.
// Зерно даёт ту же гонку в любом браузере (planRace считает без Math.sin и Math.exp, они у браузеров разные).
// Если меняется сам расчёт гонок, увеличьте VERSION: старые ссылки честно скажут, что устарели.
import { planRace, encodeRace, setRules } from '../../oval/src/race.js';
import { clean, HOUSE, RULES } from './config.js';

export const VERSION = 6;
const RULES_OF = { 1: { laps: 3 }, 2: { laps: 2 }, 3: { laps: 2, line: true }, 4: { laps: 2, line: true, cases: true }, 5: { laps: 2, line: true, cases: 2 }, 6: RULES };      // старые ссылки открываются со своими правилами: 1 — 3 круга, 2 — старт друг за другом, 3 — без особых аварий
const LOOK = ['paint', 'light', 'finish', 'livery', 'wing', 'splitter', 'rim', 'glow'];
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
const un64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)));
// контроль ловит обрезанные мессенджером и испорченные ссылки
const sum = (s) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0; return 'x' + h.toString(36); };

// cars: null — постоянная машина, иначе машина игрока
export function packReplay({ id, seed, winner, crashed, grid, cars }) {
  const car = (c) => (c ? (c.model ? 'm' + c.model : '') + LOOK.map((k) => Number(c[k]).toString(36)).join('') + c.num + '_' + b64(c.name) : 'h');
  const s = [VERSION, id.toString(36), seed.toString(36), winner + String(crashed.reduce((a, v, i) => a + (v ? 1 << i : 0), 0)) + grid.join(''), ...cars.map(car)].join('.');
  return s + '.' + sum(s);
}
export function unpackReplay(code) {
  try {
    const cut = code.lastIndexOf('.'), s = code.slice(0, cut); if (code.length > 400 || sum(s) !== code.slice(cut + 1)) return null;
    const [v, id, seed, o, ...cars] = s.split('.'), winner = +o[0], crashed = [0, 1, 2].map((i) => !!(+o[1] & (1 << i))), grid = [...o.slice(2)].map(Number);
    if (!Object.hasOwn(RULES_OF, v) || cars.length !== 3 || !/^[0-2][0-6][0-2]{3}$/.test(o) || new Set(grid).size !== 3 || crashed[winner] || !/^[0-9a-z]{1,7}$/.test(seed) || !/^[0-9a-z]{1,8}$/.test(id)) return null;
    const look = (c, i) => {
      if (c === 'h') return HOUSE[i]; let model = 0; if (c[0] === 'm') { model = +c[1]; c = c.slice(2); }      // m1, m2 — модель; у суперкара пометки нет
      const at = c.indexOf('_');
      const car = { model, num: c.slice(8, at), name: un64(c.slice(at + 1)) }; LOOK.forEach((k, j) => { car[k] = parseInt(c[j], 36); }); car.splitter = !!car.splitter; return clean(car);
    };
    setRules(RULES_OF[v]);
    return { id: parseInt(id, 36), script: encodeRace(planRace({ winner, crashed }, parseInt(seed, 36), grid)), cars: cars.map((c, i) => ({ mine: false, car: look(c, i) })) };
  } catch { return null; }
}
