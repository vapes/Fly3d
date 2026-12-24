// Звуки на WebAudio, без файлов: моторы, трибуны, удары, юз, выигрыш.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('oval3d.muted') === '1';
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
    localStorage.setItem('oval3d.muted', m ? '1' : '0');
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

  // Моторы трёх машин и гул трибун. levels: [{ v: скорость 0..1, g: громкость 0..1 }], crowd 0..1
  engines(levels, crowd = 0) {
    if (!this.ctx) return;                       // включается только после первого нажатия
    const ctx = this.ctx, t = ctx.currentTime;
    if (!this.eng) {
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) curve[i] = Math.tanh((i / 128 - 1) * 3);
      this.eng = [0, 1, 2].map((i) => {
        const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), sh = ctx.createWaveShaper(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        o1.type = 'sawtooth'; o2.type = 'square'; o2.detune.value = 9 + i * 5;
        sh.curve = curve; f.type = 'lowpass'; f.Q.value = 1.2; g.gain.value = 0;
        o1.connect(sh); o2.connect(sh); sh.connect(f).connect(g).connect(this.master);
        o1.start(); o2.start();
        return { o1, o2, f, g };
      });
      const len = ctx.sampleRate * 3, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 0.6;
      this.crowdG = ctx.createGain(); this.crowdG.gain.value = 0;
      src.connect(f).connect(this.crowdG).connect(this.master); src.start();
    }
    levels.forEach(({ v, g }, i) => {
      const e = this.eng[i], hz = 38 + v * 120 + i * 4;
      e.o1.frequency.setTargetAtTime(hz, t, 0.06); e.o2.frequency.setTargetAtTime(hz / 2, t, 0.06);
      e.f.frequency.setTargetAtTime(300 + v * 1500, t, 0.08);
      e.g.gain.setTargetAtTime(g * 0.16, t, 0.08);
    });
    this.crowdG.gain.setTargetAtTime(crowd * 0.22, t, 0.3);
  }

  beep(go) { this.tone(go ? 1240 : 620, go ? 0.6 : 0.18, 'square', 0.12); }
  screech(v = 1) { this.noise(0.9, 0.35 * v, 2300, 7); this.noise(0.7, 0.2 * v, 3100, 9, 0.1); }
  blow() { this.noise(0.18, 0.8, 500, 0.8); this.screech(); }
  crash() { this.noise(1.1, 1, 260, 0.5); this.noise(0.5, 0.8, 1700, 0.8); this.noise(1.4, 0.35, 5200, 1.2, 0.1); this.tone(85, 0.7, 'sine', 0.8, 28); }
  land() { this.noise(0.4, 0.7, 420, 0.7); this.tone(100, 0.3, 'sine', 0.4, 40); }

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
