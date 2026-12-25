/* 激励视频广告行为测试：用假 tap 宿主验证「只有看完才发奖」 */
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
let pass = 0, fail = 0;
const ok = (c, n, e) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n + (e !== undefined ? '  →  ' + JSON.stringify(e) : '')); } };

function makeAd() {
  const ad = { shown: 0, loads: 0, h: {}, showImpl: null };
  ad.show = () => { ad.shown++; return ad.showImpl ? ad.showImpl() : Promise.resolve(); };
  ad.load = () => { ad.loads++; return Promise.resolve(); };
  ad.onLoad = f => { ad.h.load = f; };
  ad.onError = f => { ad.h.error = f; };
  ad.onClose = f => { ad.h.close = f; };
  ad.offLoad = ad.offError = ad.offClose = () => {};
  ad.destroy = () => {};
  return ad;
}

function loadInto(holder, file) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  // 这些文件是 (function(root){...})(typeof self!=='undefined'?self:this) 形式，
  // 这里把 self 当作持有对象注入，等价于宿主 window。
  new Function('self', 'module', 'exports', 'window', src)(holder, undefined, undefined, undefined);
}

function boot(env) {
  const w = {
    innerWidth: (env.viewport && env.viewport.w) || 375,
    innerHeight: (env.viewport && env.viewport.h) || 667
  };
  loadInto(w, 'js/config.js');
  if (env.config) Object.assign(w.GameConfig.platform, env.config);
  if (env.tap) w.tap = env.tap;
  loadInto(w, 'js/ads.js');
  w.TapAds.init();   // 对应 main.js boot() 里那一步
  return w;
}

