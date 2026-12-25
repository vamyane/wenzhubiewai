/* 稳住别歪 · 全局数值配置
 * 所有可调参数集中在此，方便策划改数值而不动逻辑。
 * 单位说明：宽度用归一化单位，1.0 = 画布宽度；时间单位秒。
 */
(function (root) {
  'use strict';

  var CONFIG = {
    // ---- 平台常量（由 TapTap MCP 在真实账号上创建，勿改） ----
    platform: {
      // TapTap 开发者中心创建的应用与平台资源，均不属于本仓库。
      // 留空 = 浏览器试玩模式：排行榜 / 分享 / 广告 自动降级为不可用，玩法不受影响。
      appId: 0,
      developerId: 0,
      // TapTap 排行榜「客户端 ID」（create_leaderboard 返回，非数据库 ID）
      leaderboard: {
        total: '',
        daily: ''
      },
      // 分享模版 template_code（create_share_template 返回，status=Approved）
      shareTemplateId: '',
      // 广告位 ID：横屏 / 竖屏各一套，留空则该方向不启用广告
      ads: {
        portrait: '',
        landscape: '',
        bannerPortrait: '',
        bannerLandscape: ''
      },
      // 兼容旧字段：留空即可，ads 结构优先
      adUnitId: ''
    },

    // ---- 段位与排名 ----
    rank: {
      // 真实参与玩家数：开发者中心排行榜页能看到；<100 时所有人只显示全国排名、不显示段位。
      // 填 0 = 未知，代码按「≥100」处理（100 名内显示排名，100 名外显示段位）。上线后按实际情况填。
      playerCount: 0
    },

    // ---- 基础体量 ----
    baseWidth: 0.66,        // 塔基宽度（占画布宽比例）
    minWidth: 0.06,         // 低于此宽度必然倒塌
    swingAmplitude: 0.26,   // 摆动半幅（归一化）
    swingAmpGrow: 0.0028,   // 每层增加幅度
    swingAmpMax: 0.32,
    // ---- 慢开局（2026-11-12 再放缓：原来一层加的速，摊到五层）----
    // 全程一条斜率：每层 +0.0136Hz（原来 0.068Hz 的五分之一），
    // 从 0.55Hz 缓爬到 0.85Hz 需要 22 层，所以慢开局区间同步拉到 22 层，
    // 避免"慢开局里涨得比之后还快"。基线见开发文档第二十三节。
    swingHzBase: 0.55,      // 第 0 层摆动频率（Hz，一个完整来回）
    slowStartLayers: 22,    // 慢启动覆盖到第几层
    slowStartHz: 0.85,      // 慢启动结束时的频率
    swingHzGrow: 0.0136,    // 之后每层增加（= 旧值 0.068 / 5）
    swingHzMax: 3.2,

    // ---- 判定 ----
    perfectWindowBase: 0.075,  // 完美判定半宽（归一化）
    perfectWindowMin: 0.028,
    perfectWindowShrink: 0.0011, // 每层收缩

    widthShrinkScale: 0.78,  // 偏移造成的宽度损失系数（1 = 偏移多少就损失多少）
    guideLayersOnboarding: 3,  // 新手前 3 层自动显示落点中线

  
  /* ---- 塔身铭文：每章一句祝祷词，逐层按顺序刻字 ----
   * 塔身连起来读得通，不再是从字符池里随机抓字拼串。 */
  chapterVerse: {
    street: ['稳', '住', '这', '一', '手', '才', '有', '底'],
    neon:   ['光', '再', '快', '也', '要', '稳', '一', '手'],
    sky:    ['慢', '一', '点', '云', '才', '托', '得', '住'],
    space:  ['深', '处', '无', '声', '稳', '者', '自', '持'],
    myth:   ['一', '层', '一', '层', '稳', '成', '金', '身']
  },

  /* ---- 碑文口径 ----
   * 结算页与分享文案共用这一套：一句战绩、一句道具、一句结局、一句格言。
   * 所有模板都写成主谓完整的分句，拼接后必须能读通。 */
  epitaph: {
    tiers: [
      { min: 0,  key: 'rookie', label: '刚上手' },
      { min: 6,  key: 'steady', label: '稳手' },
      { min: 15, key: 'master', label: '稳神' },
      { min: 30, key: 'king',   label: '碑王' }
    ],
    propNames: { slow: '稳手', guide: '校准线', revive: '续命', double: '加倍', fix: '抹平', reroll: '换字' },
    noProp: {
      short: '全程没动道具，硬叠',
      none:  '这局什么都没来得及用'
    },
    propLine: '靠 {props} 又多撑了几层',
    comboGood: '最高 {combo} 连击',
    comboNone: '一次都没连上',
    perfectGood: '{n} 次正中塔心',
    perfectNone: '一次完美都没踩中',
    end: {
      miss:   '最后一下偏出 {pct}% 塔宽，第 {layer} 层没叠上',
      narrow: '塔身只剩 {pct}% 宽，撑不住了',
      cashout:'看准时机收手，把 {layer} 层锁死',
      quit:   '没叠到最后就离场了'
    },
    motto: {
      rookie: '先盯着那条塔宽条，别急着抢层数',
      steady: '稳，是一层一层攒出来的',
      master: '手感这东西，骗不了塔',
      king:   '塔顶刻着你的名字'
    },
    share: {
      lead: '我在《稳住别歪》{chapter}叠到 {layer} 层',
      tail: '你能叠到几层'
    }
  },

  // ---- 计分 ----
    scorePerLayer: 10,
    scoreComboStep: 2,
    scorePerfectBonus: 10,
    scoreMilestoneBonus: 50,
    milestoneEvery: 10,
    // 每过 10 层轮转发 1 次道具机会（纯游戏内奖励，不占广告额度）
    milestoneRewards: ['slow', 'guide', 'fix', 'double'],

    // ---- 结构 ----
    guideLayersAfterMilestone: 1, // 每过里程碑自动送 1 层校准线（不消耗道具次数）

    // ---- 难度档 ----
    modes: {
      easy: {
        key: 'easy', label: '轻松',
        speedScale: 0.82,
        perfectWindowScale: 1.25,
        windFrom: 999,          // 不刮风
        caps: { slow: 3, guide: 3, revive: 2, double: 2, fix: 2, reroll: 3 }
      },
      normal: {
        key: 'normal', label: '标准',
        speedScale: 1.0,
        perfectWindowScale: 1.0,
        windFrom: 26,
        caps: { slow: 2, guide: 2, revive: 1, double: 2, fix: 1, reroll: 3 }
      },
      hard: {
        key: 'hard', label: '硬核',
        speedScale: 1.18,
        perfectWindowScale: 0.8,
        windFrom: 18,
        caps: { slow: 1, guide: 1, revive: 1, double: 3, fix: 1, reroll: 3 },
        reviveMinLayer: 15   // 硬核模式续命只在 15 层及以上可用
      }
    },
    defaultMode: 'easy',
    firstRunsAsEasy: 3,       // 前 3 局强制轻松档（新手保护）

    // ---- 道具 ----
    props: {
      slow:   { id: 'slow',   name: '稳手',   desc: '当前层摆动速度 -40%，持续 3 层', icon: '慢', ad: true },
      guide:  { id: 'guide',  name: '校准线', desc: '显示完美落点中线，持续 5 层',     icon: '准', ad: true },
      revive: { id: 'revive', name: '续命',   desc: '塔倒时使用，宽度回填到 45%',     icon: '续', ad: true },
      double: { id: 'double', name: '加倍',   desc: '下一层得分 ×2',                  icon: '双', ad: true },
      fix:    { id: 'fix',    name: '抹平',   desc: '把上一层的偏移纠正回中心',       icon: '平', ad: true },
      reroll: { id: 'reroll', name: '换字',   desc: '换掉这一层刻的字（整活用，不影响难度）', icon: '字', ad: true }
    },
    propEffectLayers: { slow: 3, guide: 5 },

    // ---- 广告经济 ----
    ads: {
      propsPerAd: 1,          // 看 1 次激励视频 = 1 次道具机会
      maxAdPropsPerRun: 6,    // 单局最多通过广告获取 6 次机会（防无限刷）
      reviveFill: 0.45        // 续命后宽度比例（相对塔基）
    },

    // ---- 关卡段落（按层数切换） ----
    chapters: [
      { from: 0,  key: 'street', name: '市井', bg: ['#191b2b', '#2a2440'], accent: '#ffb648', block: ['#ffd166', '#f6a13a'] },
      { from: 10, key: 'neon',   name: '霓虹', bg: ['#0d0b1f', '#1b0f33'], accent: '#ff4fa3', block: ['#7af0ff', '#3fa9f5'] },
      { from: 20, key: 'sky',    name: '云端', bg: ['#0a1c2b', '#123a4d'], accent: '#8affd1', block: ['#c8fff0', '#6fe3c4'] },
      { from: 30, key: 'space',  name: '深空', bg: ['#08060f', '#141024'], accent: '#b388ff', block: ['#e0d4ff', '#9b7bff'] },
      { from: 45, key: 'myth',   name: '神话', bg: ['#1a0a0a', '#331313'], accent: '#ffd700', block: ['#ffe9a8', '#e8b74b'] }
    ],

    // ---- 塔身刻字（整活素材，纯装饰） ----
    chars: [
      '稳', '住', '别', '慌', '慢', '点', '再', '来', '一', '层',
      '发', '财', '暴', '富', '躺', '平', '摸', '鱼', '摆', '烂',
      '早', '八', '加', '班', '摸', '鱼', '辞', '职', '上', '岸',
      '脱', '单', '暴', '瘦', '不', '秃', '有', '钱', '快', '乐',
      '牛', '马', '打', '工', '人', '老', '板', '画', '饼', '真',
      '香', '酸', '了', '绝', '了', '离', '谱', '牛', '啊', '冲'
    ],

    // ---- 音频（WebAudio 合成，无外部素材） ----
    audio: {
      master: 0.5,
      muted: false
    }
  };

  root.GameConfig = CONFIG;
  if (typeof window === 'undefined' && typeof module === 'object' && module.exports) module.exports = CONFIG;
})(typeof self !== 'undefined' ? self : this);
