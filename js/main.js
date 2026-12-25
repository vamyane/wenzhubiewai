/* 稳住别歪 · 入口与界面控制 */
(function (root) {
  'use strict';

  var CONFIG = root.GameConfig;
  var Core = root.GameCore;
  var Platform = root.Platform;
  var TapAds = root.TapAds;
  var Audio = root.GameAudio;

  var PROFILE_KEY = 'steady.profile.v1';

  var profile = {
    tickets: { slow: 0, guide: 0, revive: 0, double: 0, fix: 0, reroll: 0 },
    bestLayer: 0,
    bestScore: 0,
    runs: 0,
    mode: CONFIG.defaultMode,
    sound: true,
    tutorialDone: false,
    skin: 'stone',       // 画面风格
    dailyDone: '',      // 最后一次完成每日挑战的日期
    updatedAt: 0
  };

  var game = null;
  var renderer = null;
  var state = 'home';
  var mode = CONFIG.defaultMode;
  var isDaily = false;
  var rafId = 0;
  var lastTime = 0;
  var playSeconds = 0;

  function $(id) { return document.getElementById(id); }
  function show(id) { document.getElementById(id).classList.add('is-active'); syncBanner(); }
  function hide(id) { document.getElementById(id).classList.remove('is-active'); syncBanner(); }

  /* Banner 只放主界面（首页）。结算/暂停/道具界面底部都有操作按钮，
   * 让原生 Banner 浮上来会挡住按钮；游戏进行中更是不能出现。 */
  var BANNER_SCREENS = ['screenHome'];
  function syncBanner() {
    if (!TapAds || typeof TapAds.bannerAvailable !== 'function' || !TapAds.bannerAvailable()) return;
    var any = false;
    for (var i = 0; i < BANNER_SCREENS.length; i++) {
      var el = document.getElementById(BANNER_SCREENS[i]);
      if (el && el.classList.contains('is-active')) { any = true; break; }
    }
    if (any) {
      TapAds.showBanner();
      document.body.classList.add('banner-on');
    } else {
      TapAds.hideBanner();
      document.body.classList.remove('banner-on');
    }
  }

  var toastTimer = null;
  function toast(msg, ms) {
    var el = $('toast');
    el.textContent = msg;
    el.classList.add('is-show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('is-show'); }, ms || 2200);
  }

  /* ---------------- 存档 ---------------- */
  function loadProfile() {
    try {
      var raw = localStorage.getItem(PROFILE_KEY);
      if (!raw) return;
      var obj = JSON.parse(raw);
      if (!obj) return;
      for (var k in profile.tickets) {
        if (obj.tickets && typeof obj.tickets[k] === 'number') profile.tickets[k] = obj.tickets[k];
      }
      ['bestLayer', 'bestScore', 'runs', 'updatedAt'].forEach(function (f) {
        if (typeof obj[f] === 'number') profile[f] = obj[f];
      });
      if (obj.mode && CONFIG.modes[obj.mode]) { profile.mode = obj.mode; }
      if (typeof obj.sound === 'boolean') profile.sound = obj.sound;
      if (typeof obj.dailyDone === 'string') profile.dailyDone = obj.dailyDone;
    } catch (e) { /* 存档损坏就从默认值开始 */ }
  }

  function saveProfile() {
    profile.updatedAt = Date.now();
    try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch (e) {}
    if (Platform.hasCloud) {
      Platform.saveCloud(profile, playSeconds).catch(function (e) {
        if (root.__STEADY_DEBUG__) console.warn('[cloud] save failed', e);
      });
    }
  }

  function restoreCloud() {
    if (!Platform.initCloudSave()) return;
    Platform.loadCloud().then(function (data) {
      if (!data) return;
      if (data.bestLayer > profile.bestLayer) profile.bestLayer = data.bestLayer;
      if (data.bestScore > profile.bestScore) profile.bestScore = data.bestScore;
      if (data.runs > profile.runs) profile.runs = data.runs;
      if (data.tickets) {
        for (var k in profile.tickets) {
          if (typeof data.tickets[k] === 'number') {
            profile.tickets[k] = Math.max(profile.tickets[k], data.tickets[k]);
          }
        }
      }
      saveProfile();
      refreshHome();
    }).catch(function (e) {
      if (root.__STEADY_DEBUG__) console.warn('[cloud] load failed', e);
    });
  }

  /* ---------------- 首页 ---------------- */
  /* ---------------- 段位 ---------------- */

  var RANKS = root.SteadyRanks;

  /* 结算页：内容超出可视区时给底部一个渐隐，暗示还能上滑 */
  function markOverScroll() {
    var box = document.querySelector('.over__scroll');
    if (!box) return;
    requestAnimationFrame(function () {
      box.classList.toggle('is-scrollable', box.scrollHeight > box.clientHeight + 4);
    });
  }

  function pctText(v) { return v <= 0 ? '<1' : String(v); }

  function myRankState(killed) {
    var count = (CONFIG.rank && CONFIG.rank.playerCount) || profile.playerCount || 0;
    return RANKS.resolve(profile.bestLayer, profile.nationalRank, count, killed);
  }

  function refreshRankBadge() {
    var st = myRankState(false);
    $('rankBadgeIcon').src = st.icon;
    $('rankBadgeStars').textContent = '';
    $('rankBadgeName').textContent = st.label;
    $('rankBadgeNext').textContent = st.mode === 'rankOnly'
      ? ('现在人还不多，只看全国名次')
      : (st.byRank ? ('稳神 · 每层 +1 星，前 100 名换排名勋章')
                   : (st.nextName ? ('距' + st.nextName + '还差 ' + (st.nextNeed || 1) + ' 层')
                                  : ('稳神 ' + st.star + ' 星 · 每层 +1')));
  }

  function renderRankPanel() {
    var st = myRankState(false);
    $('rankHeadIcon').src = st.icon;
    $('rankHead').textContent = st.label;
    $('rankStars').textContent = '全国 ' + pctText(st.percents.national) + '% · 段位内 ' + st.percents.inTier + '%';
    $('rankNote').textContent = st.note + (st.nextName ? ' · 距' + st.nextName + '还差 ' + st.nextNeed + ' 层' : '');
    $('rankNational').textContent = '最高层数 ' + profile.bestLayer + ' 层 · '
      + RANKS.rankText(profile.nationalRank, profile.rankDisplay);

    var list = $('rankList');
    list.innerHTML = '';
    var rows = RANKS.table();
    for (var i = 0; i < rows.length; i++) {
      var r = rows[i];
      var div = document.createElement('div');
      div.className = 'rank-row' + (r.key === st.tier ? ' is-me' : '');
      div.innerHTML = '<span class="rank-row__name"><img class="rank-row__icon" src="'
        + RANKS.tierIconPath(r.key, 128) + '" alt="">' + r.name + '</span>' +
        '<span class="rank-row__range">' + r.range + '</span>' +
        '<span class="rank-row__pct">约 ' + r.pct + '%</span>';
      list.appendChild(div);
    }
  }

  function openRankPanel() {
    renderRankPanel();
    hide('screenHome'); hide('screenOver'); hide('screenHelp'); hide('screenProps');
    show('screenRank');
    state = 'rank';
  }

  function closeRankPanel() {
    hide('screenRank');
    state = 'home';
    show('screenHome');
    refreshHome();
  }

  /* 拉自己的全国名次：前 1 万名以内才展示，超出只给段位 */
  function loadNationalRank() {
    if (!Platform.hasLeaderboard) return Promise.resolve(null);
    var lbId = CONFIG.platform.leaderboard.total;
    return Platform.loadMyScore(lbId, 'public').then(function (r) {
      profile.nationalRank = r.rank;
      profile.rankDisplay = r.rankDisplay;
      profile.myScoreOnBoard = r.score;
      saveProfile();
      refreshRankBadge();
      return r;
    }).catch(function (e) {
      log('loadNationalRank failed', e);
      return null;
    });
  }

  function refreshHome() {
    $('homeBest').textContent = profile.bestLayer + ' 层';
    $('homeScore').textContent = String(profile.bestScore);
    $('homeRuns').textContent = profile.runs + ' 局';
    $('btnSound').textContent = '音效：' + (profile.sound ? '开' : '关');
    refreshRankBadge();

    var chips = document.querySelectorAll('.mode-chip');
    for (var i = 0; i < chips.length; i++) {
      chips[i].classList.toggle('is-on', chips[i].getAttribute('data-mode') === mode);
    }

    var tip;
    if (!Platform.isHost) {
      tip = '浏览器试玩模式：玩法完整，排行榜 / 分享 / 云存档 / 广告需要在 TapTap 小游戏宿主里才会生效。';
    } else if (!TapAds.available) {
      tip = '广告位还没配好：' + TapAds.statusText() + '。现在道具只能靠叠到 10 的倍数层领取。';
    } else {
      tip = 'TapTap 已连接：排行榜、分享、云存档、激励视频广告均已就绪。';
    }
    $('hostTip').textContent = tip;
  }

  /* ---------------- 开局 ---------------- */
  function startGame(opts) {
    opts = opts || {};
    Audio.unlock();

    var useMode = opts.mode || mode;
    // 新手保护：前 N 局强制轻松档
    if (profile.runs < CONFIG.firstRunsAsEasy && !opts.mode && !opts.daily) useMode = 'easy';

    isDaily = !!opts.daily;
    var seed = isDaily ? Core.dailySeed(new Date()) : (Date.now() & 0x7fffffff);

    game = new Core.Game({ mode: useMode, seed: seed });
    game.tickets = profile.tickets;      // 直接把库存对象交给引擎，避免来回同步
    game.status = 'playing';
    /* 新手保护：新号前几局自动开校准线，让玩家先看见"该对齐哪里" */
    if (profile.runs < CONFIG.firstRunsAsEasy) {
      game.effects.guide = CONFIG.guideLayersOnboarding || 3;
    }

    state = 'playing';
    playSeconds = 0;

    hide('screenHome'); hide('screenOver'); hide('screenProps'); hide('screenPause');
    hide('screenTutorial'); hide('screenHelp');
    $('hud').classList.remove('is-hidden');
    renderPropBar();
    updateHud();

    if (isDaily) toast('每日挑战：全服同题，种子 ' + seed, 2600);
    else if (useMode === 'easy' && profile.runs < CONFIG.firstRunsAsEasy) toast('新手保护：先按轻松档找手感', 2000);

    lastTime = performance.now();
    startLoop();
  }

  var lastReason = 'dead';

  function endRun(reason) {
    state = 'over';
    lastReason = reason;
    var s = game.summary(reason);
    profile.runs += 1;
    var newBest = false;
    if (s.layer > profile.bestLayer) { profile.bestLayer = s.layer; newBest = true; }
    if (s.score > profile.bestScore) { profile.bestScore = s.score; newBest = true; }
    if (isDaily) profile.dailyDone = new Date().toISOString().slice(0, 10);
    saveProfile();

    var kickerBase = reason === 'cashout' ? '收手锁定' : '塔塌了';
    $('overKicker').textContent = kickerBase;
    $('overLayer').textContent = String(s.layer);
    $('overScore').textContent = String(s.score);
    $('overCombo').textContent = String(s.bestCombo);
    $('overChapter').textContent = s.chapter;
    var ep = s.epitaph || { head: '', body: '', end: '', motto: '', tierLabel: '', text: '' };
    /* 碑文正文只出现在分享图里，结算页不再重复第二遍；这一局的"气质"并进标题 */
    $('overKicker').textContent = kickerBase + (ep.tierLabel ? ' · ' + ep.tierLabel : '');

    /* 复盘条不重复碑文里已经说过的原因，改成「为什么会这样 + 下一把怎么改」 */
    var why = '';
    if (reason === 'cashout') {
      why = '复盘：收手时机是你自己定的，这一手稳住了。';
    } else if (reason === 'quit') {
      why = '复盘：中途离场，不计成绩。';
    } else if (s.lastFail && s.lastFail.failReason === 'miss') {
      var pct = Math.round((s.lastFail.missOverWidth || 0) * 100);
      var pwPct = (game.perfectWindow() * 100).toFixed(1);
      why = '复盘：落点在塔心' + (s.lastFail.x < game.center ? '偏左' : '偏右')
        + ' ' + pct + '%，红线是 50%。完美区只有 ±' + pwPct + '%，等它摆回中心再点。';
    } else if (s.lastFail && s.lastFail.failReason === 'narrow') {
      var wr = CONFIG.baseWidth > 0 ? s.lastFail.widthBefore / CONFIG.baseWidth : 0;
      why = '复盘：塔宽被前面几层削到 ' + Math.round(wr * 100) + '%，触到 6% 下限。开校准线能少削一半。';
    } else {
      why = '复盘：这局没有留下细节。';
    }
    $('overWhy').textContent = why;

    var revive = game.canUseProp('revive');
    var reviveBtn = $('btnRevive');
    if (state === 'over' && reason !== 'cashout') {
      reviveBtn.disabled = false;
      if (profile.tickets.revive > 0 && revive.ok) {
        reviveBtn.innerHTML = adLabel('接着叠（剩 ' + profile.tickets.revive + ' 次机会）');
      } else if (!revive.ok && revive.reason === 'cap-reached') {
        reviveBtn.disabled = true;
        reviveBtn.textContent = '本局续命已用完';
      } else if (!revive.ok && revive.reason === 'layer-too-low') {
        reviveBtn.disabled = true;
        reviveBtn.textContent = '硬核档需 15 层以上才能续命';
      } else {
        reviveBtn.innerHTML = adLabel('领一次续命机会');
      }
    } else {
      reviveBtn.disabled = true;
      reviveBtn.textContent = '收手后不再复活';
    }

    // 只有「这一局的层数就是历史最高」并且是塌楼，才把这次塌的阶算进段位进度
    var st = myRankState(reason !== 'cashout' && s.layer === profile.bestLayer);
    $('overRankIcon').src = st.icon;
    $('overRank').textContent = st.label
      + (st.nextName ? ' · 距' + st.nextName + '还差 ' + (st.nextNeed || 1) + ' 层' : '');

    buildShareCard(s, st);

    $('hud').classList.add('is-hidden');
    show('screenOver');
    markOverScroll();

    // 上排行榜（真实提交，仅宿主环境）
    if (Platform.hasLeaderboard && s.score > 0) {
      var lbId = isDaily ? CONFIG.platform.leaderboard.daily : CONFIG.platform.leaderboard.total;
      Platform.submitScore(lbId, s.score).then(function () {
        toast('成绩已提交到「' + (isDaily ? '每日挑战榜' : '总榜') + '」');
        if (!isDaily) loadNationalRank();
      }).catch(function (e) {
        toast('成绩提交失败：' + (e && (e.errMsg || e.message) || '未知原因'));
      });
    }

    if (newBest) Audio.milestone();
  }

  /* ---------------- 结算分享图 ---------------- */
  var lastShareData = null;

  function buildShareCard(s, st) {
    if (!root.ShareCard) return null;
    var ep = s.epitaph || {};
    lastShareData = {
      label: st.label,
      tierName: st.name,
      percents: st.percents,
      layer: s.layer,
      combo: s.bestCombo || 0,
      score: s.score,
      epitaph: ep.text || '',
      footer: '来 TapTap 搜「稳住别歪」试试你的手',
      skin: profile.skin || 'stone'
    };
    var canvas = $('shareCanvas');
    var img = new Image();
    img.onload = function () { try { root.ShareCard.draw(canvas, lastShareData, img); } catch (e) { log('share card redraw failed', e); } };
    img.onerror = function () { try { root.ShareCard.draw(canvas, lastShareData, null); } catch (e) { log('share card draw failed', e); } };
    img.src = st.icon;
    try { root.ShareCard.draw(canvas, lastShareData, null); } catch (e) { log('share card draw failed', e); }
    $('shareCardHint').textContent = '打败全国 ' + pctText(st.percents.national) + '%、「' + st.name + '」段位内超过 '
      + st.percents.inTier + '% —— 这张图是自动生成的，长按可保存。';
    return lastShareData;
  }

  function saveShareCard() {
    Audio.ui();
    var canvas = $('shareCanvas');
    var url = canvas.toDataURL('image/png');
    // 宿主里优先存相册（需要 scope.writePhotosAlbum，失败就退回提示）
    try {
      if (root.tap && typeof tap.saveImageToPhotosAlbum === 'function' && tap.getFileSystemManager) {
        var fs = tap.getFileSystemManager();
        var path = 'steady-share-' + Date.now() + '.png';
        fs.writeFile({
          filePath: path,
          data: url.replace(/^data:image\/png;base64,/, ''),
          encoding: 'base64',
          success: function () {
            tap.saveImageToPhotosAlbum({
              filePath: path,
              success: function () { toast('已存到相册，去发出去吧'); },
              fail: function (err) { toast('存相册失败：' + (err && err.errMsg || '权限未开') + '，可长按图片保存'); }
            });
          },
          fail: function () { fallbackSave(url); }
        });
        return;
      }
    } catch (e) { log('save card failed', e); }
    fallbackSave(url);
  }

  function fallbackSave(url) {
    try {
      var a = document.createElement('a');
      a.href = url; a.download = '稳住别歪-战绩-' + profile.bestLayer + '层.png';
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      toast('图片已生成：电脑上会直接下载，手机上长按图片保存');
    } catch (e) {
      toast('长按这张图就能保存');
    }
  }

  /* ---------------- 输入 ---------------- */
  function doDrop() {
    if (state !== 'playing' || !game) return;
    var before = { layer: game.layer, score: game.score };
    var res = game.drop();
    if (!res) return;

    Audio.drop();
    renderer.hit(res.perfect ? 3 : 6);
    var land = renderer.layerToScreen(game, Math.max(0, game.blocks.length - 1));
    renderer.dust(res.x * renderer.W, land.y + renderer.blockH * 0.6, res.perfect ? '#6ff2d0' : '#ffe08a');

    var screen = renderer.layerToScreen(game, Math.max(0, game.blocks.length - 1));
    var px = res.x * renderer.W;
    var py = screen.y;

    if (res.collapsed) {
      Audio.collapse();
      renderer.collapseFx();
      renderer.burst(px, renderer.baseY - 80, '#ff6b6b', 26, 320);
      Platform.vibrate('long');
      updateHud();
      setTimeout(function () { endRun('dead'); }, 520);
      return;
    }

    if (res.perfect) {
      Audio.perfect(game.combo);
      renderer.ring(px, py, '#ffffff');
      renderer.burst(px, py, '#ffe08a', 14, 190);
      /* 不是每次完美都弹字，否则满屏"完美+xx"糊成一片 */
      if (game.combo >= 2 || game.layer % 3 === 0) {
        var side = (game.layer % 2 ? 1 : -1) * 26;
        renderer.floatText(px + side, py - 10, '完美 +' + res.gained, '#ffe08a');
      }
      Platform.vibrate('light');
    }

    if (res.milestone) {
      Audio.milestone();
      renderer.burst(px, py, '#6ff2d0', 22, 250);
      renderer.floatText(px, py - 64, '里程碑 +' + res.milestoneBonus, '#6ff2d0');
      toast('叠到 ' + res.layer + ' 层，送你 1 次「' + CONFIG.props[res.reward].name + '」', 2400);
    }

    var gained = game.score - before.score;
    if (game.combo >= 2) {
      var pop = $('comboPop');
      pop.textContent = '连击 ×' + game.combo;
      pop.classList.remove('is-show');
      void pop.offsetWidth;
      pop.classList.add('is-show');
    }

    updateHud();
    renderPropBar();
    if (playerIdleTooLong()) { /* 占位：不做挂机检测，保持节奏由玩家自己控 */ }
  }

  function playerIdleTooLong() { return false; }

  function updateHud() {
    if (!game) return;
    $('hudLayer').textContent = String(game.layer);
    $('hudScore').textContent = String(Math.round(game.score));
    $('hudCombo').textContent = String(game.combo);

  }

  /* ---------------- 道具栏 ---------------- */
  function renderPropBar() {
    var bar = $('propBar');
    if (!bar) return;
    bar.innerHTML = '';
    Object.keys(CONFIG.props).forEach(function (id) {
      var p = CONFIG.props[id];
      var left = game ? game.propLeft(id) : CONFIG.modes[mode].caps[id];
      var stock = profile.tickets[id] || 0;
      var btn = document.createElement('button');
      btn.className = 'prop-btn' + ((stock <= 0 || left <= 0) ? ' is-off' : '');
      if (game && game.effects && ((id === 'slow' && game.effects.slow > 0) || (id === 'guide' && game.effects.guide > 0))) {
        btn.classList.add('is-active');
      }
      btn.innerHTML =
        '<span class="prop-btn__icon">' + p.icon + '</span>' +
        '<span class="prop-btn__name">' + p.name + '</span>' +
        '<span class="prop-btn__left">剩' + left + '</span>' +
        (stock > 0 ? '<span class="prop-btn__count">' + stock + '</span>' : '');
      btn.setAttribute('aria-label', p.name);
      btn.addEventListener('click', function () { onPropTap(id); });
      bar.appendChild(btn);
    });
  }

  function onPropTap(id) {
    Audio.ui();
    if (!game || (state !== 'playing' && game.status !== 'over')) {
      toast('先开一局再用道具');
      return;
    }
    var stock = profile.tickets[id] || 0;
    if (stock <= 0) {
      toast('「' + CONFIG.props[id].name + '」没机会了，点一下就能领 1 次');
      openPropShop(id);
      return;
    }
    var res = game.useProp(id);
    if (!res.ok) {
      var map = {
        'cap-reached': '本局「' + CONFIG.props[id].name + '」已达次数上限（' + game.propCap(id) + ' 次）',
        'not-dead': '续命只能在塔倒的时候用',
        'layer-too-low': '硬核档要叠到 15 层以上才能续命',
        'nothing-to-fix': '还没有可抹平的层',
        'run-over': '这局已经结束了'
      };
      toast(map[res.reason] || '现在用不了这个道具');
      return;
    }

    Audio.prop();
    saveProfile();
    renderPropBar();

    if (id === 'revive') {
      Audio.revive();
      state = 'playing';
      hide('screenOver');
      $('hud').classList.remove('is-hidden');
      toast('续命成功：塔宽回填到 45%，接着叠');
      updateHud();
      lastTime = performance.now();
      startLoop();
      return;
    }
    updateHud();
    toast('已使用「' + CONFIG.props[id].name + '」');
  }

  /* 视频小图标：道具按钮统一带这个图标，文案只说"能领什么" */
  var ICO_VIDEO = '<svg class="ico-video" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.6" y="5" width="18.8" height="14" rx="4"/><path d="M10 9.3l5.3 2.7-5.3 2.7z"/></svg>';
  function adLabel(text) { return ICO_VIDEO + '<span>' + text + '</span>'; }

  /* ---------------- 广告 ---------------- */
  function watchAdFor(propId) {
    Audio.ui();
    var btnStateBackup = null;
    toast('正在请求激励视频…', 1400);
    TapAds.showRewarded(propId).then(function (res) {
      if (!res.ok) {
        toast(res.message || '广告没有播放成功，本次不发道具', 3000);
        return;
      }
      Audio.adDone();
      if (game && (state === 'playing' || game.status === 'over')) {
        var g = game.addTicket(propId, 'ad');
        if (!g.ok && g.reason === 'ad-limit') {
          toast('本局广告道具已经拿满 ' + CONFIG.ads.maxAdPropsPerRun + ' 次了', 2600);
          return;
        }
        if (!g.ok) { toast('发放失败：' + g.reason); return; }
      } else {
        profile.tickets[propId] = (profile.tickets[propId] || 0) + 1;
      }
      saveProfile();
      refreshShop();
      renderPropBar();
      toast('已获得 1 次「' + CONFIG.props[propId].name + '」使用机会');
      if (propId === 'revive' && game && game.status === 'over') {
        // 看完激励视频直接接着叠，不用再点一次按钮
        onPropTap('revive');
      }
    });
    return btnStateBackup;
  }

  /* ---------------- 道具 / 广告面板 ---------------- */
  function openPropShop(highlight) {
    hide('screenHome'); hide('screenOver'); hide('screenPause');
    show('screenProps');
    $('adsNote').textContent = TapAds.statusText();
    refreshShop(highlight);
  }

  function refreshShop(highlight) {
    var box = $('propShop');
    if (!box) return;
    box.innerHTML = '';
    Object.keys(CONFIG.props).forEach(function (id) {
      var p = CONFIG.props[id];
      var row = document.createElement('div');
      row.className = 'shop-row';
      if (highlight === id) row.style.borderColor = 'rgba(255,207,92,.8)';
      row.innerHTML =
        '<div class="shop-row__icon">' + p.icon + '</div>' +
        '<div class="shop-row__body">' +
          '<div class="shop-row__name">' + p.name + ' · 库存 ' + (profile.tickets[id] || 0) + '</div>' +
          '<div class="shop-row__desc">' + p.desc + '</div>' +
        '</div>';
      var btn = document.createElement('button');
      btn.className = 'shop-row__btn';
      btn.innerHTML = adLabel('免费领 1 次');
      btn.disabled = !TapAds.available;
      btn.addEventListener('click', function () { watchAdFor(id); });
      row.appendChild(btn);
      box.appendChild(row);
    });
    if (!TapAds.available) {
      $('adsNote').textContent = TapAds.statusText() +
        '（视频位来自 Dirichlet 媒体平台，本地不提供模拟视频，也不发假奖励）';
    }
  }

  /* ---------------- 新手引导 / 怎么玩 ---------------- */

  var TUT_STEPS = [
    {
      kicker: '第 1 步 / 3', title: '点一下屏幕，塔块就落下',
      text: '中间那块左右摆动的方块，就是你要叠的下一层。手指点屏幕任意位置，它立刻落到塔顶。',
      art: '<svg viewBox="0 0 240 120" width="100%" height="100%"><rect x="60" y="86" width="120" height="18" rx="6" fill="#ffb648"/><rect x="150" y="40" width="46" height="16" rx="6" fill="#ffe08a" opacity=".95"/><path d="M150 62 L196 62" stroke="#6ff2d0" stroke-width="2" stroke-dasharray="5 5"/><path d="M186 56 L196 62 L186 68" stroke="#6ff2d0" stroke-width="2" fill="none"/><text x="30" y="70" fill="#fff" font-size="14" font-family="sans-serif">点</text></svg>'
    },
    {
      kicker: '第 2 步 / 3', title: '对准塔心，别让塔变窄',
      text: '落点离塔顶中心越近越好。压进薄荷色的判定区＝完美，塔宽一点不缩；偏出去的部分会被削掉，塔越叠越窄。',
      art: '<svg viewBox="0 0 240 120" width="100%" height="100%"><rect x="50" y="80" width="140" height="18" rx="6" fill="#ffb648"/><rect x="112" y="80" width="26" height="18" rx="4" fill="#6ff2d0" opacity=".8"/><rect x="86" y="48" width="68" height="16" rx="6" fill="#ffe08a"/><path d="M120 40 L120 76" stroke="#6ff2d0" stroke-width="1.6" stroke-dasharray="4 4"/><text x="150" y="40" fill="#6ff2d0" font-size="12" font-family="sans-serif">完美区</text></svg>'
    },
    {
      kicker: '第 3 步 / 3', title: '偏出半个塔宽，塔就塌',
      text: '顶部「塔宽」条会随宽度缩短：低于 60% 变黄、低于 30% 变红。再偏出当前塔宽的半个身位，这局就结束。',
      art: '<svg viewBox="0 0 240 120" width="100%" height="100%"><rect x="40" y="58" width="160" height="14" rx="7" fill="#20202c"/><rect x="40" y="58" width="72" height="14" rx="7" fill="#ffcf5c"/><rect x="158" y="52" width="3" height="26" fill="#ff5c5c"/><text x="112" y="50" fill="#ffcf5c" font-size="12" font-family="sans-serif">塔宽 45%</text><text x="150" y="96" fill="#ff5c5c" font-size="11" font-family="sans-serif">危险线</text></svg>'
    }
  ];

  var tutIndex = 0;
  var helpFrom = 'home';

  function renderTutorial() {
    var st = TUT_STEPS[tutIndex];
    $('tutKicker').textContent = st.kicker;
    $('tutTitle').textContent = st.title;
    $('tutText').textContent = st.text;
    $('tutArt').innerHTML = st.art;
    var dots = $('tutDots');
    dots.innerHTML = '';
    for (var i = 0; i < TUT_STEPS.length; i++) {
      var d = document.createElement('i');
      if (i === tutIndex) d.className = 'is-on';
      dots.appendChild(d);
    }
    $('btnTutNext').textContent = tutIndex === TUT_STEPS.length - 1 ? '开始叠塔' : '下一步';
  }

  function showTutorial() {
    tutIndex = 0;
    renderTutorial();
    hide('screenHome'); hide('screenOver'); hide('screenHelp'); hide('screenProps'); hide('screenPause');
    show('screenTutorial');
    state = 'tutorial';
  }

  function finishTutorial(goPlay) {
    profile.tutorialDone = true;
    saveProfile();
    hide('screenTutorial');
    if (goPlay) { startGame({}); return; }
    state = 'home';
    show('screenHome');
    refreshHome();
  }

  function openHelp() {
    helpFrom = state;
    hide('screenHome'); hide('screenOver'); hide('screenTutorial'); hide('screenProps'); hide('screenPause');
    show('screenHelp');
    state = 'help';
  }

  function closeHelp() {
    hide('screenHelp');
    if (helpFrom === 'playing') {
      state = 'playing';
      lastTime = performance.now();
    } else if (helpFrom === 'over') {
      state = 'over';
      show('screenOver');
      markOverScroll();
    markOverScroll();
    } else if (helpFrom === 'tutorial') {
      show('screenTutorial');
      state = 'tutorial';
    } else {
      state = 'home';
      show('screenHome');
    }
  }

  /* ---------------- 从分享进入：好友塔碑 ---------------- */

  function showFriendCard(obj) {
    $('friendHead').textContent = obj.head || ('叠到 ' + obj.layer + ' 层');
    $('friendBody').textContent = (obj.body || '') + (obj.end || '') || obj.text || '';
    $('friendMotto').textContent = (obj.tier ? obj.tier + ' · ' : '') + (obj.motto || '');
    hide('screenHome'); hide('screenTutorial');
    show('screenFriend');
    state = 'friend';
  }

  /* ---------------- 排行榜 / 分享 ---------------- */
  function openRank() {
    Audio.ui();
    if (!Platform.hasLeaderboard) {
      toast('排行榜需在 TapTap 小游戏里打开（浏览器环境没有平台榜单）', 3000);
      return;
    }
    var lbId = isDaily ? CONFIG.platform.leaderboard.daily : CONFIG.platform.leaderboard.total;
    Platform.openLeaderboard(lbId, 'public').catch(function (e) {
      toast('打开排行榜失败：' + (e && (e.errMsg || e.message) || '未知原因'));
    });
  }

  function doShare() {
    Audio.ui();
    if (!Platform.canShare()) {
      toast('分享需在 TapTap 小游戏里进行；浏览器里可以先截图这张塔碑文', 3000);
      return;
    }
    var s = game ? game.summary(lastReason) : { layer: profile.bestLayer, score: profile.bestScore, epitaph: null };
    var ep = s.epitaph || { head: '稳住别歪', body: '', end: '', motto: '', tierLabel: '', text: '', shareText: '' };
    var stShare = myRankState(lastReason !== 'cashout');
    var sceneParam = JSON.stringify({
      from: 'share',
      head: ep.head,
      tier: ep.tierLabel,
      body: ep.body,
      end: ep.end,
      motto: ep.motto,
      text: (ep.text || '').slice(0, 160),
      layer: s.layer,
      score: s.score,
      pctNational: stShare.percents.national,
      pctTier: stShare.percents.inTier,
      tierName: stShare.name,
      t: Date.now()
    });
    Platform.share(sceneParam).then(function () {
      toast('分享面板已打开，卡片里就是这句塔碑文', 2600);
    }).catch(function (e) {
      toast('分享失败：' + (e && (e.errMsg || e.message) || '未知原因'));
    });
  }

  /* ---------------- 主循环 ---------------- */
  function startLoop() {
    cancelAnimationFrame(rafId);
    lastTime = performance.now();
    var tick = function (now) {
      var dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      if (state === 'playing' && game) {
        playSeconds += dt;
        game.update(dt);
      }
      renderer.frame(dt, game);
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  /* ---------------- 事件绑定 ---------------- */
  function bind() {
    var canvas = $('stage');
    canvas.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (state === 'playing') doDrop();
    }, { passive: false });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state === 'help') { closeHelp(); return; }
      if (e.code === 'Space' || e.code === 'Enter') {
        if (state === 'tutorial') { $('btnTutNext').click(); return; }
        e.preventDefault();
        if (state === 'playing') doDrop();
        else if (state === 'home') startGame({});
      }
    });

    window.addEventListener('resize', function () { renderer.resize(); });

    $('btnStart').addEventListener('click', function () { Audio.ui(); startGame({}); });
    $('btnDaily').addEventListener('click', function () {
      Audio.ui();
      startGame({ daily: true, mode: 'normal' });
    });
    $('btnRank').addEventListener('click', openRank);
    $('btnRank2').addEventListener('click', openRank);
    $('btnProps').addEventListener('click', function () { Audio.ui(); openPropShop(); });
    $('rankBadge').addEventListener('click', function () { Audio.ui(); openRankPanel(); });
    $('btnCloseRank').addEventListener('click', function () { Audio.ui(); closeRankPanel(); });
    $('btnSaveCard').addEventListener('click', saveShareCard);
    $('btnShareCard').addEventListener('click', doShare);
    $('btnRankBoard').addEventListener('click', function () {
      Audio.ui();
      closeRankPanel();
      openRank();
    });
    $('btnHowto').addEventListener('click', function () { Audio.ui(); openHelp(); });
    $('btnHelp').addEventListener('click', function () { Audio.ui(); openHelp(); });
    $('btnCloseHelp').addEventListener('click', function () { Audio.ui(); closeHelp(); });
    $('btnTutNext').addEventListener('click', function () {
      Audio.ui();
      if (tutIndex < TUT_STEPS.length - 1) { tutIndex += 1; renderTutorial(); }
      else finishTutorial(true);
    });
    $('btnTutSkip').addEventListener('click', function () { Audio.ui(); finishTutorial(false); });
    $('btnCloseProps').addEventListener('click', function () {
      Audio.ui();
      hide('screenProps');
      if (state === 'home') show('screenHome');
      else if (state === 'over') { show('screenOver'); markOverScroll(); }
      else if (state === 'paused') show('screenPause');
      refreshHome();
    });

    $('btnSound').addEventListener('click', function () {
      profile.sound = !profile.sound;
      Audio.setEnabled(profile.sound);
      saveProfile();
      refreshHome();
      if (profile.sound) Audio.ui();
    });

    Array.prototype.forEach.call(document.querySelectorAll('.mode-chip'), function (chip) {
      chip.addEventListener('click', function () {
        mode = chip.getAttribute('data-mode');
        profile.mode = mode;
        saveProfile();
        Audio.ui();
        refreshHome();
      });
    });

    $('btnPause').addEventListener('click', function () {
      if (state !== 'playing') return;
      state = 'paused';
      Audio.ui();
      $('pauseInfo').textContent = '层数 ' + game.layer + ' · 分数 ' + Math.round(game.score);
      show('screenPause');
    });
    $('btnResume').addEventListener('click', function () {
      state = 'playing';
      hide('screenPause');
      lastTime = performance.now();
    });
    $('btnCashout').addEventListener('click', function () {
      hide('screenPause');
      var s = game.cashOut();
      if (s) { Audio.milestone(); endRun('cashout'); }
    });
    $('btnQuit').addEventListener('click', function () {
      hide('screenPause');
      endRun('quit');
    });

    $('btnRestart').addEventListener('click', function () {
      Audio.ui();
      hide('screenOver');
      startGame({ mode: isDaily ? 'normal' : mode, daily: false });
    });
    $('btnRevive').addEventListener('click', function () {
      if (!game) return;
      var check = game.canUseProp('revive');
      if (check.ok) {
        onPropTap('revive');
      } else if (check.reason === 'no-ticket') {
        watchAdFor('revive');
      } else if (check.reason === 'layer-too-low') {
        toast('硬核档要叠到 15 层以上才能续命');
      } else if (check.reason === 'cap-reached') {
        toast('本局续命次数已用完');
      } else {
        toast('现在不能续命');
      }
    });
    $('btnFriendPlay').addEventListener('click', function () {
      Audio.ui(); hide('screenFriend'); state = 'home'; startGame({});
    });
    $('btnFriendClose').addEventListener('click', function () {
      Audio.ui(); hide('screenFriend'); state = 'home'; show('screenHome'); refreshHome();
    });
    $('btnHome').addEventListener('click', function () {
      Audio.ui();
      hide('screenOver');
      state = 'home';
      show('screenHome');
      refreshHome();
    });
  }

  /* ---------------- 启动 ---------------- */
  /* ---------------- 皮肤（同一玩法，多套画法） ---------------- */
  function skinList() {
    var order = (root.SKIN_ORDER || ['stone']);
    var all = root.SKINS || {};
    return order.map(function (k) { return all[k]; }).filter(Boolean);
  }

  /* 画风切换：一个按钮循环十套（原来是一排横向滚动，一屏只看到 6 个、
     滑也滑不动，玩家以为只有 6 套）。现在按钮显示「第几套 / 名称 / 副标题」，
     下面一排小格标出十套的位置，点一下就往后切一套。 */
  var skinIdx = 0;

  function applySkin(key, opts) {
    var all = root.SKINS || {};
    if (!all[key]) key = 'stone';
    var list = skinList();
    var idx = 0;
    for (var n = 0; n < list.length; n++) { if (list[n].key === key) { idx = n; break; } }
    skinIdx = idx;

    profile.skin = key;
    if (renderer) renderer.setSkin(key);
    document.documentElement.setAttribute('data-skin', key);

    var nameEl = $('skinName');
    if (nameEl) nameEl.textContent = all[key].name;
    var subEl = $('skinSub');
    if (subEl) subEl.textContent = all[key].sub || '';
    var countEl = $('skinCount');
    if (countEl) countEl.textContent = (idx + 1) + ' / ' + list.length;

    var dots = $('skinCycleDots');
    if (dots) {
      dots.innerHTML = (all[key].swatch || []).slice(0, 3).map(function (c) {
        return '<i style="background:' + c + '"></i>';
      }).join('');
    }
    var rail = $('skinRail');
    if (rail) {
      var cells = rail.querySelectorAll('.skin-rail__dot');
      for (var i = 0; i < cells.length; i++) {
        cells[i].classList.toggle('is-on', i === idx);
        cells[i].setAttribute('aria-selected', i === idx ? 'true' : 'false');
      }
    }
    if (!opts || !opts.silent) {
      saveProfile();
      if (state === 'home') drawOnce();
    }
  }

  function cycleSkin(step) {
    var list = skinList();
    if (!list.length) return;
    var next = (skinIdx + (step || 1) + list.length) % list.length;
    applySkin(list[next].key);
    Audio.ui();
  }

  function buildSkinPicker() {
    var rail = $('skinRail');
    var list = skinList();
    if (rail) {
      rail.innerHTML = '';
      list.forEach(function (sk, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'skin-rail__dot';
        b.setAttribute('role', 'tab');
        b.setAttribute('data-skin', sk.key);
        b.setAttribute('aria-label', (i + 1) + ' / ' + list.length + ' ' + sk.name);
        b.textContent = String(i + 1);
        b.addEventListener('click', function () { applySkin(sk.key); Audio.ui(); });
        rail.appendChild(b);
      });
    }
    var cycle = $('btnSkinCycle');
    if (cycle) {
      cycle.addEventListener('click', function () { cycleSkin(1); });
      cycle.addEventListener('contextmenu', function (e) { e.preventDefault(); cycleSkin(-1); });
    }
    document.addEventListener('keydown', function (e) {
      if (state !== 'home') return;
      if (e.key === 'ArrowRight') { e.preventDefault(); cycleSkin(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); cycleSkin(-1); }
    });
  }

  function drawOnce() {
    if (renderer && game) renderer.frame(0.016, game);
  }

  function boot() {
    if (location.search.indexOf('debug') >= 0) root.__STEADY_DEBUG__ = true;

    renderer = new root.Renderer($('stage'));
    renderer.setSkin(profile.skin || 'stone');
    document.documentElement.setAttribute('data-skin', profile.skin || 'stone');
    buildSkinPicker();
    applySkin(profile.skin || 'stone', { silent: true });
    mode = profile.mode || CONFIG.defaultMode;

    Platform.initLeaderboard();
    TapAds.init();
    loadNationalRank();

    var sp = Platform.getEnterSceneParam();
    if (sp) {
      try {
        var obj = JSON.parse(sp);
        if (obj && (obj.layer != null || obj.text)) showFriendCard(obj);
      } catch (e) { /* sceneParam 不是我们写的就忽略 */ }
    }

    bind();

    // 自动化测试钩子：只在显式开启时暴露，线上不会挂在 window 上
    if (root.__STEADY_TEST__) {
      root.__steadyDebug = {
        get game() { return game; },
        get state() { return state; },
        get mode() { return mode; },
        profile: profile,
        startGame: startGame,
        doDrop: doDrop,
        endRun: endRun,
        share: doShare,
        showFriendCard: showFriendCard,
        openRankPanel: openRankPanel,
        applySkin: applySkin,
        refreshRankBadge: refreshRankBadge,
        rank: myRankState,
        renderer: renderer
      };
    }

    refreshHome();
    restoreCloud();
    if (!profile.tutorialDone) showTutorial();
    startLoop();
  }

  loadProfile();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(typeof self !== 'undefined' ? self : this);
