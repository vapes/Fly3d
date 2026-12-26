// Гараж и состав заезда. Настройки только внешние: на темп, риск и коэффициенты не влияют.
import { CARS as BASE } from '../../oval/src/game.js';

// Правила гонки: 2 круга, старт в одну линию, особые аварии (cases). Шансы у всех трёх машин одинаковы: равный темп и равный риск аварии
export const RULES = { laps: 2, line: true, cases: true }, RISK = 0.36;

export const PAINTS = [['Красный', '#b3060f'], ['Оранжевый', '#e04a00'], ['Жёлтый', '#f2a900'], ['Лайм', '#5fae0a'], ['Изумруд', '#00704a'], ['Бирюза', '#0092a8'], ['Синий', '#0a45c8'], ['Фиолет', '#5a1fb8'], ['Розовый', '#d81b78'], ['Белый', '#dfe3e8'], ['Серебро', '#7d858f'], ['Чёрный', '#0c0d10']];
export const LIGHTS = [['Белый', '#f3f4f6'], ['Чёрный', '#0b0c0f'], ['Золото', '#d9a21b'], ['Красный', '#d01018'], ['Бирюза', '#1fd0e0'], ['Лайм', '#a6e01c']];
export const FINISH = ['Глянец', 'Металлик', 'Матовый'];
export const MODELS = ['Суперкар', 'Маслкар', 'Гоблин V12'];
export const LIVERY = ['Чистая', 'Клин', 'Полосы', 'Осколки'];
export const WINGS = ['Нет', 'Спойлер', 'Антикрыло'];
export const RIMS = [['Чёрные', '#15161a'], ['Серебро', '#c9ced6'], ['Золото', '#b8862b'], ['Красные', '#a30d14'], ['В цвет кузова', null]];
export const GLOWS = [['Нет', null], ['Синий', '#1a5cff'], ['Фиолет', '#9a2bff'], ['Бирюза', '#00d5ff'], ['Зелёный', '#25ff4a'], ['Красный', '#ff1a1a'], ['Янтарь', '#ff8a10']];
export const DEFAULT = { name: 'Моя тачка', num: '21', model: 0, paint: 5, light: 0, finish: 1, livery: 1, wing: 2, splitter: true, rim: 0, glow: 0 };

// Имя видят все игроки: только буквы, цифры, пробел и . - _ !, до 12 знаков
export const NAME_MAX = 12, tidy = (v) => (typeof v === 'string' ? [...v.slice(0, 200).normalize('NFC').replace(/[^\p{L}\p{N} .\-_!]/gu, '').replace(/ +/g, ' ').trimStart()].slice(0, NAME_MAX).join('') : '');
const pick = (list, i, d) => (Number.isInteger(i) && i >= 0 && i < list.length ? i : d);
// Проверка чужих данных: гараж хранится в браузере, а позже придёт на сервер от игроков
export function clean(c) {
  const d = DEFAULT, o = c && typeof c === 'object' ? c : {};
  return {
    name: tidy(o.name).trim() || d.name, num: /^\d{1,2}$/.test(o.num) ? String(o.num) : d.num, model: pick(MODELS, o.model, d.model), paint: pick(PAINTS, o.paint, d.paint), light: pick(LIGHTS, o.light, d.light), finish: pick(FINISH, o.finish, d.finish), livery: pick(LIVERY, o.livery, d.livery),
    wing: pick(WINGS, o.wing, d.wing), splitter: typeof o.splitter === 'boolean' ? o.splitter : d.splitter, rim: pick(RIMS, o.rim, d.rim), glow: pick(GLOWS, o.glow, d.glow),
  };
}
const lum = (h) => { const n = parseInt(h.slice(1), 16); return (0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255)) / 255; };
// вид для интерфейса: номер, цвет плашки, цвет цифр
export const face = (c, mine = false) => { const css = PAINTS[c.paint][1]; return { num: c.num, name: c.name, mine, css, hex: parseInt(css.slice(1), 16), ink: lum(css) > 0.52 ? '#12151c' : '#ffffff' }; };

// Постоянные машины заезда. Игрок может заменить любую из них своей
export const HOUSE = [
  { ...DEFAULT, name: BASE[0].name, num: '7', model: 1, paint: 0, livery: 1, rim: 0, wing: 2 },
  { ...DEFAULT, name: BASE[1].name, num: '33', paint: 6, livery: 2, rim: 1, wing: 2 },
  { ...DEFAULT, name: BASE[2].name, num: '88', model: 2, paint: 2, light: 1, livery: 3, rim: 0, wing: 1 },
];
