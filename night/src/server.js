// Сервер игры. Пока работает внутри страницы (см. net.js), но ничего не знает ни о ней, ни о графике:
// на входе и выходе только JSON-сообщения, время и хранилище передаются снаружи. Его можно запустить в Node без изменений.
//
// Круг: ставки → гонка → итог → ставки… Идёт сам по часам, ставил кто-нибудь или нет.
//
// Игрок → сервер
//   {type:'car',   car}                 машина из гаража; если она уже стоит в заезде, меняется и там
//   {type:'bets',  round, seq, bets, slot}   все ставки игрока целиком: {w0: 25, s0: 25, pile: 5}; виды и предел — в bets.js.
//                                       slot — какую машину (0–2) заменить своей или null; на неё обязательны обе ставки: w и s
//   {type:'topup'}                      пополнить пустой баланс
// Сервер → игрок
//   {type:'hello', now, balance, history, round, bets, race?, result?}   при подключении: всё, что происходит сейчас
//   {type:'round', now, round}          открылись ставки: round = {id, closesAt, lasts, card, grid, cars}
//   {type:'cars',  now, cars}           изменился состав
//   {type:'bets',  now, seq, ok, bets, slot, balance}   какие ставки приняты
//   {type:'race',  now, race}           ставки закрыты: race = {id, startAt, resultAt, script, cars, bets, balance}
//   {type:'result', now, result}        выплаты: {id, winner, wins, stake, total, balance, history, nextAt, replay} — replay: код для ссылки на повтор
//   {type:'balance', now, balance}
import { cardOf, drawOutcome, randomSeed } from '../../oval/src/game.js';
import { planRace, encodeRace, playRace, setRules, FINISH_T } from '../../oval/src/race.js';
import { clean, HOUSE, RULES, RISK } from './config.js';
import { packReplay } from './replay.js';
import { oddsTable, cleanBets, settle, factsOf } from './bets.js';

const CARD = { pace: [1, 1, 1], risk: [RISK, RISK, RISK] }; CARD.odds = oddsTable(CARD.pace, CARD.risk);      // шансы равные и от круга к кругу не меняются
export const BETS_S = 20, LIGHTS_S = 3.2, RESULT_S = 9, START_BALANCE = 1000;
const r2 = (v) => Math.round(v * 100) / 100, sum = (b) => r2(Object.values(b || {}).reduce((a, v) => a + v, 0));

