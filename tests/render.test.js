/* 渲染层行为测试：确认画布真的被画满（色块/文字/特效都有实际绘制调用） */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, n, e) { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (e !== undefined ? '  →  ' + JSON.stringify(e) : '')); } }

const calls = [];
function recordingCtx() {
  const store = {};
  return new Proxy(store, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') {
        return (...a) => ({ addColorStop() {}, __grad: a });
      }
      if (k === 'measureText') return () => ({ width: 12 });
      if (k in t) return t[k];
      return (...args) => { calls.push({ fn: k, args }); };
    },
    set(t, k, v) { t[k] = v; calls.push({ fn: 'set:' + k, args: [v] }); return true; }
  });
}

const dom = new JSDOM('<!doctype html><body><canvas id="c"></canvas></body>', { pretendToBeVisual: true, runScripts: 'outside-only', url: 'https://local.test/' });
const { window } = dom;
window.devicePixelRatio = 2;
window.HTMLCanvasElement.prototype.getContext = function () { return recordingCtx(); };
window.getComputedStyle = () => ({});
const canvas = window.document.getElementById('c');
canvas.getBoundingClientRect = () => ({ width: 390, height: 780, top: 0, left: 0 });

for (const f of ['js/config.js', 'js/core.js', 'js/render.js']) {
  window.eval(fs.readFileSync(path.join(root, f), 'utf8'));
}

const R = new window.Renderer(canvas);
const game = new window.GameCore.Game({ mode: 'normal', seed: 9, tickets: { slow: 5, guide: 5, revive: 5, double: 5, fix: 5, reroll: 5 } });
game.tickets = { slow: 5, guide: 5, revive: 5, double: 5, fix: 5, reroll: 5 };
game.status = 'playing';
for (let i = 0; i < 12; i++) { game.swingPhase = 0; game.drop(); }
game.useProp('guide');
R.burst(100, 200, '#fff', 20, 200);
R.ring(100, 200, '#ffe08a');
R.floatText(100, 200, '完美 +12', '#ffe08a');

calls.length = 0;
R.frame(0.016, game);
R.frame(0.016, game);

const fns = calls.map(c => c.fn);
const fills = fns.filter(f => f === 'fill').length;
const texts = calls.filter(c => c.fn === 'fillText');
const chars = texts.map(c => c.args[0]);

console.log('\n渲染调用统计');
ok(calls.length > 200, '一帧产生足够多的绘制调用', calls.length);
ok(fns.includes('clearRect'), '每帧先清屏');
ok(fns.filter(f => f === 'fillRect').length >= 2, '绘制了背景');
ok(fills >= 12, '塔身每一层都画了色块', fills);
ok(texts.length >= 5, '塔身刻字被真实绘制', texts.length);
ok(chars.some(c => typeof c === 'string' && /[\u4e00-\u9fa5]/.test(c)), '绘制的中文刻字存在', chars.slice(0, 5));
ok(fns.includes('arc'), '粒子/星光用了圆形绘制');
ok(fns.includes('stroke'), '有描边（描边层级/光环）');
ok(fns.includes('quadraticCurveTo'), '色块使用圆角矩形');
ok(R.particles.length > 0 && R.rings.length > 0 && R.floatTexts.length > 0, '特效在绘制后仍存活（会被逐帧衰减）');
ok(R.baseY > 0 && R.baseY <= R.H, '相机基准线在画面内', { baseY: R.baseY, H: R.H });
ok(R.blockH > 0 && R.blockH <= R.H, '块高已按塔全貌自适应', R.blockH);

console.log('\n章节切换');
const g2 = new window.GameCore.Game({ mode: 'normal', seed: 3 });
g2.status = 'playing';
const seen = new Set();
for (let layer = 0; layer <= 50; layer += 1) { seen.add(g2.chapterFor(layer).key); }
ok(seen.size >= 4, '0–50 层至少切换 4 个章节主题', [...seen]);
g2.layer = 30;
R.frame(0.016, g2);
ok(true, '30 层（深空）也能正常绘制');

console.log('\n——————————————————');
console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
process.exit(fail === 0 ? 0 : 1);
