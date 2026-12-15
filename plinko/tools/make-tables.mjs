// Подбор таблиц множителей: m(u) = C + (E - C)·(e^{b·u} − 1)/(e^b − 1), где u — удалённость ячейки
// от центра (0..1), C — множитель в центре, E — в крайней ячейке. Крутизна b подбирается так,
// чтобы RTP после округления был ≈ 97%.
// Запуск: node plinko/tools/make-tables.mjs  → вставить результат в plinko/src/game.js
const TARGET = 0.97;
const EDGE = { low: { 8: 5.6, 12: 10, 16: 16 }, mid: { 8: 13, 12: 33, 16: 110 }, high: { 8: 29, 12: 170, 16: 1000 } };
const CENTER = { low: 0.5, mid: 0.4, high: 0.2 };
const binom = (n, k) => { let r = 1; for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i; return r; };
const nice = (v) => (v < 10 ? Math.round(v * 10) / 10 : v < 100 ? Math.round(v) : Math.round(v / 5) * 5);
const out = {};
for (const risk of Object.keys(EDGE)) {
  out[risk] = {};
  for (const n of [8, 12, 16]) {
    const E = EDGE[risk][n], C = CENTER[risk];
    const make = (b) => Array.from({ length: n + 1 }, (_, k) => {
      const u = Math.abs(k - n / 2) / (n / 2);
      return k === 0 || k === n ? E : Math.max(0.1, nice(C + ((E - C) * (Math.exp(b * u) - 1)) / (Math.exp(b) - 1)));
    });
    const rtp = (t) => t.reduce((s, m, k) => s + (m * binom(n, k)) / 2 ** n, 0);
    let best = null;
    for (let b = 0.01; b < 20; b += 0.002) {
      const t = make(b), e = Math.abs(rtp(t) - TARGET);
      if (!best || e < best.e) best = { t, e, r: rtp(t) };
    }
    // доводка: шевелим симметричные пары на один шаг округления, сохраняя монотонность
    const step = (v) => (v < 10 ? 0.1 : v < 100 ? 1 : 5);
    const mono = (t) => t.every((m, k) => k === 0 || (k <= n / 2 ? m <= t[k - 1] : m >= t[k - 1]));
    for (let it = 0; it < 200; it++) {
      let improved = false;
      for (let k = 1; k < n / 2 + (n % 2 ? 1 : 0.5); k++) {
        for (const d of [-1, 1]) {
          const t = best.t.slice(), v = Math.round((t[k] + d * step(t[k])) * 10) / 10;
          if (v < 0.1) continue;
          t[k] = v; t[n - k] = v;
          const e = Math.abs(rtp(t) - TARGET);
          if (mono(t) && e < best.e - 1e-9) { best = { t, e, r: rtp(t) }; improved = true; }
        }
      }
      if (!improved) break;
    }
    out[risk][n] = best.t;
    console.error(risk, n, (best.r * 100).toFixed(2) + '%', best.t.join(' '));
  }
}
console.log(JSON.stringify(out));
