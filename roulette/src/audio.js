// Звуки на WebAudio, без файлов: шарик по борту, щелчки по перегородкам, люк, падение, выигрыш.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('roulette3d.muted') === '1';
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.6;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setMuted(m) {
    this.muted = m;
    localStorage.setItem('roulette3d.muted', m ? '1' : '0');
    if (this.master) this.master.gain.value = m ? 0 : 0.6;
  }

  tone(freq, dur, type = 'sine', vol = 0.3, slideTo = null, delay = 0) {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noise(dur, vol = 0.4, freq = 800, q = 0.7, delay = 0, type = 'bandpass') {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  // непрерывный гул шарика по дорожке: level 0..1 — громкость, pitch — «скорость»
  roll(level, pitch = 1) {
    const ctx = this.ensure(); if (!ctx) return;
    if (!this.rollSrc) {
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < len; i++) { last = last * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = last * 6 + (Math.random() * 2 - 1) * 0.08; }
      this.rollSrc = ctx.createBufferSource();
      this.rollSrc.buffer = buf; this.rollSrc.loop = true;
      this.rollF = ctx.createBiquadFilter(); this.rollF.type = 'bandpass'; this.rollF.Q.value = 1.4;
      this.rollG = ctx.createGain(); this.rollG.gain.value = 0;
      this.rollSrc.connect(this.rollF).connect(this.rollG).connect(this.master);
      this.rollSrc.start();
    }
    const t = ctx.currentTime;
    this.rollG.gain.setTargetAtTime(level * 0.5, t, 0.05);
    this.rollF.frequency.setTargetAtTime(500 + pitch * 1400, t, 0.05);
  }

  tick(v = 1) { this.noise(0.025, 0.12 + 0.25 * v, 3500 + Math.random() * 1500, 5); this.tone(2400 + Math.random() * 600, 0.03, 'triangle', 0.04 * v); }
  clack() { this.noise(0.06, 0.5, 1800, 3); this.tone(900, 0.08, 'triangle', 0.12, 600); }
  thud() { this.noise(0.08, 0.5, 400, 1.5); this.tone(110, 0.15, 'sine', 0.3, 60); }
  door() { this.noise(0.12, 0.4, 700, 2); this.tone(180, 0.25, 'square', 0.06, 70); this.tone(90, 0.3, 'sine', 0.25, 45, 0.05); }
  whoosh() { this.noise(0.5, 0.35, 900, 0.6, 0, 'lowpass'); this.tone(700, 0.5, 'sine', 0.08, 140); }
  reveal() { [392, 523, 659].forEach((f, i) => this.tone(f, 0.35, 'sawtooth', 0.04, f * 1.01, i * 0.07)); this.noise(0.4, 0.12, 5000, 1, 0, 'highpass'); }
  drumroll(dur = 1) { for (let t = 0; t < dur; t += 0.06) this.noise(0.05, 0.08 + (t / dur) * 0.2, 260, 1.5, t); }

  coins(n = 6) {
    for (let i = 0; i < n; i++) {
      const f = 2200 + Math.random() * 1600;
      this.tone(f, 0.14, 'triangle', 0.08, f * 0.97, i * 0.055 + Math.random() * 0.02);
    }
  }

  win(big) {
    this.coins(big ? 14 : 6);
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.25, 'triangle', big ? 0.2 : 0.12, null, i * 0.09));
    if (big) [1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.15, null, 0.4 + i * 0.12));
  }

  chip() { this.noise(0.04, 0.35, 2800, 2); this.tone(1800, 0.05, 'triangle', 0.05); }
  click() { this.tone(600, 0.05, 'square', 0.05); }
}
