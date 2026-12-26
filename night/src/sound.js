// Звук игры: музыка, моторы, шины, удары, трибуны. Щелчки, фишки и сигналы старта — общие с первой версией.
// Моторы считаются при запуске: вспышки цилиндров проходят через «выхлопную трубу», у каждой модели свой двигатель.
import { Sfx } from '../../oval/src/audio.js';

// Длина петель в секундах, из tools/sound.py: в файле по 0.2 с запаса с краёв
const LOOPS = { menu: 33.23077, race1: 32.72728, race2: 75.42857, race3: 47.56098, race4: 32.72728, crowd: 12, skid: 2.7 };
const RACES = ['race1', 'race2', 'race3', 'race4'], MASTER = 0.8, BASE = [2600, 6200];
// fire — моменты вспышек в долях цикла (два оборота) и сторона выхлопа, pipe — длина трубы в мс, idle/max — обороты,
// rough — разница цилиндров, bank — громкость второй стороны, sub — низ
const even = (n) => Array.from({ length: n }, (_, i) => [i / n, i % 2]);
export const ENGINES = [
  { name: 'V10', fire: even(10).map(([a, b]) => [a + (b ? 0.022 : 0), b]), pipe: [2.9, 3.3], ring: 0.62, dull: 0.42, rough: 0.45, bank: 0.6, sub: 0.3, idle: 1300, max: 8400, gain: 0.9 },
  { name: 'V8', fire: [0, 1, 1, 0, 1, 0, 0, 1].map((b, i) => [i / 8, b]), pipe: [6.4, 7.3], ring: 0.7, dull: 0.3, rough: 0.4, bank: 0.5, sub: 0.42, idle: 900, max: 6600, gain: 1.15 },
  { name: 'V12', fire: even(12), pipe: [2.1, 2.35], ring: 0.66, dull: 0.4, rough: 0.35, bank: 0.62, sub: 0.24, idle: 1400, max: 9000, gain: 0.85 },
];
// Одна петля мотора на заданных оборотах: целое число циклов, все задержки замкнуты в кольцо, поэтому стыка нет
export function engineLoop(E, rpm, sr, seed = 1) {
  const cyc = 40, T = 120 / rpm, n = Math.round(cyc * T * sr), out = new Float32Array(n), side = [new Float32Array(n), new Float32Array(n)];
  let s = seed * 7919; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), hard = Math.min(1, rpm / 7000), cylAmp = E.fire.map(() => 1 + E.rough * (2 * rnd() - 1));
  for (let c = 0; c < cyc; c++) E.fire.forEach(([a, b], k) => {
    const at = ((c + a) / cyc) * n + (rnd() - 0.5) * 0.02 * T * sr, amp = cylAmp[k] * (0.82 + 0.36 * rnd()), len = Math.min(0.011, T * 0.3) * sr, up = 0.00035 * sr, dn = (0.0005 + 0.0014 * (1 - hard)) * sr;
    for (let i = 0; i < len; i++) { const e = (1 - Math.exp(-i / up)) * Math.exp(-i / dn), j = (Math.floor(at) + i + n) % n; side[b][j] += amp * (e * (1 + 1.4 * (rnd() - 0.5) * hard) - 0.22 * Math.exp(-i / (dn * 2.6)) * (1 - Math.exp(-i / dn))); }
  });
  for (const b of [0, 1]) {
    const d = Math.round((E.pipe[b] / 1000) * sr), y = side[b], buf = new Float32Array(n); let lp = 0;
    for (let pass = 0; pass < 3; pass++) for (let i = 0; i < n; i++) { lp += (1 - E.dull * 0.5) * (buf[(i - d + n) % n] - lp); buf[i] = y[i] - E.ring * lp; }      // открытый конец трубы отражает волну с обратным знаком
    for (let i = 0; i < n; i++) out[i] += buf[i] * (b ? E.bank : 1);
  }
  // низ: гул впуска на половине и четверти частоты вспышек
  for (let i = 0; i < n; i++) { const w = (i / n) * cyc * 2 * Math.PI, o = E.fire.length; out[i] += E.sub * (Math.sin(w * o / 2 + 0.6 * Math.sin(w)) + 0.7 * Math.sin(w * o / 4 + 1)); }
  let m = 0, p = 0; for (const v of out) m += v / n; for (let i = 0; i < n; i++) { out[i] -= m; p += out[i] * out[i] / n; }
  const k = 1.15 / Math.sqrt(p); for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * k) * 0.6;
  return out;
}
// Скорость 0…1 → передача и обороты 0…1
const GEARS = [0.17, 0.32, 0.5, 0.72, 1.06];
export function gearbox(v, g = 0) {
  while (g < 4 && v > GEARS[g] * 0.97) g++;
  while (g > 0 && v < GEARS[g - 1] * 0.86) g--;
  return [g, Math.max(0.16, Math.min(1, v / GEARS[g]))];
}

