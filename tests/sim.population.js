/* 人群混合模拟：估「历史最高层数」分布（2026-11-11 慢开局曲线重测）
 * 用途：① 段位门槛校准 ② 分享图「打败全国 X%」的分布表 ③ 段位内百分位
 */
'use strict';
const Core = require('../js/core.js');
function gauss() { let u = 0, v = 0; while (u === 0) u = Math.random(); while (v === 0) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function playOne(mode, sigmaT, seed) {
  const g = new Core.Game({ mode, seed });
  g.status = 'playing';
  let guard = 0;
  while (g.status === 'playing' && guard++ < 400) {
    const amp = g.swingAmp(), hz = g.swingHz();
    let err = gauss() * amp * 2 * Math.PI * hz * sigmaT;
    if (Math.random() < 0.03) err *= 3;
    err = Math.max(-amp * 0.98, Math.min(amp * 0.98, err));
    g.swingPhase = Math.asin(err / amp);
    if (g.drop().collapsed) break;
  }
  return g.layer;
}
const pop = [{ p: 0.15, sigma: 0.12 }, { p: 0.60, sigma: 0.08 }, { p: 0.25, sigma: 0.045 }];
const N = 3000, bests = [];
for (let i = 0; i < N; i++) {
  const r = Math.random(); let sigma = pop[1].sigma, acc = 0;
  for (const s of pop) { acc += s.p; if (r < acc) { sigma = s.sigma; break; } }
  let best = 0;
  for (let k = 0; k < 20; k++) best = Math.max(best, playOne(k < 3 ? 'easy' : 'normal', sigma, 9000 + i * 37 + k));
  bests.push(best);
}
bests.sort((a, b) => a - b);
const q = p => bests[Math.min(N - 1, Math.floor(N * p))];
console.log('N=' + N + ' 人（每人 20 局，前 3 局轻松档） 均值', (bests.reduce((a, b) => a + b, 0) / N).toFixed(1));
for (const p of [0.05, 0.1, 0.25, 0.5, 0.75, 0.85, 0.9, 0.95, 0.99]) console.log('p' + (p * 100).toFixed(0) + ' = ' + q(p) + ' 层');
console.log('max', bests[N - 1]);
// 输出 CDF：层数 → 打败全国百分比
const out = [];
for (let L = 0; L <= 45; L++) {
  const below = bests.filter(b => b < L).length;      // 严格小于
  out.push([L, Math.round(below / N * 1000) / 10]);
}
console.log('CDF', JSON.stringify(out));
