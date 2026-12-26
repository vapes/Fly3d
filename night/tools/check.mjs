// Проверка гаража: любые данные игрока приводятся к допустимым, а сервер честно ведёт ставки, деньги и время.
// Ставки и сценарии гонок общие с «Большим овалом»: их проверяет oval/tools/check.mjs.
import { RULES, clean, face, DEFAULT, HOUSE, MODELS, PAINTS, LIGHTS, FINISH, LIVERY, WINGS, RIMS, GLOWS } from '../src/config.js';
import { createServer } from '../src/server.js';
import { playRace, FINISH_T } from '../../oval/src/race.js';
import { unpackReplay, packReplay, VERSION } from '../src/replay.js';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
const fail = (m) => { console.error('ОШИБКА: ' + m); process.exit(1); }, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sizes = { model: MODELS, paint: PAINTS, light: LIGHTS, finish: FINISH, livery: LIVERY, wing: WINGS, rim: RIMS, glow: GLOWS };
for (const bad of [null, undefined, 5, 'x', [], {}, { num: '<b>' }, { num: '123' }, { num: '' }, { paint: 99 }, { paint: -1 }, { paint: 1.5 }, { rim: '2' }, { glow: NaN }, { splitter: 'да' }, { __proto__: { paint: 77 } }]) if (!same(clean(bad), DEFAULT)) fail('пропущены неверные данные: ' + JSON.stringify(bad));
for (const c of [DEFAULT, ...HOUSE]) if (!same(clean(c), { ...DEFAULT, ...c })) fail('испорчена верная машина ' + c.num);
let n = 0; for (const [k, list] of Object.entries(sizes)) for (let i = 0; i < list.length; i++, n++) if (clean({ ...DEFAULT, [k]: i })[k] !== i) fail(`вариант ${k}=${i} недоступен`);
for (let i = 0; i < PAINTS.length; i++) if (!/^#[0-9a-f]{6}$/.test(face({ ...DEFAULT, paint: i }).css)) fail('цвет плашки ' + i);
if (/makeCard|cardOf|drawOutcome|planRace|randomSeed/.test(readFileSync(new URL('../src/main.js', import.meta.url), 'utf8'))) fail('игра сама считает исход, это дело сервера');
for (const [v, want] of [['<img src=x>', 'img srcx'], ['  Ёлка   5 ', 'Ёлка 5'], ['   ', DEFAULT.name], ['"&\'`', DEFAULT.name], ['ОченьДлинноеИмяМашины', 'ОченьДлинное'], [7, DEFAULT.name], ['Zoë-2!', 'Zoë-2!'], ['a\u202Eb\u0000', 'ab']]) if (clean({ name: v }).name !== want) fail(`имя ${JSON.stringify(v)} → ${clean({ name: v }).name}`);
console.log(`гараж: вариантов ${n}, OK`);

// ---------- сервер: ручное время, сообщения как по сети
let time = 1e12, disk = null; const boot = (o = {}) => createServer({ now: () => time, storage: { load: () => (disk ? JSON.parse(disk) : null), save: (d) => { disk = JSON.stringify(d); } }, ...o });
const player = (srv, id) => { const p = { id, log: [], round: null, race: null, result: null, balance: 0 }; const link = srv.join(id, (text) => { const m = JSON.parse(text); p.log.push(m.type); p.last = m; if (m.type === 'hello') Object.assign(p, { round: m.round, race: m.race, result: m.result, balance: m.balance }); if (m.type === 'round') Object.assign(p, { round: m.round, race: null, result: null }); if (m.type === 'race') { p.race = m.race; p.balance = m.race.balance; } if (m.type === 'result') { p.result = m.result; p.balance = m.result.balance; } if (m.type === 'cars') p.round.cars = m.cars; if (m.type === 'balance') p.balance = m.balance; }); p.send = (m) => link.receive(typeof m === 'string' ? m : JSON.stringify(m)); p.leave = link.leave; return p; };
const go = (srv, until) => { for (let k = 0; !until() && k < 3000; k++) { time += 100; srv.tick(); } if (!until()) fail('сервер застрял'); }, near = (a, b) => Math.abs(a - b) < 0.006;
{
  let srv = boot(), a = player(srv, 'a'), b = player(srv, 'b'), t0 = time;
  // без ставок гонка начинается сама и вовремя
  go(srv, () => a.race); if (Math.abs(time - t0 - 20000) > 200) fail('ставки закрылись не вовремя'); if (a.balance !== 1000) fail('списано без ставки');
  if (JSON.stringify(a.race.script) !== JSON.stringify(b.race.script)) fail('игрокам пришли разные сценарии');
  a.send({ type: 'bets', round: a.round.id, seq: 1, bets: { w0: 100 } }); if (a.last.ok || a.last.balance !== 1000) fail('ставка принята после закрытия');
  go(srv, () => a.result);
  const plan = playRace(a.race.script), at = (time - a.race.startAt) / 1000; if (plan.raceAt(at) < FINISH_T + 3) fail('итог пришёл раньше финиша'); if (plan.order[0] !== a.result.winner) fail('в сценарии победил не тот');
  go(srv, () => a.round.id === 2 && !a.race);
  // неверные сообщения
  for (const bad of [{ w0: -5 }, { w0: 1e9 }, { w0: '10' }, { w0: 600, s1: 600 }, null, 7]) { a.send({ type: 'bets', round: a.round.id, seq: 2, bets: bad }); if (a.last.ok) fail('принята неверная ставка ' + JSON.stringify(bad)); }
  for (const bad of ['', '{', 'null', '[]', '{"type":"constructor"}', '{"type":"car","car":{"num":"<b>"}}', { type: 'topup' }]) a.send(bad);
  a.send({ type: 'bets', round: 1, seq: 3, bets: { w0: 5 } }); if (a.last.ok) fail('принята ставка на прошлую гонку');
  if (a.last.balance !== 1000) fail('баланс изменился от мусора');
  // своя машина: по умолчанию её нет, выходит только с обеими ставками, второй игрок чужое место не займёт
  const names = (p) => p.round.cars.map((x) => x.car.name).join(), house = HOUSE.map((x) => x.name).join(), mine = (p) => p.round.cars.findIndex((x) => x.mine), put = (p, slot, bets) => { p.send({ type: 'bets', round: p.round.id, seq: 4, bets, slot }); return p.last.ok; };
  if (names(a) !== house || mine(a) !== -1) fail('своя машина в заезде без спроса');
  a.send({ type: 'car', car: { ...DEFAULT, name: 'Ракета', num: '5' } }); if (names(a) !== house) fail('машина вышла на старт из гаража сама');
  for (const [s, bets] of [[1, {}], [1, { w1: 5 }], [1, { s1: 5 }], [1, { w0: 5, s0: 5 }], [3, { w1: 5, s1: 5 }], ['1', { w1: 5, s1: 5 }], ['__proto__', { w1: 5, s1: 5 }]]) if (put(a, s, bets)) fail('машина выставлена без обеих ставок: ' + s + JSON.stringify(bets));
  if (!put(a, 1, { w1: 5, s1: 5 }) || mine(a) !== 1 || b.round.cars[1].car.name !== 'Ракета' || b.round.cars[1].mine || !b.round.cars[1].taken) fail('машина не вышла на старт');
  if (put(b, 1, { w1: 5, s1: 5 })) fail('занято чужое место'); if (!put(b, 2, { w2: 5, s2: 5 }) || mine(b) !== 2) fail('второй игрок не вышел на старт');
  if (!put(a, 0, { w0: 5, s0: 5 }) || mine(a) !== 0 || a.round.cars[1].car.name !== HOUSE[1].name) fail('пересадка'); put(b, null, {}); if (!put(a, 0, { w0: 5, s0: 5, w2: 1 })) fail('ставка рядом со своей машиной');
  a.send({ type: 'car', car: { ...DEFAULT, name: 'Стрела' } }); if (a.round.cars[0].car.name !== 'Стрела') fail('имя не обновилось');
  { const again = player(boot(), 'a'); if (mine(again) !== 0 || again.round.cars[0].car.name !== 'Стрела') fail('машина потеряна после перезапуска'); }
  srv.skip(); if (!a.race.cars[0].mine || a.race.cars[0].car.name !== 'Стрела' || a.balance !== 989) fail('гонка со своей машиной'); srv.skip();
  if (a.result.history[0].name !== a.race.cars[a.result.winner].car.name) fail('в истории не тот победитель'); srv.skip(); if (names(a) !== house) fail('машина осталась на следующую гонку');
  if (new Set(a.round.card.oddsWin).size !== 1 || new Set(a.round.card.oddsSafe).size !== 1) fail('шансы у машин разные');
  // тысяча гонок: деньги сходятся до копейки
  let staked = 0, paid = 0, tapes = 0; const won = [0, 0, 0], odd = { stall: 0, pile: 0, brakes: 0, spin: 0, dent: 0, saved: 0 };
  for (let k = 0; k < 1000; k++) {
    const before = a.balance, bets = { ['w' + (k % 3)]: 1.25, ['s' + ((k + 1) % 3)]: 2 }; a.send({ type: 'bets', round: a.round.id, seq: 9, bets }); if (!a.last.ok) fail('ставка не принята');
    srv.skip(); if (!near(a.balance, before - 3.25)) fail('ставка списана неверно'); srv.skip();
    if (k % 5 === 0) {
      const tape = unpackReplay(a.result.replay); if (!tape || !same(tape.script, a.race.script) || !same(tape.cars.map((x) => x.car), a.race.cars.map((x) => x.car))) fail('повтор не совпал с гонкой'); tapes++;
    }
    const o = a.race.script; won[o.winner]++; o.wreck.forEach((w) => { if (w?.kind) odd[w.kind]++; }); const inc = o.slips.find((x) => x.kind); if (inc) { odd[inc.kind]++; if (inc.car === o.winner && o.wreck.filter((w) => w?.kind === 'pile').length === 2) odd.saved++; } const want = Object.entries(bets).reduce((x, [key, v]) => x + ((key[0] === 'w' ? o.winner === +key[1] : !o.crashed[+key[1]]) ? Math.round(v * a.race.card[key[0] === 'w' ? 'oddsWin' : 'oddsSafe'][+key[1]] * 100) / 100 : 0), 0);
    if (!near(a.result.total, want) || !near(a.balance, before - 3.25 + want)) fail('выплата неверна'); staked += 3.25; paid += want; srv.skip();
  }
  if (b.balance !== 1000) fail('чужие ставки задели другого игрока');
  // перезапуск посреди гонки: та же гонка, ставка не потеряна
  a.send({ type: 'bets', round: a.round.id, seq: 10, bets: { s0: 10, s1: 10, s2: 10 } }); const was = a.balance; srv.skip(); time += 15000; const script = JSON.stringify(a.race.script);
  let s2 = boot(), a2 = player(s2, 'a'); if (!a2.race || JSON.stringify(a2.race.script) !== script) fail('после перезапуска гонка другая'); go(s2, () => a2.result); const end = a2.balance; if (!near(end, was - 30 + a2.result.total) || !(a2.result.total > 0)) fail('после перезапуска выплата неверна');
  // перезапуск после конца гонки: выплата один раз
  go(s2, () => !a2.race); a2.send({ type: 'bets', round: a2.round.id, seq: 1, bets: { s0: 10, s1: 10, s2: 10 } }); s2.skip(); const pay = JSON.parse(disk).round.pay.a.total; time += 3600000; let a3 = player(boot(), 'a'); if (!near(a3.balance, end - 30 + pay)) fail('выплата после паузы'); a3 = player(boot(), 'a'); if (!near(a3.balance, end - 30 + pay)) fail('выплата начислена дважды');
  // перезапуск во время ставок: круг продолжается, ставка на месте; если круг истёк — деньги не тронуты
  a3.send({ type: 'bets', round: a3.round.id, seq: 1, bets: { w0: 5 } });
  time += 5000; const s5 = boot(), a5 = player(s5, 'a'); if (a5.log[0] !== 'hello' || a5.last.bets === undefined) fail('нет приветствия');
  time += 60000; const a6 = player(boot(), 'a'); if (!near(a6.balance, a3.balance)) fail('неразыгранная ставка списана');
  console.log(`повторы: ${tapes} гонок по ссылке совпали, OK`);
  console.log(`победы: ${won.join(' / ')}; не завелась ${odd.stall}, столкновений ${odd.pile / 2}, удар о стену насмерть ${odd.brakes}, помята и едет ${odd.dent}, разворот ${odd.spin}, пострадала, но выиграла после чужого столкновения ${odd.saved}`);
  console.log(`сервер: 1000 гонок, возврат ${((100 * paid) / staked).toFixed(1)}%, сценарий ${(script.length / 1024).toFixed(0)} КБ, OK`);
}

// ---------- ссылки на повтор: своя машина, испорченные коды и неизменность старых ссылок
{
  const car = clean({ name: 'Ёж-2 Ω!', num: '07', paint: 11, light: 5, finish: 2, livery: 3, wing: 0, splitter: false, rim: 4, glow: 6 }), code = packReplay({ id: 123456, seed: 0xffffffff, winner: 2, crashed: [true, false, false], grid: [2, 0, 1], cars: [null, car, null] }), r = unpackReplay(code);
  for (let model = 0; model < MODELS.length; model++) { const c = { ...car, model }, x = unpackReplay(packReplay({ id: 1, seed: 5, winner: 1, crashed: [false, false, false], grid: [0, 1, 2], cars: [c, null, c] })); if (!same(x.cars[0].car, c) || !same(x.cars[2].car, c)) fail('модель потеряна в ссылке: ' + model); }
  if (unpackReplay('1.1.8.22021.h.501121005_0KDQsNC60LXRgtCw.h.xqin00x')?.cars[1].car.model !== 0) fail('старая ссылка не открылась');
  if (!r || r.id !== 123456 || !same(r.cars[1].car, car) || !same(r.cars[0].car, HOUSE[0]) || r.script.winner !== 2 || !same(r.script.crashed, [true, false, false])) fail('повтор со своей машиной'); if (code.length > 120 || encodeURIComponent(code) !== code) fail('ссылка длинная или с лишними знаками: ' + code);
  for (let i = 0; i < code.length; i++) if (unpackReplay(code.slice(0, i)) || unpackReplay(code.slice(0, i) + (code[i] === '1' ? '2' : '1') + code.slice(i + 1))) fail('принята испорченная ссылка');
  for (const bad of ['', '.', 'x', 'a.b.c.d.e.f.g.h', '.'.repeat(300)]) if (unpackReplay(bad)) fail('принят мусор');
  // старые ссылки показывают те же гонки, что и раньше: первая версия — 3 круга, вторая — старт друг за другом
  const digest = (x) => createHash('sha256').update(JSON.stringify(x.script)).digest('hex').slice(0, 12), GOLD = { 5: '1cb21cfb4858' }, hash = digest(r), body = '.1.8.22021.h.501121005_0KDQsNC60LXRgtCw.h.';
  for (const [link, want] of [['1' + body + 'xqin00x', 'a90b0f3c2708'], ['2' + body + 'xaaorge', '8410ea45ec65'], ['3.1.8.22012.h.501121005_0KDQsNC60LXRgtCw.h.x1d97x7h', '31e3aa570221'], ['4.25.0.23012.h.h.h.x57qiwa', '927315e1352c'], ['4.25.6.02012.h.h.h.xz9cgmr', '41fbe380dfe4']]) if (digest(unpackReplay(link)) !== want) fail('старая ссылка показывает другую гонку: ' + link);
  // особые случаи: удар о стену, разворот от толчка, отказ тормозов, победа помятой машины
  const kinds = (x) => x.script.wreck.map((w) => w?.kind ?? '-').join() + '/' + (x.script.slips.find((e) => e.kind)?.kind ?? '-');
  for (const [link, kind, want] of [
    ['5.25.grnhia.20012.h.h.h.x1ygnh4f', '-,-,-/dent', '97337749c31a'],
    ['5.25.6ekos5.20012.h.h.h.x1rllhkh', '-,-,-/spin', 'fa914af34560'],
    ['5.25.n686af.21012.h.h.h.x1dllsyu', 'brakes,-,-/-', '6ea5d12ef548'],
    ['5.25.17wdrqp.23012.h.h.h.x15tjjd9', 'pile,pile,-/dent', 'd2c47e15393c'],
  ]) { const x = unpackReplay(link); if (kinds(x) !== kind) fail('не тот случай: ' + kinds(x)); if (digest(x) !== want) fail(`расчёт гонок изменился: ${kind} ${digest(x)}, было ${want}. Увеличьте VERSION`); }
  if (r.script.laps !== RULES.laps || !r.script.line) fail('в сценарии не те правила');
  if (GOLD[VERSION] !== hash) fail(`расчёт гонок изменился (${hash}): старые ссылки покажут другую гонку. Увеличьте VERSION в replay.js и впишите сюда новую сумму`);
}
