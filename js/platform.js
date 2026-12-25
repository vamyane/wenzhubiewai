/* 稳住别歪 · 平台适配层
 * 运行在 TapTap 小游戏宿主里时，`tap` 是宿主注入的全局对象，
 * 排行榜 / 分享 / 云存档 / 震动 全部走官方 API；
 * 在普通浏览器里这些能力不存在，本层会明确标记为不可用，
 * 不会用本地假数据冒充服务端结果（只有本地存档用 localStorage）。
 */
(function (root) {
  'use strict';

  var CONFIG = root.GameConfig;
  var tap = (typeof root.tap !== 'undefined' && root.tap) ? root.tap : null;

  function log() {
    if (root.__STEADY_DEBUG__) console.log.apply(console, ['[platform]'].concat([].slice.call(arguments)));
  }

  /* 把 callback 风格 API 包成 Promise（官方 API 是 callback + 部分 Promise 双形态） */
  function wrap(fn) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var handlers = {
        success: function (res) { if (!done) { done = true; resolve(res || {}); } },
        fail: function (res) { if (!done) { done = true; reject(res || { errMsg: 'fail' }); } }
      };
      try { fn(handlers); } catch (e) { if (!done) { done = true; reject(e); } }
    });
  }

  var Platform = {
    get isHost() { return !!tap; },
    get hostName() { return tap ? 'taptap' : 'browser'; },

    /* ---------- 排行榜 ---------- */
    hasLeaderboard: false,
    initLeaderboard: function () {
      if (!tap || typeof tap.getLeaderboardManager !== 'function') return false;
      if (!CONFIG.platform.leaderboard.total || !CONFIG.platform.leaderboard.daily) return false;
      try {
        this.lb = tap.getLeaderboardManager();
        this.hasLeaderboard = true;
      } catch (e) { log('getLeaderboardManager failed', e); }
      return this.hasLeaderboard;
    },

    /* 提交分数：scores 最多 5 条，score 必须是整数 */
    submitScore: function (leaderboardId, score) {
      var self = this;
      if (!self.lb) return Promise.reject({ errMsg: 'leaderboard-unavailable' });
      var intScore = Math.max(0, Math.round(score));
      return wrap(function (cb) {
        self.lb.submitScores({
          scores: [{ leaderboardId: leaderboardId, score: intScore }],
          callback: { onSuccess: cb.success, onFailure: cb.fail }
        });
      }).then(function (r) { log('submitScore ok', leaderboardId, intScore); return r; });
    },

    openLeaderboard: function (leaderboardId, collection) {
      var self = this;
      if (!self.lb) return Promise.reject({ errMsg: 'leaderboard-unavailable' });
      return wrap(function (cb) {
        self.lb.openLeaderboard({
          leaderboardId: leaderboardId,
          collection: collection || 'public',
          callback: { onSuccess: cb.success, onFailure: cb.fail }
        });
      });
    },

    /* 取自己在这张榜上的分数与名次。
     * 官方回调结构：res.currentUserScore = { rank, rankDisplay, score, scoreDisplay, user }
     * 有重置周期的榜（每日榜）必须带 periodToken，否则会报 500000 周期已过期。 */
    loadMyScore: function (leaderboardId, collection, periodToken) {
      var self = this;
      if (!self.lb) return Promise.reject({ errMsg: 'leaderboard-unavailable' });
      return wrap(function (cb) {
        var params = {
          leaderboardId: leaderboardId,
          collection: collection || 'public',
          callback: { onSuccess: cb.success, onFailure: cb.fail }
        };
        if (periodToken) params.periodToken = periodToken;
        self.lb.loadCurrentPlayerLeaderboardScore(params);
      }).then(function (res) {
        var cur = (res && (res.currentUserScore || (res.data && res.data.currentUserScore))) || {};
        return {
          rank: typeof cur.rank === 'number' ? cur.rank : null,
          rankDisplay: cur.rankDisplay || '',
          score: typeof cur.score === 'number' ? cur.score : null,
          raw: res
        };
      });
    },

    /* ---------- 分享 ---------- */
    canShare: function () {
      return !!(tap && typeof tap.showShareboard === 'function' && CONFIG.platform.shareTemplateId);
    },
    share: function (sceneParam) {
      var self = this;
      if (!self.canShare()) return Promise.reject({ errMsg: 'share-unavailable' });
      return wrap(function (cb) {
        tap.showShareboard({
          templateId: CONFIG.platform.shareTemplateId,
          sceneParam: sceneParam || '',
          success: cb.success,
          fail: cb.fail
        });
      });
    },
    onShareMessage: function (handler) {
      if (!tap || typeof tap.onShareMessage !== 'function') return;
      tap.onShareMessage(handler);
    },
    /* 从分享卡片进入时拿到的 sceneParam */
    getEnterSceneParam: function () {
      try {
        if (tap && typeof tap.getEnterOptionsSync === 'function') {
          var o = tap.getEnterOptionsSync();
          return (o && o.sceneParam) || null;
        }
      } catch (e) { log('getEnterOptionsSync failed', e); }
      return null;
    },
    onShow: function (handler) {
      if (tap && typeof tap.onShow === 'function') tap.onShow(handler);
    },

    /* ---------- 震动 ---------- */
    vibrate: function (kind) {
      if (!tap) return;
      try {
        if (kind === 'long' && typeof tap.vibrateLong === 'function') tap.vibrateLong({});
        else if (typeof tap.vibrateShort === 'function') tap.vibrateShort({ type: kind || 'light' });
      } catch (e) { log('vibrate failed', e); }
    },

    /* ---------- 云存档 ---------- */
    initCloudSave: function () {
      if (!tap || typeof tap.getCloudSaveManager !== 'function') return false;
      try {
        this.cloud = tap.getCloudSaveManager();
        this.fs = tap.getFileSystemManager();
        this.hasCloud = true;
        return true;
      } catch (e) { log('getCloudSaveManager failed', e); return false; }
    },
    hasCloud: false,

    /* 存档文件固定在 USER_DATA_PATH 下的 steady_profile.json */
    saveCloud: function (data, playtimeSec) {
      var self = this;
      if (!self.hasCloud) return Promise.reject({ errMsg: 'cloud-unavailable' });
      return new Promise(function (resolve, reject) {
        var path = tap.env.USER_DATA_PATH + '/steady_profile.json';
        var body = JSON.stringify(data);
        self.fs.writeFile({
          filePath: path,
          data: body,
          encoding: 'utf8',
          success: function () {
            var meta = {
              name: 'steady_profile',          // 存档名不能含空格/中文
              summary: 'steady hand profile',  // ≤500 字节
              extra: 'v1',
              playtime: Math.max(0, Math.round(playtimeSec || 0))
            };
            self._upsertArchive(meta, path).then(resolve, reject);
          },
          fail: function (err) { reject(err); }
        });
      });
    },

    /* 有就更新、没有就创建：避免每次都 createArchive 撞「存档数量超限」 */
    _upsertArchive: function (meta, path) {
      var self = this;
      return self._lastArchiveUuid ? Promise.resolve(self._lastArchiveUuid).then(function (uuid) {
        return wrap(function (cb) {
          self.cloud.updateArchive({
            archiveUUID: uuid,
            archiveMetaData: meta,
            archiveFilePath: path,
            success: cb.success,
            fail: cb.fail
          });
        });
      }) : Promise.resolve().then(function () { return self._createArchive(meta, path); });
    },

    _createArchive: function (meta, path) {
      var self = this;
      return wrap(function (cb) {
        self.cloud.createArchive({
          archiveMetaData: meta,
          archiveFilePath: path,
          success: cb.success,
          fail: cb.fail
        });
      }).then(function (res) {
        if (res && res.uuid) self._lastArchiveUuid = res.uuid;
        return res;
      });
    },

    loadCloud: function () {
      var self = this;
      if (!self.hasCloud) return Promise.reject({ errMsg: 'cloud-unavailable' });
      return new Promise(function (resolve, reject) {
        self.cloud.getArchiveList({
          success: function (res) {
            var saves = (res && res.saves) || [];
            var hit = null;
            for (var i = 0; i < saves.length; i++) {
              if (saves[i] && saves[i].name === 'steady_profile') hit = saves[i];
            }
            if (!hit) { resolve(null); return; }
            self._lastArchiveUuid = hit.uuid;
            var target = tap.env.USER_DATA_PATH + '/steady_profile_dl.json';
            self.cloud.getArchiveData({
              archiveUUID: hit.uuid,
              archiveFileId: hit.fileId,
              targetFilePath: target,
              success: function () {
                self.fs.readFile({
                  filePath: target,
                  encoding: 'utf8',
                  success: function (r) {
                    try { resolve(JSON.parse(r.data)); } catch (e) { reject(e); }
                  },
                  fail: reject
                });
              },
              fail: reject
            });
          },
          fail: reject
        });
      });
    }
  };

  root.Platform = Platform;
})(typeof self !== 'undefined' ? self : this);
