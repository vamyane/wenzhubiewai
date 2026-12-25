/* 段位体系 v2 单测：块内百分比、稳神加星、排名展示规则、两个百分比 */
'use strict';
global.self = global;
const R = require('../js/ranks.js');

let pass = 0, fail = 0;
const groups = [];
let cur = null;
function section(name) { cur = { name, items: [] }; groups.push(cur); }
function ok(cond, label, detail) {
  if (cond) { pass += 1; } else { fail += 1; }
  if (cur) cur.items.push({ ok: !!cond, label, detail });
}

section('1. 段位表');
ok(R.TIERS.length === 9, '九个段位（每 5 层一块）', R.TIERS.length);
ok(R.TIERS[0].name === '手生', '最低段位叫手生');
ok(R.TIERS[R.TIERS.length - 1].name === '稳神', '最高段位叫稳神');
let continuous = true;
for (let i = 1; i < R.TIERS.length; i++) if (R.TIERS[i].min !== R.TIERS[i - 1].max + 1) continuous = false;
ok(continuous, '层数区间连续无缝');
const pctSum = R.TIERS.reduce((a, t) => a + t.pct, 0);
ok(Math.abs(pctSum - 100) < 0.001, '人群占比合计 100%', pctSum.toFixed(1));
ok(new Set(R.TIERS.map(t => t.name)).size === 9, '段位名不重复');
ok(R.TIERS.every(t => (t.max === Infinity || t.max - t.min + 1 === 5)), '每个段位块都是 5 层');

section('2. 层数 → 段位');
ok(R.tierForLayer(0).key === 'rust', '0 层 = 手生');
ok(R.tierForLayer(4).key === 'rust', '4 层仍是手生');
ok(R.tierForLayer(5).key === 'hold', '5 层 = 扶墙');
ok(R.tierForLayer(10).key === 'stand', '10 层 = 站住了');
ok(R.tierForLayer(15).key === 'steady', '15 层 = 稳一手（中位段）');
ok(R.tierForLayer(20).key === 'dog', '20 层 = 稳如老狗');
ok(R.tierForLayer(25).key === 'count', '25 层 = 手上有数');
ok(R.tierForLayer(30).key === 'anchor', '30 层 = 定海神针');
ok(R.tierForLayer(35).key === 'top', '35 层 = 塔顶');
ok(R.tierForLayer(40).key === 'god', '40 层 = 稳神');
ok(R.tierForLayer(999).key === 'god', '999 层仍是稳神');

section('3. 块内百分比（阶）');
ok(R.stepPercent(0, false).pct === 0, '0 层 = 0%');
ok(R.stepPercent(1, false).pct === 20, '叠 1 层 = 20%');
ok(R.stepPercent(4, false).pct === 80, '叠 4 层 = 80%');
ok(R.stepPercent(5, false).pct === 0 && R.stepPercent(5, false).tier === 'hold', '叠满 5 层 = 进扶墙 0%');
ok(R.stepPercent(4, true).tier === 'rust' && R.stepPercent(4, true).pct === 99, '块内第 5 阶失败 = 99%（4 层死在 5 层）', R.stepPercent(4, true));
ok(R.stepPercent(5, true).tier === 'hold' && R.stepPercent(5, true).pct === 20, '新段第 1 阶失败 = 20%（5 层死在 6 层）', R.stepPercent(5, true));
ok(R.stepPercent(8, true).pct === 80, '块内第 4 阶失败 = 80%（8 层死在 9 层）', R.stepPercent(8, true).pct);
ok(R.stepPercent(9, true).pct === 99, '块内第 5 阶失败 = 99%（9 层死在 10 层）', R.stepPercent(9, true).pct);
ok(R.stepPercent(0, true).pct === 20, '块内第 1 阶失败 = 20%', R.stepPercent(0, true).pct);

section('4. 最高段加星');
ok(R.godStars(40) === 1, '40 层 = 1 星');
ok(R.godStars(41) === 2, '41 层 = 2 星');
ok(R.godStars(45) === 6, '45 层 = 6 星');
ok(R.godStars(55) === 16, '55 层 = 16 星（不封顶）');