export class Sound extends Sfx {
  constructor() { super(); this.musicOn = localStorage.getItem('night.music') !== '0'; this.buf = {}; this.want = null; this.track = null; this.slow = 1; this.voices = null; }
  ensure() {
    const fresh = !this.ctx, c = super.ensure();
    if (c && fresh) this.wire(c);
    return c;
  }
  wire(c) {
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 8; lim.ratio.value = 10; lim.attack.value = 0.004; lim.release.value = 0.2;
    this.master.disconnect(); this.master.connect(lim).connect(c.destination); this.master.gain.value = this.muted ? 0 : MASTER;
    this.mf = c.createBiquadFilter(); this.mf.type = 'lowpass'; this.mf.frequency.value = 20000; this.mf.Q.value = 0.8;
    this.duck = c.createGain(); this.mf.connect(this.duck).connect(this.master);
    for (const k of ['crowd', 'cheer', 'skid', 'hit']) this.load(k);
    if (this.want) this.music(this.want, true);
  }
  setMuted(m) { super.setMuted(m); if (this.master) this.master.gain.value = m ? 0 : MASTER; if (!m && this.want) this.music(this.want, true); }
  setMusic(on) { this.musicOn = on; localStorage.setItem('night.music', on ? '1' : '0'); if (on) this.music(this.want, true); else this.stopTrack(0.3); }
  hide(h) { if (!this.ctx) return; if (h) this.ctx.suspend(); else this.ctx.resume(); }
  load(k) {
    return (this.buf[k] ??= fetch(new URL(`./snd/${k}.mp3`, import.meta.url)).then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
      .then((b) => new Promise((ok, no) => this.ctx.decodeAudioData(b, ok, no))).catch(() => { delete this.buf[k]; return null; }));      // без файла игра идёт дальше, просто тише
  }
  node(b, k, out, vol) {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(); s.buffer = b; g.gain.value = vol;
    if (LOOPS[k]) { s.loop = true; s.loopStart = 0.1; s.loopEnd = 0.1 + LOOPS[k]; }
    s.connect(g).connect(out); s.start(0, LOOPS[k] ? 0.1 : 0); return { s, g, k };
  }
  async shot(k, vol, rate = 1) { if (!this.ensure()) return; const b = await this.load(k); if (b) this.node(b, k, this.master, vol).s.playbackRate.value = rate; }

  // ---------- музыка. what: 'menu' или 'race', id — номер раунда: от него зависит трек
  music(what, again, id = 0) {
    if (this.want === what && !again) return;
    if (!again) this.pick = what === 'menu' ? 'menu' : RACES[id % RACES.length]; this.want = what;
    if (!this.ctx || !this.musicOn || this.muted || !what) return;
    const k = this.pick; if (this.track?.k === k) return;
    this.load(k).then((b) => { if (!b || this.pick !== k || !this.musicOn || this.muted || this.track?.k === k) return; this.stopTrack(what === 'menu' ? 1.6 : 0.35); this.track = this.node(b, k, this.mf, 0); this.track.g.gain.setTargetAtTime(what === 'menu' ? 0.85 : 0.6, this.ctx.currentTime, what === 'menu' ? 0.6 : 0.05); });
  }
  preload(id) { if (this.ctx && this.musicOn && !this.muted) this.load(RACES[id % RACES.length]); }
  stopTrack(fade) { const o = this.track, t = this.ctx?.currentTime; this.track = null; if (!o) return; o.g.gain.cancelScheduledValues(t); o.g.gain.setTargetAtTime(0, t, fade / 3); o.s.stop(t + fade * 2); if (o.k !== 'menu') delete this.buf[o.k]; }      // раскодированный трек занимает десятки мегабайт

