// Звуки на WebAudio без файлов: мотор, винт вертолёта, сирена, сигналы встречных, авария, монеты.
export class Sfx {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('goldrun.muted') === '1';
    this.loops = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setMuted(m) {
    this.muted = m;
    localStorage.setItem('goldrun.muted', m ? '1' : '0');
    if (this.master) this.master.gain.value = m ? 0 : 0.55;
  }

  noiseBuffer(sec = 2) {
    const ctx = this.ctx;
    const b = ctx.createBuffer(1, ctx.sampleRate * sec, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }

  tone(freq, dur, type = 'sine', vol = 0.3, slideTo = null, delay = 0) {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  }

  noise(dur, vol = 0.4, freq = 800, q = 0.7, delay = 0, type = 'bandpass', slideTo = null) {
    const ctx = this.ensure(); if (!ctx) return;
    const t = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this._nb || (this._nb = this.noiseBuffer(2));
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.setValueAtTime(freq, t); f.Q.value = q;
    if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t, Math.random()); src.stop(t + dur + 0.05);
  }

  // Постоянные звуки погони
  startLoops() {
    const ctx = this.ensure(); if (!ctx || this.loops) return;
    const L = {};
    // мотор: две пилы через фильтр
    L.engGain = ctx.createGain(); L.engGain.gain.value = 0;
    L.engF = ctx.createBiquadFilter(); L.engF.type = 'lowpass'; L.engF.frequency.value = 500;
    L.eng1 = ctx.createOscillator(); L.eng1.type = 'sawtooth'; L.eng1.frequency.value = 55;
    L.eng2 = ctx.createOscillator(); L.eng2.type = 'sawtooth'; L.eng2.frequency.value = 82;
    L.eng1.connect(L.engF); L.eng2.connect(L.engF);
    L.engF.connect(L.engGain).connect(this.master);
    // винт: шум, модулированный частотой лопастей
    L.rotSrc = ctx.createBufferSource(); L.rotSrc.buffer = this.noiseBuffer(2); L.rotSrc.loop = true;
    L.rotF = ctx.createBiquadFilter(); L.rotF.type = 'lowpass'; L.rotF.frequency.value = 420;
    L.rotAm = ctx.createGain(); L.rotAm.gain.value = 0.5;
    L.rotLfo = ctx.createOscillator(); L.rotLfo.frequency.value = 17;
    L.rotLfoG = ctx.createGain(); L.rotLfoG.gain.value = 0.5;
    L.rotLfo.connect(L.rotLfoG).connect(L.rotAm.gain);
    L.rotGain = ctx.createGain(); L.rotGain.gain.value = 0;
    L.rotSrc.connect(L.rotF).connect(L.rotAm).connect(L.rotGain).connect(this.master);
    // сирена (вой вверх-вниз)
    L.sir = ctx.createOscillator(); L.sir.type = 'square'; L.sir.frequency.value = 700;
    L.sirLfo = ctx.createOscillator(); L.sirLfo.frequency.value = 0.45;
    L.sirLfoG = ctx.createGain(); L.sirLfoG.gain.value = 260;
    L.sirLfo.connect(L.sirLfoG).connect(L.sir.frequency);
    L.sirF = ctx.createBiquadFilter(); L.sirF.type = 'lowpass'; L.sirF.frequency.value = 1800;
    L.sirGain = ctx.createGain(); L.sirGain.gain.value = 0;
    L.sir.connect(L.sirF).connect(L.sirGain).connect(this.master);
    for (const o of [L.eng1, L.eng2, L.rotSrc, L.rotLfo, L.sir, L.sirLfo]) o.start();
    this.loops = L;
  }

  // speed — м/с грузовика, heli — 0..1 громкость вертолёта, siren — 0..1
  setLoops(speed, heli, siren) {
    const L = this.loops; if (!L) return;
    const t = this.ctx.currentTime;
    const k = Math.min(1.4, speed / 32);
    L.eng1.frequency.setTargetAtTime(40 + 38 * k, t, 0.1);
    L.eng2.frequency.setTargetAtTime(61 + 55 * k, t, 0.1);
    L.engF.frequency.setTargetAtTime(280 + 500 * k, t, 0.1);
    L.engGain.gain.setTargetAtTime(speed > 0.5 ? 0.05 + 0.06 * k : 0.025, t, 0.15);
    L.rotGain.gain.setTargetAtTime(heli * 0.5, t, 0.3);
    L.sirGain.gain.setTargetAtTime(siren * 0.035, t, 0.3);
  }

  // Встречная машина сигналит и проносится мимо (эффект Доплера)
  horn(oncoming) {
    const f = oncoming ? 420 + Math.random() * 80 : 360;
    this.tone(f, 0.35, 'square', 0.04, f * 0.86);
    this.tone(f * 1.26, 0.35, 'square', 0.03, f * 1.26 * 0.86);
    this.noise(0.45, oncoming ? 0.22 : 0.12, 900, 0.8, 0.05, 'bandpass', 300);
  }

  whoosh() { this.noise(0.35, 0.18, 1400, 0.6, 0, 'bandpass', 400); }

  crash() {
    this.noise(1.2, 0.9, 900, 0.5, 0, 'lowpass', 120);
    this.noise(0.5, 0.6, 2600, 1.2, 0.02);
    this.tone(70, 0.8, 'sine', 0.6, 32);
    for (let i = 0; i < 10; i++) this.noise(0.08, 0.25, 3000 + Math.random() * 3000, 4, 0.15 + Math.random() * 0.9);
  }

  thud() { this.noise(0.25, 0.5, 300, 0.8, 0, 'lowpass', 80); this.tone(90, 0.25, 'sine', 0.3, 50); }
  scrape() { this.noise(0.6, 0.4, 3500, 2, 0, 'bandpass', 1800); this.thud(); }
  brakes() { this.noise(0.9, 0.12, 4200, 6, 0, 'bandpass', 3200); }

  coins(n = 8) {
    for (let i = 0; i < n; i++) {
      const f = 2200 + Math.random() * 1600;
      this.tone(f, 0.14, 'triangle', 0.08, f * 0.97, i * 0.055 + Math.random() * 0.02);
    }
  }

  win(big) {
    this.coins(big ? 18 : 8);
    [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.3, 'triangle', big ? 0.18 : 0.12, null, i * 0.1));
    if (big) [1318, 1568, 2093].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.14, null, 0.45 + i * 0.12));
  }

  lose() { [392, 330, 262, 196].forEach((f, i) => this.tone(f, 0.4, 'sawtooth', 0.06, f * 0.97, 0.3 + i * 0.16)); }
  pickup(big) {
    if (big) { [784, 988, 1318, 1568].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.12, null, i * 0.05)); this.coins(6); }
    else { this.tone(880, 0.12, 'triangle', 0.1, 1320); this.coins(3); }
  }

  star() { this.tone(880, 0.12, 'square', 0.05); this.tone(1320, 0.18, 'square', 0.04, null, 0.08); }
  click() { this.tone(600, 0.05, 'square', 0.05); }
}
