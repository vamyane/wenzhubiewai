/* 稳住别歪 · 核心引擎测试（Node 直接跑：node tests/core.test.js） */
'use strict';
const path = require('path');
const Core = require(path.join(__dirname, '..', 'js', 'core.js'));
const CONFIG = require(path.join(__dirname, '..', 'js', 'config.js'));

let pass = 0, fail = 0;
function ok(cond, name, extra) {
  if (cond) { pass++; console.log('  ✓ ' + name); }
  else { fail++; console.log('  ✗ ' + name + (extra !== undefined ? '  →  ' + JSON.stringify(extra) : '')); }
}
function group(name) { console.log('\n' + name); }
const ALL_TICKETS = { slow: 99, guide: 99, revive: 99, double: 99, fix: 99, reroll: 99 };

/* 模拟玩家：以固定时间步推进，在误差窗口内按下 */
function simulate(opts) {
  const g = new Core.Game(opts);
  g.status = 'playing';
  const dt = opts.dt || 0.016;
  const tolerance = opts.tolerance;      // 允许的 |sin(phase)| 阈值
  const noise = opts.noise || 0;         // 额外随机误差（相位抖动）
  const rng = Core.mulberry32(opts.noiseSeed || 7);
  let guard = 0;
  while (g.status === 'playing' && guard++ < 200000) {
    g.update(dt);
    const s = Math.sin(g.swingPhase);
    const jitter = noise ? (rng() * 2 - 1) * noise : 0;
    if (Math.abs(s + jitter) <= tolerance) {
      const r = g.drop();
      if (!r || r.collapsed) break;
    }
  }
  return g;
}

group('1. 基础状态');
{
  const g = new Core.Game({ mode: 'normal', seed: 1 });
  ok(g.layer === 0, '初始层数为 0');
  ok(Math.abs(g.width - CONFIG.baseWidth) < 1e-9, '初始宽度等于塔基宽度');
  ok(g.status === 'ready', '初始状态 ready');
  ok(g.swingX() >= 0 && g.swingX() <= 1, '摆动方块落在画布内');
}

group('2. 完美判定与计分');
{
  const g = new Core.Game({ mode: 'normal', seed: 2 });
  g.status = 'playing';
  g.swingPhase = 0;                       // sin=0，正好在中心
  const r = g.drop();
  ok(r.perfect === true, '中心落点判为完美');
  ok(Math.abs(r.widthAfter - CONFIG.baseWidth) < 1e-9, '完美不掉宽度');
  ok(r.gained === CONFIG.scorePerLayer + CONFIG.scoreComboStep + CONFIG.scorePerfectBonus, '完美得分 = 基础+连击+完美', r.gained);
  ok(g.combo === 1, '连击 +1');
}

group('3. 偏移削宽与倒塌');
{
  const g = new Core.Game({ mode: 'normal', seed: 3 });
  g.status = 'playing';
  g.swingPhase = Math.asin(0.16 / g.swingAmp());   // sin 使偏移 = 0.16（未超出塔宽一半）
  const r = g.drop();
  ok(Math.abs(r.miss - 0.16) < 1e-6, '偏移量等于摆幅×sin(相位)', { miss: r.miss });
  ok(Math.abs(r.widthAfter - (CONFIG.baseWidth - r.miss * CONFIG.widthShrinkScale)) < 1e-9, '偏移按 widthShrinkScale 削宽（0.82）', r.widthAfter);

  const g2 = new Core.Game({ mode: 'normal', seed: 4 });
  g2.status = 'playing';
  g2.width = 0.06;                         // 已经极窄
  g2.swingPhase = Math.PI / 2;
  const r2 = g2.drop();
  ok(r2.collapsed === true, '宽度低于下限时塔塌');
  ok(g2.status === 'over', '状态转为 over');
}