section('5. 分布与两个百分比');
ok(R.percentBelow(0) === 0, '0 层打败全国 0%');
ok(R.percentBelow(15) > 45 && R.percentBelow(15) < 55, '15 层约在中位（50% 附近）', R.percentBelow(15));
let mono = true, prev = -1;
for (let l = 0; l <= 50; l++) { const v = R.percentBelow(l); if (v < prev) mono = false; prev = v; }
ok(mono, '全国百分比随层数单调不减');
ok(R.percentBelow(40) > 99, '40 层打败 99% 以上', R.percentBelow(40));
const p15 = R.percentInTier(15);
ok(p15 >= 1 && p15 <= 99, '段位内百分比限定 1–99', p15);
ok(typeof R.sharePercents(15).national === 'number' && typeof R.sharePercents(15).inTier === 'number', '分享图拿到两个百分比');

section('6. 排名展示规则（真实玩家数门槛）');
ok(R.presentation(15, 3, 50).mode === 'rankOnly', '玩家数 < 100：只显示全国排名', R.presentation(15, 3, 50).mode);
ok(R.presentation(15, 3, 500).mode === 'rank', '玩家数 ≥ 100 且名次 ≤ 100：显示真实排名');
ok(R.presentation(35, 120, 500).mode === 'tier', '玩家数 ≥ 100 且名次 > 100：显示段位', R.presentation(35, 120, 500).mode);
ok(R.presentation(15, null, 500).mode === 'unranked', '没上榜 → 未上榜态');
ok(R.presentation(15, 3, 0).mode === 'rank', '玩家数未知时按 ≥100 处理');

section('7. resolve 输出');
const s13 = R.resolve(13, null, 500, false);
ok(s13.tier === 'stand' && s13.stepPct === 60, '13 层 = 站住了 60%', s13.label);
ok(s13.icon.indexOf('tier-3-stand.svg') >= 0, '段位图标指向站住了', s13.icon);
ok(s13.nextName === '稳一手' && s13.nextNeed === 2, '距稳一手还差 2 层');
const sKill = R.resolve(4, null, 500, true);
ok(sKill.tier === 'rust' && sKill.stepPct === 99, '4 层塌在 5 层 = 手生 99%', sKill.label);
const sKill2 = R.resolve(5, null, 500, true);
ok(sKill2.tier === 'hold' && sKill2.stepPct === 20, '5 层塌在 6 层 = 扶墙 20%', sKill2.label);
const sGod = R.resolve(45, null, 500, false);
ok(sGod.tier === 'god' && sGod.star === 6 && sGod.label.indexOf('6 星') >= 0, '45 层 = 稳神 6 星', sGod.label);
const sRank = R.resolve(45, 37, 500, false);
ok(sRank.mode === 'rank' && sRank.label === '全国第 37 名', '进前 100 显示名次而非星', sRank.label);
ok(sRank.icon.indexOf('rank-37.svg') >= 0, '前 100 用排名勋章图标', sRank.icon);
const sFew = R.resolve(15, 3, 50, false);
ok(sFew.mode === 'rankOnly' && sFew.showTier === false, '玩家数 < 100 时不显示段位', sFew.label);
ok(sFew.percents.national >= 0, 'rankOnly 仍带全国百分比');

section('8. 名次文案');
ok(R.rankText(37) === '全国第 37 名', '前 100 显示绝对名次');
ok(R.rankText(500, '500') === '全国第 500 名', '100–10000 显示全国名次');
ok(R.rankText(20000) === '全国 1 万名以外', '超出范围只说在 1 万名外');
ok(R.rankText(null) === '还没上榜，先叠出一局像样的', '没成绩给提示');

console.log('');
for (const g of groups) {
  console.log(g.name);
  for (const it of g.items) {
    if (!it.ok) console.log('  ✗ ' + it.label + (it.detail !== undefined ? '  →  ' + JSON.stringify(it.detail) : ''));
  }
}
console.log('\n——————————————————');
console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
console.log('——————————————————');
process.exit(fail ? 1 : 0);
