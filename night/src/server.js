// Сервер игры. Пока работает внутри страницы (см. net.js), но ничего не знает ни о ней, ни о графике:
// на входе и выходе только JSON-сообщения, время и хранилище передаются снаружи. Его можно запустить в Node без изменений.
//
// Круг: ставки → гонка → итог → ставки… Идёт сам по часам, ставил кто-нибудь или нет.
//
// Игрок → сервер
//   {type:'car',   car}                 машина из гаража; выйдет на старт, если ставки ещё открыты, иначе в следующей гонке
//   {type:'bets',  round, seq, bets}    все ставки игрока целиком: {w0: 25, s1: 5}
//   {type:'topup'}                      пополнить пустой баланс
// Сервер → игрок
//   {type:'hello', now, balance, history, round, bets, race?, result?}   при подключении: всё, что происходит сейчас
//   {type:'round', now, round}          открылись ставки: round = {id, closesAt, lasts, card, grid, cars}
//   {type:'cars',  now, cars}           изменился состав
//   {type:'bets',  now, seq, ok, bets, balance}   какие ставки приняты
//   {type:'race',  now, race}           ставки закрыты: race = {id, startAt, resultAt, script, cars, bets, balance}
//   {type:'result', now, result}        выплаты: {id, winner, wins, stake, total, balance, history, nextAt}
//   {type:'balance', now, balance}
import { makeCard, drawOutcome, settle, randomSeed, BET_KEYS } from '../../oval/src/game.js';
import { planRace, gridOrder, encodeRace, playRace, FINISH_T } from '../../oval/src/race.js';
import { clean, RIVALS } from './config.js';

export const BETS_S = 20, LIGHTS_S = 3.2, RESULT_S = 9, START_BALANCE = 1000;
const r2 = (v) => Math.round(v * 100) / 100, sum = (b) => r2(Object.values(b || {}).reduce((a, v) => a + v, 0));

// now() — миллисекунды; storage — {load(), save(данные)}; seed — повторяемые заезды для проверок
export function createServer({ now, storage, seed = null, legacy = {} }) {
  const db = storage.load() || { players: {}, history: legacy.history || [], round: null }, clients = new Set();
  let R = db.round, n = 0;
  const save = () => { db.round = R; storage.save(db); };
  const player = (id) => (db.players[id] ??= { balance: legacy.balance ?? START_BALANCE, car: clean(legacy.car) });
  const say = (c, m) => c.send(JSON.stringify({ ...m, now: now() }));
  const all = (f) => { for (const c of clients) say(c, f(c.id)); };

  // машину на старт пока выставляет один игрок, соперники постоянные; mine помогает игре узнать свою
  const cars = (id, list = R.cars) => list.map(({ owner, car }) => ({ mine: owner === id, car }));
  const roundFor = (id) => ({ id: R.id, closesAt: R.closesAt, lasts: BETS_S, card: R.card, grid: R.grid, cars: cars(id) });
  const raceFor = (id) => ({ id: R.id, startAt: R.startAt, resultAt: R.resultAt, script: R.script, card: R.card, cars: cars(id), bets: R.bets[id] || {}, balance: player(id).balance });
  const resultFor = (id) => { const p = R.pay[id] || { wins: {}, total: 0 }; return { id: R.id, winner: R.script.winner, ...p, stake: sum(R.bets[id]), balance: player(id).balance, history: db.history, nextAt: R.nextAt }; };

  function open() {
    n++; const base = seed != null ? seed + n - 1 : randomSeed(), { pace, risk, oddsWin, oddsSafe } = makeCard(base), first = [...clients][0]?.id ?? Object.keys(db.players)[0];
    R = { id: (R?.id || 0) + 1, phase: 'bets', base, card: { pace, risk, oddsWin, oddsSafe }, grid: gridOrder(base), closesAt: now() + BETS_S * 1000, bets: {},
      cars: [{ owner: first ?? null, car: first ? player(first).car : clean() }, ...RIVALS.map((car) => ({ owner: null, car }))] };
    save(); all((id) => ({ type: 'round', round: roundFor(id) }));
  }
  function race() {                                      // исход выбирается только сейчас, когда ставки уже не изменить
    const card = makeCard(R.base), outcome = drawOutcome(card, seed != null ? (R.base ^ 0x9e3779b9) >>> 0 : randomSeed());
    R.script = encodeRace(planRace(outcome, seed != null ? R.base : randomSeed(), R.grid));
    R.phase = 'race'; R.startAt = now() + LIGHTS_S * 1000; R.resultAt = R.startAt + playRace(R.script).wallAt(FINISH_T + 3.4) * 1000; R.pay = {};
    for (const [id, b] of Object.entries(R.bets)) { player(id).balance = r2(player(id).balance - sum(b)); R.pay[id] = settle(card, b, outcome); }
    save(); all((id) => ({ type: 'race', race: raceFor(id) }));
  }
  function result() {
    for (const [id, p] of Object.entries(R.pay)) player(id).balance = r2(player(id).balance + p.total);
    db.history = [R.script.winner, ...db.history].slice(0, 10); R.phase = 'result'; R.nextAt = now() + RESULT_S * 1000;
    save(); all((id) => ({ type: 'result', result: resultFor(id) }));
  }
  const due = () => (R.phase === 'bets' ? R.closesAt : R.phase === 'race' ? R.resultAt : R.nextAt);
  const next = () => (R.phase === 'bets' ? race() : R.phase === 'race' ? result() : open());

  // После перезапуска гонка продолжается. Если она закончилась без нас — выплаты начисляются, а неразыгранные ставки ничего не стоят
  if (R?.phase === 'race' && now() >= R.resultAt) result();
  if (!R || now() >= due() - (R.phase === 'bets' ? 3000 : 0) || due() - now() > 120000) { if (R?.phase === 'race') result(); open(); }

  const on = {
    car(c, m) {
      const p = player(c.id); p.car = clean(m.car);
      const slot = R.phase === 'bets' && R.cars.find((x) => x.owner === c.id); if (slot) { slot.car = p.car; all((id) => ({ type: 'cars', cars: cars(id) })); }
      save();
    },
    bets(c, m) {
      const p = player(c.id), b = {}; let ok = R.phase === 'bets' && m.round === R.id && !!m.bets && typeof m.bets === 'object';
      if (ok) for (const k of BET_KEYS) { const v = m.bets[k]; if (v == null) continue; if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) ok = false; else if (r2(v) > 0) b[k] = r2(v); }
      if (ok && sum(b) > p.balance) ok = false;
      if (ok) { R.bets[c.id] = b; save(); }
      say(c, { type: 'bets', seq: m.seq, ok, bets: R.bets[c.id] || {}, balance: p.balance });
    },
    topup(c) { const p = player(c.id); if (p.balance < 1 && !(R.phase === 'race' && R.pay[c.id]?.total)) { p.balance = START_BALANCE; R.phase === 'bets' && delete R.bets[c.id]; save(); } say(c, { type: 'balance', balance: p.balance }); },
  };
  return {
    // send(строка) — как отправить сообщение игроку; возвращает приём сообщений от него
    join(id, send) {
      const c = { id, send }; clients.add(c); const p = player(id);
      if (R.phase === 'bets' && R.cars[0].owner == null) R.cars[0] = { owner: id, car: p.car };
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