  // ---------- моторы, шины и трибуны, каждый кадр. cars: [{ v: скорость 0…1, rev: газ на месте, g: громкость, d: метры до камеры, pan, model, slip }]
  update(cars, { crowd = 0, slow = 1, dt = 0.016, cut = false, hush = slow } = {}) {
    const c = this.ctx; if (!c || c.state === 'closed') return;
    const t = c.currentTime;
    if (!this.voices) this.voices = cars.map(() => {
      const f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner?.() ?? c.createGain(); f.type = 'lowpass'; f.Q.value = 0.7; g.gain.value = 0; f.connect(g).connect(p).connect(this.master); return { f, g, p, gear: 0, rpm: 0.16, v: 0, dop: 1, d: 0, shift: 0, model: -1, src: [] };
    });
    this.loops ??= [];
    let skid = 0;
    cars.forEach((q, i) => {
      const o = this.voices[i], E = ENGINES[q.model] ?? ENGINES[0];
      if (o.model !== q.model) {
        o.src.forEach(({ s }) => s.stop()); o.model = q.model;
        const L = (this.loops[q.model] ??= BASE.map((r) => { const d = engineLoop(E, r, c.sampleRate, 3), b = c.createBuffer(1, d.length, c.sampleRate); b.getChannelData(0).set(d); return b; }));
        o.src = L.map((b) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g).connect(o.f); s.start(0, b.duration * i / 3); return { s, g }; });
      }
      let load = 1, rpm;
      if (q.rev != null) { rpm = q.rev; o.gear = 0; load = rpm > o.rpm ? 1 : 0.45; } else {
        const [g, r] = gearbox(q.v, o.gear); if (g > o.gear && q.g > 0) o.shift = 0.11; o.gear = g; rpm = r; load = q.v < o.v - 0.0006 ? 0.4 : 1;
      }
      o.v = q.v; o.shift = Math.max(0, o.shift - dt); o.rpm += (rpm - o.rpm) * Math.min(1, dt * (q.rev != null ? 14 : 22));
      const near = cut || !(dt > 0) ? 0 : (q.d - o.d) / dt; o.d = q.d; o.dop += ((cut || Math.abs(near) > 160 ? 1 : 1 / (1 + near / 340)) - o.dop) * Math.min(1, dt * 12);      // пролёт мимо камеры
      const hz = (E.idle + (E.max - E.idle) * o.rpm) * (0.985 + 0.015 * i) * o.dop * (0.5 + 0.5 * slow), x = Math.max(0, Math.min(1, (hz - 2800) / 2600));
      o.src.forEach(({ s, g }, j) => { s.playbackRate.setTargetAtTime(hz / BASE[j], t, 0.025); g.gain.setTargetAtTime(Math.sqrt(j ? x : 1 - x), t, 0.03); });
      o.f.frequency.setTargetAtTime((700 + 6500 * o.rpm * load) * (0.35 + 0.65 * slow) * (0.4 + 0.6 * Math.min(1, q.g * 1.6)), t, 0.05);
      o.g.gain.setTargetAtTime(q.g * E.gain * 0.62 * (0.45 + 0.55 * o.rpm) * (0.7 + 0.3 * load) * (o.shift > 0 ? 0.25 : 1), t, o.shift > 0 ? 0.012 : 0.05);
      o.p.pan?.setTargetAtTime(Math.max(-0.8, Math.min(0.8, q.pan || 0)), t, 0.05);
      skid = Math.max(skid, (q.slip || 0) * q.g);
    });
    // шины и трибуны
    if (!this.bed) { this.bed = {}; for (const k of ['skid', 'crowd']) this.load(k).then((b) => { if (b) this.bed[k] = this.node(b, k, this.master, 0); }); }
    this.bed.skid?.g.gain.setTargetAtTime(Math.min(1, skid) * 0.5, t, 0.06); this.bed.skid?.s.playbackRate.setTargetAtTime(0.7 + 0.3 * slow, t, 0.1);
    this.bed.crowd?.g.gain.setTargetAtTime(crowd * 0.55, t, 0.4);
    // в замедлении и до старта музыка глохнет
    if (hush !== this.slow) { this.slow = hush; this.mf.frequency.setTargetAtTime(hush > 0.95 ? 20000 : 350 + 2200 * hush, t, hush > 0.95 ? 0.05 : 0.08); }
  }
  screech(v = 1) { this.noise(0.35, 0.12 * v, 2600, 5); }
  crash() { this.shot('hit', 1.1, 0.62); this.shot('hit', 0.6, 1.1); this.noise(1.1, 0.8, 260, 0.5); this.noise(0.5, 0.5, 1700, 0.8); this.noise(1.6, 0.28, 5200, 1.2, 0.1); this.tone(85, 0.8, 'sine', 0.8, 26); this.shot('cheer', 0.4); this.dip(1.2); }
  land() { this.shot('hit', 0.8, 0.8); this.noise(0.4, 0.5, 420, 0.7); this.tone(100, 0.3, 'sine', 0.4, 40); }
  win(big) { super.win(big); this.shot('cheer', big ? 1 : 0.75); }
  dip(sec) { const g = this.duck?.gain, t = this.ctx?.currentTime; if (g) { g.cancelScheduledValues(t); g.setTargetAtTime(0.35, t, 0.02); g.setTargetAtTime(1, t + sec, 0.4); } }      // удар слышно поверх музыки
}