group('4. 难度曲线单调');
{
  const samples = [];
  for (let n = 0; n <= 40; n += 10) {
    const g = new Core.Game({ mode: 'normal', seed: 5 });
    g.layer = n;
    samples.push({ n, hz: g.swingHz(), amp: g.swingAmp(), win: g.perfectWindow() });
  }
  ok(samples[1].hz > samples[0].hz, '摆动频率随层数上升', samples);
  ok(samples[3].win < samples[0].win, '完美窗口随层数收窄', samples);
  ok(samples.every(s => s.hz <= CONFIG.swingHzMax + 1e-9), '摆动频率不超过上限');
  ok(samples.every(s => s.amp <= CONFIG.swingAmpMax + 1e-9), '摆幅不超过上限');
}

group('5. 道具次数上限（按难度档）');
{
  for (const modeKey of ['easy', 'normal', 'hard']) {
    const g = new Core.Game({ mode: modeKey, seed: 6, tickets: ALL_TICKETS });
    g.status = 'playing';
    g.layer = 1;
    const caps = CONFIG.modes[modeKey].caps;
    let okAll = true;
    const tested = ['slow', 'guide', 'double', 'fix', 'reroll'];
    for (const id of tested) {
      for (let i = 0; i < caps[id]; i++) {
        const r = g.useProp(id);
        if (!r.ok) { okAll = false; console.log('   ! ' + modeKey + '.' + id + ' 第 ' + (i + 1) + ' 次失败: ' + JSON.stringify(r)); }
      }
      const over = g.useProp(id);
      if (over.ok) { okAll = false; console.log('   ! ' + modeKey + '.' + id + ' 超上限仍可用'); }
    }
    // 续命单独验证（塔倒才可用）
    const dead = new Core.Game({ mode: modeKey, seed: 6, tickets: ALL_TICKETS });
    dead.status = 'over'; dead.layer = 20;
    let reviveOk = true;
    for (let i = 0; i < caps.revive; i++) {
      dead.status = 'over';
      if (!dead.useProp('revive').ok) reviveOk = false;
    }
    dead.status = 'over';
    if (dead.useProp('revive').ok) reviveOk = false;
    ok(reviveOk, modeKey + ' 档续命达到上限后被拒绝');
    ok(okAll, modeKey + ' 档道具在达到上限后被拒绝');
    ok(g.propLeft('slow') === 0, modeKey + ' 档稳手用尽后剩余 0');
  }
  const hard = new Core.Game({ mode: 'hard', seed: 7 });
  ok(hard.propCap('slow') === 1 && hard.propCap('guide') === 1, '硬核档稳手/校准上限各 1 次');
  const easy = new Core.Game({ mode: 'easy', seed: 7 });
  ok(easy.propCap('slow') === 3 && easy.propCap('revive') === 2, '轻松档稳手 3 次、续命 2 次');
}

group('6. 道具实际效果');
{
  const g = new Core.Game({ mode: 'easy', seed: 8, tickets: ALL_TICKETS });
  g.status = 'playing';
  const before = g.swingHz();
  g.useProp('slow');
  ok(g.swingHz() < before * 0.7, '稳手让摆动速度下降约 40%', { before, after: g.swingHz() });
  ok(g.effects.slow === CONFIG.propEffectLayers.slow, '稳手持续层数正确');

  const g2 = new Core.Game({ mode: 'easy', seed: 9, tickets: ALL_TICKETS });
  g2.status = 'playing';
  g2.useProp('double');
  g2.swingPhase = 0;
  const r = g2.drop();
  ok(r.gained === (CONFIG.scorePerLayer + CONFIG.scoreComboStep + CONFIG.scorePerfectBonus) * 2, '加倍让下一层得分翻倍', r.gained);

  const g3 = new Core.Game({ mode: 'easy', seed: 10, tickets: ALL_TICKETS });
  g3.status = 'playing';
  g3.useProp('guide');
  ok(g3.effects.guide === CONFIG.propEffectLayers.guide, '校准线持续 5 层');

  const g4 = new Core.Game({ mode: 'easy', seed: 11, tickets: ALL_TICKETS });
  g4.status = 'playing';
  g4.swingPhase = Math.asin(0.18 / g4.swingAmp());
  g4.drop();
  const wBefore = g4.width;
  const centerBefore = g4.center;
  const fixRes = g4.useProp('fix');
  ok(fixRes.ok === true, '抹平可以正常使用');
  ok(g4.width > wBefore && Math.abs(g4.center - 0.5) < 1e-9,
     '抹平把塔心拉回中间并回填宽度',
     { wBefore, after: g4.width, centerBefore, centerAfter: g4.center });
}

