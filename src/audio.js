// Синтезированные звуки на WebAudio — без внешних файлов.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('fly3d.muted') === '1';
    this.engine = null;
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
    localStorage.setItem('fly3d.muted', m ? '1' : '0');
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
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noise(dur, vol = 0.4, freq = 800, q = 0.7, delay = 0) {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + delay;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
  }

  engineStart(speedFactor = 1) {
    const ctx = this.ensure(); if (!ctx || this.engine) return;
    const o = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'sawtooth'; o2.type = 'square';
    o.frequency.value = 55 * speedFactor; o2.frequency.value = 56.5 * speedFactor;
    f.type = 'lowpass'; f.frequency.value = 420;
    g.gain.value = 0.0001;
    g.gain.exponentialRampToValueAtTime(0.06, ctx.currentTime + 0.6);
    o.connect(f); o2.connect(f); f.connect(g).connect(this.master);
    o.start(); o2.start();
    this.engine = { o, o2, g };
  }

  engineStop() {
    if (!this.engine || !this.ctx) return;
    const { o, o2, g } = this.engine;
    const t = this.ctx.currentTime;
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    o.stop(t + 0.55); o2.stop(t + 0.55);
    this.engine = null;
  }

  pickup(big) {
    if (big) {
      [660, 880, 1320].forEach((f, i) => this.tone(f, 0.18, 'triangle', 0.25, null, i * 0.06));
    } else {
      this.tone(720, 0.14, 'triangle', 0.22, 1100);
    }
  }
  rocketLaunch() { this.noise(0.9, 0.15, 2200, 0.5); }
  explosion() { this.noise(1.1, 0.7, 500, 1); this.tone(120, 0.6, 'sine', 0.4, 40); }
  whoosh() { this.noise(0.6, 0.35, 3000, 0.6); this.tone(900, 0.45, 'sawtooth', 0.05, 200); }
  pop() { this.noise(0.6, 0.35, 700, 1); this.tone(160, 0.35, 'sine', 0.2, 60); }
  splash() { this.noise(1.4, 0.6, 1400, 0.3); }
  win() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, 'triangle', 0.25, null, i * 0.11)); }
  lose() { this.tone(330, 0.5, 'sawtooth', 0.12, 110); }
  click() { this.tone(500, 0.05, 'square', 0.06); }
}
