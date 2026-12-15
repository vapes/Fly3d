// Звуки на WebAudio, без файлов. Штырьки звенят нотами пентатоники — фонарик «играет» мелодию,
// поднимаясь выше; крупные выигрыши отмечаются гонгом.
const PENTA = [0, 2, 4, 7, 9]; // гунн, шан, цзюэ, чжи, юй

export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('lantern3d.muted') === '1';
    this.recent = 0; // ограничение одновременных «динь», когда фонариков много
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setMuted(m) {
    this.muted = m;
    localStorage.setItem('lantern3d.muted', m ? '1' : '0');
    if (this.master) this.master.gain.value = m ? 0 : 0.5;
  }

  tone(freq, dur, type = 'sine', vol = 0.3, slideTo = null, delay = 0) {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noise(dur, vol = 0.4, freq = 800, q = 0.7, delay = 0, type = 'lowpass') {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  // нота пентатоники: ступень step от ля малой октавы вверх
  penta(step) {
    const oct = Math.floor(step / 5), i = ((step % 5) + 5) % 5;
    return 440 * 2 ** ((PENTA[i] + 12 * oct - 9) / 12);
  }

  launch() {
    this.noise(0.5, 0.12, 900, 0.8, 0, 'bandpass');
    this.tone(220, 0.4, 'sine', 0.08, 440);
  }

  // удар о штырёк: row — номер ряда (чем выше, тем выше нота)
  peg(row) {
    const now = performance.now();
    if (now - this.recent < 25) return;
    this.recent = now;
    const f = this.penta(row + 3);
    this.tone(f, 0.35, 'sine', 0.13);
    this.tone(f * 2.01, 0.18, 'triangle', 0.04);
  }

  coins(n = 4) {
    for (let i = 0; i < n; i++) {
      const f = 2200 + Math.random() * 1600;
      this.tone(f, 0.12, 'triangle', 0.07, f * 0.97, i * 0.05 + Math.random() * 0.02);
    }
  }

  gong(big = false) {
    const ctx = this.ensure(); if (!ctx) return;
    // негармонические обертоны — металлический гул
    [[98, 0.32], [131, 0.18], [196.5, 0.12], [262, 0.07], [347, 0.05]].forEach(([f, v]) => this.tone(f * (big ? 0.8 : 1), big ? 3.2 : 2, 'sine', v, f * 0.985));
    this.noise(0.25, 0.25, 1800, 1);
  }

  firecrackers() {
    for (let i = 0; i < 14; i++) this.noise(0.06, 0.35, 2500 + Math.random() * 2000, 0.8, 0.25 + i * 0.07 + Math.random() * 0.05, 'highpass');
  }

  // приземление в ячейку по её уровню
  land(tier) {
    if (tier === 0) { this.tone(260, 0.18, 'triangle', 0.08, 200); return; }
    if (tier <= 2) { this.coins(tier * 2 + 1); return; }
    this.coins(8);
    if (tier >= 3) this.gong(tier >= 5);
    if (tier >= 4) this.firecrackers();
  }

  click() { this.tone(600, 0.05, 'square', 0.05); }
}
