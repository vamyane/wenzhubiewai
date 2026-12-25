/* 难度基线模拟：用真实引擎跑「有手抖误差的玩家」，估普通玩家一局能叠多少层 */
'use strict';
const Core = require('../js/core.js');
const CONFIG = require('../js/config.js');

function gauss(rng) {
  let u = 0, v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

function playOne(mode, sigmaT, seed) {
  const g = new Core.Game({ mode, seed });
  g.status = 'playing';
  let guard = 0;
  while (g.status === 'playing' && guard++ < 400) {
    const amp = g.swingAmp();
    const hz = g.swingHz();
    // 位置≈amp·sin(phase)：中心附近速度 = amp·2π·hz，时间误差 σt 映射成横向误差
    let sigma = amp * 2 * Math.PI * hz * sigmaT;
    let err = gauss(Math.random) * sigma;
    if (Math.random() < 0.03) err *= 3;               // 偶尔手滑/走神
    const clampAmp = amp * 0.98;
    err = Math.max(-clampAmp, Math.min(clampAmp, err));
    g.swingPhase = Math.asin(err / amp);
    const r = g.drop();
    if (r.collapsed) break;
  }
  return { layer: g.layer, score: Math.round(g.score), status: g.status };
}

function pct(arr, p) {
  const a = arr.slice().sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(a.length * p))];
}

const skills = [
  { name: '新手（点击误差 σ=120ms）', sigma: 0.12 },
  { name: '普通（σ=80ms）', sigma: 0.08 },
  { name: '熟练（σ=45ms）', sigma: 0.045 }
];
const modes = ['easy', 'normal', 'hard'];
const N = 1500;
console.log('每格 N=' + N + ' 次单局，纯手速无道具\n');
for (const m of modes) {
  console.log('=== 档位 ' + m + ' ===');
  for (const s of skills) {
    const runs = [];
    for (let i = 0; i < N; i++) runs.push(playOne(m, s.sigma, 1000 + i).layer);
    const mean = (runs.reduce((a, b) => a + b, 0) / N).toFixed(1);
    console.log(s.name + '  均值 ' + mean + ' 层 | p10 ' + pct(runs, .1) + ' p25 ' + pct(runs, .25) +
      ' 中位 ' + pct(runs, .5) + ' p75 ' + pct(runs, .75) + ' p90 ' + pct(runs, .9) + ' p99 ' + pct(runs, .99));
  }
}

/* 个人最好成绩：每人玩 15 局取最高 */
console.log('\n=== 个人最好（每人 15 局取最高，标准档）===');
for (const s of skills) {
  const bests = [];
  for (let i = 0; i < 400; i++) {
    let b = 0;
    for (let k = 0; k < 15; k++) b = Math.max(b, playOne('normal', s.sigma, 5000 + i * 31 + k).layer);
    bests.push(b);
  }
  console.log(s.name + '  最好中位 ' + pct(bests, .5) + ' | p75 ' + pct(bests, .75) + ' p90 ' + pct(bests, .9) +
    ' p99 ' + pct(bests, .99) + ' max ' + Math.max(...bests));
}
