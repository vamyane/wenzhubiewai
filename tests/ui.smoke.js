/* 界面冒烟测试：用 jsdom 真跑一遍 index.html 的启动、开局、落下、结算、面板切换 */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  →  ' + JSON.stringify(extra) : '')); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

function fakeCtx() {
  const store = {};
  return new Proxy(store, {
    get(t, k) {
      if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop() {} });
      if (k === 'measureText') return () => ({ width: 10 });
      if (k === 'canvas') return t.canvas;
      if (k in t) return t[k];
      return () => {};
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}

(async function main() {
  const dom = new JSDOM(html.replace(/<script src="[^"]+"><\/script>/g, ''), {
    url: 'https://local.test/index.html',
    runScripts: 'outside-only',
    pretendToBeVisual: true
  });
  const { window } = dom;

  const errors = [];
  window.addEventListener('error', e => errors.push(String(e.message)));
  window.HTMLCanvasElement.prototype.getContext = function () { return fakeCtx(); };
  window.__STEADY_TEST__ = true;

  const scripts = ['js/config.js', 'js/ranks.js', 'js/core.js', 'js/platform.js', 'js/ads.js', 'js/audio.js', 'js/scenes.js', 'js/skins.js', 'js/render.js', 'js/sharecard.js', 'js/main.js'];
  for (const s of scripts) {
    window.eval(fs.readFileSync(path.join(root, s), 'utf8'));
  }
  await sleep(60);

  const d = window.__steadyDebug;
  const $ = id => window.document.getElementById(id);
  const isOn = id => $(id).classList.contains('is-active');

  console.log('\n1. 启动与新手引导');
  ok(!!d, '调试句柄已注册（说明 boot 跑完）');
  ok(d.state === 'tutorial', '首次启动先弹新手引导', d.state);
  ok(isOn('screenTutorial'), '引导层可见');
  const tut1 = $('tutTitle').textContent;
  ok(tut1.indexOf('点一下') >= 0, '第 1 步讲操作', tut1);
  $('btnTutNext').dispatchEvent(new window.Event('click'));
  await sleep(20);
  ok($('tutTitle').textContent.indexOf('对准') >= 0, '第 2 步讲对齐与完美', $('tutTitle').textContent);
  ok($('tutArt').innerHTML.indexOf('<svg') >= 0, '每步都配示意图');
  $('btnTutNext').dispatchEvent(new window.Event('click'));
  await sleep(20);
  ok($('tutTitle').textContent.indexOf('塌') >= 0, '第 3 步讲失败条件', $('tutTitle').textContent);
  $('btnTutSkip').dispatchEvent(new window.Event('click'));
  await sleep(20);
  ok(d.profile.tutorialDone === true, '跳过后写入完成标记');
  ok(d.state === 'home', '回到首页', d.state);
  ok(isOn('screenHome'), '首页可见');
  ok($('hostTip').textContent.indexOf('浏览器试玩') >= 0, '非宿主环境有明确提示', $('hostTip').textContent);
  ok($('rankBadgeName').textContent.length > 0, '首页显示段位名', $('rankBadgeName').textContent);
  ok($('rankBadgeName').textContent.indexOf('%') >= 0, '首页显示段位块内百分比', $('rankBadgeName').textContent);
  const docEl = $('skinRail').ownerDocument.documentElement;
  const chips = docEl.querySelectorAll('#skinRail .skin-rail__dot');
  ok(chips.length === 10, '十套画面风格全部可选（一屏放得下）', chips.length);
  ok(docEl.getAttribute('data-skin') === 'stone', '默认皮肤是石板', docEl.getAttribute('data-skin'));
  ok(!!docEl.querySelector('#skinRail [data-skin="dim3"]'), '可选皮肤里有 3D 立体塔', true);
  ok($('skinCount').textContent === '1 / 10', '显示当前是第几套 / 共几套', $('skinCount').textContent);
  // 点一下切下一种：连点 5 次应该走到第 6 套（霓虹雨夜）
  for (let i = 0; i < 5; i++) $('btnSkinCycle').dispatchEvent(new window.Event('click'));
  ok(docEl.getAttribute('data-skin') === 'neon', '点五下切到霓虹雨夜', docEl.getAttribute('data-skin'));
  ok(d.profile.skin === 'neon', '换皮肤会存进存档', d.profile.skin);
  ok($('skinName').textContent === '霓虹雨夜', '标题显示当前风格名', $('skinName').textContent);
  ok($('skinCount').textContent === '6 / 10', '计数同步到 6 / 10', $('skinCount').textContent);
  // 再点五下绕回石板，十套都点得到
  for (let i = 0; i < 5; i++) $('btnSkinCycle').dispatchEvent(new window.Event('click'));
  ok(docEl.getAttribute('data-skin') === 'stone', '再点五下绕回石板', docEl.getAttribute('data-skin'));
  docEl.querySelector('#skinRail [data-skin="stele"]').click();
  ok(docEl.getAttribute('data-skin') === 'stele', '小格能直接跳到第 9 套', docEl.getAttribute('data-skin'));
  chips[0].click();
  ok(errors.length === 0, '启动过程没有抛错', errors);

  console.log('\n2. 开局');
  $('btnStart').dispatchEvent(new window.Event('click'));
  await sleep(30);
  ok(d.state === 'playing', '点击开始后进入 playing', d.state);
  ok(isOn('screenHome') === false, '首页已隐藏');
  ok($('hud').classList.contains('is-hidden') === false, 'HUD 已显示');
  ok($('propBar').querySelectorAll('.prop-btn').length === 6, '道具栏有 6 个道具', $('propBar').querySelectorAll('.prop-btn').length);
  ok(d.profile.runs === 0, '新号第 1 局走新手保护');

  console.log('\n3. 落下与计分');
  const g = d.game;
  const baseScore = g.score;
  g.swingPhase = 0;
  window.document.getElementById('stage').dispatchEvent(
    new window.PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
  await sleep(30);
  ok(g.layer === 1, '一次点击叠上一层', g.layer);
  ok(g.score > baseScore, '分数增加', { before: baseScore, after: g.score });
  ok($('hudLayer').textContent === '1', 'HUD 层数同步', $('hudLayer').textContent);

  // 连点 12 次（都卡在中心，模拟完美操作）
  for (let i = 0; i < 12; i++) { d.game.swingPhase = 0; d.doDrop(); }
  ok(d.game.layer === 13, '连叠到 13 层', d.game.layer);
  ok(d.game.combo >= 10, '连续完美累积连击', d.game.combo);
  ok(d.profile.tickets.guide + d.profile.tickets.slow + d.profile.tickets.fix + d.profile.tickets.double >= 1,
     '过 10 层里程碑发了道具机会', d.profile.tickets);

  console.log('\n4. 道具使用（无广告环境）');
  const stockBefore = d.profile.tickets.guide;
  const useRes = d.game.useProp('guide');
  ok(useRes.ok === true || useRes.reason === 'no-ticket', '有库存则可用，无库存被拦', useRes);
  if (stockBefore > 0) ok(d.profile.tickets.guide === stockBefore - 1, '用掉一次机会，库存 -1', d.profile.tickets);

  const noTicket = d.game.useProp('reroll');
  if ((d.profile.tickets.reroll || 0) === 0) {
    ok(noTicket.reason === 'no-ticket', '没库存的道具被拒绝', noTicket);
    $('propBar').querySelectorAll('.prop-btn')[5].dispatchEvent(new window.Event('click'));
    await sleep(20);
    ok(isOn('screenProps'), '点空道具会引导到道具/广告面板');
    ok($('adsNote').textContent.indexOf('未开通') >= 0 || $('adsNote').textContent.indexOf('浏览器') >= 0,
       '面板如实说明广告不可用', $('adsNote').textContent);
    const shopBtns = $('propShop').querySelectorAll('.shop-row__btn');
    ok(shopBtns.length === 6, '广告面板 6 个道具都有入口', shopBtns.length);
    ok([...shopBtns].every(b => b.disabled), '广告未开时按钮全部禁用（不假装成功）');
    $('btnCloseProps').dispatchEvent(new window.Event('click'));
    await sleep(20);
  }

  console.log('\n5. 塔塌与结算');
  const g2 = d.game;
  g2.width = 0.06;
  g2.swingPhase = Math.PI / 2;
  d.doDrop();
  await sleep(700);
  ok(d.state === 'over', '塔倒后进入结算', d.state);
  ok(isOn('screenOver'), '结算页可见');
  ok(Number($('overLayer').textContent) === g2.layer, '结算层数与引擎一致', { ui: $('overLayer').textContent, engine: g2.layer });
  ok(Number($('overScore').textContent) === g2.score, '结算得分与引擎一致', { ui: $('overScore').textContent, engine: g2.score });
  ok($('overCombo').textContent.length > 0, '结算显示最高连击', $('overCombo').textContent);
  ok($('overChapter').textContent.length > 0, '结算显示章节', $('overChapter').textContent);
  ok($('overRank').textContent.length > 0, '结算显示段位与差距', $('overRank').textContent);
  ok($('overWhy').textContent.indexOf('复盘') === 0, '复盘条单独说明问题', $('overWhy').textContent);
  ok($('overWhy').textContent.indexOf('偏') >= 0, '复盘条说明偏在哪', $('overWhy').textContent);
  ok($('btnRevive').textContent.indexOf('续命') >= 0 || $('btnRevive').disabled, '续命按钮文案符合无库存状态', $('btnRevive').textContent);
  ok(d.profile.runs === 1, '局数 +1', d.profile.runs);
  ok(d.profile.bestLayer > 0, '最高层记录已更新', d.profile.bestLayer);
  d.profile.bestLayer = 13;
  d.refreshRankBadge();
  ok($('rankBadgeName').textContent.indexOf('站住了') === 0, '徽章按真实最高层数刷新段位（13 层 = 站住了 60%）', $('rankBadgeName').textContent);
  ok($('rankBadgeNext').textContent.indexOf('稳一手') >= 0, '徽章给出下一段差几层', $('rankBadgeNext').textContent);
  ok($('overRank').textContent.indexOf('%') >= 0 && $('overRank').textContent.indexOf('层') >= 0, '结算页显示段位百分比与差距', $('overRank').textContent);

  const saved = JSON.parse(window.localStorage.getItem('steady.profile.v1') || '{}');
  ok(saved.runs === 1 && saved.bestLayer === d.profile.bestLayer, '本地存档已落盘', saved);

  console.log('\n6. 续命流程（无广告 → 如实拒绝）');
  $('btnRevive').dispatchEvent(new window.Event('click'));
  await sleep(80);
  const toastText = $('toast').textContent;
  ok(toastText.length > 0, '点了续命有反馈', toastText);
  ok(!/成功/.test(toastText), '没有假装续命成功', toastText);

  console.log('\n7. 排行榜 / 分享（非宿主）');
  $('btnRank2').dispatchEvent(new window.Event('click'));
  await sleep(30);
  ok($('toast').textContent.indexOf('TapTap') >= 0, '排行榜提示需在 TapTap 内打开', $('toast').textContent);
  $('btnShareCard').dispatchEvent(new window.Event('click'));
  await sleep(30);
  ok($('toast').textContent.indexOf('TapTap') >= 0, '分享提示需在 TapTap 内进行', $('toast').textContent);

  console.log('\n8. 再来一局与音效开关');
  $('btnRestart').dispatchEvent(new window.Event('click'));
  await sleep(40);
  ok(d.state === 'playing', '再来一局能重新开始', d.state);
  ok(d.game.layer === 0, '新局层数归零');
  $('btnPause').dispatchEvent(new window.Event('click'));
  await sleep(20);
  ok(isOn('screenPause'), '暂停面板可见');
  ok($('pauseInfo').textContent.indexOf('层数') >= 0, '暂停面板显示进度', $('pauseInfo').textContent);
  $('btnCashout').dispatchEvent(new window.Event('click'));
  await sleep(60);
  ok(d.state === 'over', '收手后进入结算');
  ok($('overKicker').textContent.indexOf('收手') >= 0, '收手结算文案正确', $('overKicker').textContent);

  $('btnHome').dispatchEvent(new window.Event('click'));
  await sleep(20);
  $('btnSound').dispatchEvent(new window.Event('click'));
  ok($('btnSound').textContent.indexOf('关') >= 0, '音效开关可切换', $('btnSound').textContent);

  ok(errors.length === 0, '整轮操作没有未捕获错误', errors);

  console.log('\n——————————————————');
  console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error('测试崩溃：', e); process.exit(1); });
