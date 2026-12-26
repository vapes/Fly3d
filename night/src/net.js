// Связь с сервером. Сейчас он работает прямо в странице; чтобы вынести его, укажите адрес — остальная игра не изменится.
import { createServer } from './server.js';
import { unpackReplay } from './replay.js';

export const SERVER_URL = '';            // например 'wss://game.example.com/ws'

// Гонка по коду из ссылки: {id, script, cars} или null, если ссылка испорчена. Код самодостаточен, сервер для повтора не нужен
export const loadReplay = async (code) => unpackReplay(code);

// Местные часы, которые не прыгают при переводе времени на устройстве
export const clock = () => performance.timeOrigin + performance.now();

export function connect({ onMessage, onLost, legacy, seed, virtual }) {
  if (SERVER_URL && !virtual) return remote(onMessage, onLost);
  const KEY = virtual ? 'night3d.test.v1' : 'night3d.server.v1';      // проверки (?hold) не трогают баланс игрока
  const storage = {
    load() { try { const d = JSON.parse(localStorage.getItem(KEY)); return d?.players ? d : null; } catch { return null; } },
    save(d) { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch { /* приватный режим: игра идёт без сохранения */ } },
  };
  const server = createServer({ now: virtual || clock, storage, seed: virtual ? seed : null, legacy });      // повторяемые заезды — только в проверках
  // как в сети: сообщения — строки и приходят не мгновенно. В проверках с ручным временем — сразу
  const later = virtual ? (f) => f() : (f) => setTimeout(f, 0), got = (text) => later(() => onMessage(JSON.parse(text)));
  const link = server.join('local', got);
  if (!virtual) setInterval(() => server.tick(), 100);
  return { send: (m) => { const text = JSON.stringify(m); later(() => link.receive(text)); }, server };
}

function remote(onMessage, onLost) {
  let ws, wait = 500; const queue = [];
  const open = () => {
    ws = new WebSocket(SERVER_URL);
    ws.onopen = () => { wait = 500; while (queue.length) ws.send(queue.shift()); };
    ws.onmessage = (e) => onMessage(JSON.parse(e.data));
    ws.onclose = () => { onLost(); setTimeout(open, wait); wait = Math.min(8000, wait * 2); };
  };
  open();
  return { send: (m) => { const text = JSON.stringify(m); if (ws.readyState === 1) ws.send(text); else if (m.type === 'car') queue.splice(0, queue.length, text); } };
}
