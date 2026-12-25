/* 稳住别歪 · 十套画风的「专属场景」
 * 每套画风一张自己的画：天空、远景、中景、地面、空气感全部由这套画风自己的笔法画，
 * 不是同一张图换调色板。所有场景都吃 altitude（当前层数）：
 *   - 越往上，地平线越往下沉（你真的在往上盖）
 *   - 越往上，地面的东西越小、越模糊（真实引擎的透视）
 *   - 越往上，云层往下走、雾变厚、星星变多
 * 约定：paint(r, ctx, chapter, alt)，r 是 Renderer（W/H/t/blockH）。
 * 全部自己算高度，所以皮肤上标 noAutoParallax，renderer 不再叠一层变换。
 */
(function (root) {
  'use strict';

  var TAU = Math.PI * 2;

  function seedRand(seed) {
    var s = seed || 1;
    return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function rgba(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }

  /* 高度 → 三个视觉量 ------------------------------------------------------ */
  function view(alt, px) {
    var a = Math.max(0, alt || 0);
    return {
      alt: a,
      drop: a * px * 0.9,                 // 世界整体下移（镜头跟着塔往上）
      far: a * px * 0.16,                 // 远景几乎不动
      mid: a * px * 0.42,
      near: a * px * 1.05,
      shrink: 1 / (1 + a * 0.021),        // 地面物越大越远越小
      haze: Math.min(1, a / 46)           // 空气透视
    };
  }

  function sky(ctx, W, H, stops, yBottom) {
    var H2 = yBottom == null ? H : yBottom;
    var g = ctx.createLinearGradient(0, 0, 0, Math.max(1, H2));
    for (var i = 0; i < stops.length; i++) g.addColorStop(i / (stops.length - 1), stops[i]);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  function ridge(ctx, W, H, baseY, amp, seed, color, steps, opts) {
    opts = opts || {};
    var r = seedRand(seed);
    var pts = [];
    var n = steps || 13;
    var phase = r() * TAU;
    for (var i = 0; i <= n; i++) {
      var x = (i / n) * (W + 40) - 20;
      var t = i / n;
      var y = baseY - (Math.sin(t * Math.PI * 1.7 + phase) * 0.5 + 0.5) * amp -
              (Math.sin(t * Math.PI * 4.3 + phase * 2) * 0.5 + 0.5) * amp * 0.34;
      pts.push([x, y]);
    }
    ctx.beginPath();
    ctx.moveTo(-20, H + 4);
    for (var k = 0; k < pts.length; k++) {
      if (opts.pixel) {
        var px = Math.round(pts[k][0] / 4) * 4, py = Math.round(pts[k][1] / 4) * 4;
        ctx.lineTo(px, py);
      } else if (opts.sketch) {
        ctx.lineTo(pts[k][0] + Math.sin(k * 2.1) * 1.6, pts[k][1] + Math.cos(k * 1.7) * 1.4);
      } else {
        ctx.lineTo(pts[k][0], pts[k][1]);
      }
    }
    ctx.lineTo(W + 20, H + 4);
    ctx.closePath();
    if (opts.stroke) {
      ctx.globalAlpha = opts.fillAlpha == null ? 0.55 : opts.fillAlpha;
      ctx.fillStyle = color; ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = opts.strokeW || 1.3;
      ctx.stroke();
    } else {
      ctx.fillStyle = color;
      ctx.fill();
    }
  }

  /* =====================================================================
   * 1. 石板 · 城市夜塔
   * 深靛夜空、三层山脊剪影、屋顶天线、远处孔明灯；越高，屋顶沉下去、灯变多
   * =================================================================== */
  function stonePaint(r, ctx, chapter, alt) {
    var W = r.W, H = r.H, px = r.blockH || 24, t = r.t;
    var v = view(alt, px);
    var horizon = H * 0.70 + v.drop * 0.5;

    sky(ctx, W, H, ['#0a0d1e', '#141a34', '#241f38', '#3a2b34']);

    /* 月亮 */
    var mx = W * 0.76, my = H * 0.17 + v.far * 0.22;
    var mg = ctx.createRadialGradient(mx, my, 0, mx, my, H * 0.20);
    mg.addColorStop(0, 'rgba(255,240,214,.30)');
    mg.addColorStop(0.35, 'rgba(255,224,180,.10)');
    mg.addColorStop(1, 'rgba(255,224,180,0)');
    ctx.fillStyle = mg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(255,246,224,.92)';
    ctx.beginPath(); ctx.arc(mx, my, 22, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(228,214,186,.5)';
    ctx.beginPath(); ctx.arc(mx - 7, my - 5, 4.4, 0, TAU); ctx.arc(mx + 6, my + 6, 3.2, 0, TAU); ctx.fill();

    /* 星：越高越密 */
    var R = seedRand(1207), sn = 34 + Math.min(46, v.alt * 1.6);
    for (var i = 0; i < sn; i++) {
      var sx = R() * W, sy = R() * H * 0.5;
      ctx.globalAlpha = (0.25 + R() * 0.6) * (0.35 + Math.min(0.65, v.alt / 26));
      ctx.fillStyle = '#eef3ff';
      ctx.fillRect(sx, sy, R() > 0.85 ? 2 : 1, R() > 0.85 ? 2 : 1);
    }
    ctx.globalAlpha = 1;

    /* 三层山脊 */
    ridge(ctx, W, H, horizon - H * 0.14 * v.shrink + v.far, H * 0.13 * v.shrink, 2.2, 'rgba(38,44,70,.85)', 11);
    ridge(ctx, W, H, horizon - H * 0.07 * v.shrink + v.mid, H * 0.10 * v.shrink, 6.4, 'rgba(26,31,52,.92)', 13);
    ridge(ctx, W, H, horizon + v.near * 0.35, H * 0.05 * v.shrink, 9.1, '#10131f', 15);

    /* 屋顶 + 天线 + 水塔：地面细节，越高越小越淡 */
    if (horizon < H + 120) {
      var RB = seedRand(77);
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - v.haze * 0.85);
      for (var b = 0; b < 11; b++) {
        var bw = (18 + RB() * 44) * v.shrink;
        var bh = (26 + RB() * 78) * v.shrink;
        var bx = RB() * (W + 40) - 20;
        var by = horizon + v.near * 0.42;
        ctx.fillStyle = 'rgba(8,10,18,.96)';
        ctx.fillRect(bx, by - bh, bw, bh + H);
        if (RB() > 0.52) {
          ctx.fillRect(bx + bw * 0.5 - 1, by - bh - 16 * v.shrink, 1.6, 16 * v.shrink);
          ctx.fillStyle = 'rgba(255,120,90,.75)';
          ctx.fillRect(bx + bw * 0.5 - 1.6, by - bh - 16 * v.shrink, 3, 3);
        }
        /* 窗 */
        if (v.shrink > 0.55) {
          ctx.fillStyle = 'rgba(255,196,110,.5)';
          for (var wy = 0; wy < Math.floor(bh / 16); wy++) {
            if (RB() > 0.55) ctx.fillRect(bx + 4 + (wy % 2) * 9, by - bh + 6 + wy * 15, 4, 5);
          }
        }
      }
      ctx.restore();
    }

    /* 孔明灯：随着升高越来越多 */
    var RL = seedRand(31);
    var ln = 3 + Math.min(9, Math.floor(v.alt / 6));
    for (var L = 0; L < ln; L++) {
      var lx = ((L * 0.37 + 0.11) % 1) * W + Math.sin(t * 0.3 + L) * 16;
      var ly = H * 0.42 + ((L * 0.23) % 0.42) * H - v.alt * 1.1 + Math.sin(t * 0.5 + L * 1.7) * 8;
      ly = ((ly % (H * 1.1)) + H * 1.1) % (H * 1.1);
      var gl = ctx.createRadialGradient(lx, ly, 0, lx, ly, 16);
      gl.addColorStop(0, 'rgba(255,196,110,.55)');
      gl.addColorStop(1, 'rgba(255,160,60,0)');
      ctx.fillStyle = gl; ctx.beginPath(); ctx.arc(lx, ly, 16, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,214,150,.95)';
      ctx.fillRect(lx - 2.4, ly - 3.2, 4.8, 6.4);
    }
    return { horizon: horizon };
  }

  /* =====================================================================
   * 2. 日系卡通 · 水彩草原
   * 青绿雾感、三层水彩丘、莲叶与青蛙、水彩云带；越高云越低、丘越小
   * =================================================================== */
  function tabikaeruPaint(r, ctx, chapter, alt) {
    var W = r.W, H = r.H, px = r.blockH || 24, t = r.t;
    var v = view(alt, px);
    var horizon = H * 0.68 + v.drop * 0.55;

    sky(ctx, W, H, ['#bfd9d6', '#dbeae2', '#eef2e0', '#f6f3df']);

    /* 太阳：一团水彩晕 */
    var sx = W * 0.24, sy = H * 0.17 + v.far * 0.3;
    var sg = ctx.createRadialGradient(sx, sy, 0, sx, sy, H * 0.26);
    sg.addColorStop(0, 'rgba(255,246,214,.85)');
    sg.addColorStop(0.4, 'rgba(255,238,190,.28)');
    sg.addColorStop(1, 'rgba(255,238,190,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, W, H);

    /* 水彩云带：横向长条，边缘软 */
    var RC = seedRand(88);
    for (var c = 0; c < 6; c++) {
      var cy = H * 0.12 + c * H * 0.075 + v.mid * 0.5 + Math.sin(t * 0.08 + c) * 4;
      var cw = W * (0.34 + RC() * 0.45);
      var cx = ((c * 0.31 + 0.05) % 1) * W - cw * 0.2 + Math.sin(t * 0.05 + c * 2) * 10;
      ctx.save();
      ctx.globalAlpha = 0.42 - c * 0.04;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(cx + cw / 2, cy, cw / 2, 12 + RC() * 8, 0, 0, TAU);
      ctx.ellipse(cx + cw * 0.32, cy - 7, cw * 0.24, 11, 0, 0, TAU);
      ctx.ellipse(cx + cw * 0.7, cy - 5, cw * 0.2, 9, 0, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    /* 远丘：柔和的水彩绿，带积色边 */
    ridge(ctx, W, H, horizon - H * 0.15 * v.shrink + v.far, H * 0.13 * v.shrink, 3.7, 'rgba(176,201,178,.92)', 9);
    ridge(ctx, W, H, horizon - H * 0.07 * v.shrink + v.mid, H * 0.11 * v.shrink, 8.2, 'rgba(139,171,140,.95)', 11);
    ridge(ctx, W, H, horizon + v.near * 0.3, H * 0.06 * v.shrink, 12.6, '#7fa47f', 13);

    /* 地面 */
    if (horizon < H + 60) {
      ctx.save();
      var gg = ctx.createLinearGradient(0, horizon, 0, H);
      gg.addColorStop(0, '#8fb389');
      gg.addColorStop(1, '#6d9a6b');
      ctx.fillStyle = gg;
      ctx.fillRect(0, horizon + v.near * 0.3, W, H);
      /* 草叶 */
      ctx.globalAlpha = Math.max(0.15, 1 - v.haze);
      ctx.strokeStyle = 'rgba(58,92,58,.55)';
      ctx.lineWidth = 1.6;
      var RG = seedRand(19);
      for (var g = 0; g < 40; g++) {
        var gx = RG() * W;
        var gh = (8 + RG() * 16) * v.shrink;
        var gy = horizon + v.near * 0.3 + RG() * (H - horizon);
        ctx.beginPath();
        ctx.moveTo(gx, gy);
        ctx.quadraticCurveTo(gx + 3 * v.shrink, gy - gh * 0.6, gx + (RG() * 8 - 4) * v.shrink, gy - gh);
        ctx.stroke();
      }
      /* 莲叶（青蛙的舞台） */
      if (v.shrink > 0.6) {
        for (var p = 0; p < 4; p++) {
          var lx = W * (0.12 + p * 0.24), ly = horizon + 26 + p * 10;
          ctx.save();
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = '#5f9a63';
          ctx.beginPath();
          ctx.ellipse(lx, ly, 17 * v.shrink, 7 * v.shrink, 0, 0, TAU);
          ctx.fill();
          ctx.fillStyle = '#4b8052';
          ctx.beginPath();
          ctx.moveTo(lx, ly);
          ctx.lineTo(lx + 17 * v.shrink, ly - 2);
          ctx.strokeStyle = '#4b8052'; ctx.lineWidth = 1.4; ctx.stroke();
          ctx.restore();
        }
      }
      ctx.restore();
    }

    /* 小青蛙剪影：低空才看得到 */
    if (v.alt < 12) {
      ctx.save();
      ctx.globalAlpha = (1 - v.alt / 12) * 0.9;
      var fx = W * 0.72 + Math.sin(t * 0.4) * 6, fy = horizon + 18;
      ctx.fillStyle = '#3f6b46';
      ctx.beginPath(); ctx.ellipse(fx, fy, 13, 9, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(fx - 5, fy - 8, 4.4, 0, TAU); ctx.arc(fx + 5, fy - 8, 4.4, 0, TAU); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(fx - 5, fy - 9, 1.7, 0, TAU); ctx.arc(fx + 5, fy - 9, 1.7, 0, TAU); ctx.fill();
      ctx.restore();
    }
    return { horizon: horizon };
  }

  /* =====================================================================
   * 3. 手绘草图 · 方格纸
   * 方格纸、铅笔地平线、排线阴影、橡皮擦痕、胶带；越高纸上的线越少
   * =================================================================== */
  function handdrawnPaint(r, ctx, chapter, alt) {
    var W = r.W, H = r.H, px = r.blockH || 24, t = r.t;
    var v = view(alt, px);
    var horizon = H * 0.72 + v.drop * 0.5;

    ctx.fillStyle = '#fbf7ec';
    ctx.fillRect(0, 0, W, H);

    /* 方格纸 */
    var grid = 26;
    ctx.strokeStyle = 'rgba(120,150,190,.20)';
    ctx.lineWidth = 1;
    for (var x = 0; x < W; x += grid) {
      ctx.beginPath(); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke();
    }
    for (var y = 0; y < H; y += grid) {
      ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.stroke();
    }
    /* 装订红边 */
    ctx.strokeStyle = 'rgba(214,120,120,.5)';
    ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(grid * 1.2, 0); ctx.lineTo(grid * 1.2, H); ctx.stroke();

    /* 铅笔山：两遍错开的线，像真的描了两遍 */
    var pass = [
      { off: 0, a: 0.55, s: 0.8 },
      { off: 1.4, a: 0.32, s: 1.1 }
    ];
    for (var p = 0; p < pass.length; p++) {
      ctx.save();
      ctx.globalAlpha = pass[p].a;
      ridge(ctx, W, H,
        horizon - H * 0.19 * v.shrink + v.far + pass[p].off, H * 0.15 * v.shrink,
        3.1 * pass[p].s, 'rgba(90,90,90,.10)', 12,
        { sketch: true, stroke: 'rgba(70,70,70,.85)', strokeW: 1.2, fillAlpha: 0.06 });
      ctx.restore();
    }
    for (var p2 = 0; p2 < pass.length; p2++) {
      ctx.save();
      ctx.globalAlpha = pass[p2].a;
      ridge(ctx, W, H,
        horizon - H * 0.08 * v.shrink + v.mid + pass[p2].off, H * 0.11 * v.shrink,
        7.5 * pass[p2].s, 'rgba(90,90,90,.12)', 14,
        { sketch: true, stroke: 'rgba(60,60,60,.9)', strokeW: 1.3, fillAlpha: 0.08 });
      ctx.restore();
    }

    /* 地平线：两遍抖动 */
    ctx.save();
    ctx.strokeStyle = 'rgba(45,45,45,.85)';
    ctx.lineWidth = 1.8;
    for (var hl = 0; hl < 2; hl++) {
      ctx.beginPath();
      for (var hx = -10; hx <= W + 10; hx += 14) {
        var hy = horizon + v.near * 0.3 + Math.sin(hx * 0.11 + hl * 2.3) * 1.9;
        if (hx === -10) ctx.moveTo(hx, hy); else ctx.lineTo(hx, hy);
      }
      ctx.stroke();
    }
    /* 排线阴影 */
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 1;
    for (var h = 0; h < 22; h++) {
      var hxx = h * (W / 22) + 6;
      ctx.beginPath();
      ctx.moveTo(hxx, horizon + v.near * 0.3 + 6);
      ctx.lineTo(hxx - 26, H);
      ctx.stroke();
    }
    ctx.restore();

    /* 小房子 + 树，铅笔线稿 */
    if (v.shrink > 0.5) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.2, 1 - v.haze);
      ctx.strokeStyle = 'rgba(50,50,50,.85)';
      ctx.lineWidth = 1.6;
      var hx2 = W * 0.2, hy2 = horizon + v.near * 0.3;
      ctx.strokeRect(hx2, hy2 - 26 * v.shrink, 34 * v.shrink, 26 * v.shrink);
      ctx.beginPath();
      ctx.moveTo(hx2 - 4 * v.shrink, hy2 - 26 * v.shrink);
      ctx.lineTo(hx2 + 17 * v.shrink, hy2 - 42 * v.shrink);
      ctx.lineTo(hx2 + 38 * v.shrink, hy2 - 26 * v.shrink);
      ctx.stroke();
      /* 树 */
      var tx = W * 0.82, tyy = horizon + v.near * 0.3;
      ctx.beginPath(); ctx.moveTo(tx, tyy); ctx.lineTo(tx, tyy - 30 * v.shrink); ctx.stroke();
      ctx.beginPath();
      ctx.arc(tx, tyy - 40 * v.shrink, 15 * v.shrink, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }

    /* 胶带 */
    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = 'rgba(238,226,180,.9)';
    ctx.translate(W * 0.86, 18);
    ctx.rotate(0.32);
    ctx.fillRect(-34, -11, 68, 22);
    ctx.restore();

    /* 橡皮擦痕：越往上擦得越多（雾） */
    if (v.haze > 0.05) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.6, v.haze * 0.75);
      ctx.fillStyle = '#fbf7ec';
      ctx.fillRect(0, H * (0.45 - v.haze * 0.1), W, H);
      ctx.restore();
    }
    return { horizon: horizon };
  }

  /* =====================================================================
   * 4. 像素街机 · 8bit 天幕
   * 4px 色带天空、点阵星、像素山、像素云、扫描线；越高色带越多、星星越多
   * =================================================================== */
  function pixelPaint(r, ctx, chapter, alt) {
    var W = r.W, H = r.H, px = r.blockH || 24, t = r.t;
    var v = view(alt, px);
    var U = 4;
    var horizon = Math.round((H * 0.68 + v.drop * 0.5) / U) * U;

    /* 分层色带（就是老主机的天空） */
    var bands = ['#0d0b22', '#151033', '#1d1442', '#281a4d', '#3a2057', '#57265c', '#7b3157', '#a83f4e'];
    var bh = Math.ceil(H / bands.length);
    for (var i = 0; i < bands.length; i++) {
      ctx.fillStyle = bands[i];
      ctx.fillRect(0, i * bh, W, bh);
    }

    /* 点阵星 */
    var R = seedRand(404);
    var sn = 20 + Math.min(50, Math.floor(v.alt * 2));
    for (var s = 0; s < sn; s++) {
      var sx = Math.round(R() * W / U) * U;
      var sy = Math.round(R() * H * 0.5 / U) * U;
      ctx.fillStyle = R() > 0.7 ? '#FFF6C8' : '#B9C6FF';
      ctx.fillRect(sx, sy, R() > 0.8 ? U * 2 : U, U);
    }

    /* 像素太阳（横条纹） */
    var sunX = Math.round(W * 0.72 / U) * U, sunY = Math.round((H * 0.2 + v.far * 0.3) / U) * U, sunR = 11 * U;
    for (var yy = -sunR; yy <= sunR; yy += U) {
      var halfW = Math.sqrt(Math.max(0, sunR * sunR - yy * yy));
      if (yy > 0 && Math.floor(yy / U) % 3 === 0) continue;
      ctx.fillStyle = yy < -sunR * 0.2 ? '#FFE27A' : '#FF9E5E';
      ctx.fillRect(sunX - halfW, sunY + yy, halfW * 2, U);
    }

    /* 像素山：两层 */
    ridge(ctx, W, H, horizon - H * 0.13 * v.shrink + v.far, H * 0.12 * v.shrink, 2.9, '#221A47', 9, { pixel: true });
    ridge(ctx, W, H, horizon - H * 0.04 * v.shrink + v.mid, H * 0.09 * v.shrink, 5.7, '#150F2E', 11, { pixel: true });

    /* 像素云：横条堆出来的 */
    var RC = seedRand(606);
    for (var c = 0; c < 5; c++) {
      var cw = Math.round((W * (0.18 + RC() * 0.2)) / U) * U;
      var cx = Math.round(((c * 0.23 + 0.08) % 1) * W / U) * U + Math.sin(t * 0.2 + c) * U * 2;
      var cy = Math.round((H * 0.22 + c * H * 0.09 + v.mid * 0.6) / U) * U;
      ctx.fillStyle = 'rgba(240,236,255,.28)';
      ctx.fillRect(cx, cy, cw, U * 2);
      ctx.fillRect(cx + U * 2, cy - U * 2, cw - U * 4, U * 2);
      ctx.fillRect(cx + U * 4, cy - U * 4, cw - U * 8, U * 2);
    }

    /* 地：像素格 + 网格 */
    if (horizon < H) {
      ctx.fillStyle = '#0A0718';
      ctx.fillRect(0, horizon, W, H - horizon);
      ctx.strokeStyle = 'rgba(255,103,157,.18)';
      ctx.lineWidth = 1;
      for (var gx = 0; gx < W; gx += U * 6) {
        ctx.beginPath(); ctx.moveTo(gx, horizon); ctx.lineTo(gx + (gx - W / 2) * 0.5, H); ctx.stroke();
      }
      for (var gy = 0; gy < 8; gy++) {
        var yy2 = horizon + Math.pow(gy / 8, 1.9) * (H - horizon);
        ctx.beginPath(); ctx.moveTo(0, yy2); ctx.lineTo(W, yy2); ctx.stroke();
      }
    }

    /* 扫描线 */
    ctx.save();
    ctx.globalAlpha = 0.16;
    ctx.fillStyle = '#000';
    for (var sl = 0; sl < H; sl += 3) ctx.fillRect(0, sl, W, 1);
    ctx.restore();
    return { horizon: horizon };
  }

  /* =====================================================================
   * 5. 立体塔 · 真实 3D 地台
   * 渐变天穹、体积雾、透视网格地面、远处方块楼；越往上网格越远、雾越厚
   * =================================================================== */
  function dim3Paint(r, ctx, chapter, alt) {
    var W = r.W, H = r.H, px = r.blockH || 24, t = r.t;
    var v = view(alt, px);
    var horizon = H * 0.58 + v.drop * 0.6;

    sky(ctx, W, H, ['#0b1220', '#122036', '#1b3350', '#2a4a68']);
    /* 天穹辉光 */
    var cg = ctx.createRadialGradient(W * 0.5, horizon, 0, W * 0.5, horizon, H * 0.9);
    cg.addColorStop(0, 'rgba(125,211,252,.20)');
    cg.addColorStop(1, 'rgba(125,211,252,0)');
    ctx.fillStyle = cg; ctx.fillRect(0, 0, W, H);

    /* 远处方块楼：按亚像素对齐，带顶部亮边 */
    var RB = seedRand(515);
    for (var b = 0; b < 14; b++) {
      var bw = 16 + RB() * 40;
      var bh2 = (40 + RB() * 120) * v.shrink;
      var bx = RB() * (W + 60) - 30;
      var by = horizon - bh2 + v.far;
      ctx.fillStyle = 'rgba(30,48,72,.9)';
      ctx.fillRect(bx, by, bw, bh2 + 40);
      ctx.fillStyle = 'rgba(125,211,252,.22)';
      ctx.fillRect(bx, by, bw, 2);
    }

    /* 透视网格地台 */
    if (horizon < H + 40) {
      ctx.save();
      var gg = ctx.createLinearGradient(0, horizon, 0, H);
      gg.addColorStop(0, 'rgba(20,32,52,.3)');
      gg.addColorStop(1, 'rgba(8,14,26,.95)');
      ctx.fillStyle = gg; ctx.fillRect(0, horizon, W, H - horizon);

      ctx.strokeStyle = 'rgba(125,211,252,' + (0.30 - v.haze * 0.16) + ')';
      ctx.lineWidth = 1;
      var vpx = W / 2, vpy = horizon;
      for (var k = -7; k <= 7; k++) {
        ctx.beginPath();
        ctx.moveTo(vpx + k * 26, H);
        ctx.lineTo(vpx + k * 3.2, vpy);
        ctx.stroke();
      }
      for (var d = 1; d <= 12; d++) {
        var yy = vpy + Math.pow(d / 12, 2.2) * (H - vpy);
        ctx.globalAlpha = 1 - d / 16;
        ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.restore();
    }

    /* 体积雾 */
    ctx.save();
    ctx.globalAlpha = 0.12 + v.haze * 0.3;
    var fg = ctx.createLinearGradient(0, horizon - 60, 0, horizon + 80);
    fg.addColorStop(0, 'rgba(150,200,240,0)');
    fg.addColorStop(0.5, 'rgba(150,200,240,.5)');
    fg.addColorStop(1, 'rgba(150,200,240,0)');
    ctx.fillStyle = fg; ctx.fillRect(0, horizon - 60, W, 140);
    ctx.restore();
    return { horizon: horizon };
  }

  /* =====================================================================
   * 6. 霓虹雨夜 · Cyber Noir
   * 紫黑天幕、两排赛博楼群、霓虹招牌倒影、斜雨；越高楼群沉下去、霓虹雾更浓
   * =================================================================== */
  function neonPaint(r, ctx, chapter, alt) {
    var W = r.W, H = r.H, px = r.blockH || 24, t = r.t;
    var v = view(alt, px);
    var horizon = H * 0.74 + v.drop * 0.45;

    sky(ctx, W, H, ['#06051a', '#0d0927', '#180a30', '#26082e']);

    /* 洋红天光 */
    var rg = ctx.createRadialGradient(W * 0.5, H * 0.62, 0, W * 0.5, H * 0.62, W * 0.9);
    rg.addColorStop(0, 'rgba(255,46,136,.20)');
    rg.addColorStop(1, 'rgba(255,46,136,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);

    /* 楼群：两排，后排淡、前排带窗灯和招牌 */
    function skyline(seed, baseY, scale, alpha, hue) {
      var R2 = seedRand(seed);
      for (var i = 0; i < 16; i++) {
        var bw = (14 + R2() * 34) * scale;
        var bh = (30 + R2() * 130) * scale * v.shrink;
        var bx = R2() * (W + 40) - 20;
        ctx.fillStyle = 'rgba(' + hue + ',' + alpha + ')';
        ctx.fillRect(bx, baseY - bh, bw, bh + 60);
        /* 窗格灯 */
        if (scale > 0.7) {
          for (var wy = 0; wy < Math.floor(bh / 13); wy++) {
            for (var wx = 0; wx < Math.floor(bw / 11); wx++) {
              if (R2() > 0.55) {
                ctx.fillStyle = R2() > 0.5 ? 'rgba(34,211,238,.55)' : 'rgba(255,46,136,.45)';
                ctx.fillRect(bx + 3 + wx * 11, baseY - bh + 6 + wy * 13, 4, 4);
              }
            }
          }
        }
      }
    }
    skyline(11, horizon - H * 0.06 * v.shrink + v.far, 0.85, 0.55, '22,18,48');
    skyline(42, horizon + v.mid * 0.4, 1.12, 0.85, '10,8,26');

    /* 霓虹招牌：竖条 + 光晕 */
    var signs = [
      { x: 0.14, y: 0.30, c: '#FF2E88' },
      { x: 0.83, y: 0.24, c: '#22D3EE' },
      { x: 0.63, y: 0.40, c: '#F5D061' }
    ];
    for (var s = 0; s < signs.length; s++) {
      var sxx = W * signs[s].x, syy = H * signs[s].y + v.mid * 0.7;
      var flick = 0.55 + Math.sin(t * 2.6 + s * 2) * 0.2;
      ctx.save();
      var gl2 = ctx.createRadialGradient(sxx, syy, 0, sxx, syy, 46);
      gl2.addColorStop(0, rgba(signs[s].c, 0.34 * flick));
      gl2.addColorStop(1, rgba(signs[s].c, 0));
      ctx.fillStyle = gl2; ctx.fillRect(sxx - 50, syy - 50, 100, 100);
      ctx.fillStyle = rgba(signs[s].c, 0.85);
      ctx.fillRect(sxx - 4, syy - 26, 8, 52);
      ctx.restore();
    }

    /* 地面湿反光 */
    ctx.save();
    var wg = ctx.createLinearGradient(0, horizon, 0, H);
    wg.addColorStop(0, 'rgba(255,46,136,.16)');
    wg.addColorStop(1, 'rgba(34,211,238,.05)');
    ctx.fillStyle = wg; ctx.fillRect(0, horizon, W, H - horizon);
    ctx.restore();

    /* 斜雨 */
    ctx.save();
    ctx.strokeStyle = 'rgba(180,230,255,.30)';
    ctx.lineWidth = 1;
    var RR = seedRand(9);
    for (var i = 0; i < 46; i++) {
      var rx = ((RR() * W + t * 160 * (0.6 + RR() * 0.6)) % (W + 60)) - 30;
      var ry = ((RR() * H + t * 620) % (H + 60)) - 30;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 7, ry + 20);
      ctx.stroke();
    }
    ctx.restore();
    return { horizon: horizon };
  }

  /* =====================================================================
   * 7. 纸艺手作 · 剪纸层叠
   * 米色纸、四层剪纸山（每层有硬投影）、留白、暖橙小太阳；越高层数越少、留白越多
   * =================================================================== */
  function paperPaint(r, ctx, chapter, alt) {
    var W = r.W, H = r.H, px = r.blockH || 24, t = r.t;
    var v = view(alt, px);
    var horizon = H * 0.74 + v.drop * 0.42;

    ctx.fillStyle = '#F6EFE2';
    ctx.fillRect(0, 0, W, H);
    /* 纸纹 */
    var RF = seedRand(303);
    ctx.save();
    ctx.globalAlpha = 0.05;
    ctx.strokeStyle = '#8a7a5e';
    for (var f = 0; f < 90; f++) {
      var fx = RF() * W, fy = RF() * H;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + 8 + RF() * 14, fy + (RF() - 0.5) * 3);
      ctx.stroke();
    }
    ctx.restore();

    /* 剪纸太阳 */
    var sx = W * 0.76, sy = H * 0.16 + v.far * 0.3;
    ctx.fillStyle = '#E4572E';
    ctx.beginPath(); ctx.arc(sx, sy, 30, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(228,87,46,.16)';
    ctx.beginPath(); ctx.arc(sx, sy, 44, 0, TAU); ctx.fill();

    /* 四层纸：从最远到最近，每层硬投影 */
    var layers = [
      { y: 0.16, amp: 0.13, c: '#E8DBC0', sh: 'rgba(150,130,95,.25)' },
      { y: 0.09, amp: 0.11, c: '#DCCBA8', sh: 'rgba(140,120,86,.28)' },
      { y: 0.03, amp: 0.08, c: '#CDB98F', sh: 'rgba(128,108,76,.30)' },
      { y: -0.02, amp: 0.05, c: '#B9A176', sh: 'rgba(110,90,60,.32)' }
    ];
    for (var i = 0; i < layers.length; i++) {
      var L = layers[i];
      var baseY = horizon - H * L.y * v.shrink + v.far * (1 + i * 0.5);
      ctx.save();
      ctx.translate(3, 4);
      ridge(ctx, W, H, baseY, H * L.amp * v.shrink, 2 + i * 3.3, L.sh, 7);
      ctx.restore();
      ridge(ctx, W, H, baseY, H * L.amp * v.shrink, 2 + i * 3.3, L.c, 7);
    }

    /* 剪纸树（三角） */
    if (v.shrink > 0.45) {
      for (var tr = 0; tr < 3; tr++) {
        var tx = W * (0.16 + tr * 0.32), ty = horizon + 10 + tr * 6;
        ctx.fillStyle = '#4C6B62';
        ctx.beginPath();
        ctx.moveTo(tx, ty - 40 * v.shrink);
        ctx.lineTo(tx + 15 * v.shrink, ty);
        ctx.lineTo(tx - 15 * v.shrink, ty);
        ctx.closePath(); ctx.fill();
      }
    }
    /* 留白：越往上越白（纸的空白） */
    if (v.haze > 0.02) {
      ctx.save();
      ctx.globalAlpha = Math.min(0.72, v.haze * 0.85);
      ctx.fillStyle = '#F8F3E8';
      ctx.fillRect(0, 0, W, H * (0.2 + v.haze * 0.5));
      ctx.restore();
    }
    return { horizon: horizon };
  }

  /* =====================================================================
   * 8. 萌猫塔 · 毛绒云海
   * 粉橘渐层、云海、猫耳山、缝线；越高云越厚、猫耳越远
   * =================================================================== */
  function plushPaint(r, ctx, chapter, alt) {
    var W = r.W, H = r.H, px = r.blockH || 24, t = r.t;
    var v = view(alt, px);
    var horizon = H * 0.80 + v.drop * 0.32;

    sky(ctx, W, H, ['#FFF3EC', '#FFE9E0', '#FFDCD2', '#FFD2C6']);

    /* 猫耳山：两个大三角 + 圆角 */
    function catMountain(cx, baseY, size, color, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx - size, baseY);
      ctx.quadraticCurveTo(cx - size * 0.55, baseY - size * 0.9, cx - size * 0.42, baseY - size * 0.98);
      ctx.quadraticCurveTo(cx - size * 0.18, baseY - size * 0.82, cx, baseY - size * 1.05);
      ctx.quadraticCurveTo(cx + size * 0.18, baseY - size * 0.82, cx + size * 0.42, baseY - size * 0.98);
      ctx.quadraticCurveTo(cx + size * 0.55, baseY - size * 0.9, cx + size, baseY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
    catMountain(W * 0.30, horizon - H * 0.02 * v.shrink + v.far, 74 * v.shrink, '#FFB4A2', 0.75);
    catMountain(W * 0.74, horizon + v.mid * 0.3, 96 * v.shrink, '#F79C88', 0.85);

    /* 云海：一排圆滚滚的云 */
    var RC = seedRand(717);
    for (var c = 0; c < 9; c++) {
      var cw = 40 + RC() * 70;
      var cx = ((c * 0.17 + 0.03) % 1.15) * W - 30 + Math.sin(t * 0.16 + c) * 8;
      var cy = horizon - 6 - RC() * 14 + v.mid * 0.5;
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      ctx.arc(cx, cy, cw * 0.30, 0, TAU);
      ctx.arc(cx + cw * 0.26, cy - cw * 0.10, cw * 0.24, 0, TAU);
      ctx.arc(cx - cw * 0.26, cy - cw * 0.06, cw * 0.21, 0, TAU);
      ctx.arc(cx + cw * 0.05, cy - cw * 0.22, cw * 0.20, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    /* 地面：毛绒地毯，带缝线 */
    if (horizon < H + 40) {
      var gg = ctx.createLinearGradient(0, horizon, 0, H);
      gg.addColorStop(0, '#FFC9BC');
      gg.addColorStop(1, '#F2A493');
      ctx.fillStyle = gg;
      ctx.fillRect(0, horizon, W, H - horizon);
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.moveTo(0, horizon + 16); ctx.lineTo(W, horizon + 16);
      ctx.stroke();
      ctx.restore();
    }
    return { horizon: horizon };
  }

  /* =====================================================================
   * 9. 金石拓片 · 宣纸碑帖
   * 宣纸底、墨色远山（飞白）、竖排碑额、朱砂印；越高墨越淡、纸越空
   * =================================================================== */
  function stelePaint(r, ctx, chapter, alt) {
    var W = r.W, H = r.H, px = r.blockH || 24, t = r.t;
    var v = view(alt, px);
    var horizon = H * 0.72 + v.drop * 0.45;

    ctx.fillStyle = '#F2E9D8';
    ctx.fillRect(0, 0, W, H);
    /* 纸纤维 */
    var RP = seedRand(919);
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.strokeStyle = '#6b5a3e';
    for (var i = 0; i < 120; i++) {
      var x = RP() * W, y = RP() * H;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (RP() - 0.5) * 18, y + (RP() - 0.5) * 4); ctx.stroke();
    }
    ctx.restore();

    /* 墨色远山：飞白（断续的笔触） */
    var R = seedRand(451);
    for (var L = 0; L < 3; L++) {
      var baseY = horizon - H * (0.18 - L * 0.05) * v.shrink + v.far * (1 + L * 0.4);
      var amp = H * (0.12 - L * 0.02) * v.shrink;
      ctx.save();
      ctx.globalAlpha = 0.22 + L * 0.10;
      ctx.strokeStyle = '#1C1A17';
      ctx.lineWidth = 1 + L * 0.6;
      ctx.beginPath();
      var started = false;
      for (var x2 = 0; x2 <= W; x2 += 9) {
        var yy = baseY - (Math.sin(x2 * 0.006 + L * 2.1) * 0.5 + 0.5) * amp;
        /* 飞白：随机断笔 */
        if (R() > 0.88) { started = false; continue; }
        if (!started) { ctx.moveTo(x2, yy); started = true; }
        else ctx.lineTo(x2, yy);
      }
      ctx.stroke();
      /* 淡墨渲染 */
      ctx.globalAlpha = 0.06 + L * 0.03;
      ctx.fillStyle = '#1C1A17';
      ctx.fillRect(0, baseY, W, H);
      ctx.restore();
    }

    /* 朱砂太阳 */
    var sx = W * 0.80, sy = H * 0.15 + v.far * 0.3;
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.fillStyle = '#8C2F1F';
    ctx.beginPath(); ctx.arc(sx, sy, 19, 0, TAU); ctx.fill();
    ctx.restore();

    /* 竖排界格：越往上越淡（像拓片下缘的界栏） */
    ctx.save();
    ctx.globalAlpha = Math.max(0.1, 0.4 - v.haze * 0.3);
    ctx.strokeStyle = 'rgba(28,26,23,.5)';
    ctx.lineWidth = 1;
    for (var g = 1; g < 9; g++) {
      var gx = (W / 9) * g;
      ctx.beginPath(); ctx.moveTo(gx, H * 0.06); ctx.lineTo(gx, horizon); ctx.stroke();
    }
    ctx.restore();

    /* 朱砂印 */
    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = '#8C2F1F';
    ctx.lineWidth = 2;
    ctx.strokeRect(W - 54, horizon - 46, 30, 30);
    ctx.restore();
    return { horizon: horizon };
  }

  /* =====================================================================
   * 10. 大片工地 · Cinematic Site
   * 金属灰天、吊塔剪影、警示灯、尘土；越高吊塔越远、尘土越厚
   * =================================================================== */
  function sitePaint(r, ctx, chapter, alt) {
    var W = r.W, H = r.H, px = r.blockH || 24, t = r.t;
    var v = view(alt, px);
    var horizon = H * 0.78 + v.drop * 0.38;

    sky(ctx, W, H, ['#14171C', '#1D222A', '#2C333D', '#3C4149']);
    /* 夕阳橙：压在地平线上一条 */
    var sg = ctx.createLinearGradient(0, horizon - H * 0.28, 0, horizon);
    sg.addColorStop(0, 'rgba(255,176,32,0)');
    sg.addColorStop(1, 'rgba(255,176,32,.22)');
    ctx.fillStyle = sg; ctx.fillRect(0, horizon - H * 0.28, W, H * 0.28 + 10);

    /* 吊塔剪影：主吊 + 副吊 */
    function crane(cx, baseY, h, s) {
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = 'rgba(12,14,18,.95)';
      ctx.fillStyle = 'rgba(12,14,18,.95)';
      ctx.lineWidth = Math.max(1.2, 2.4 * s);
      /* 塔身 */
      ctx.beginPath(); ctx.moveTo(cx, baseY); ctx.lineTo(cx, baseY - h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 5 * s, baseY); ctx.lineTo(cx - 5 * s, baseY - h); ctx.stroke();
      /* 横杆（吊臂） */
      ctx.beginPath();
      ctx.moveTo(cx - 30 * s, baseY - h);
      ctx.lineTo(cx + 96 * s, baseY - h);
      ctx.stroke();
      /* 斜撑 */
      ctx.beginPath();
      ctx.moveTo(cx, baseY - h - 26 * s); ctx.lineTo(cx - 22 * s, baseY - h);
      ctx.moveTo(cx, baseY - h - 26 * s); ctx.lineTo(cx + 30 * s, baseY - h);
      ctx.stroke();
      /* 吊钩 */
      ctx.beginPath();
      ctx.moveTo(cx + 74 * s, baseY - h);
      ctx.lineTo(cx + 74 * s, baseY - h + 40 * s);
      ctx.stroke();
      ctx.fillRect(cx + 68 * s, baseY - h + 40 * s, 12 * s, 8 * s);
      /* 警示灯 */
      ctx.fillStyle = 'rgba(255,90,60,' + (0.5 + Math.sin(t * 3 + cx) * 0.45).toFixed(2) + ')';
      ctx.fillRect(cx - 1.6, baseY - h - 6, 3.2, 3.2);
      ctx.restore();
    }
    crane(W * 0.18, horizon + v.near * 0.3, H * 0.42 * v.shrink, 1);
    crane(W * 0.82, horizon + v.near * 0.3, H * 0.30 * v.shrink, 0.7);

    /* 钢筋网格楼 */
    if (v.shrink > 0.45) {
      ctx.save();
      ctx.strokeStyle = 'rgba(20,22,27,.9)';
      ctx.lineWidth = 1.2;
      for (var b = 0; b < 3; b++) {
        var bx = W * (0.34 + b * 0.13), bw = 46 * v.shrink, bhh = (60 + b * 26) * v.shrink;
        var by = horizon + v.near * 0.3 - bhh;
        ctx.strokeRect(bx, by, bw, bhh);
        for (var gy = 1; gy < 5; gy++) {
          ctx.beginPath(); ctx.moveTo(bx, by + (bhh / 5) * gy); ctx.lineTo(bx + bw, by + (bhh / 5) * gy); ctx.stroke();
        }
      }
      ctx.restore();
    }

    /* 地面 + 尘土 */
    if (horizon < H + 40) {
      var gg = ctx.createLinearGradient(0, horizon, 0, H);
      gg.addColorStop(0, '#22262C');
      gg.addColorStop(1, '#12151A');
      ctx.fillStyle = gg; ctx.fillRect(0, horizon, W, H - horizon);
      /* 安全黄的地面标线 */
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.strokeStyle = '#FFB020';
      ctx.lineWidth = 2;
      ctx.setLineDash([16, 12]);
      ctx.beginPath();
      ctx.moveTo(W * 0.1, H); ctx.lineTo(W * 0.42, horizon + 8);
      ctx.moveTo(W * 0.9, H); ctx.lineTo(W * 0.58, horizon + 8);
      ctx.stroke();
      ctx.restore();
    }
    /* 尘土/体积光 */
    ctx.save();
    ctx.globalAlpha = 0.10 + v.haze * 0.22;
    ctx.fillStyle = '#D8C8A8';
    ctx.fillRect(0, horizon - 90, W, 130);
    ctx.restore();
    return { horizon: horizon };
  }

  var SCENES = {
    stone: { paint: stonePaint, light: false, haze: '18,20,32', cloudStyle: 'blob' },
    tabikaeru: { paint: tabikaeruPaint, light: true, haze: '212,222,204', cloudStyle: 'none' },
    handdrawn: { paint: handdrawnPaint, light: true, haze: '244,240,230', cloudStyle: 'sketch' },
    pixel: { paint: pixelPaint, light: false, haze: '18,16,40', cloudStyle: 'pixel' },
    dim3: { paint: dim3Paint, light: false, haze: '14,16,24', cloudStyle: 'none' },
    neon: { paint: neonPaint, light: false, haze: '16,12,28', cloudStyle: 'blob' },
    paper: { paint: paperPaint, light: true, haze: '222,208,182', cloudStyle: 'blob' },
    plush: { paint: plushPaint, light: true, haze: '236,206,196', cloudStyle: 'blob' },
    stele: { paint: stelePaint, light: true, haze: '216,204,178', cloudStyle: 'none' },
    site: { paint: sitePaint, light: false, haze: '24,28,34', cloudStyle: 'blob' }
  };

  root.SCENES = SCENES;
  root.SceneUtil = { view: view, ridge: ridge, seedRand: seedRand, rgba: rgba, sky: sky };
})(typeof self !== 'undefined' ? self : this);