group('7. 续命');
{
  const g = new Core.Game({ mode: 'easy', seed: 12, tickets: ALL_TICKETS });
  g.status = 'over';
  g.layer = 12;
  const r = g.useProp('revive');
  ok(r.ok === true, '塔倒后可以续命');
  ok(Math.abs(g.width - CONFIG.ads.reviveFill) < 1e-9, '续命后宽度回填到 45%');
  ok(g.status === 'playing', '续命后回到可玩状态');
  ok(g.useProp('revive').ok === false, '续命次数用完后拒绝');

  const hard = new Core.Game({ mode: 'hard', seed: 13, tickets: ALL_TICKETS });
  hard.status = 'over';
  hard.layer = 5;
  ok(hard.useProp('revive').reason === 'layer-too-low', '硬核档 15 层以下不允许续命');

  const dead = new Core.Game({ mode: 'easy', seed: 16 });
  dead.status = 'over';
  const adRevive = dead.addTicket('revive', 'ad');
  ok(adRevive.ok === true, '塔倒后看广告可以补 1 次续命机会', adRevive);
  ok(dead.tickets.revive === 1, '续命机会进了库存', dead.tickets.revive);
  const adGuide = dead.addTicket('guide', 'ad');
  ok(adGuide.ok === false && adGuide.reason === 'run-over', '结算后其它道具不允许靠广告补', adGuide);
}

group('8. 广告机会上限');
{
  const g = new Core.Game({ mode: 'normal', seed: 14 });
  g.status = 'playing';
  let granted = 0;
  for (let i = 0; i < 10; i++) {
    if (g.addTicket('guide', 'ad').ok) granted++;
  }
  ok(granted === CONFIG.ads.maxAdPropsPerRun, '单局广告机会上限 ' + CONFIG.ads.maxAdPropsPerRun + ' 次', granted);
  ok(g.tickets.guide === CONFIG.ads.maxAdPropsPerRun, '广告机会累加到道具库存', g.tickets.guide);
  const g2 = new Core.Game({ mode: 'normal', seed: 15 });
  g2.status = 'playing';
  const before = g2.tickets.slow;
  g2.addTicket('slow', 'milestone');
  ok(g2.tickets.slow === before + 1, '里程碑奖励不受广告额度限制');
  ok(g2.useProp('guide').reason === 'no-ticket', '没有库存的道具不允许使用（no-ticket）');
}

group('9. 每日挑战可复现');
{
  const d = new Date(2026, 10, 11);
  const s1 = Core.dailySeed(d), s2 = Core.dailySeed(d);
  ok(s1 === s2 && s1 === 20261111, '同一天种子稳定且等于 20261111', s1);
  const a = simulate({ mode: 'normal', seed: s1, tolerance: 0.05, noise: 0.015, noiseSeed: 3, dt: 0.016 });
  const b = simulate({ mode: 'normal', seed: s1, tolerance: 0.05, noise: 0.015, noiseSeed: 3, dt: 0.016 });
  ok(a.layer === b.layer && a.score === b.score, '相同种子+相同操作得到完全相同的结果', { a: a.layer, b: b.layer });
}