(async function main() {
  console.log('\n1. 浏览器环境（没有 tap）');
  {
    const w = boot({});
    ok(w.TapAds.available === false, '不可用', w.TapAds.reason);
    ok(w.TapAds.reason === 'no-host', '原因是「不在宿主内」', w.TapAds.reason);
    const r = await w.TapAds.showRewarded('slow');
    ok(r.ok === false, '调用不会假装成功', r);
    ok(/浏览器/.test(w.TapAds.statusText()), '状态文案说明是浏览器环境', w.TapAds.statusText());
  }

  console.log('\n2. 在宿主内但没有广告位 ID');
  {
    const ad = makeAd();
    const w = boot({ config: { ads: { portrait: '', landscape: '' }, adUnitId: '' }, tap: { createRewardedVideoAd: () => ad } });
    ok(w.TapAds.available === false, '不可用', w.TapAds.reason);
    ok(w.TapAds.reason === 'no-ad-unit', '原因是缺广告位 ID', w.TapAds.reason);
    ok(/MCP/.test(w.TapAds.statusText()), '文案指向本地小游戏 MCP 自动取广告位', w.TapAds.statusText());
    const r = await w.TapAds.showRewarded('slow');
    ok(r.ok === false && ad.shown === 0, '没有广告位就不播、不发奖', ad.shown);
  }

  console.log('\n3. 配好广告位：调用官方 API 且传对 adUnitId');
  {
    const ad = makeAd();
    let got = null;
    const w = boot({
      config: { ads: { portrait: 'test-adunit-001' } },
      tap: { createRewardedVideoAd: (opt) => { got = opt; return ad; } }
    });
    ok(w.TapAds.available === true, '可用', w.TapAds.reason);
    ok(got && got.adUnitId === 'test-adunit-001', 'createRewardedVideoAd 收到 adUnitId', got);
  }

  console.log('\n4. 看完才发奖');
  {
    const ad = makeAd();
    const w = boot({ config: { adUnitId: 'u1' }, tap: { createRewardedVideoAd: () => ad } });
    const p = w.TapAds.showRewarded('revive');
    await new Promise(r => setTimeout(r, 0));
    ok(ad.shown === 1, '调用了 show()', ad.shown);
    ad.h.close({ isEnded: true });
    const r = await p;
    ok(r.ok === true, '看完 → ok:true', r);
  }

  console.log('\n5. 中途关掉不发奖');
  {
    const ad = makeAd();
    const w = boot({ config: { adUnitId: 'u1' }, tap: { createRewardedVideoAd: () => ad } });
    const p = w.TapAds.showRewarded('revive');
    await new Promise(r => setTimeout(r, 0));
    ad.h.close({ isEnded: false });
    const r = await p;
    ok(r.ok === false, '没看完 → ok:false', r);
    ok(r.reason === 'ad-closed', '原因是主动关闭', r.reason);
  }

  console.log('\n6. 报错码翻译成人话');
  {
    const ad = makeAd();
    const w = boot({ config: { adUnitId: 'u1' }, tap: { createRewardedVideoAd: () => ad } });
    const p = w.TapAds.showRewarded('slow');
    await new Promise(r => setTimeout(r, 0));
    ad.h.error({ errCode: 1002, errMsg: 'invalid adUnitId' });
    const r = await p;
    ok(r.ok === false && r.errCode === 1002, '错误码透传', r);
    ok(/广告单元无效/.test(r.message), '1002 翻译为「广告单元无效」', r.message);
  }

  console.log('\n7. show 失败时按官方建议 load 后重试一次');
  {
    const ad = makeAd();
    let first = true;
    ad.showImpl = () => { if (first) { first = false; return Promise.reject({ errMsg: 'not loaded' }); } return Promise.resolve(); };
    const w = boot({ config: { adUnitId: 'u1' }, tap: { createRewardedVideoAd: () => ad } });
    const p = w.TapAds.showRewarded('fix');
    await new Promise(r => setTimeout(r, 10));
    ok(ad.loads === 1 && ad.shown === 2, '重试链：load 1 次、show 2 次', { loads: ad.loads, shown: ad.shown });
    ad.h.close({ isEnded: true });
    const r = await p;
    ok(r.ok === true, '重试成功后仍以 onClose 为准', r);
  }

  console.log('\n8. 并发点击不会重复发奖');
  {
    const ad = makeAd();
    const w = boot({ config: { adUnitId: 'u1' }, tap: { createRewardedVideoAd: () => ad } });
    const p1 = w.TapAds.showRewarded('slow');
    const p2 = w.TapAds.showRewarded('slow');
    await new Promise(r => setTimeout(r, 0));
    const r2 = await p2;
    ok(r2.ok === false && r2.reason === 'busy', '第二次调用被拒', r2);
    ad.h.close({ isEnded: true });
    ok((await p1).ok === true, '第一次正常完成');
  }

  console.log('\n9. 横竖屏自动选广告位（不用手填）');
  {
    let got = null;
    const w = boot({
      viewport: { w: 375, h: 667 },
      config: { ads: { portrait: 'portrait-001', landscape: 'landscape-002' } },
      tap: { createRewardedVideoAd: (opt) => { got = opt; return makeAd(); } }
    });
    ok(got && got.adUnitId === 'portrait-001', '竖屏取竖屏广告位', got);
  }
  {
    let got = null;
    const w = boot({
      viewport: { w: 812, h: 375 },
      config: { ads: { portrait: 'portrait-001', landscape: 'landscape-002' } },
      tap: { createRewardedVideoAd: (opt) => { got = opt; return makeAd(); } }
    });
    ok(got && got.adUnitId === 'landscape-002', '横屏取横屏广告位', got);
  }

  console.log('\n10. Banner：同一套自动广告位，可显示/隐藏/销毁');
  {
    let created = null, shown = 0, hidden = 0, destroyed = 0;
    const banner = {
      show() { shown++; return Promise.resolve(); },
      hide() { hidden++; },
      destroy() { destroyed++; },
      onError() {},
      onResize(f) { this._resize = f; }
    };
    const w = boot({
      viewport: { w: 375, h: 667 },
      config: { ads: { portrait: 'p-1', landscape: 'l-1' } },
      tap: {
        createRewardedVideoAd: () => makeAd(),
        createBannerAd: (opt) => { created = opt; return banner; }
      }
    });
    ok(w.TapAds.bannerAvailable() === true, 'Banner 能力可用');
    ok(w.TapAds.showBanner() === true && shown === 1, 'showBanner 调用了 show()');
    ok(created && created.adUnitId === 'p-1', 'Banner 复用自动取到的竖屏广告位', created);
    ok(created && created.adIntervals === 30, '刷新间隔不低于 30 秒', created.adIntervals);
    ok(created && created.style.width >= 300 && created.style.width <= 375, 'Banner 宽度限制在 300~屏宽', created.style);
    w.TapAds.hideBanner();
    ok(hidden === 1, 'hideBanner 调用了 hide()');
    w.TapAds.destroyBanner();
    ok(destroyed === 1, 'destroyBanner 释放实例');
  }

  console.log('\n——————————————————');
  console.log('通过 ' + pass + ' 项，失败 ' + fail + ' 项');
  process.exit(fail === 0 ? 0 : 1);
})();
