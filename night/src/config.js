// Гараж и состав заезда. Настройки только внешние: на темп, риск и коэффициенты не влияют.
import { CARS as BASE } from '../../oval/src/game.js';

export const PAINTS = [['Красный', '#b3060f'], ['Оранжевый', '#e04a00'], ['Жёлтый', '#f2a900'], ['Лайм', '#5fae0a'], ['Изумруд', '#00704a'], ['Бирюза', '#0092a8'], ['Синий', '#0a45c8'], ['Фиолет', '#5a1fb8'], ['Розовый', '#d81b78'], ['Белый', '#dfe3e8'], ['Серебро', '#7d858f'], ['Чёрный', '#0c0d10']];
export const LIGHTS = [['Белый', '#f3f4f6'], ['Чёрный', '#0b0c0f'], ['Золото', '#d9a21b'], ['Красный', '#d01018'], ['Бирюза', '#1fd0e0'], ['Лайм', '#a6e01c']];
export const FINISH = ['Глянец', 'Металлик', 'Матовый'];
export const LIVERY = ['Чистая', 'Клин', 'Полосы', 'Осколки'];
export const WINGS = ['Нет', 'Спойлер', 'Антикрыло'];
export const RIMS = [['Чёрные', '#15161a'], ['Серебро', '#c9ced6'], ['Золото', '#b8862b'], ['Красные', '#a30d14'], ['В цвет кузова', null]];
export const GLOWS = [['Нет', null], ['Синий', '#1a5cff'], ['Фиолет', '#9a2bff'], ['Бирюза', '#00d5ff'], ['Зелёный', '#25ff4a'], ['Красный', '#ff1a1a'], ['Янтарь', '#ff8a10']];
export const DEFAULT = { num: '7', paint: 0, light: 0, finish: 1, livery: 1, wing: 2, splitter: true, rim: 0, glow: 0 };

const pick = (list, i, d) => (Number.isInteger(i) && i >= 0 && i < list.length ? i : d);
// Проверка чужих данных: гараж хранится в браузере, а позже придёт на сервер от игроков
export function clean(c) {
  const d = DEFAULT, o = c && typeof c === 'object' ? c : {};
  return {
    num: /^\d{1,2}$/.test(o.num) ? String(o.num) : d.num, paint: pick(PAINTS, o.paint, d.paint), light: pick(LIGHTS, o.light, d.light), finish: pick(FINISH, o.finish, d.finish), livery: pick(LIVERY, o.livery, d.livery),
    wing: pick(WINGS, o.wing, d.wing), splitter: typeof o.splitter === 'boolean' ? o.splitter : d.splitter, rim: pick(RIMS, o.rim, d.rim), glow: pick(GLOWS, o.glow, d.glow),
  };
}
const lum = (h) => { const n = parseInt(h.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255; };
// вид для интерфейса: номер, цвет плашки, цвет цифр
export const face = (c, name, color) => { const css = PAINTS[c.paint][1]; return { num: c.num, name, color, css, hex: parseInt(css.slice(1), 16), ink: lum(css) > 0.52 ? '#12151c' : '#ffffff' }; };

export const RIVALS = [
  { ...DEFAULT, num: '33', paint: 6, livery: 2, rim: 1, wing: 2 },
  { ...DEFAULT, num: '88', paint: 2, light: 1, livery: 3, rim: 0, wing: 1 },
];
export const NAMES = ['Ваша', BASE[1].name, BASE[2].name], NOTES = ['машина из гаража', 'соперник', 'соперник'];
