# 稳住别歪 · 叠塔挑战（H5 小游戏参考实现）

纯前端 Canvas 2D 小游戏：**零构建、零运行时依赖、约 6100 行原生 JS**，纯逻辑引擎可以在 Node 里直接跑测试，平台能力（排行榜 / 分享 / 云存档 / 广告）全部可降级——浏览器里打开就是完整可玩的游戏。

`TapTap 小游戏（H5）` · `Canvas 2D` · `Node ≥ 18`（仅测试需要）

---

## 怎么玩

- 单指点击屏幕（或按空格）：摆动的方块落下。
- 落点越靠中间越好：正中判定「完美」，不掉宽度、加连击、加分更多。
- 偏移多少就削掉多少宽度；宽度太小塔就塌。
- 每叠一层会刻一个字，塔倒时得到一句「塔碑文」，可以分享。
- 每 10 层一个里程碑：额外加 50 分，并轮转发 1 次道具机会。
- 道具靠看激励视频获得；每局每类道具的次数上限由难度档决定。

## 本地运行

```bash
node serve.js 8080          # 或 python3 -m http.server 8080
# 打开 http://127.0.0.1:8080/
```

没有 Node 时直接双击 `index.html` 也能玩，只是 `file://` 下个别能力（如剪贴板）行为不同。

## 为什么这个仓库值得看

| 点 | 说明 |
|---|---|
| **核心逻辑与渲染彻底分离** | `js/core.js` 是零 DOM 依赖的纯逻辑引擎（摆幅 / 落点 / 削宽 / 完美判定 / 连击 / 计分 / 道具 / 塌塔），可在 Node 里直接跑；`render.js` / `scenes.js` 只负责画 |
| **平台能力可降级** | `platform.js` 自动探测宿主注入的全局 `tap`；浏览器里排行榜、分享、云存档、震动统一标记为不可用，**不用本地假数据冒充服务端**，界面会明说「需在 TapTap 小游戏中运行」 |
| **广告逻辑可测** | `ads.js` 只有 `onClose` 且 `isEnded === true` 才发道具；中途关、报错、超时、频控、无宿主、无广告位一律不发奖不卡流程；`tests/ads.test.js` 用假宿主逐条覆盖 |
| **难度有数据支撑** | `tests/sim.difficulty.js`、`tests/sim.population.js` 用不同点击误差 σ 模拟玩家，输出各水平段的最优层数分布与段位人数 CDF，用来校准难度曲线而不是拍脑袋 |
| **带测试** | 6 个 Node 测试文件 + 2 个模拟脚本，共 **200+ 项断言**，零运行时依赖；渲染与界面测试只需一个 devDependency `jsdom` |
| **读起来顺** | 配置集中在 `config.js` 并带中文注释（数值单位、调参原因）；文件按职责命名，单文件 100–1100 行，没有打包/编译步骤 |

## 测试

```bash
npm install                 # 只装 jsdom（仅 render / ui 两个测试需要）

node tests/core.test.js     # 纯逻辑引擎      65 项
node tests/ads.test.js      # 广告行为（假宿主） 29 项
node tests/ranks.test.js    # 段位与排名      56 项
node tests/render.test.js   # Canvas 渲染行为  14 项（jsdom）
node tests/ui.smoke.js      # 界面流程        69 项（jsdom）
node tests/dom.check.js     # 静态一致性检查（元素 id / 脚本 / 样式 / 无硬编码广告位）

# 数值仿真（不参与断言，用来设计难度）
node tests/sim.difficulty.js
node tests/sim.population.js
```

或直接 `npm test` / `npm run sim`。

## 目录

| 路径 | 说明 |
|---|---|
| `index.html` | 入口：Canvas + 六块界面 |
| `styles.css` | 样式（竖屏、安全区适配） |
| `js/config.js` | 所有数值、道具表、难度档、平台常量（**平台 ID 已留空占位**） |
| `js/core.js` | 纯逻辑引擎（可在 Node 里直接跑） |
| `js/platform.js` | TapTap 适配层（排行榜 / 分享 / 云存档 / 震动） |
| `js/ads.js` | 游戏内广告封装（激励视频 + 首页 Banner） |
| `js/audio.js` | WebAudio 合成音效（无音频文件） |
| `js/render.js` / `js/scenes.js` / `js/dim3.js` / `js/skins.js` | Canvas 绘制、场景、立体层、皮肤 |
| `js/sharecard.js` / `js/ranks.js` | 塔碑文分享卡、段位与排名文案 |
| `js/main.js` | 界面状态机与主循环 |
| `assets/icons/` `assets/logo.svg` `assets/ranks/` | 图标与段位徽章（仓库自带，无外部素材） |
| `serve.js` | 30 行的本地静态服务器 |
| `tests/` | 6 个测试文件 + 2 个仿真脚本 |

## 接入 TapTap（可选）

在浏览器里玩法完整；排行榜、分享、云存档、震动、广告需要 TapTap 宿主注入的 `tap` 对象。要在真机上启用，把自己的平台资源填进 `js/config.js` 的 `platform`：

```js
platform: {
  appId: 0,                 // 你的 TapTap 小游戏 App ID
  developerId: 0,
  leaderboard: { total: '', daily: '' },
  shareTemplateId: '',
  ads: { portrait: '', landscape: '', bannerPortrait: '', bannerLandscape: '' },
  adUnitId: ''
}
```

- 留空任意一项，对应能力自动降级为不可用，玩法不受影响。
- 平台对 H5 小游戏包体的要求：zip 根目录**有且仅有一个英文/数字命名的文件夹**，其下有 `index.html`。
- 仓库里的 `ads.js` 是游戏内自带的旧封装（含 Banner）；如果是**新项目**接入 TapTap 激励视频，推荐用独立发布的 [`vamyane/tap-ads-kit`](https://github.com/vamyane/tap-ads-kit)（单文件、`res.ok === true` 才发奖、带分支测试）。

## 许可

[MIT](LICENSE)。图标、角色、文案与玩法均为原创，可自由学习与二次开发；转载或复用请保留出处。
