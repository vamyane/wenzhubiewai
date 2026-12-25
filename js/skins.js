/* 稳住别歪 · 皮肤系统
 * 同一套玩法，六种「塔块 + 场景 + 字体 + UI」的完整风格。
 * 每套皮肤自己画塔块（slab）、画背景（bg）、决定粒子与文字字体。
 * 不写死颜色，章节色（stone）仍由 CONFIG.chapters 提供，皮肤只决定怎么用。
 */
(function (root) {
  'use strict';

  function rgba(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function rr(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function chamfer(ctx, x, y, w, h, c) {
    ctx.beginPath();
    ctx.moveTo(x + c, y);
    ctx.lineTo(x + w - c, y);
    ctx.lineTo(x + w, y + c);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x, y + c);
    ctx.closePath();
  }
  function noise(ctx, x, y, w, h, n, color, seed) {
    var s = seed || 1;
    for (var i = 0; i < n; i++) {
      s = (s * 9301 + 49297) % 233280;
      var rx = x + (s / 233280) * w;
      s = (s * 9301 + 49297) % 233280;
      var ry = y + (s / 233280) * h;
      ctx.fillStyle = color;
      ctx.fillRect(rx, ry, 1 + (i % 2), 1);
    }
  }


  function seededRand(seed) {
    var s = (seed || 1) % 233280;
    return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  }

  /* 把矩形采样成一圈点，每点带随机抖动 —— 画出来就不是死板的长方形 */
  function wobblePoints(x, y, w, h, amp, seed, n) {
    var R = seededRand(seed), pts = [], i, t, px, py;
    n = n || 26;
    for (i = 0; i < n; i++) {
      t = i / n;
      if (t < 0.25) { px = x + w * (t / 0.25); py = y; }
      else if (t < 0.5) { px = x + w; py = y + h * ((t - 0.25) / 0.25); }
      else if (t < 0.75) { px = x + w * (1 - (t - 0.5) / 0.25); py = y + h; }
      else { px = x; py = y + h * (1 - (t - 0.75) / 0.25); }
      pts.push([px + (R() * 2 - 1) * amp, py + (R() * 2 - 1) * amp]);
    }
    return pts;
  }

  /* 用二次曲线把点连起来，得到圆润的有机轮廓 */
  function wobblePath(ctx, pts) {
    var n = pts.length, i, p, q;
    ctx.beginPath();
    ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
    for (i = 0; i < n; i++) {
      p = pts[i]; q = pts[(i + 1) % n];
      ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
    }
    ctx.closePath();
  }

  /* 水彩：底色上铺几团半透明色，再压一圈边缘积色 */
  function watercolorWash(ctx, x, y, w, h, base, deep, seed) {
    var R = seededRand(seed);
    ctx.fillStyle = base;
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    for (var i = 0; i < 4; i++) {
      var cx = x + w * (0.15 + R() * 0.7);
      var cy = y + h * (0.2 + R() * 0.6);
      var rad = Math.max(6, Math.min(w, h) * (0.35 + R() * 0.5));
      var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
      g.addColorStop(0, rgba(deep, 0.30));
      g.addColorStop(1, rgba(deep, 0));
      ctx.fillStyle = g;
      ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    }
    /* 边缘积色：只贴轮廓内侧，读起来像水彩收边 */
    ctx.strokeStyle = rgba(deep, 0.55);
    ctx.lineWidth = Math.max(1.4, h * 0.16);
    ctx.stroke();
  }

  /* 排线：手绘阴影 */
  function hatchLines(ctx, x, y, w, h, n, color, seed, angle) {
    var R = seededRand(seed);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    var a = angle === undefined ? -0.9 : angle;
    var dx = Math.cos(a), dy = Math.sin(a);
    for (var i = 0; i < n; i++) {
      var t = (i + R() * 0.4) / n;
      var sx = x + w * t, sy = y + h * 0.55;
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + dx * h * 0.7, sy + dy * h * 0.7);
    }
    ctx.stroke();
    ctx.restore();
  }

  /* 像素：把颜色量化到很小的色板，避免渐变 */
  function quant(hex, levels) {
    levels = levels || 6;
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16), out = '#';
    for (var i = 0; i < 3; i++) {
      var v = (n >> (16 - i * 8)) & 255;
      var q = Math.round(v / 255 * (levels - 1)) / (levels - 1);
      var c = Math.round(q * 255).toString(16);
      out += c.length < 2 ? '0' + c : c;
    }
    return out;
  }

  function charFont(skin, size) {
    return '800 ' + size + 'px ' + skin.font;
  }

  var SANS = '-apple-system,"PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif';
  var SERIF = '"Noto Serif SC","Songti SC","SimSun",serif';
  var MONO = '"Courier New","Noto Sans Mono",monospace';

  var SKINS = {};

  /* ============ 0. 石板（现有版本，作为基线保留） ============ */
  SKINS.stone = {
    key: 'stone', name: '石板', sub: '现有版本', haze: '22,20,30', font: SANS, guide: '#6ff2d0', line: 'rgba(255,255,255,.26)', text: '#fff',
    swatch: ['#1b1730', '#ffb648', '#6ff2d0', '#ffe08a']
  };

  /* ============ A. 霓虹雨夜 ============ */
  SKINS.neon = {
    key: 'neon', haze: '10,10,26', name: '霓虹雨夜', sub: 'Cyber Noir', font: SANS, mix: { base: '#16324F', deep: '#081226', top: '#B9FCFF', glow: '#22D3EE', k: 0.72 }, guide: '#22D3EE', line: 'rgba(255,255,255,.28)', text: '#EAFBFF',
    swatch: ['#0B0A1F', '#FF2E88', '#22D3EE', '#F5D061'],
    bg: function (r, ctx, chapter, layer) {
      var W = r.W, H = r.H, t = r.t;
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#07061A');
      g.addColorStop(0.5, '#0E0B28');
      g.addColorStop(1, '#1A0A22');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

      /* 远景楼群剪影 + 窗格灯 */
      var s = 7;
      for (var i = 0; i < 14; i++) {
        s = (s * 9301 + 49297) % 233280; var bw = 26 + (s / 233280) * 66;
        s = (s * 9301 + 49297) % 233280; var bh = 90 + (s / 233280) * (H * 0.34);
        var bx = (i / 14) * W + ((s / 233280) * 10 - 5);
        ctx.fillStyle = 'rgba(12,10,34,.92)';
        ctx.fillRect(bx, H * 0.74 - bh, bw, bh);
        ctx.fillStyle = i % 3 ? 'rgba(255,46,136,.35)' : 'rgba(34,211,238,.35)';
        for (var wy = H * 0.74 - bh + 10; wy < H * 0.74 - 8; wy += 12) {
          for (var wx = bx + 5; wx < bx + bw - 5; wx += 9) {
            if (((wx * 13 + wy * 7) | 0) % 5 < 2) ctx.fillRect(wx, wy, 3, 5);
          }
        }
      }
      /* 霓虹招牌 */
      var signs = [[0.14, 0.30, '#FF2E88'], [0.78, 0.22, '#22D3EE'], [0.52, 0.14, '#F5D061']];
      for (var k = 0; k < signs.length; k++) {
        var sg = signs[k];
        ctx.save();
        ctx.globalAlpha = 0.5 + 0.3 * Math.sin(t * 1.4 + k);
        ctx.shadowColor = sg[2]; ctx.shadowBlur = 26;
        ctx.fillStyle = sg[2];
        ctx.fillRect(sg[0] * W, sg[1] * H, 4, 44 + k * 12);
        ctx.restore();
      }
      /* 雨丝 */
      ctx.save();
      ctx.strokeStyle = 'rgba(170,220,255,.20)'; ctx.lineWidth = 1;
      for (var q = 0; q < 60; q++) {
        var rx = ((q * 97 + t * 120) % (W + 80)) - 40;
        var ry = ((q * 173 + t * 900) % (H + 60)) - 30;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 3, ry + 16); ctx.stroke();
      }
      ctx.restore();
      /* 湿地反光带 */
      var wg = ctx.createLinearGradient(0, H * 0.74, 0, H);
      wg.addColorStop(0, 'rgba(255,46,136,.16)');
      wg.addColorStop(0.5, 'rgba(34,211,238,.10)');
      wg.addColorStop(1, 'rgba(0,0,0,.5)');
      ctx.fillStyle = wg; ctx.fillRect(0, H * 0.74, W, H * 0.26);
      for (var v = 0; v < 16; v++) {
        ctx.globalAlpha = 0.10 + 0.06 * Math.sin(t * 2 + v);
        ctx.fillStyle = v % 2 ? '#FF2E88' : '#22D3EE';
        ctx.fillRect((v * 71) % W, H * 0.78 + (v % 5) * 16, 18 + (v % 4) * 14, 2);
      }
      ctx.globalAlpha = 1;
    },
    slab: function (r, ctx, x, y, w, h, stone, o) {
      var c = Math.min(w * 0.14, h * 0.40, 9);
      var d = Math.max(3, h * 0.30);
      var top = stone.top, face = stone.face[1], side = stone.side, ink = stone.ink;
      ctx.save();
      /* 玻璃侧面（进深） */
      ctx.fillStyle = 'rgba(6,16,32,.92)';
      chamfer(ctx, x, y + d, w, h - d, c);
      ctx.fill();
      ctx.strokeStyle = 'rgba(120,240,255,.45)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x + c * 0.4, y + d); ctx.lineTo(x + w - c * 0.4, y + d); ctx.stroke();
      /* 玻璃正面 */
      ctx.shadowColor = o.perfect ? 'rgba(245,208,97,.85)' : 'rgba(120,240,255,.5)';
      ctx.shadowBlur = o.moving ? 20 : 9;
      var g = ctx.createLinearGradient(0, y, 0, y + d);
      g.addColorStop(0, 'rgba(225,252,255,.95)');
      g.addColorStop(0.55, face);
      g.addColorStop(1, 'rgba(30,90,140,.95)');
      ctx.fillStyle = g;
      chamfer(ctx, x, y, w, d, c);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 0.14;
      ctx.fillStyle = '#7DF9FF';
      ctx.fillRect(x + c * 0.5, y + 2, Math.max(2, w - c), d * 0.7);
      ctx.globalAlpha = 1;
      /* 顶面高光 */
      ctx.globalAlpha = 0.35; ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(x + c * 0.6, y + 1, Math.max(2, w - c * 1.2), Math.max(1, d * 0.10));
      ctx.globalAlpha = 1;
      /* 灯带 */
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = o.perfect ? '#F5D061' : 'rgba(200,255,255,.9)';
      ctx.fillRect(x + c * 0.7, y + d * 0.42, Math.max(2, w - c * 1.4), Math.max(1, d * 0.14));
      ctx.globalAlpha = 1;
      /* 边光 */
      ctx.strokeStyle = 'rgba(150,250,255,.8)';
      chamfer(ctx, x + 0.5, y + 0.5, w - 1, d - 1, c); ctx.stroke();
      if (o.perfect) {
        ctx.fillStyle = 'rgba(245,208,97,.95)';
        ctx.fillRect(x + c * 0.5, y + d - 3, Math.max(2, w - c), 2);
      }
      /* 湿地倒影 */
      if (!o.ghost) {
        var rg = ctx.createLinearGradient(0, y + h, 0, y + h + h * 0.6);
        rg.addColorStop(0, 'rgba(34,211,238,.20)');
        rg.addColorStop(1, 'rgba(34,211,238,0)');
        ctx.fillStyle = rg;
        ctx.fillRect(x + c, y + h, w - c * 2, h * 0.6);
      }
      if (o.char) {
        ctx.fillStyle = '#F2FFFF';
        ctx.font = '800 ' + Math.max(8, Math.min(h * 0.58, d * 0.6)) + 'px ' + SANS;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.char, x + w / 2, y + d * 0.55);
      }
      ctx.restore();
    },
    particle: function (ctx, p, a, r) {
      ctx.globalAlpha = a;
      ctx.strokeStyle = p.color; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 0.02, p.y - p.vy * 0.02); ctx.stroke();
    }
  };

  /* ============ B. 纸艺手作 ============ */
  SKINS.paper = {
    key: 'paper', haze: '244,238,226', name: '纸艺手作', sub: 'Paper Craft', font: SERIF, mix: { base: '#F6EFE2', deep: '#D9C7A6', top: '#FFFFFF', glow: '#E4572E', k: 0.62 }, guide: '#C9A227', line: 'rgba(46,64,87,.30)', text: '#2E4057', light: true,
    swatch: ['#F4EBDD', '#E4572E', '#2E4057', '#C9A227'],
    bg: function (r, ctx, chapter, layer) {
      var W = r.W, H = r.H;
      ctx.fillStyle = '#F4EBDD'; ctx.fillRect(0, 0, W, H);
      /* 纸纹 */
      ctx.save();
      ctx.globalAlpha = 0.05;
      for (var i = 0; i < 90; i++) {
        ctx.fillStyle = i % 2 ? '#8A7554' : '#FFFFFF';
        ctx.fillRect((i * 61) % W, (i * 137) % H, 40 + (i % 5) * 30, 1);
      }
      ctx.restore();
      /* 剪纸山丘（硬投影） */
      function hill(y0, hgt, color, shadow) {
        ctx.save();
        ctx.fillStyle = shadow;
        ctx.beginPath();
        ctx.moveTo(-10, y0 + 8);
        ctx.quadraticCurveTo(W * 0.3, y0 - hgt + 8, W * 0.58, y0 + 6);
        ctx.quadraticCurveTo(W * 0.8, y0 + hgt * 0.4 + 8, W + 10, y0 + 8);
        ctx.lineTo(W + 10, H); ctx.lineTo(-10, H); ctx.closePath(); ctx.fill();
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(-10, y0);
        ctx.quadraticCurveTo(W * 0.3, y0 - hgt, W * 0.58, y0 - 2);
        ctx.quadraticCurveTo(W * 0.8, y0 + hgt * 0.4, W + 10, y0);
        ctx.lineTo(W + 10, H); ctx.lineTo(-10, H); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      hill(H * 0.70, 70, '#EADFCB', 'rgba(46,64,87,.14)');
      hill(H * 0.80, 90, '#DCCDB2', 'rgba(46,64,87,.16)');
      hill(H * 0.88, 110, '#CBB795', 'rgba(46,64,87,.18)');
      /* 太阳：一枚朱红圆纸片 */
      ctx.save();
      ctx.fillStyle = 'rgba(46,64,87,.16)';
      ctx.beginPath(); ctx.arc(W * 0.72 + 6, H * 0.22 + 8, 34, 0, 6.2832); ctx.fill();
      ctx.fillStyle = '#E4572E';
      ctx.beginPath(); ctx.arc(W * 0.72, H * 0.22, 34, 0, 6.2832); ctx.fill();
      ctx.restore();
    },
    slab: function (r, ctx, x, y, w, h, stone, o) {
      var d = Math.max(4, h * 0.34);
      var fold = w > 46 ? Math.min(w * 0.16, d * 0.6, 10) : 0;
      ctx.save();
      /* 硬投影 */
      ctx.fillStyle = 'rgba(46,64,87,.20)';
      ctx.fillRect(x + 5, y + 7, w, h);
      /* 纸芯侧面（章节色的卡纸） */
      ctx.fillStyle = stone.side;
      ctx.globalAlpha = 0.55;
      ctx.fillRect(x, y + h - d, w, d);
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#F6EFE1';
      ctx.fillRect(x, y + h - d, w, d * 0.55);
      ctx.fillStyle = 'rgba(255,255,255,.35)';
      for (var i = 1; i < 3; i++) ctx.fillRect(x, y + h - d * i / 3, w, 0.8);
      /* 纸面（浅色，带一点章节色） */
      var g = ctx.createLinearGradient(0, y, 0, y + h - d);
      g.addColorStop(0, '#FFFDF8');
      g.addColorStop(1, '#F2E8D6');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, h - d);
      ctx.globalAlpha = 0.06; ctx.fillStyle = stone.face[1];
      ctx.fillRect(x, y, w, h - d); ctx.globalAlpha = 1;
      /* 纤维 */
      ctx.globalAlpha = 0.10;
      noise(ctx, x, y, w, h - d, Math.min(40, w * 0.5), '#8A7554', (o.seed || 1) * 31);
      ctx.globalAlpha = 1;
      /* 折角 */
      if (fold > 0) {
      ctx.beginPath();
      ctx.moveTo(x + w - fold, y);
      ctx.lineTo(x + w, y + fold);
      ctx.lineTo(x + w - fold, y + fold);
      ctx.closePath();
      ctx.fillStyle = '#D9C9AE'; ctx.fill();
      }
      ctx.strokeStyle = 'rgba(150,132,104,.55)'; ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - d - 1);
      if (o.perfect) {
        ctx.fillStyle = 'rgba(201,162,39,.95)';
        ctx.fillRect(x + 3, y + (h - d) - 3, Math.max(2, w - 6), 2);
        ctx.globalAlpha = 0.18; ctx.fillStyle = '#C9A227';
        ctx.fillRect(x, y, w, h - d); ctx.globalAlpha = 1;
      }
      if (o.char) {
        ctx.fillStyle = '#2E4057';
        ctx.font = charFont(SKINS.paper, Math.max(8, Math.min(h * 0.6, (h - d) * 0.62)));
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.char, x + w / 2, y + (h - d) * 0.54);
      }
      ctx.restore();
    },
    particle: function (ctx, p, a, r) {
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.x + p.y) * 0.01);
      ctx.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size);
      ctx.restore();
    }
  };

  /* ============ C. 萌猫塔 ============ */
  SKINS.plush = {
    key: 'plush', haze: '255,240,230', name: '萌猫塔', sub: 'Cozy Cat', font: SANS, mix: { base: '#FFC9BC', deep: '#E0A091', top: '#FFF6F0', glow: '#7BD3B0', k: 0.7 }, guide: '#5FB794', line: 'rgba(74,59,50,.22)', text: '#4A3B32', light: true,
    swatch: ['#FFF3E6', '#FFB4A2', '#7BD3B0', '#4A3B32'],
    bg: function (r, ctx, chapter, layer) {
      var W = r.W, H = r.H, t = r.t;
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#FFF6EC');
      g.addColorStop(0.55, '#FFE7D8');
      g.addColorStop(1, '#FFD9C6');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      /* 云朵 */
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      var clouds = [[0.15, 0.16, 44], [0.62, 0.10, 34], [0.84, 0.26, 28]];
      for (var i = 0; i < clouds.length; i++) {
        var c = clouds[i], cx = c[0] * W + Math.sin(t * 0.3 + i) * 8, cy = c[1] * H;
        for (var k = 0; k < 3; k++) {
          ctx.beginPath();
          ctx.arc(cx + (k - 1) * c[2] * 0.6, cy + (k === 1 ? -6 : 0), c[2] * (k === 1 ? 0.9 : 0.7), 0, 6.2832);
          ctx.fill();
        }
      }
      /* 肉垫点阵 */
      for (var q = 0; q < 18; q++) {
        var px = ((q * 89) % W), py = H * 0.55 + ((q * 53) % (H * 0.4));
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = '#FFB4A2';
        ctx.beginPath(); ctx.arc(px, py, 5, 0, 6.2832); ctx.fill();
        for (var f = 0; f < 3; f++) {
          ctx.beginPath();
          ctx.arc(px - 8 + f * 8, py - 9, 2.6, 0, 6.2832);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      /* 草地 */
      var gg = ctx.createLinearGradient(0, H * 0.82, 0, H);
      gg.addColorStop(0, '#BFE9D4'); gg.addColorStop(1, '#8FD3B5');
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.84);
      ctx.quadraticCurveTo(W * 0.5, H * 0.79, W, H * 0.85);
      ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    },
    slab: function (r, ctx, x, y, w, h, stone, o) {
      var d = Math.max(5, h * 0.36);
      var rad = Math.min(d * 0.62, w * 0.46, 20);
      var hi = stone.top, mid = stone.face[0], deep = stone.side;
      ctx.save();
      ctx.shadowColor = 'rgba(120,80,60,.22)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 5;
      ctx.fillStyle = deep;
      rr(ctx, x, y + h - d, w, d, rad); ctx.fill();
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
      var g = ctx.createLinearGradient(0, y, 0, y + h - d);
      g.addColorStop(0, hi); g.addColorStop(1, mid);
      ctx.fillStyle = g;
      rr(ctx, x, y, w, h - d + 2, rad); ctx.fill();
      /* 顶部高光 */
      var hl = ctx.createLinearGradient(0, y, 0, y + (h - d) * 0.55);
      hl.addColorStop(0, 'rgba(255,255,255,.85)');
      hl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 0.45; ctx.fillStyle = hl;
      rr(ctx, x + w * 0.10, y + h * 0.06, w * 0.80, (h - d) * 0.6, rad * 0.7); ctx.fill();
      ctx.globalAlpha = 1;
      if (w > 26) {
        ctx.setLineDash([3, 4]);
        ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1;
        rr(ctx, x + 3.5, y + 3.5, w - 7, h - d - 2, Math.max(4, rad - 3));
        ctx.stroke(); ctx.setLineDash([]);
      }
      if (o.perfect) {
        ctx.fillStyle = '#FFD45C';
        rr(ctx, x + 4, y + h - d - 4, Math.max(2, w - 8), 2.5, 1.2); ctx.fill();
      }
      if (o.char) {
        ctx.fillStyle = stone.ink;
        ctx.font = charFont(SKINS.plush, Math.max(8, Math.min(h * 0.6, (h - d) * 0.58)));
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.char, x + w / 2, y + (h - d) * 0.54);
      }
      ctx.restore();
    },
    particle: function (ctx, p, a, r) {
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      var s = p.size * 1.5;
      ctx.moveTo(p.x, p.y - s);
      ctx.quadraticCurveTo(p.x + s * 0.6, p.y, p.x, p.y + s);
      ctx.quadraticCurveTo(p.x - s * 0.6, p.y, p.x, p.y - s);
      ctx.fill();
    }
  };

  /* ============ D. 金石拓片 ============ */
  SKINS.stele = {
    key: 'stele', haze: '240,232,216', name: '金石拓片', sub: 'Ink & Stone', font: SERIF, mix: { base: '#2A2620', deep: '#0E0C0A', top: '#6A6257', glow: '#C9A227', k: 0.8 }, guide: '#8C2F1F', line: 'rgba(28,26,23,.30)', text: '#1C1A17', light: true,
    swatch: ['#F2E9D8', '#1C1A17', '#8C2F1F', '#4C6B62'],
    bg: function (r, ctx, chapter, layer) {
      var W = r.W, H = r.H;
      ctx.fillStyle = '#F2E9D8'; ctx.fillRect(0, 0, W, H);
      /* 纸纤维 */
      ctx.save();
      ctx.globalAlpha = 0.06;
      for (var i = 0; i < 120; i++) {
        ctx.fillStyle = i % 3 ? '#7A6A57' : '#FFFDF7';
        ctx.fillRect((i * 47) % W, (i * 151) % H, 30 + (i % 7) * 26, 1);
      }
      ctx.restore();
      /* 远山淡墨 */
      function mountain(y0, hgt, alpha) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#2B2A26';
        ctx.beginPath();
        ctx.moveTo(-20, y0);
        ctx.bezierCurveTo(W * 0.22, y0 - hgt, W * 0.34, y0 - hgt * 0.5, W * 0.48, y0);
        ctx.bezierCurveTo(W * 0.62, y0 - hgt * 0.8, W * 0.78, y0 - hgt * 0.35, W + 20, y0);
        ctx.lineTo(W + 20, y0 + 6); ctx.lineTo(-20, y0 + 6); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      mountain(H * 0.66, 120, 0.14);
      mountain(H * 0.72, 90, 0.22);
      mountain(H * 0.79, 60, 0.32);
      /* 地平墨线 */
      ctx.strokeStyle = 'rgba(28,26,23,.30)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(0, H * 0.82); ctx.lineTo(W, H * 0.82); ctx.stroke();
      /* 朱印 */
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.fillStyle = '#8C2F1F';
      ctx.fillRect(18, H * 0.60, 30, 30);
      ctx.fillStyle = '#F2E9D8';
      ctx.font = '700 19px ' + SERIF;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('稳', 33, H * 0.60 + 16);
      ctx.restore();
    },
    slab: function (r, ctx, x, y, w, h, stone, o) {
      var seed = (o.seed || 1) * 17;
      var d = Math.max(4, h * 0.30);
      ctx.save();
      /* 碑座侧面 */
      ctx.fillStyle = '#0B0A09';
      ctx.fillRect(x, y + h - d, w, d);
      /* 碑面（带一点章节色的墨石） */
      var g = ctx.createLinearGradient(0, y, 0, y + h - d);
      g.addColorStop(0, '#3A342C'); g.addColorStop(0.6, '#221F1B'); g.addColorStop(1, '#14120F');
      ctx.fillStyle = g;
      var fh = h - d;
      ctx.beginPath();
      ctx.moveTo(x, y + 1.5);
      for (var i = 0; i <= 8; i++) {
        var tt = i / 8;
        var bump = Math.sin(seed + i * 1.7) * (fh * 0.07);
        ctx.lineTo(x + w * tt, y + 1.5 + bump);
      }
      ctx.lineTo(x + w, y + fh);
      ctx.lineTo(x, y + fh);
      ctx.closePath(); ctx.fill();
      /* 章节色反光（很淡） */
      ctx.globalAlpha = 0.14; ctx.fillStyle = stone.face[1];
      ctx.fill();
      ctx.globalAlpha = 1;
      /* 凿痕 */
      ctx.globalAlpha = 0.14;
      for (var q = 0; q < 8; q++) {
        var qyy = y + fh * (0.2 + 0.65 * ((q * 37 + seed) % 100) / 100);
        ctx.fillStyle = q % 2 ? '#8C877C' : '#0B0A09';
        ctx.fillRect(x + w * 0.06, qyy, w * (0.4 + 0.5 * ((q * 13) % 10) / 10), 1);
      }
      ctx.globalAlpha = 1;
      ctx.strokeStyle = 'rgba(242,233,216,.14)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 2.5, y + 3.5, Math.max(1, w - 5), Math.max(1, fh - 4));
      if (o.perfect) {
        ctx.fillStyle = 'rgba(201,162,39,.9)';
        ctx.fillRect(x + 3, y + fh - 3, Math.max(2, w - 6), 2);
      }
      if (o.char) {
        ctx.font = charFont(SKINS.stele, Math.max(8, Math.min(h * 0.62, fh * 0.64)));
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(0,0,0,.7)';
        ctx.fillText(o.char, x + w / 2, y + fh * 0.55 + 1);
        ctx.fillStyle = '#F2E9D8'; ctx.globalAlpha = 0.94;
        ctx.fillText(o.char, x + w / 2, y + fh * 0.55);
      }
      ctx.restore();
    },
    particle: function (ctx, p, a, r) {
      ctx.globalAlpha = a * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.8 + Math.random() * 0.4), 0, 6.2832);
      ctx.fill();
    }
  };

  /* ============ E. 像素街机 ============ */
  SKINS.pixel = {
    key: 'pixel', name: '像素街机', sub: 'Pixel Arcade', font: MONO, pixelArt: true, cloudStyle: 'pixel',
    guide: '#FFCD38', line: 'rgba(255,205,56,.35)', text: '#F2F2F2',
    swatch: ['#12121C', '#FFCD38', '#29ADFF', '#FF6B9D'],
    mix: { base: '#3A4E86', deep: '#111726', top: '#EAF2FF', glow: '#29ADFF', k: 0.55 },
    bg: function (r, ctx, chapter, layer) {
      var W = r.W, H = r.H, i;
      /* 只允许 5 个色阶的夜空，硬边色带 */
      var bands = ['#0B0B14', '#12121C', '#191A2C', '#22243A', '#2B2E4A'];
      for (i = 0; i < bands.length; i++) {
        ctx.fillStyle = bands[i];
        ctx.fillRect(0, 0, W, Math.ceil(H * (0.18 + i * 0.10)));
      }
      ctx.fillStyle = '#12121C';
      ctx.fillRect(0, Math.ceil(H * 0.68), W, H);
      /* 星：1px 十字，2px 网格对齐 */
      for (i = 0; i < 34; i++) {
        var sx = (i * 47 + 13) % W, sy = (i * 31 + 17) % Math.round(H * 0.42);
        ctx.fillStyle = i % 4 ? '#6E7BB0' : '#FFCD38';
        ctx.fillRect(sx - (sx % 2), sy - (sy % 2), 2, 2);
        if (i % 4 === 0) {
          ctx.fillRect(sx - (sx % 2) - 2, sy - (sy % 2), 2, 2);
          ctx.fillRect(sx - (sx % 2) + 2, sy - (sy % 2), 2, 2);
        }
      }
      /* 像素山：只走直角台阶 */
      var R = seededRand(3);
      ctx.fillStyle = '#1B1E33';
      for (i = 0; i < 9; i++) {
        var bw = 26 + Math.floor(R() * 40), bh = 20 + Math.floor(R() * 50);
        var bx = Math.floor(i * (W / 9) + R() * 10);
        for (var k = 0; k < bh; k += 4) {
          ctx.fillRect(bx, Math.round(H * 0.68) - k - 4, bw - Math.floor(k / 6) * 2, 4);
        }
      }
      /* 地面：网格线，2px */
      ctx.fillStyle = 'rgba(255,205,56,.12)';
      for (var gx = 0; gx < W; gx += 16) ctx.fillRect(gx, Math.round(H * 0.72), 2, H);
      for (var gy = Math.round(H * 0.72); gy < H; gy += 16) ctx.fillRect(0, gy, W, 2);
      /* 地平线 */
      ctx.fillStyle = '#FFCD38';
      ctx.fillRect(0, Math.round(H * 0.72) - 2, W, 2);
    },
    slab: function (r, ctx, x, y, w, h, stone, o) {
      x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
      var step = 4;
      var mid = quant(stone.face[1], 5);
      var hi = quant(stone.top, 5);
      var lo = quant(stone.side, 5);
      ctx.save();
      /* 3px 纯黑描边，直角 */
      ctx.fillStyle = '#05050A';
      ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
      /* 主体：上亮下暗两段，硬边 */
      ctx.fillStyle = mid;
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = hi;
      ctx.fillRect(x, y, w, Math.max(step, Math.round(h * 0.32)));
      ctx.fillStyle = lo;
      ctx.fillRect(x, y + h - step, w, step);
      /* 棋盘抖动：在明暗交界处交错像素 */
      var dy = y + Math.max(step, Math.round(h * 0.32));
      for (var xx = x; xx < x + w; xx += step * 2) {
        for (var yy = dy; yy < dy + step; yy += step) {
          if (((xx / step + yy / step) | 0) % 2 === 0) {
            ctx.fillStyle = mid;
            ctx.fillRect(xx, yy, step, step);
          }
        }
      }
      /* 砌砖：每 18px 一道砖缝，奇偶层错开半块 */
      var bw = 18, shift = (Math.abs(Math.round(y)) / 4) % 2 ? -bw / 2 : 0;
      for (var bxx = x + shift; bxx < x + w; bxx += bw) {
        var clipL = Math.max(x, bxx), clipR = Math.min(x + w, bxx + bw);
        if (clipR <= clipL) continue;
        if (Math.abs(clipL - x) > 0.5) {
          ctx.fillStyle = '#05050A';
          ctx.fillRect(clipL - 1, y + 2, 1, h - 4);
        }
        if (((bxx - shift) / bw) % 2 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,.07)';
          ctx.fillRect(clipL, y + 2, clipR - clipL - 2, Math.max(2, h * 0.26));
        }
      }
      /* 切角：把四角各切掉一个 step，像素风不画圆角 */
      ctx.fillStyle = '#05050A';
      ctx.fillRect(x, y, step, step);
      ctx.fillRect(x + w - step, y, step, step);
      ctx.fillRect(x, y + h - step, step, step);
      ctx.fillRect(x + w - step, y + h - step, step, step);
      if (o.perfect) {
        ctx.fillStyle = '#FFCD38';
        ctx.fillRect(x + step, y + h - step - 2, w - step * 2, 2);
        ctx.fillRect(x + step, y + step, 2, 2);
        ctx.fillRect(x + w - step - 2, y + step, 2, 2);
      }
      if (o.char) {
        var lum = (parseInt(mid.slice(1, 3), 16) * 0.3 + parseInt(mid.slice(3, 5), 16) * 0.6 + parseInt(mid.slice(5, 7), 16) * 0.1) / 255;
        ctx.fillStyle = lum > 0.55 ? '#05050A' : '#F4F6FF';
        ctx.font = '700 ' + Math.max(8, Math.floor(h * 0.5 / 2) * 2) + 'px ' + MONO;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.char, x + Math.round(w / 2), y + Math.round(h * 0.55));
      }
      ctx.restore();
    },
    particle: function (ctx, p, a, r) {
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      var sz = Math.max(2, Math.round(p.size));
      ctx.fillRect(Math.round(p.x / sz) * sz, Math.round(p.y / sz) * sz, sz, sz);
    }
  };

  /* ============ F. 大片工地（2D 版电影感） ============ */
  SKINS.site = {
    key: 'site', haze: '26,28,32', name: '大片工地', sub: 'Cinematic Site', font: SANS, mix: { base: '#8E8A82', deep: '#4A463F', top: '#E8E2D6', glow: '#FFB020', k: 0.62 }, guide: '#FFB020', line: 'rgba(255,255,255,.22)', text: '#E8E4DC',
    swatch: ['#1A1C20', '#B8B2A7', '#FFB020', '#4E6E81'],
    bg: function (r, ctx, chapter, layer) {
      var W = r.W, H = r.H, t = r.t;
      var g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, '#0E1013');
      g.addColorStop(0.45, '#1A1C20');
      g.addColorStop(0.75, '#26282D');
      g.addColorStop(1, '#15161A');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      /* 塔吊剪影 */
      function crane(x, top, scale, color) {
        ctx.save();
        ctx.strokeStyle = color; ctx.lineWidth = 2 * scale;
        ctx.beginPath();
        ctx.moveTo(x, H * 0.86); ctx.lineTo(x, top);
        ctx.moveTo(x - 40 * scale, top + 10 * scale); ctx.lineTo(x + 70 * scale, top + 10 * scale);
        ctx.moveTo(x, top); ctx.lineTo(x - 46 * scale, top + 12 * scale);
        ctx.moveTo(x, top); ctx.lineTo(x + 40 * scale, top + 6 * scale);
        ctx.moveTo(x + 40 * scale, top + 6 * scale); ctx.lineTo(x + 40 * scale, top + 46 * scale);
        ctx.stroke();
        ctx.restore();
      }
      crane(W * 0.14, H * 0.26, 1.15, 'rgba(8,9,11,.95)');
      crane(W * 0.82, H * 0.17, 0.9, 'rgba(8,9,11,.9)');
      /* 地面路障 */
      ctx.fillStyle = 'rgba(24,26,30,.95)';
      for (var k2 = 0; k2 < 5; k2++) {
        var bxp = 20 + k2 * (W / 4.4);
        ctx.fillRect(bxp, H * 0.88, 26, 14);
        ctx.fillStyle = 'rgba(255,176,32,.85)';
        ctx.fillRect(bxp, H * 0.88, 26, 4);
        ctx.fillStyle = 'rgba(24,26,30,.95)';
      }
      /* 探照灯锥 */
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (var i = 0; i < 2; i++) {
        var lx = i ? W * 0.82 : W * 0.18, ly = H * 0.16;
        var lg = ctx.createLinearGradient(lx, ly, lx, H * 0.9);
        lg.addColorStop(0, 'rgba(255,176,32,.30)');
        lg.addColorStop(1, 'rgba(255,176,32,0)');
        ctx.fillStyle = lg;
        ctx.beginPath();
        ctx.moveTo(lx - 5, ly); ctx.lineTo(lx + 5, ly);
        ctx.lineTo(lx + (i ? -150 : 150), H * 0.9);
        ctx.lineTo(lx + (i ? -230 : 230), H * 0.9);
        ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      /* 雾 */
      var fg = ctx.createLinearGradient(0, H * 0.55, 0, H);
      fg.addColorStop(0, 'rgba(120,140,150,0)');
      fg.addColorStop(1, 'rgba(120,140,150,.20)');
      ctx.fillStyle = fg; ctx.fillRect(0, H * 0.55, W, H * 0.45);
      /* 湿地面 + 反射 */
      var wg = ctx.createLinearGradient(0, H * 0.82, 0, H);
      wg.addColorStop(0, 'rgba(60,72,84,.55)');
      wg.addColorStop(1, 'rgba(10,12,14,.9)');
      ctx.fillStyle = wg; ctx.fillRect(0, H * 0.82, W, H * 0.18);
      ctx.globalAlpha = 0.25;
      for (var v = 0; v < 10; v++) {
        ctx.fillStyle = '#FFB020';
        ctx.fillRect((v * 83 + t * 6) % W, H * 0.86 + (v % 4) * 8, 22, 1.5);
      }
      ctx.globalAlpha = 1;
      /* 雨 */
      ctx.strokeStyle = 'rgba(200,220,235,.16)'; ctx.lineWidth = 1;
      for (var q = 0; q < 46; q++) {
        var rx = ((q * 89 + t * 260) % (W + 40)) - 20;
        var ry = ((q * 157 + t * 1100) % (H + 40)) - 20;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 5, ry + 20); ctx.stroke();
      }
    },
    slab: function (r, ctx, x, y, w, h, stone, o) {
      var d = Math.max(4, h * 0.26);
      var fh = h - d;
      ctx.save();
      /* 底部阴影 */
      ctx.fillStyle = 'rgba(0,0,0,.5)';
      ctx.fillRect(x + 2, y + h - 1, w, 3);
      /* 侧面（背光混凝土） */
      ctx.fillStyle = '#4A463F';
      ctx.fillRect(x, y + fh, w, d);
      ctx.fillStyle = 'rgba(0,0,0,.35)';
      ctx.fillRect(x, y + h - 2, w, 2);
      /* 正面 */
      var g = ctx.createLinearGradient(0, y, 0, y + fh);
      g.addColorStop(0, '#D3CDC2');
      g.addColorStop(0.35, '#B8B2A7');
      g.addColorStop(0.8, '#8B857B');
      g.addColorStop(1, '#79746B');
      ctx.fillStyle = g;
      ctx.fillRect(x, y, w, fh);
      /* 左上暖光 */
      var hl = ctx.createLinearGradient(x, y, x + w, y + fh);
      hl.addColorStop(0, 'rgba(255,214,150,.28)');
      hl.addColorStop(0.5, 'rgba(255,214,150,.04)');
      hl.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = hl; ctx.fillRect(x, y, w, fh);
      /* 颗粒 */
      ctx.globalAlpha = 0.16;
      noise(ctx, x, y, w, fh, Math.min(50, w * 0.5), '#2A2622', (o.seed || 1) * 13);
      ctx.globalAlpha = 1;
      /* 警示条 + 螺栓 */
      if (w > 34 && (o.seed || 0) % 3 === 0) {
        ctx.fillStyle = stone.glow; ctx.globalAlpha = 0.5;
        ctx.fillRect(x + w * 0.08, y + fh - Math.max(2, fh * 0.16), w * 0.84, Math.max(1, fh * 0.07));
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(50,46,40,.45)';
        for (var b = 0; b < 2; b++) {
          ctx.beginPath();
          ctx.arc(x + w * (0.16 + b * 0.66), y + fh * 0.42, Math.max(1.2, fh * 0.07), 0, 6.2832);
          ctx.fill();
        }
      }
      if (o.perfect) {
        ctx.fillStyle = 'rgba(255,176,32,.95)';
        ctx.fillRect(x + 2, y + fh - 3, Math.max(2, w - 4), 2);
        ctx.globalAlpha = 0.10; ctx.fillStyle = '#FFB020';
        ctx.fillRect(x, y, w, fh); ctx.globalAlpha = 1;
      }
      if (o.char) {
        ctx.fillStyle = 'rgba(28,26,22,.6)';
        ctx.font = '800 ' + Math.max(8, Math.min(h * 0.5, fh * 0.52)) + 'px ' + SANS;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.char, x + w / 2, y + fh * 0.5);
      }
      ctx.restore();
    },
    particle: function (ctx, p, a, r) {
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size * 1.4, p.size * 0.9);
    }
  };


  /* ============ H. 日系卡通（动漫水彩风） ============ */
  SKINS.tabikaeru = {
    key: 'tabikaeru', name: '日系卡通', sub: 'Anime Watercolor', font: SERIF, cloudStyle: 'blob',
    guide: '#7E9C6B', line: 'rgba(107,91,75,.30)', text: '#4A3F33', light: true,
    swatch: ['#FBF7EC', '#A8C6A1', '#7E9C6B', '#E8C9A0'],
    mix: { base: '#B9CFAE', deep: '#7E9C6B', top: '#FDFBF3', glow: '#E8C9A0', k: 0.55 },
    bg: function (r, ctx, chapter, layer) {
      var W = r.W, H = r.H, t = r.t;
      ctx.fillStyle = '#FBF7EC'; ctx.fillRect(0, 0, W, H);
      /* 天空一层淡淡的水彩蓝 */
      var sky = ctx.createLinearGradient(0, 0, 0, H * 0.62);
      sky.addColorStop(0, 'rgba(186,214,222,.55)');
      sky.addColorStop(1, 'rgba(186,214,222,0)');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H * 0.62);
      /* 远处的云：几团糊开的白色 */
      var R = seededRand(7);
      for (var c = 0; c < 5; c++) {
        var cx = W * (0.1 + R() * 0.8), cy = H * (0.10 + R() * 0.22), rad = 26 + R() * 40;
        var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        g.addColorStop(0, 'rgba(255,255,255,.85)');
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(cx, cy, rad, 0, 6.2832); ctx.fill();
      }
      /* 三层水彩山丘 */
      function hill(y0, amp, color, alpha, phase) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(-20, H);
        ctx.lineTo(-20, y0);
        for (var i = 0; i <= 8; i++) {
          var px = -20 + (W + 40) * i / 8;
          ctx.lineTo(px, y0 - Math.sin(i * 1.1 + phase) * amp);
        }
        ctx.lineTo(W + 20, H);
        ctx.closePath();
        ctx.fill();
        /* 丘陵边缘积色 */
        ctx.globalAlpha = alpha * 0.5;
        ctx.strokeStyle = '#6E8A5E';
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.restore();
      }
      hill(H * 0.74, 26, '#CBDCC0', 0.85, 0.6);
      hill(H * 0.80, 20, '#B4CDA6', 0.9, 2.1);
      hill(H * 0.86, 14, '#9DBC8C', 0.95, 3.4);
      /* 池塘 */
      var pond = ctx.createRadialGradient(W * 0.5, H * 0.93, 4, W * 0.5, H * 0.93, W * 0.55);
      pond.addColorStop(0, 'rgba(176,206,204,.9)');
      pond.addColorStop(1, 'rgba(176,206,204,0)');
      ctx.fillStyle = pond;
      ctx.beginPath(); ctx.ellipse(W * 0.5, H * 0.95, W * 0.46, H * 0.07, 0, 0, 6.2832); ctx.fill();
      /* 苇草 */
      var R2 = seededRand(21);
      ctx.strokeStyle = 'rgba(110,138,94,.55)';
      ctx.lineWidth = 1.2;
      for (var i = 0; i < 12; i++) {
        var bx = W * (0.04 + R2() * 0.92), by = H * 0.92;
        var hh = 22 + R2() * 26, bend = (R2() * 2 - 1) * 8;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + bend * 0.4, by - hh * 0.6, bx + bend, by - hh);
        ctx.stroke();
      }
      /* 飘着的蒲公英 */
      for (var k = 0; k < 7; k++) {
        var px2 = (W * (0.15 + (k * 0.131) % 0.8) + Math.sin(t * 0.5 + k) * 12);
        var py2 = H * 0.18 + ((k * 53) % (H * 0.45)) + Math.cos(t * 0.4 + k) * 8;
        ctx.fillStyle = 'rgba(255,255,255,.9)';
        ctx.beginPath(); ctx.arc(px2, py2, 1.6, 0, 6.2832); ctx.fill();
        ctx.strokeStyle = 'rgba(200,196,180,.45)';
        ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.moveTo(px2, py2); ctx.lineTo(px2 - 3, py2 + 5); ctx.stroke();
      }
    },
    slab: function (r, ctx, x, y, w, h, stone, o) {
      var seed = (o.seed || 1) * 37;
      var R = seededRand(seed);
      /* 一层由 2~4 块石头拼成，整体宽度 = 这一层的塔宽 */
      var n = Math.max(2, Math.min(4, Math.round(w / 78)));
      var gap = 2.2;
      var cw = (w - gap * (n - 1)) / n;
      ctx.save();
      for (var i = 0; i < n; i++) {
        var jitterW = cw * (0.86 + R() * 0.22);
        var sx = x + i * (cw + gap) + (cw - jitterW) * 0.5;
        var sy = y + (R() * 2 - 1) * h * 0.10;
        var sh = h * (0.80 + R() * 0.22);
        var pts = wobblePoints(sx, sy, jitterW, sh, Math.min(2.6, h * 0.18), seed + i * 13, 22);
        /* 水渍阴影 */
        ctx.fillStyle = 'rgba(122,110,92,.12)';
        wobblePath(ctx, wobblePoints(sx + 1, sy + 2.4, jitterW, sh, 2.2, seed + i * 7, 18));
        ctx.fill();
        wobblePath(ctx, pts);
        ctx.save();
        ctx.clip();
        watercolorWash(ctx, sx - 2, sy - 2, jitterW + 3, sh + 3, stone.top, stone.face[1], seed + i * 5);
        /* 石头自己的深浅：每块偏一点点 */
        ctx.globalAlpha = 0.42 + R() * 0.16;
        ctx.fillStyle = ['#93A886', '#B7A588', '#7E9478', '#C2AE86'][(o.seed + i) % 4];
        ctx.fillRect(sx - 2, sy - 2, jitterW + 4, sh + 4);
        /* 底部压一层苔色，石头才沉得住 */
        ctx.globalAlpha = 0.34;
        ctx.fillStyle = '#63755A';
        ctx.fillRect(sx - 2, sy + sh * 0.70, jitterW + 4, sh * 0.32);
        /* 高光用软渐变，不是一颗白蛋 */
        var hcx = sx + jitterW * 0.34, hcy = sy + sh * 0.30;
        var hg = ctx.createRadialGradient(hcx, hcy, 0, hcx, hcy, Math.max(10, jitterW * 0.55));
        hg.addColorStop(0, 'rgba(255,255,255,.42)');
        hg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = hg;
        ctx.fillRect(sx - 2, sy - 2, jitterW + 4, sh + 4);
        ctx.globalAlpha = 1;
        ctx.restore();
        ctx.strokeStyle = 'rgba(86,74,58,.50)';
        ctx.lineWidth = 1.1;
        wobblePath(ctx, pts);
        ctx.stroke();
        if (o.perfect && i === Math.floor(n / 2)) {
          ctx.strokeStyle = 'rgba(214,164,86,.85)';
          ctx.lineWidth = 2;
          ctx.stroke();
        }
      }
      if (o.char) {
        ctx.fillStyle = 'rgba(74,63,51,.80)';
        ctx.font = charFont(SKINS.tabikaeru, Math.max(8, h * 0.46));
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.char, x + w / 2, y + h * 0.54);
      }
      ctx.restore();
    },
    particle: function (ctx, p, a, r) {
      ctx.globalAlpha = a * 0.8;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.size * 0.9, p.size * 0.55, 0, 0, 6.2832);
      ctx.fill();
    }
  };

  /* ============ I. 手绘草图（本子上的铅笔稿） ============ */
  SKINS.handdrawn = {
    key: 'handdrawn', name: '手绘草图', sub: 'Sketchbook', font: SERIF, cloudStyle: 'sketch',
    guide: '#3E5F8A', line: 'rgba(70,70,70,.22)', text: '#2B2B2B', light: true,
    swatch: ['#FCFAF4', '#3E5F8A', '#C96A4B', '#9A9A9A'],
    mix: { base: '#FFFFFF', deep: '#CFC8B8', top: '#FFFFFF', glow: '#C96A4B', k: 0.22 },
    bg: function (r, ctx, chapter, layer) {
      var W = r.W, H = r.H;
      ctx.fillStyle = '#FCFAF4'; ctx.fillRect(0, 0, W, H);
      /* 方格纸 */
      ctx.strokeStyle = 'rgba(120,150,180,.16)';
      ctx.lineWidth = 1;
      for (var gx = 0; gx < W; gx += 24) {
        ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
      }
      for (var gy = 0; gy < H; gy += 24) {
        ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
      }
      /* 页边距红线 */
      ctx.strokeStyle = 'rgba(201,106,75,.30)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(W - 26, 0); ctx.lineTo(W - 26, H); ctx.stroke();
      /* 顶部胶带 */
      ctx.save();
      ctx.translate(W * 0.5, 0); ctx.rotate(-0.04);
      ctx.fillStyle = 'rgba(232,222,190,.75)';
      ctx.fillRect(-W * 0.22, -6, W * 0.44, 26);
      ctx.restore();
      /* 咖啡渍 */
      ctx.save();
      ctx.globalAlpha = 0.10;
      ctx.strokeStyle = '#8B5E3C'; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(W * 0.82, H * 0.16, 34, 0.3, 5.6); ctx.stroke();
      ctx.restore();
      /* 手写批注 */
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = '#3E5F8A';
      ctx.font = 'italic 13px ' + SERIF;
      ctx.textAlign = 'left';
      ctx.fillText('今天也要稳稳的', 18, H * 0.10);
      ctx.restore();
      /* 地平线：一条抖动的铅笔线 */
      var R = seededRand(11);
      ctx.strokeStyle = 'rgba(60,60,60,.45)';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(0, H * 0.84);
      for (var i = 1; i <= 14; i++) {
        ctx.lineTo(W * i / 14, H * 0.84 + (R() * 2 - 1) * 1.6);
      }
      ctx.stroke();
      /* 铅笔阴影排线 */
      hatchLines(ctx, W * 0.05, H * 0.86, W * 0.9, H * 0.12, 16, 'rgba(60,60,60,.10)', 5, -0.8);
    },
    slab: function (r, ctx, x, y, w, h, stone, o) {
      var seed = (o.seed || 1) * 53;
      var R = seededRand(seed);
      var n = Math.max(2, Math.min(3, Math.round(w / 92)));
      var gap = 3, cw = (w - gap * (n - 1)) / n;
      ctx.save();
      for (var i = 0; i < n; i++) {
        var bwid = cw * (0.92 + R() * 0.10);
        var bx = x + i * (cw + gap);
        var by = y + (R() * 2 - 1) * h * 0.06;
        var bh = h * (0.86 + R() * 0.12);
        var p1 = wobblePoints(bx, by, bwid, bh, 1.6, seed + i * 29, 26);
        var p2 = wobblePoints(bx + 0.9, by + 0.8, bwid, bh, 1.2, seed + i * 29 + 7, 26);
        wobblePath(ctx, p1);
        ctx.fillStyle = 'rgba(255,255,255,.62)';
        ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.globalAlpha = 0.17;
        ctx.fillStyle = i % 2 ? stone.face[1] : stone.face[0];
        ctx.fillRect(bx, by, bwid, bh);
        ctx.globalAlpha = 1;
        hatchLines(ctx, bx, by, bwid, bh, Math.max(3, Math.round(bwid / 10)), 'rgba(60,60,60,.26)', seed + i, -0.85);
        ctx.restore();
        ctx.strokeStyle = 'rgba(48,48,48,.52)';
        ctx.lineWidth = 1.5;
        wobblePath(ctx, p1); ctx.stroke();
        ctx.strokeStyle = 'rgba(48,48,48,.24)';
        ctx.lineWidth = 1;
        wobblePath(ctx, p2); ctx.stroke();
        /* 砖缝里的小裂纹 */
        if (R() > 0.55) {
          ctx.strokeStyle = 'rgba(48,48,48,.30)';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.moveTo(bx + bwid * 0.7, by + bh * 0.2);
          ctx.lineTo(bx + bwid * 0.62, by + bh * 0.5);
          ctx.lineTo(bx + bwid * 0.74, by + bh * 0.8);
          ctx.stroke();
        }
      }
      if (o.perfect) {
        ctx.strokeStyle = 'rgba(201,106,75,.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 3, y + h * 0.80);
        ctx.quadraticCurveTo(x + w * 0.5, y + h * 0.92, x + w - 3, y + h * 0.78);
        ctx.stroke();
      }
      if (o.char) {
        ctx.save();
        ctx.translate(x + w / 2, y + h * 0.50);
        ctx.rotate(((o.seed || 0) % 5 - 2) * 0.012);
        ctx.fillStyle = 'rgba(40,40,40,.86)';
        ctx.font = 'italic 700 ' + Math.max(8, h * 0.5) + 'px ' + SERIF;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(o.char, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    },
    particle: function (ctx, p, a, r) {
      ctx.globalAlpha = a * 0.75;
      ctx.strokeStyle = p.color; ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.vx * 0.02, p.y + p.vy * 0.02);
      ctx.stroke();
    }
  };

  /* ============ G. 立体塔（真 3D，WebGL） ============ */
  SKINS.dim3 = {
    key: 'dim3', haze: '14,16,24', name: '立体塔', sub: 'Real 3D', font: SANS, d3: true,
    guide: '#7DD3FC', line: 'rgba(160,200,255,.30)', text: '#EAF2FF',
    swatch: ['#0B0E14', '#7DD3FC', '#FFD45C', '#8B98B8'],
    mix: { base: '#4E6E92', deep: '#1B2534', top: '#E8F1FF', glow: '#7DD3FC', k: 0.45 }
  };


  /* ===== 十套画风各自一张专属场景（js/scenes.js） =====
   * 这里只做接线：皮肤 → 场景painter。场景自己处理高度视差，
   * 所以标 noAutoParallax，renderer 不再在外面叠一层缩放。
   * 以前这里用一个通用 landscape() 把九套画风自己的 bg 全盖掉了，
   * 结果每套画风都是同一张山，只是换了颜色 —— 已删掉。 */
  var SCENES = root.SCENES || {};
  Object.keys(SCENES).forEach(function (k) {
    if (!SKINS[k]) return;
    SKINS[k].bg = function (r, ctx, chapter) {
      SCENES[k].paint(r, ctx, chapter, r.altitude || 0);
    };
    SKINS[k].noAutoParallax = true;
    SKINS[k].light = !!SCENES[k].light;
    SKINS[k].haze = SCENES[k].haze;
    SKINS[k].cloudStyle = SCENES[k].cloudStyle || 'blob';
    SKINS[k].scene = SCENES[k];
  });

  /* 首页背景：同一张场景画在 alt=0 的城市地面高度 */
  root.skinHomeBackdrop = function (r, ctx, skinKey) {
    var sc = SCENES[skinKey || 'stone'];
    if (!sc) return;
    sc.paint(r, ctx, null, 0);
  };

  root.SKINS = SKINS;
  root.SKIN_ORDER = ['stone', 'tabikaeru', 'handdrawn', 'pixel', 'dim3', 'neon', 'paper', 'plush', 'stele', 'site'];
})(typeof self !== 'undefined' ? self : this);