group('10. 可玩性：模拟玩家能叠起来、难度分档有效');
{
  const easy = [];
  const hard = [];
  for (let k = 0; k < 8; k++) {
    easy.push(simulate({ mode: 'easy', seed: 100 + k, tolerance: 0.06, noise: 0.02, noiseSeed: k, dt: 0.016 }).layer);
    hard.push(simulate({ mode: 'hard', seed: 100 + k, tolerance: 0.06, noise: 0.02, noiseSeed: k, dt: 0.016 }).layer);
  }
  const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
  ok(avg(easy) > 0, '轻松档模拟玩家能叠起塔', { avg: avg(easy), runs: easy });
  ok(avg(easy) > avg(hard), '同样操作水平下轻松档比硬核档叠得更高', { easy: avg(easy), hard: avg(hard) });
  const precise = simulate({ mode: 'normal', seed: 55, tolerance: 0.02, noise: 0, dt: 0.012 });
  ok(precise.layer >= 40, '高精度操作能叠到 40 层以上（说明有技术上限空间）', precise.layer);
  ok(precise.score > 400, '高分与层数同步增长', precise.score);
}

group('11. 结算数据');
{
  const g = new Core.Game({ mode: 'normal', seed: 21 });
  g.status = 'playing';
  for (let i = 0; i < 5; i++) { g.swingPhase = 0; g.drop(); }
  const s = g.summary();
  ok(s.layer === 5 && s.score > 0, '结算返回层数与分数', s);
  ok(['市井', '霓虹', '云端', '深空', '神话'].indexOf(s.chapter) >= 0, '结算带章节名', s.chapter);

  const ep = s.epitaph;
  ok(!!ep && ep.head.indexOf(String(s.layer)) >= 0, '碑文标题带层数', ep && ep.head);
  ok(ep.text.indexOf(s.chapter) >= 0, '碑文正文提到章节', ep.text);
  ok(/连击|没连上/.test(ep.text), '碑文写入最高连击', ep.text);
  ok(ep.text.split('。').length >= 4, '碑文是多句完整的话', ep.text);
  ok(!/[a-zA-Z]/.test(ep.text), '碑文没有字母/占位符', ep.text);
  ok(ep.text.length >= 20 && ep.text.length <= 140, '碑文长度适合单屏阅读', ep.text.length);
}

group('11b. 碑文：道具与结束原因');
{
  const g = new Core.Game({ mode: 'normal', seed: 5 });
  g.status = 'playing';
  for (let i = 0; i < 8; i++) { g.swingPhase = 0; g.drop(); }
  g.tickets.slow = 1;
  g.useProp('slow');
  const ep = g.epitaph('cashout');
  ok(ep.text.indexOf('稳手') >= 0, '用过的道具写进碑文', ep.text);
  ok(ep.text.indexOf('收手') >= 0, '主动收手有对应措辞', ep.text);
  ok(ep.shareText.indexOf('层') >= 0 && ep.shareText.indexOf('？') >= 0, '分享文案带层数并留钩子', ep.shareText);

  const g2 = new Core.Game({ mode: 'normal', seed: 6 });
  g2.status = 'playing';
  g2.swingPhase = Math.PI / 2;
  g2.drop();
  const ep2 = g2.epitaph('dead');
  ok(/偏出|撑不住/.test(ep2.text), '塌楼碑文说明原因', ep2.text);
  ok(/%/.test(ep2.text), '塌楼碑文带偏移百分比', ep2.text);
}

group('11c. 塔身刻字');
{
  const g = new Core.Game({ mode: 'normal', seed: 9 });
  const got = g.blocks.map(b => b.char).join('');
  const verse = CONFIG.chapterVerse.street.join('');
  ok(verse.indexOf(got) === 0, '塔身刻字按本章祝祷词顺次取字', { got: got, verse: verse });
}

console.log('\n——————————————————');
console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
process.exit(fail === 0 ? 0 : 1);