// now() — миллисекунды; storage — {load(), save(данные)}; seed — повторяемые заезды для проверок
export function createServer({ now, storage, seed = null, legacy = {} }) {
  const db = storage.load() || { players: {}, history: legacy.history || [], round: null }, clients = new Set();
  let R = db.round, n = 0;
  const seen = ({ name, num, paint }) => ({ name, num, paint });      // что помним о победителе
  db.history = db.history.map((v) => (typeof v === 'number' ? seen(HOUSE[v] || HOUSE[0]) : v));
  const save = () => { db.round = R; storage.save(db); };
  const player = (id) => (db.players[id] ??= { balance: legacy.balance ?? START_BALANCE, car: clean(legacy.car) });
  const say = (c, m) => c.send(JSON.stringify({ ...m, now: now() }));
  const all = (f) => { for (const c of clients) say(c, f(c.id)); };

  // по умолчанию едут постоянные машины; mine — своя машина игрока, taken — место занял другой игрок
  const cars = (id) => R.cars.map(({ owner, car }) => ({ mine: owner === id, taken: owner != null && owner !== id, car }));
  const slotOf = (id) => { const i = R.cars.findIndex((x) => x.owner === id); return i < 0 ? null : i; };
  const vacate = (i) => { R.cars[i] = { owner: null, car: HOUSE[i] }; };
  const seat = (id, slot) => {                           // пересадить машину игрока; true, если состав изменился
    const was = slotOf(id); if (was === slot) return false;
    if (was != null) vacate(was); if (slot != null) R.cars[slot] = { owner: id, car: player(id).car }; return true;
  };
  const showCars = () => all((id) => ({ type: 'cars', cars: cars(id) }));
  const roundFor = (id) => ({ id: R.id, closesAt: R.closesAt, lasts: BETS_S, card: R.card, grid: R.grid, cars: cars(id) });
  const raceFor = (id) => ({ id: R.id, startAt: R.startAt, resultAt: R.resultAt, script: R.script, card: R.card, cars: cars(id), bets: R.bets[id] || {}, balance: player(id).balance });
  const resultFor = (id) => { const p = R.pay[id] || { wins: {}, total: 0 }; return { id: R.id, winner: R.script.winner, ...p, stake: sum(R.bets[id]), balance: player(id).balance, history: db.history, nextAt: R.nextAt, replay: R.replay || null }; };

  function open() {
    n++; const base = seed != null ? seed + n - 1 : randomSeed(), { pace, risk } = CARD;
    R = { id: (R?.id || 0) + 1, phase: 'bets', base, card: { pace, risk, odds: CARD.odds }, grid: [0, 1, 2], closesAt: now() + BETS_S * 1000, bets: {},
      cars: HOUSE.map((car) => ({ owner: null, car })) };
    save(); all((id) => ({ type: 'round', round: roundFor(id) }));
  }
  function race() {                                      // исход выбирается только сейчас, когда ставки уже не изменить
    const card = cardOf(R.card.pace, R.card.risk), outcome = drawOutcome(card, seed != null ? (R.base ^ 0x9e3779b9) >>> 0 : randomSeed());
    const s = seed != null ? R.base : randomSeed();
    setRules(RULES); const plan = planRace(outcome, s, R.grid), facts = { ...outcome, ...factsOf(plan.story) }; R.script = encodeRace(plan);
    R.replay = packReplay({ id: R.id, seed: s, winner: outcome.winner, crashed: outcome.crashed, grid: R.grid, cars: R.cars.map((x) => (x.owner == null ? null : x.car)) });
    R.phase = 'race'; R.startAt = now() + LIGHTS_S * 1000; R.resultAt = R.startAt + playRace(R.script).wallAt(FINISH_T + 3.4) * 1000; R.pay = {};
    for (const [id, b] of Object.entries(R.bets)) { player(id).balance = r2(player(id).balance - sum(b)); R.pay[id] = settle(R.card.odds, b, facts); }
    save(); all((id) => ({ type: 'race', race: raceFor(id) }));
  }
  function result() {
    for (const [id, p] of Object.entries(R.pay)) player(id).balance = r2(player(id).balance + p.total);
    db.history = [seen(R.cars[R.script.winner].car), ...db.history].slice(0, 10); R.phase = 'result'; R.nextAt = now() + RESULT_S * 1000;
    save(); all((id) => ({ type: 'result', result: resultFor(id) }));
  }
  const due = () => (R.phase === 'bets' ? R.closesAt : R.phase === 'race' ? R.resultAt : R.nextAt);
  const next = () => (R.phase === 'bets' ? race() : R.phase === 'race' ? result() : open());

  // Круг, сохранённый прошлой версией игры: коэффициентов в нём ещё нет, а дробные ставки больше не принимаются
  if (R && !R.card.odds) { R.card.odds = CARD.odds; if (R.phase === 'bets') R.bets = {}; }
  // ставки, которых больше нет, снимаются; их цена ещё не списана
  if (R?.phase === 'bets') for (const id in R.bets) R.bets[id] = cleanBets(R.bets[id]) ?? {};
  // Сохранённый круг: место без обеих ставок возвращается постоянной машине
  R?.cars.forEach((x, i) => { const b = R.bets[x.owner]; if (x.owner == null || (R.phase === 'bets' && !(b?.['w' + i] && b?.['s' + i]))) vacate(i); else x.car = clean(x.car); });
  // После перезапуска гонка продолжается. Если она закончилась без нас — выплаты начисляются, а неразыгранные ставки ничего не стоят
  if (R?.phase === 'race' && now() >= R.resultAt) result();
  if (!R || now() >= due() - (R.phase === 'bets' ? 3000 : 0) || due() - now() > 120000) { if (R?.phase === 'race') result(); open(); }

  const on = {
    car(c, m) {
      const p = player(c.id); p.car = clean(m.car);
      const slot = R.phase === 'bets' && R.cars.find((x) => x.owner === c.id); if (slot) { slot.car = p.car; showCars(); }
      save();
    },
    bets(c, m) {
      const p = player(c.id), b = cleanBets(m.bets); let ok = R.phase === 'bets' && m.round === R.id && !!b;
      if (ok && sum(b) > p.balance) ok = false;
      const slot = m.slot ?? null;
      if (ok && slot !== null) ok = [0, 1, 2].includes(slot) && (R.cars[slot].owner ?? c.id) === c.id && !!b['w' + slot] && !!b['s' + slot];
      if (ok) { R.bets[c.id] = b; if (seat(c.id, slot)) showCars(); save(); }
      say(c, { type: 'bets', seq: m.seq, ok, bets: R.bets[c.id] || {}, slot: slotOf(c.id), balance: p.balance });
    },
    topup(c) { const p = player(c.id); if (p.balance < 1 && !(R.phase === 'race' && R.pay[c.id]?.total)) { p.balance = START_BALANCE; if (R.phase === 'bets') { delete R.bets[c.id]; if (seat(c.id, null)) showCars(); } save(); } say(c, { type: 'balance', balance: p.balance }); },
  };
  return {
    // send(строка) — как отправить сообщение игроку; возвращает приём сообщений от него
    join(id, send) {
      const c = { id, send }; clients.add(c); const p = player(id);
      say(c, { type: 'hello', balance: p.balance, history: db.history, round: roundFor(id), bets: R.bets[id] || {}, race: R.phase === 'bets' ? null : raceFor(id), result: R.phase === 'result' ? resultFor(id) : null });
      return {
        receive(text) { let m; try { m = JSON.parse(text); } catch { return; } if (m && Object.hasOwn(on, m.type)) on[m.type](c, m); },
        leave() { clients.delete(c); },
      };
    },
    tick() { if (now() >= due()) next(); },              // вызывать несколько раз в секунду
    skip() { next(); }, get phase() { return R.phase; },  // для проверок: перейти к следующему этапу, не дожидаясь времени
  };
}
