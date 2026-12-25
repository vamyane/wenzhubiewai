/* 稳住别歪 · 段位体系 v2（纯逻辑，可被 Node 单测）
 *
 * 口径
 * - 段位按「历史最高层数」，每 5 层为一个段位块（5 阶），块内按阶给百分比。
 * - 失败在块内第 1/2/3/4/5 阶 → 段位 20% / 40% / 60% / 80% / 99%；
 *   收手或完成时按已叠层数给 20% 的整数倍。
 * - 最高段「稳神」40 层起，每多一层 +1 星，进全国前 100 后不再显示星，改用排名勋章。
 * - 真实玩家数 < 100：所有人只显示全国排名，不显示段位；
 *   ≥ 100：100 名以内显示真实排名，100 名以后显示段位。
 *
 * 门槛依据：2026-11-11 慢开局曲线下的人群模拟（tests/sim.population.js）
 * ——单局中位：新手 5 层 / 普通 8 层 / 熟练 14 层；20 局取最好：中位 15 层。
 * 占比是设计目标，上线后按真实总榜分布校准。
 */
(function (root, factory) {
  'use strict';
  if (typeof window === 'undefined' && typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SteadyRanks = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BLOCK = 5;                 // 每 5 层一个段位块
  var TOP_RANK_LIMIT = 100;      // 前 100 名改用排名勋章
  var RANK_VISIBLE_MAX = 10000;  // 全国名次可见上限
  var STARS = 5;

  var TIERS = [
    { key: 'rust',   name: '手生',      min: 0,  max: 4,        pct: 0.1,  note: '塔还没认你当主人' },
    { key: 'hold',   name: '扶墙',      min: 5,  max: 9,        pct: 1,    note: '能叠几层，手还扶着墙' },
    { key: 'stand',  name: '站住了',    min: 10, max: 14,       pct: 49,   note: '第一块站住了，后面才谈稳' },
    { key: 'steady', name: '稳一手',    min: 15, max: 19,       pct: 25,   note: '普通玩家的分水岭（中位）' },
    { key: 'dog',    name: '稳如老狗',  min: 20, max: 24,       pct: 13,   note: '心不慌手不抖' },
    { key: 'count',  name: '手上有数',  min: 25, max: 29,       pct: 9.5,  note: '知道什么时候该按、什么时候该等' },
    { key: 'anchor', name: '定海神针',  min: 30, max: 34,       pct: 1.7,  note: '塔开始听你的话' },
    { key: 'top',    name: '塔顶',      min: 35, max: 39,       pct: 0.4,  note: '够到章节尽头' },
    { key: 'god',    name: '稳神',      min: 40, max: Infinity, pct: 0.3,  note: '每层 +1 星，进前 100 换排名勋章' }
  ];

  /* 内置分布：历史最高层数 → 打败全国百分之多少（严格小于）。
   * 来自人群模拟，上线后用真实总榜数据替换这一张表。 */
  var DIST = [
    [5, 0.1], [9, 1.1], [10, 4], [11, 8.7], [12, 12.7], [13, 21.4], [14, 35.1],
    [15, 50.3], [16, 62.9], [17, 69.1], [18, 72.9], [19, 75.6], [20, 79.3],
    [21, 83.8], [22, 89.2], [23, 93.4], [24, 96.2], [25, 98.3], [26, 99.2],
    [27, 99.6], [28, 99.9], [30, 99.97], [40, 99.99]
  ];

  var TIER_ICON = {
    rust: 'tier-1-rust', hold: 'tier-2-hold', stand: 'tier-3-stand', steady: 'tier-4-steady',
    dog: 'tier-5-dog', count: 'tier-6-count', anchor: 'tier-7-anchor', top: 'tier-8-top',
    god: 'tier-9-god'
  };

  function repeat(s, n) { var o = ''; for (var i = 0; i < n; i++) o += s; return o; }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function tierByKey(key) {
    for (var i = 0; i < TIERS.length; i++) if (TIERS[i].key === key) return TIERS[i];
    return TIERS[0];
  }

  function tierForLayer(layer) {
    layer = Math.max(0, Math.floor(layer || 0));
    for (var i = TIERS.length - 1; i >= 0; i--) if (layer >= TIERS[i].min) return TIERS[i];
    return TIERS[0];
  }

  /* ---- 块内进度（阶 → 百分比） ----
   * layer：已成功叠上的层数；killed=true 表示这一局是在「尝试第 layer+1 层」时塌的。
   * 失败在块内第 n 阶 → 20n%（第 5 阶 → 99%）。 */
  function stepPercent(layer, killed) {
    layer = Math.max(0, Math.floor(layer || 0));
    // 每一块 = 5 阶。killed：这一局塌在「尝试第 layer+1 层」这一阶上，这一阶算进块内进度
    var t = tierForLayer(layer);
    var inBlock = layer - t.min + (killed ? 1 : 0);
    if (t.max === Infinity) inBlock = layer - t.min;      // 最高段用星，不用块内百分比
    inBlock = clamp(inBlock, 0, BLOCK);
    var pct = inBlock * 20;
    if (inBlock >= BLOCK) pct = killed ? 99 : 100;
    return { tier: t.key, step: inBlock, pct: pct };
  }

  /* ---- 最高段星级：每多一层 +1 星（40 层 = 1 星，不封顶） ---- */
  function godStars(layer) {
    var t = tierByKey('god');
    return Math.max(1, Math.floor(layer || 0) - t.min + 1);
  }

  /* ---- 分布百分位 ---- */
  function percentBelow(layer) {
    layer = Math.max(0, Math.floor(layer || 0));
    if (layer <= 0) return 0;
    if (layer <= DIST[0][0]) return Math.round(DIST[0][1] * layer / DIST[0][0] * 10) / 10;
    for (var i = 1; i < DIST.length; i++) {
      if (layer <= DIST[i][0]) {
        var a = DIST[i - 1], b = DIST[i];
        var ratio = (layer - a[0]) / Math.max(1, b[0] - a[0]);
        return Math.min(99.9, Math.round((a[1] + (b[1] - a[1]) * ratio) * 10) / 10);
      }
    }
    return 99.9;
  }

  /* 段位内百分位：同一段位人群里，你排在多少比例之后 */
  function percentInTier(layer) {
    var t = tierForLayer(layer);
    var lo = t.min === 0 ? 0 : percentBelow(t.min - 1);
    var hi = t.max === Infinity ? 100 : percentBelow(t.max + 1);
    if (hi <= lo) return 99;
    var pct = (percentBelow(layer) - lo) / (hi - lo) * 100;
    return clamp(Math.round(pct), 1, 99);
  }

  /* 分享图用的两个百分比 */
  function sharePercents(layer) {
    return { national: percentBelow(layer), inTier: percentInTier(layer) };
  }

  /* ---- 图标路径（游戏内用 SVG） ---- */
  function tierIconPath(key) {
    var base = TIER_ICON[key] || TIER_ICON.rust;
    return 'assets/ranks/svg/' + base + '.svg';
  }

  function rankIconPath(rank) {
    if (!rank || rank < 1) return null;
    return 'assets/ranks/svg/rank-' + Math.min(100, Math.floor(rank)) + '.svg';
  }

  /* ---- 展示规则 ----
   * count：真实参与玩家数（0 或未知 → 按 ≥100 处理，见开发文档）
   * rank：自己的全国名次（可为 null）
   * 返回 mode：'rankOnly'（人少，只看全国名次）/ 'rank'（前 100）/ 'tier'（100 名以后）/ 'unranked' */
  function presentation(layer, rank, count) {
    var n = Math.max(0, Math.floor(count || 0));
    var r = rank && rank >= 1 ? Math.floor(rank) : null;
    var unknownCount = n === 0;

    if (r === null && !unknownCount) return { mode: 'unranked' };
    if (r === null) return { mode: 'unranked' };
    if (!unknownCount && n < TOP_RANK_LIMIT) return { mode: 'rankOnly', rank: r };
    if (r <= TOP_RANK_LIMIT) return { mode: 'rank', rank: r };
    return { mode: 'tier', rank: r };
  }

  /* 综合判定 */
  function resolve(bestLayer, nationalRank, playerCount, killed) {
    bestLayer = Math.max(0, Math.floor(bestLayer || 0));
    var step = stepPercent(bestLayer, !!killed);
    var tier = tierByKey(step.tier);
    var view = presentation(bestLayer, nationalRank, playerCount);
    var byRank = view.mode === 'rank' && tier.key === 'god';
    var stars = tier.key === 'god' ? godStars(bestLayer) : Math.max(1, Math.min(STARS, step.step));

    var idx = TIERS.indexOf(tier);
    var next = TIERS[idx + 1] || null;

    var label, icon;
    if (view.mode === 'rank' || view.mode === 'rankOnly') {
      icon = rankIconPath(view.rank);
      label = '全国第 ' + view.rank + ' 名';
    } else if (tier.key === 'god') {
      icon = tierIconPath(tier.key);
      label = '稳神 ' + stars + ' 星';
    } else {
      icon = tierIconPath(tier.key);
      label = tier.name + ' · ' + step.pct + '%';
    }

    return {
      tier: tier.key, name: tier.name, note: tier.note, icon: icon,
      star: stars, stars: STARS, byRank: byRank || view.mode === 'rank',
      step: step.step, stepPct: step.pct,
      showTier: view.mode !== 'rankOnly' && view.mode !== 'rank',
      mode: view.mode,
      label: label,
      nextNeed: next ? Math.max(0, next.min - bestLayer) : 0,
      nextName: next ? next.name : null,
      rankVisible: isRankVisible(nationalRank),
      nationalRank: isRankVisible(nationalRank) ? nationalRank : null,
      percents: sharePercents(bestLayer)
    };
  }

  function isRankVisible(rank) { return !!(rank && rank >= 1 && rank <= RANK_VISIBLE_MAX); }

  function rankText(rank, rankDisplay) {
    if (!isRankVisible(rank)) {
      if (!rank || rank < 1) return '还没上榜，先叠出一局像样的';
      return '全国 1 万名以外';
    }
    if (rank <= TOP_RANK_LIMIT) return '全国第 ' + rank + ' 名';
        return '全国第 ' + (rankDisplay || rank) + ' 名';
  }

  function table() {
    return TIERS.map(function (t) {
      return {
        key: t.key, name: t.name, note: t.note, pct: t.pct,
        range: t.max === Infinity ? (t.min + ' 层以上') : (t.min + '–' + t.max + ' 层')
      };
    });
  }

  return {
    TIERS: TIERS, BLOCK: BLOCK, STARS: STARS,
    TOP_RANK_LIMIT: TOP_RANK_LIMIT, RANK_VISIBLE_MAX: RANK_VISIBLE_MAX,
    DIST: DIST,
    tierByKey: tierByKey, tierForLayer: tierForLayer,
    stepPercent: stepPercent, godStars: godStars,
    percentBelow: percentBelow, percentInTier: percentInTier, sharePercents: sharePercents,
    tierIconPath: tierIconPath, rankIconPath: rankIconPath,
    presentation: presentation, resolve: resolve,
    isRankVisible: isRankVisible, rankText: rankText, table: table
  };
});
