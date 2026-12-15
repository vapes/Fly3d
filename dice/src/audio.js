// Звуки на WebAudio, без файлов: стук костей в стакане, удары о сукно и борта, звон выигрыша.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('dice3d.muted') === '1';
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
    localStorage.setItem('dice3d.muted', m ? '1' : '0');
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

  // стук костей в стакане
  rattle(dur = 0.8) {
    for (let t = 0; t < dur; t += 0.045 + Math.random() * 0.05) this.noise(0.03, 0.25 + Math.random() * 0.2, 2400 + Math.random() * 1800, 3, t);
  }

  // удар кости: kind — floor / wall / die, v — скорость удара
  impact(kind, v) {
    const vol = Math.min(0.6, 0.05 + v * 0.035);
    if (kind === 'floor') { this.noise(0.06, vol * 1.3, 500 + Math.random() * 200, 1.2); this.tone(140, 0.06, 'sine', vol * 0.4); }
    else if (kind === 'wall') { this.noise(0.05, vol * 1.2, 900 + Math.random() * 300, 2); this.tone(220, 0.07, 'triangle', vol * 0.3); }
    else this.noise(0.035, vol * 1.1, 3200 + Math.random() * 1500, 4);
  }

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
