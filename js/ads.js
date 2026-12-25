/* 稳住别歪 · 广告（TapTap 小游戏 / H5 小游戏 JS API）
 *
 * 广告位 ID 的来源：
 *   由本地小游戏 MCP（@taptap/instant-games-open-mcp）的 check_ads_status
 *   按工程横竖屏自动查询，横竖屏各一套，结果写进 js/config.js 的 platform.ads。
 *   不要手填，也不要复用其他游戏的值。
 *
 * 运行时的底线：
 *   - 不在 TapTap 小游戏宿主内（没有 tap.createRewardedVideoAd）→ available=false
 *   - 没有解析到当前方向的广告位 ID → available=false
 *   - 只有 onClose({ isEnded: true }) 才算看完，才允许发奖
 *   - 中途关闭 / 报错 / 超时 → 一律不发奖
 *   - 激励视频只由玩家点击触发，不自动弹
 *   - Banner 只在主界面/结算/暂停等非游戏界面显示，进入游戏立刻 hide
 */
(function (root) {
  'use strict';

  var CONFIG = root.GameConfig;

  var ERROR_TEXT = {
    1000: '后端接口调用失败',
    1001: '参数错误',
    1002: '广告单元无效（广告位 ID 可能不对）',
    1003: '广告内部错误',
    1004: '暂无合适的广告',
    1005: '广告组件审核中',
    1006: '广告组件被驳回',
    1007: '广告组件被封禁',
    1008: '广告单元已关闭'
  };

  var TapAds = {
    available: false,
    reason: 'not-configured',
    rewardedAdUnitId: '',
    bannerAdUnitId: '',
    _ad: null,
    _adUnitId: '',
    _pending: null,
    _lastError: null,
    _adReady: false,
    _banner: null,
    _bannerVisible: false,

    _host: function () {
      var tap = root.tap;
      return (tap && typeof tap === 'object') ? tap : null;
    },

    _viewport: function () {
      var w = Number(root.innerWidth) || 0;
      var h = Number(root.innerHeight) || 0;
      return { w: w, h: h };
    },

    /** 横屏取横屏位，竖屏取竖屏位；缺一边时退回另一边 */
    _pickId: function (portrait, landscape) {
      var v = this._viewport();
      var isLandscape = v.w > 0 && v.h > 0 && v.w > v.h;
      return isLandscape
        ? (landscape || portrait || '')
        : (portrait || landscape || '');
    },

    _resolveIds: function () {
      var cfg = (CONFIG && CONFIG.platform && CONFIG.platform.ads) || {};
      var legacy = (CONFIG && CONFIG.platform && CONFIG.platform.adUnitId) || '';
      this.rewardedAdUnitId = this._pickId(cfg.portrait, cfg.landscape) || legacy;
      this.bannerAdUnitId =
        this._pickId(cfg.bannerPortrait, cfg.bannerLandscape) || this.rewardedAdUnitId || legacy;
      return this.rewardedAdUnitId;
    },

    init: function () {
      this._resolveIds();
      var tap = this._host();
      if (!tap || typeof tap.createRewardedVideoAd !== 'function') {
        this.available = false;
        this.reason = 'no-host';
        return false;
      }
      if (!this.rewardedAdUnitId) {
        this.available = false;
        this.reason = 'no-ad-unit';
        return false;
      }
      if (this._ad && this._adUnitId === this.rewardedAdUnitId) {
        this.available = true;
        this.reason = 'ready';
        return true;
      }
      if (this._ad && typeof this._ad.destroy === 'function') {
        try { this._ad.destroy(); } catch (e) {}
      }
      try {
        this._ad = tap.createRewardedVideoAd({ adUnitId: this.rewardedAdUnitId });
      } catch (e) {
        this._ad = null;
        this.available = false;
        this.reason = 'create-failed';
        this._lastError = (e && (e.errMsg || e.message)) || String(e);
        return false;
      }
      this._adUnitId = this.rewardedAdUnitId;
      this._bind();
      this.available = true;
      this.reason = 'ready';
      return true;
    },

    _bind: function () {
      var self = this;
      var ad = this._ad;
      if (!ad) return;
      if (typeof ad.onLoad === 'function') {
        ad.onLoad(function () { self._adReady = true; });
      }
      if (typeof ad.onError === 'function') {
        ad.onError(function (err) {
          self._lastError = err || null;
          var code = err && err.errCode;
          // 只有正在等结果时才结算；预加载阶段的报错不打断游戏
          self._settle({
            ok: false,
            reason: 'ad-error',
            errCode: code,
            message: ERROR_TEXT[code] || (err && err.errMsg) || '广告加载失败'
          });
        });
      }
      if (typeof ad.onClose === 'function') {
        ad.onClose(function (res) {
          var ended = !!(res && res.isEnded === true);
          self._settle(ended
            ? { ok: true }
            : { ok: false, reason: 'ad-closed', message: '广告没看完，本次不发奖励' });
        });
      }
    },

    _settle: function (result) {
      var p = this._pending;
      if (!p) return;
      this._pending = null;
      clearTimeout(p.timer);
      p.resolve(result);
    },

    /** 展示一次激励视频。resolve 的对象 ok === true 才允许发道具 */
    showRewarded: function (propId) {
      var self = this;
      if (!self.available) {
        return Promise.resolve({ ok: false, reason: self.reason, message: self.statusText() });
      }
      if (self._pending) {
        return Promise.resolve({ ok: false, reason: 'busy', message: '上一个广告还没结束' });
      }
      return new Promise(function (resolve) {
        var timer = setTimeout(function () {
          self._settle({ ok: false, reason: 'timeout', message: '广告没有回调（超时），本次不发奖励' });
        }, 90000);
        self._pending = { resolve: resolve, timer: timer };

        var shown;
        try {
          shown = self._ad.show();
        } catch (e) {
          shown = Promise.reject(e);
        }
        // show 失败时按官方建议先 load 再 show（只重试一次）；仍失败就跳过，不卡住游戏
        Promise.resolve(shown).catch(function () {
          return Promise.resolve(self._ad.load()).then(function () {
            return self._ad.show();
          });
        }).catch(function (e) {
          var code = e && e.errCode;
          self._settle({
            ok: false,
            reason: 'ad-error',
            errCode: code,
            message: ERROR_TEXT[code] || (e && e.errMsg) || '广告播放失败'
          });
        });
      });
    },

    /* ---------------- Banner ---------------- */

    bannerAvailable: function () {
      var tap = this._host();
      return !!(tap && typeof tap.createBannerAd === 'function' && this.bannerAdUnitId);
    },

    _bannerStyle: function () {
      var v = this._viewport();
      var screenW = v.w || 360;
      var width = Math.round(Math.min(400, Math.max(300, screenW - 24)));
      var height = 90; // 实际高度以 SDK onResize 为准，这里只给初始位置
      return {
        left: Math.max(0, Math.round((screenW - width) / 2)),
        top: Math.max(0, Math.round((v.h || 640) - height - 12)),
        width: width
      };
    },

    /** 只在首页/结算/暂停等界面调用；重复调用安全 */
    showBanner: function () {
      if (!this.bannerAvailable()) return false;
      var self = this;
      if (!this._banner) {
        try {
          this._banner = root.tap.createBannerAd({
            adUnitId: this.bannerAdUnitId,
            adIntervals: 30, // 自动刷新不低于 30 秒
            style: this._bannerStyle()
          });
          this._banner.onError(function (err) { self._lastError = err || null; });
          if (typeof this._banner.onResize === 'function') {
            this._banner.onResize(function (size) {
              if (!size || !size.height) return;
              var v = self._viewport();
              try {
                self._banner.style.top = Math.max(0, Math.round((v.h || 0) - size.height - 12));
              } catch (e) {}
            });
          }
        } catch (e) {
          this._banner = null;
          this._lastError = e;
          return false;
        }
      }
      this._bannerVisible = true;
      var shown;
      try { shown = this._banner.show(); } catch (e) { shown = Promise.reject(e); }
      Promise.resolve(shown).catch(function (e) { self._lastError = e; });
      return true;
    },

    hideBanner: function () {
      this._bannerVisible = false;
      if (this._banner && typeof this._banner.hide === 'function') {
        try { this._banner.hide(); } catch (e) {}
      }
    },

    destroyBanner: function () {
      if (this._banner && typeof this._banner.destroy === 'function') {
        try { this._banner.destroy(); } catch (e) {}
      }
      this._banner = null;
      this._bannerVisible = false;
    },

    statusText: function () {
      if (this.available) return '视频已就绪：看完一段就能领 1 次机会';
      if (this.reason === 'no-host') return '现在在浏览器里，视频放不出来；到 TapTap 小游戏里就能领';
      if (this.reason === 'no-ad-unit') return '广告位还没自动配好（用本地小游戏 MCP 跑一次 check_ads_status 即可）';
      if (this.reason === 'create-failed') return '视频没加载出来，稍后再试';
      return '视频未就绪（' + this.reason + '）';
    }
  };

  root.TapAds = TapAds;
})(typeof self !== 'undefined' ? self : this);
