/* 稳住别歪 · 核心玩法引擎（纯逻辑，不依赖 DOM）
 * 可在浏览器里直接跑，也可被 Node 引入做单元测试。
 */
(function (root, factory) {
  'use strict';
  if (typeof window === 'undefined' && typeof module === 'object' && module.exports) {
    module.exports = factory(require('./config.js'));
  } else {
    root.GameCore = factory(root.GameConfig);
  }
})(typeof self !== 'undefined' ? self : this, function (CONFIG) {
  'use strict';

  var TAU = Math.PI * 2;

  /* 可复现随机数：每日挑战用同一个种子，全服同题 */
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* 用日期生成每日挑战种子，如 20261111 */
  function dailySeed(date) {
    var d = date || new Date();
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function Game(opts) {
    opts = opts || {};
    this.seed = opts.seed != null ? opts.seed : (Date.now() & 0x7fffffff);
    this.rng = mulberry32(this.seed);
    this.setMode(opts.mode || CONFIG.defaultMode);
    this.tickets = { slow: 0, guide: 0, revive: 0, double: 0, fix: 0, reroll: 0 };
    if (opts.tickets) this.setTickets(opts.tickets);
    this.resetRun();
  }

  Game.prototype.setMode = function (modeKey) {
    this.mode = CONFIG.modes[modeKey] || CONFIG.modes[CONFIG.defaultMode];
    this.modeKey = this.mode.key;
  };

  Game.prototype.resetRun = function () {
    this.layer = 0;                       // 已叠层数（塔基算第 0 层）
    this.width = CONFIG.baseWidth;
    this.center = 0.5 + (this.rng() - 0.5) * 0.02;
    this.score = 0;
    this.combo = 0;
    this.bestCombo = 0;
    this.perfects = 0;
    this.drops = 0;

    this.swingPhase = this.rng() * TAU;
    this.swingDir = this.rng() < 0.5 ? 1 : -1;
    this.windX = 0;

    this.status = 'ready';                // ready | playing | over | cashed
    this.lastDrop = null;                 // 供渲染层做特效
    this.elapsed = 0;

    this.effects = { slow: 0, guide: 0, doubleNext: false };
    this.used = { slow: 0, guide: 0, revive: 0, double: 0, fix: 0, reroll: 0 };
    this.adPropsUsed = 0;                 // 本局通过广告获得的机会数（每局清零）
    this.milestoneCount = 0;

    // 除塔基外的每一层
    this.blocks = [{
      x: this.center, w: this.width, char: '稳',
      chapter: this.chapterFor(0).key, perfect: false
    }];

    this._nextChar = this.pickChar();
    this._refreshWind();
  };

  /* ---------- 难度曲线 ---------- */

  Game.prototype.swingHz = function () {
    // 慢开局：前 slowStartLayers 层从 swingHzBase 缓爬到 slowStartHz，之后按层线性加快
    var lyr = this.layer, hz;
    var slowN = CONFIG.slowStartLayers || 0;
    if (lyr < slowN) {
      hz = CONFIG.swingHzBase + (CONFIG.slowStartHz - CONFIG.swingHzBase) * (lyr / Math.max(1, slowN));
    } else {
      hz = CONFIG.slowStartHz + CONFIG.swingHzGrow * (lyr - slowN);
    }
    hz = Math.min(hz, CONFIG.swingHzMax) * this.mode.speedScale;
    if (this.effects.slow > 0) hz *= 0.6;      // 稳手：速度 -40%
    return hz;
  };

  Game.prototype.swingAmp = function () {
    return Math.min(CONFIG.swingAmplitude + CONFIG.swingAmpGrow * this.layer, CONFIG.swingAmpMax);
  };

  Game.prototype.perfectWindow = function () {
    var w = CONFIG.perfectWindowBase - CONFIG.perfectWindowShrink * this.layer;
    return Math.max(w, CONFIG.perfectWindowMin) * this.mode.perfectWindowScale;
  };

  Game.prototype.chapterFor = function (layer) {
    var list = CONFIG.chapters, picked = list[0];
    for (var i = 0; i < list.length; i++) { if (layer >= list[i].from) picked = list[i]; }
    return picked;
  };

  Game.prototype._refreshWind = function () {
    if (this.layer < this.mode.windFrom) { this.windX = 0; return; }
    var strength = Math.min((this.layer - this.mode.windFrom) * 0.0008, 0.014);
    this.windX = (this.rng() * 2 - 1) * strength;
  };

  /* 塔身刻字按本章祝祷词顺序取字，连起来读得通（不再随机抓字拼串） */
  Game.prototype.pickChar = function (layerHint) {
    var lay = layerHint != null ? layerHint : this.layer + 1;
    var ch = this.chapterFor(lay);
    var verse = CONFIG.chapterVerse && CONFIG.chapterVerse[ch.key];
    if (verse && verse.length) {
      var n = this.blocks ? this.blocks.length : 0;
      return verse[n % verse.length];
    }
    var pool = CONFIG.chars;
    return pool[Math.floor(this.rng() * pool.length) % pool.length];
  };

  /* ---------- 摆动 ---------- */

  Game.prototype.update = function (dt) {
    if (this.status !== 'playing' && this.status !== 'ready') return;
    dt = Math.min(dt, 0.05);
    this.elapsed += dt;
    this.swingPhase += TAU * this.swingHz() * dt;
    if (this.swingPhase > TAU * 1e6) this.swingPhase %= TAU;
  };

  /* 当前摆动方块的中心 x（归一化） */
  Game.prototype.swingX = function () {
    return this.center + this.windX + Math.sin(this.swingPhase) * this.swingAmp();
  };

  /* ---------- 落下判定 ---------- */

  Game.prototype.drop = function () {
    if (this.status === 'over' || this.status === 'cashed') return null;
    this.status = 'playing';

    var x = this.swingX();
    var miss = Math.abs(x - this.center);
    var perfectWin = this.perfectWindow();
    var perfect = miss <= perfectWin;
    var newWidth = perfect ? this.width : this.width - miss * CONFIG.widthShrinkScale;

    this.drops += 1;

    var result = {
      x: x, miss: miss, perfect: perfect, layer: this.layer + 1,
      widthBefore: this.width, widthAfter: Math.max(newWidth, 0),
      collapsed: false, gained: 0, chapter: this.chapterFor(this.layer + 1).key
    };

    // 完全没搭上：偏移超过塔宽一半，或剩余宽度低于下限
    if (miss > this.width / 2 || newWidth < CONFIG.minWidth) {
      result.collapsed = true;
      result.widthAfter = 0;
      result.failReason = miss > this.width / 2 ? 'miss' : 'narrow';
      result.missOverWidth = this.width > 0 ? miss / this.width : 1;
      this.status = 'over';
      this._tickEffects();
      this.lastDrop = result;
      return result;
    }

    this.layer += 1;
    this.width = newWidth;
    this.center = (this.center + x) / 2;   // 重心取重合区域的中心

    // 计分
    if (perfect) {
      this.combo += 1;
      this.perfects += 1;
      if (this.combo > this.bestCombo) this.bestCombo = this.combo;
    } else {
      this.combo = 0;
    }
    var gain = CONFIG.scorePerLayer + this.combo * CONFIG.scoreComboStep + (perfect ? CONFIG.scorePerfectBonus : 0);
    if (this.effects.doubleNext) { gain *= 2; this.effects.doubleNext = false; }
    this.score += gain;
    result.gained = gain;

    // 里程碑
    if (this.layer % CONFIG.milestoneEvery === 0) {
      this.score += CONFIG.scoreMilestoneBonus;
      result.milestone = true;
      result.milestoneBonus = CONFIG.scoreMilestoneBonus;
      // 里程碑奖励：轮转发 1 次道具机会（不占用广告次数，是纯游戏内奖励）
      var order = CONFIG.milestoneRewards;
      result.reward = order[this.milestoneCount % order.length];
      this.milestoneCount += 1;
      this.addTicket(result.reward, 'milestone');
    }

    var ch = this.chapterFor(this.layer);
    this.blocks.push({
      x: x, w: this.width, char: this._nextChar,
      chapter: ch.key, perfect: perfect
    });
    if (!result.milestone) this._nextChar = this.pickChar();

    this._refreshWind();
    this._tickEffects();
    this.lastDrop = result;
    return result;
  };

  Game.prototype._tickEffects = function () {
    if (this.effects.slow > 0) this.effects.slow = Math.max(0, this.effects.slow - 1);
    if (this.effects.guide > 0) this.effects.guide = Math.max(0, this.effects.guide - 1);
  };

  /* ---------- 道具机会（票） ---------- */

  Game.prototype.setTickets = function (t) {
    if (!t) return;
    for (var k in this.tickets) {
      if (typeof t[k] === 'number' && t[k] >= 0) this.tickets[k] = Math.floor(t[k]);
    }
  };

  Game.prototype.getTickets = function () {
    return Object.assign({}, this.tickets);
  };

  /* 发放一次道具使用机会：source = 'ad' | 'milestone'
   * 广告来源受单局上限约束；里程碑是纯游戏内奖励，不占广告额度。 */
  Game.prototype.addTicket = function (id, source) {
    if (!CONFIG.props[id]) return { ok: false, reason: 'no-such-prop' };
    if (source === 'ad') {
      if (this.adPropsUsed >= CONFIG.ads.maxAdPropsPerRun) {
        return { ok: false, reason: 'ad-limit', used: this.adPropsUsed, limit: CONFIG.ads.maxAdPropsPerRun };
      }
      // 结算后唯一还能靠广告补的只有「续命」：塔已经倒了，正需要它接着叠。
      // 其余道具在 over / cashed 状态一律不给，避免结算后刷道具。
      var isDead = this.status === 'over' || this.status === 'cashed';
      if (isDead && !(id === 'revive' && this.status === 'over')) {
        return { ok: false, reason: 'run-over' };
      }
      this.adPropsUsed += 1;
    }
    this.tickets[id] = (this.tickets[id] || 0) + 1;
    return { ok: true, id: id, source: source || 'manual', tickets: this.tickets[id] };
  };

  /* ---------- 道具 ---------- */

  Game.prototype.propCap = function (id) {
    return (this.mode.caps && this.mode.caps[id]) || 0;
  };

  Game.prototype.propLeft = function (id) {
    return Math.max(0, this.propCap(id) - (this.used[id] || 0));
  };

  Game.prototype.canUseProp = function (id) {
    if (!CONFIG.props[id]) return { ok: false, reason: 'no-such-prop' };
    if ((this.tickets[id] || 0) <= 0) return { ok: false, reason: 'no-ticket' };
    if (this.propLeft(id) <= 0) return { ok: false, reason: 'cap-reached' };
    if (id === 'revive') {
      if (this.status !== 'over') return { ok: false, reason: 'not-dead' };
      if (this.mode.reviveMinLayer && this.layer < this.mode.reviveMinLayer) {
        return { ok: false, reason: 'layer-too-low' };
      }
    } else if (this.status === 'over' || this.status === 'cashed') {
      return { ok: false, reason: 'run-over' };
    }
    if (id === 'fix' && this.layer < 1) return { ok: false, reason: 'nothing-to-fix' };
    return { ok: true };
  };

  /* 使用一次道具（调用方需先确保次数来自广告或里程碑奖励） */
  Game.prototype.useProp = function (id) {
    var check = this.canUseProp(id);
    if (!check.ok) return check;

    this.tickets[id] = (this.tickets[id] || 0) - 1;
    this.used[id] = (this.used[id] || 0) + 1;

    switch (id) {
      case 'slow':
        this.effects.slow = CONFIG.propEffectLayers.slow;
        break;
      case 'guide':
        this.effects.guide = CONFIG.propEffectLayers.guide;
        break;
      case 'double':
        this.effects.doubleNext = true;
        break;
      case 'fix':
        // 把上一层拉回中心：宽度回填到「上一层宽度 + 本次偏移」
        var prev = this.blocks[this.blocks.length - 1];
        var back = Math.abs(prev.x - this.center);
        this.width = clamp(this.width + back, 0, CONFIG.baseWidth);
        this.center = 0.5;
        if (prev) { prev.x = this.center; prev.w = this.width; }
        break;
      case 'reroll':
        this._nextChar = this.pickChar();
        break;
      case 'revive':
        this.status = 'playing';
        this.width = Math.max(CONFIG.minWidth * 1.6, CONFIG.ads.reviveFill);
        this.center = 0.5;
        this.blocks[this.blocks.length - 1].x = this.center;
        this.blocks[this.blocks.length - 1].w = this.width;
        this.combo = 0;
        break;
    }
    return { ok: true, id: id, left: this.propLeft(id), tickets: this.tickets[id] };
  };

  /* ---------- 结算 ---------- */

  Game.prototype.cashOut = function () {
    if (this.status !== 'playing' && this.status !== 'ready') return null;
    this.status = 'cashed';
    return this.summary();
  };

  Game.prototype.summary = function (reason) {
    var ep = this.epitaph(reason);
    return {
      layer: this.layer,
      score: Math.round(this.score),
      bestCombo: this.bestCombo,
      perfects: this.perfects,
      drops: this.drops,
      mode: this.modeKey,
      chapter: this.chapterFor(this.layer).name,
      text: ep.text,
      epitaph: ep,
      used: this.used,
      adPropsUsed: this.adPropsUsed,
      elapsed: Math.round(this.elapsed),
      status: this.status,
      lastFail: this.lastDrop && this.lastDrop.collapsed ? this.lastDrop : null,
      widthRatio: this.width
    };
  };


  /* ---------- 塔碑文 ---------- */

  Game.prototype.tierFor = function (layer) {
    var list = CONFIG.epitaph.tiers, out = list[0];
    for (var i = 0; i < list.length; i++) if (layer >= list[i].min) out = list[i];
    return out;
  };

  /* 把这一局的事实说成一句人话：战绩 + 道具 + 结局 + 格言
   * reason: 'dead' | 'cashout' | 'quit'（不传则从 status 推断） */
  Game.prototype.epitaph = function (reason) {
    var E = CONFIG.epitaph;
    var chapter = this.chapterFor(this.layer);
    var layer = this.layer;
    var tier = this.tierFor(layer);

    if (!reason) {
      if (this.status === 'cashed') reason = 'cashout';
      else if (this.status === 'over') reason = 'dead';
      else reason = 'quit';
    }

    var endKey = 'quit';
    if (reason === 'cashout') endKey = 'cashout';
    else if (reason === 'dead') endKey = (this.lastDrop && this.lastDrop.failReason) || 'miss';

    var pct = 100;
    if (endKey === 'miss' && this.lastDrop) pct = Math.round((this.lastDrop.missOverWidth || 1) * 100);
    if (endKey === 'narrow' && this.lastDrop) pct = Math.round(((this.lastDrop.widthBefore || 0) / CONFIG.baseWidth) * 100);

    var props = [];
    for (var id in this.used) {
      if (this.used[id] > 0) {
        var nm = (E.propNames && E.propNames[id]) || id;
        props.push(this.used[id] > 1 ? nm + ' ×' + this.used[id] : nm);
      }
    }

    var comboPart = this.bestCombo >= 2 ? E.comboGood.replace('{combo}', this.bestCombo) : E.comboNone;
    var perfectPart = this.perfects > 0 ? E.perfectGood.replace('{n}', this.perfects) : E.perfectNone;
    var record = comboPart + '、' + perfectPart;
    var propPart = props.length ? E.propLine.replace('{props}', props.join('、'))
                                : (layer >= 8 ? E.noProp.short : E.noProp.none);
    var endPart = E.end[endKey].replace('{pct}', pct).replace('{layer}', layer + (endKey === 'miss' ? 1 : 0));
    var motto = E.motto[tier.key];

    var body = record + '；' + propPart + '。';
    var text = chapter.name + ' · ' + layer + ' 层。' + body + endPart + '。' + motto + '。';

    return {
      tier: tier.key, tierLabel: tier.label,
      head: chapter.name + ' · ' + layer + ' 层',
      body: body,
      end: endPart + '。',
      motto: motto + '。',
      text: text,
      props: props,
      shareText: E.share.lead.replace('{chapter}', chapter.name).replace('{layer}', layer)
                 + '，' + tier.label + '。' + motto + '。' + E.share.tail + '？'
    };
  };

  /* 塔碑文（旧实现，仅保留兼容）：取顶部最多 8 个字 */
  Game.prototype.towerText = function () {
    var arr = [];
    for (var i = 1; i < this.blocks.length; i++) arr.push(this.blocks[i].char);
    return arr.slice(-8).join('');
  };

  /* ---------- 存档 ---------- */

  Game.prototype.exportSave = function (extra) {
    return Object.assign({
      v: 1,
      bestLayer: this.layer,
      bestScore: Math.round(this.score),
      at: Date.now()
    }, extra || {});
  };

  return {
    Game: Game,
    CONFIG: CONFIG,
    mulberry32: mulberry32,
    dailySeed: dailySeed,
    clamp: clamp
  };
});
