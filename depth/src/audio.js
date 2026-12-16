// Звуки «Глубины» на WebAudio без файлов: гул толщи, мотор, сонар, скрип корпуса, пузыри, хлопок.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('depth.muted') === '1';
    this.loops = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.6;
      // лёгкое «подводное» эхо
      this.wet = this.ctx.createGain();
      this.wet.gain.value = 0.25;
      const delay = this.ctx.createDelay(1);
      delay.delayTime.value = 0.23;
      const fb = this.ctx.createGain();
      fb.gain.value = 0.35;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass'; lp.frequency.value = 1400;
      this.wet.connect(delay); delay.connect(lp); lp.connect(fb); fb.connect(delay); lp.connect(this.master);
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setMuted(m) {
    this.muted = m;
    localStorage.setItem('depth.muted', m ? '1' : '0');
    if (this.master) this.master.gain.value = m ? 0 : 0.6;
  }

  noiseBuffer(sec = 2) {
    const ctx = this.ctx;
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  out(node, wet = false) {
    node.connect(this.master);
    if (wet) node.connect(this.wet);
  }

  tone(freq, dur, type = 'sine', vol = 0.3, slideTo = null, delay = 0, wet = false) {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    this.out(g, wet);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noise(dur, vol = 0.4, freq = 800, q = 0.7, delay = 0, type = 'bandpass', slideTo = null, wet = false) {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this._nb || (this._nb = this.noiseBuffer(2));
    src.loop = dur > 1.9;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.03, dur / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g);
    this.out(g, wet);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  // фон: гул толщи + мотор
  startLoops() {
    const ctx = this.ensure(); if (!ctx || this.loops) return;
    const src = ctx.createBufferSource();
    src.buffer = this._nb || (this._nb = this.noiseBuffer(2));
    src.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220;
    const amb = ctx.createGain(); amb.gain.value = 0.22;
    src.connect(lp).connect(amb).connect(this.master);
    src.start();
    const motor = ctx.createOscillator(); motor.type = 'sawtooth'; motor.frequency.value = 48;
    const mlp = ctx.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 160;
    const mg = ctx.createGain(); mg.gain.value = 0;
    motor.connect(mlp).connect(mg).connect(this.master);
    motor.start();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 7;
    const lg = ctx.createGain(); lg.gain.value = 6;
    lfo.connect(lg).connect(motor.frequency); lfo.start();
    this.loops = { lp, amb, motor, mg, lfo };
  }
  // motor 0..1, depth в метрах
  setLoops(motor, depth) {
    if (!this.loops) return;
    const t = this.ctx.currentTime;
    const L = this.loops;
    L.mg.gain.setTargetAtTime(0.05 * motor, t, 0.2);
    L.motor.frequency.setTargetAtTime(40 + motor * 30, t, 0.3);
    L.lfo.frequency.setTargetAtTime(5 + motor * 8, t, 0.3);
    L.lp.frequency.setTargetAtTime(Math.max(90, 260 - depth * 0.06), t, 0.5);
    L.amb.gain.setTargetAtTime(0.16 + Math.min(0.14, depth / 20000), t, 0.5);
  }

  ping() { this.tone(1180, 0.9, 'sine', 0.12, 1150, 0, true); }
  creak(k = 0.5) {
    const f = 140 + Math.random() * 160;
    this.noise(0.5 + Math.random() * 0.5, 0.12 + k * 0.18, f, 18, 0, 'bandpass', f * (0.6 + Math.random() * 0.3));
    this.tone(f * 0.5, 0.6, 'triangle', 0.03 + k * 0.04, f * 0.35);
  }
  bubbles(n = 6) {
    for (let i = 0; i < n; i++) {
      const f = 300 + Math.random() * 700;
      this.tone(f, 0.07 + Math.random() * 0.06, 'sine', 0.06, f * 2.2, i * 0.04 + Math.random() * 0.05);
    }
  }
  blow() {
    // продувка балласта
    this.noise(1.8, 0.5, 900, 0.6, 0, 'bandpass', 300);
    this.noise(1.2, 0.3, 2500, 0.5, 0.05, 'highpass');
    this.bubbles(14);
  }
  implode() {
    const ctx = this.ensure(); if (!ctx) return;
    this.tone(70, 1.6, 'sine', 0.9, 24);
    this.tone(140, 0.6, 'square', 0.25, 40);
    this.noise(1.4, 0.9, 400, 0.5, 0, 'lowpass', 80);
    this.noise(0.25, 0.7, 3000, 0.4, 0, 'highpass');
    this.noise(2.5, 0.25, 600, 0.8, 0.2, 'bandpass', 120, true);
    this.bubbles(18);
  }
  // хруст сминаемого металла, как у пивной банки, только огромной
  crumple(n = 1) {
    const ctx = this.ensure(); if (!ctx) return;
    const hits = n === 1 ? 14 : 22;
    for (let i = 0; i < hits; i++) {
      const d = Math.random() * (n === 1 ? 0.18 : 0.35);
      const f = 1200 + Math.random() * 4200;
      this.noise(0.04 + Math.random() * 0.08, 0.35 + Math.random() * 0.3, f, 6 + Math.random() * 10, d, 'bandpass');
    }
    // металлический стон и удар
    this.tone(n === 1 ? 210 : 160, 0.5, 'sawtooth', 0.12, n === 1 ? 90 : 60);
    this.tone(n === 1 ? 95 : 55, 0.7, 'sine', 0.7, 30);
    this.noise(0.5, 0.6, 500, 0.6, 0, 'lowpass', 120);
  }

  splash() {
    this.noise(1.2, 0.45, 1800, 0.5, 0, 'bandpass', 600);
    this.noise(0.6, 0.25, 4000, 0.5, 0.05, 'highpass');
  }
  win(big) {
    const notes = big ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047];
    notes.forEach((f, i) => this.tone(f, 0.35, 'triangle', 0.16, null, i * 0.09, true));
    if (big) this.tone(1568, 0.8, 'sine', 0.12, null, 0.5, true);
  }
  lose() { [330, 262, 196].forEach((f, i) => this.tone(f, 0.45, 'sawtooth', 0.07, f * 0.94, 0.4 + i * 0.18)); }
  click() { this.tone(660, 0.05, 'square', 0.05); }
  tick() { this.tone(1800, 0.03, 'sine', 0.04); }
}
