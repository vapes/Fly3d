// Синтезированный звук: прибой, ветер, шипение доски, всплески, укулеле (Карплус — Стронг).
let ctx, master, music, ocean, hiss, on = true, timer = 0, next = 0, beat = 0;
try { on = localStorage.getItem('surf.sound') !== '0'; } catch { /* хранилище недоступно */ }
export const isOn = () => on;
const noiseBuf = (s) => { const b = ctx.createBuffer(1, ctx.sampleRate * s, ctx.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; };
let nb;
const plucks = {};
function pluck(f) {
  if (plucks[f]) return plucks[f];
  const sr = ctx.sampleRate, len = Math.floor(sr * 1.1), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0), N = Math.round(sr / f);
  const r = Array.from({ length: N }, () => Math.random() * 2 - 1); let y = 0;
  for (let i = 0; i < N; i++) r[i] = y = y * 0.5 + r[i] * 0.5;
  for (let i = 0; i < len; i++) { const j = i % N; d[i] = r[j]; r[j] = (r[j] * 0.5 + r[(j + 1) % N] * 0.5) * 0.994; }
  return (plucks[f] = b);
}
function loop(type, freq, q, g) {
  const s = ctx.createBufferSource(); s.buffer = nb; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const a = ctx.createGain(); a.gain.value = g; s.connect(f).connect(a).connect(master); s.start(); return { f, a };
}
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  ctx = new AC(); master = ctx.createGain(); master.gain.value = on ? 0.8 : 0; master.connect(ctx.destination);
  music = ctx.createGain(); music.gain.value = 0.16; music.connect(master);
  nb = noiseBuf(3); ocean = loop('lowpass', 480, 0.4, 0.3); loop('bandpass', 1100, 0.5, 0.035); hiss = loop('highpass', 3200, 0.3, 0.02);
  next = ctx.currentTime + 0.3; timer = setInterval(schedule, 120);
}
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const CH = [[60, 64, 67, 72], [55, 62, 67, 71], [57, 64, 69, 72], [60, 65, 69, 72]], MEL = [76, 0, 79, 76, 74, 0, 71, 0, 72, 0, 76, 72, 69, 0, 72, 0];
function schedule() {
  if (document.hidden || !on) { next = ctx.currentTime + 0.1; return; }
  while (next < ctx.currentTime + 0.35) {
    const bar = Math.floor(beat / 8) % 4, st = beat % 8, t = next + (beat % 2 ? 0.05 : 0);
    if ([0, 3, 4, 6].includes(st)) CH[bar].forEach((n, i) => note(n, t + (st % 4 ? 3 - i : i) * 0.013, st ? 0.32 : 0.5));
    if (Math.floor(beat / 32) % 2 && MEL[(bar * 4 + (st >> 1)) % 16] && st % 2 === 0) note(MEL[(bar * 4 + (st >> 1)) % 16], t, 0.7);
    next += 0.27; beat++;
  }
}
function note(m, t, g) { const s = ctx.createBufferSource(), a = ctx.createGain(); s.buffer = pluck(hz(m)); a.gain.value = g; s.connect(a).connect(music); s.start(t); }
export function setOn(v) { on = v; try { localStorage.setItem('surf.sound', v ? '1' : '0'); } catch { /* ок */ } if (ctx) master.gain.setTargetAtTime(v ? 0.8 : 0, ctx.currentTime, 0.05); }
export function pause(p) { if (ctx) p ? ctx.suspend() : ctx.resume(); }
// near — близость трубы 0..1, turn — нагрузка на кант, muffle — внутри трубы
export function ambience(near, turn, muffle) {
  if (!ctx) return; const t = ctx.currentTime;
  ocean.a.gain.setTargetAtTime(0.24 + near * 0.35, t, 0.15); ocean.f.frequency.setTargetAtTime(muffle ? 240 : 420 + near * 500, t, 0.2); hiss.a.gain.setTargetAtTime(0.012 + turn * 0.09, t, 0.06);
  music.gain.setTargetAtTime(muffle ? 0.04 : 0.16, t, 0.2);
}
function burst(freq, end, dur, g, type = 'lowpass') {
  if (!ctx) return; const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), a = ctx.createGain();
  s.buffer = nb; f.type = type; f.frequency.setValueAtTime(freq, t); f.frequency.exponentialRampToValueAtTime(end, t + dur); a.gain.setValueAtTime(0.001, t); a.gain.linearRampToValueAtTime(g, t + 0.03); a.gain.exponentialRampToValueAtTime(0.001, t + dur);
  s.connect(f).connect(a).connect(master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
}
function tone(m, at, dur, g, type = 'triangle') {
  if (!ctx) return; const t = ctx.currentTime + at, o = ctx.createOscillator(), a = ctx.createGain(); o.type = type; o.frequency.value = hz(m); a.gain.setValueAtTime(0.001, t); a.gain.linearRampToValueAtTime(g, t + 0.01); a.gain.exponentialRampToValueAtTime(0.001, t + dur); o.connect(a).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
export const sfx = {
  click: () => tone(84, 0, 0.06, 0.1), bet: () => { tone(72, 0, 0.1, 0.16); tone(79, 0.07, 0.16, 0.16); }, skip: () => burst(500, 2600, 0.5, 0.18, 'bandpass'),
  snap: () => burst(5000, 700, 0.8, 0.45), air: () => burst(400, 2200, 1.1, 0.22, 'bandpass'), land: () => burst(2600, 250, 0.5, 0.6),
  crash: () => { burst(3500, 120, 2.2, 1); burst(400, 60, 1.6, 1); },
  win: (big) => [72, 76, 79, 84, ...(big ? [88, 91] : [])].forEach((m, i) => tone(m, i * 0.08, 0.5, 0.16)), lose: () => [64, 60, 55].forEach((m, i) => tone(m, i * 0.14, 0.4, 0.12)),
};
