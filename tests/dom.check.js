/* 静态一致性检查：main.js 里用到的元素 id 必须存在于 index.html */
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const htmlIds = new Set();
for (const m of html.matchAll(/id="([^"]+)"/g)) htmlIds.add(m[1]);

const files = ['js/main.js', 'js/render.js', 'js/platform.js', 'js/ads.js', 'js/audio.js', 'js/core.js', 'js/config.js'];
let fail = 0;

// 1) $( 'x' ) / getElementById('x') 引用
const js = files.map(f => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
const refs = new Set();
for (const m of js.matchAll(/\$\('([^']+)'\)/g)) refs.add(m[1]);
for (const m of js.matchAll(/getElementById\('([^']+)'\)/g)) refs.add(m[1]);
const missing = [...refs].filter(id => !htmlIds.has(id));
if (missing.length) { fail++; console.log('✗ main.js 引用了不存在的元素 id: ' + missing.join(', ')); }
else console.log('✓ 所有脚本引用的元素 id 都在 index.html 中（共 ' + refs.size + ' 个）');

// 2) index.html 引用的脚本都存在
const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]);
const missScript = scripts.filter(s => !fs.existsSync(path.join(root, s)));
if (missScript.length) { fail++; console.log('✗ index.html 引用了不存在的脚本: ' + missScript.join(', ')); }
else console.log('✓ index.html 引用的 ' + scripts.length + ' 个脚本都存在');

// 3) 样式表存在
const css = [...html.matchAll(/<link[^>]+href="([^"]+)"/g)].map(m => m[1]);
const missCss = css.filter(s => !fs.existsSync(path.join(root, s)));
if (missCss.length) { fail++; console.log('✗ 缺少样式表: ' + missCss.join(', ')); }
else console.log('✓ 样式表存在');

// 4) 关键 id 必须存在（防止改名后按钮失灵）
const required = ['stage', 'hud', 'hudLayer', 'hudScore', 'hudCombo', 'propBar', 'btnStart', 'btnDaily',
  'btnRank', 'btnRank2', 'btnProps', 'btnSound', 'btnPause', 'btnResume', 'btnCashout', 'btnQuit',
  'btnRestart', 'btnRevive', 'btnShareCard', 'btnHome', 'btnCloseProps', 'propShop', 'adsNote',
  'screenHome', 'screenOver', 'screenProps', 'screenPause', 'overLayer', 'overScore',
  'homeBest', 'homeScore', 'homeRuns', 'hostTip', 'toast', 'comboPop', 'pauseInfo'];
const missReq = required.filter(id => !htmlIds.has(id));
if (missReq.length) { fail++; console.log('✗ 缺少关键元素: ' + missReq.join(', ')); }
else console.log('✓ 关键 UI 元素齐全（' + required.length + ' 个）');

// 5) ads.js 不允许写死广告位 ID（运行时值只能来自 config.platform.ads，由本地小游戏 MCP 自动注入）
const adsSrc = fs.readFileSync(path.join(root, 'js/ads.js'), 'utf8');
const hardcoded = /create(Banner|RewardedVideo|Interstitial)Ad\(\s*\{[\s\S]{0,200}?adUnitId\s*:\s*['"][^'"]{6,}['"]/.test(adsSrc);
if (hardcoded) { fail++; console.log('✗ js/ads.js 出现硬编码广告位 ID'); }
else console.log('✓ js/ads.js 没有硬编码广告位 ID（值只从 config 读）');

const cfg = require(path.join(root, 'js/config.js'));
const adsCfg = (cfg.platform && cfg.platform.ads) || {};
if (adsCfg.portrait || adsCfg.landscape) {
  console.log('· 广告位已配置：竖屏 ' + (adsCfg.portrait || '-') + ' / 横屏 ' + (adsCfg.landscape || '-'));
} else {
  console.log('· 广告位未配置（模板默认留空：浏览器试玩不受影响；接入时在 js/config.js 的 platform.ads 填入）');
}

// 6) 平台常量：留空视为模板默认；填了就必须符合服务端返回格式
const lbTotal = cfg.platform.leaderboard.total, lbDaily = cfg.platform.leaderboard.daily;
if (!lbTotal && !lbDaily) {
  console.log('· 排行榜 ID 未配置（模板默认留空）');
} else if (/^[a-z0-9]{14,24}$/.test(lbTotal) && /^[a-z0-9]{14,24}$/.test(lbDaily)) {
  console.log('✓ 两个排行榜客户端 ID 格式符合服务端返回（' + lbTotal + '(' + lbTotal.length + ') / ' + lbDaily + '(' + lbDaily.length + ')）');
} else { fail++; console.log('✗ 排行榜 ID 格式异常'); }
const tpl = cfg.platform.shareTemplateId || '';
if (!tpl) console.log('· 分享模版 code 未配置（模板默认留空）');
else if (/^ST\d+[A-Z0-9]+$/.test(tpl)) console.log('✓ 分享模版 code 格式符合服务端返回（' + tpl + '）');
else { fail++; console.log('✗ 分享模版 code 格式异常'); }

console.log('\n结果：' + (fail === 0 ? '全部通过' : fail + ' 项失败'));
process.exit(fail === 0 ? 0 : 1);
