/* 稳住别歪 · 结算分享图（canvas 生成，不依赖服务端）
 * 文案口径：一张图两个百分比 —— 打败全国多少、在当前段位内超过多少
 * 数据来源：SteadyRanks.percentBelow / percentInTier（内置人群分布，上线后按真实总榜替换）
 *
 * 分享图跟着当前画风走：以前不管选哪套画风，分享出来都是同一张深紫卡，
 * 和界面完全不是一套东西。现在每套画风有自己的底、自己的框、自己的字。
 */
(function (root) {
  /* 0% 在图上像 bug：不足 1% 就写 <1% */
  function pctText(v) { return v <= 0 ? '<1' : String(v); }
  'use strict';

  var W = 750, H = 1200;

  var SANS = '"PingFang SC","Noto Sans SC","Microsoft YaHei",sans-serif';
  var SERIF = '"Noto Serif SC","Songti SC","SimSun",serif';
  var MONO = '"Courier New","Noto Sans Mono",monospace';

  /* 每套画风一套分享图配色：底、卡面、线、强调、正文、次文、字体、圆角、装饰 */
  var PALETTE = {
    stone: { bg: ['#141126', '#1b1730', '#241a05'], card: 'rgba(255,255,255,0.045)', line: 'rgba(255,255,255,0.10)', accent: '#ffb648', accent2: '#6ff2d0', ink: '#f6f4ff', dim: 'rgba(246,244,255,.62)', font: SANS, radius: 26, deco: 'grid' },
    tabikaeru: { bg: ['#eaf1e6', '#e2eddf', '#d7e6d3'], card: 'rgba(255,255,255,0.86)', line: 'rgba(74,102,84,0.30)', accent: '#3f7d5c', accent2: '#c9704f', ink: '#26382d', dim: 'rgba(38,56,45,.62)', font: SERIF, radius: 30, deco: 'watercolor', light: true },
    handdrawn: { bg: ['#fbf7ec', '#fbf7ec', '#f6efe0'], card: '#ffffff', line: '#1b1b1b', accent: '#b8860b', accent2: '#a8341f', ink: '#1b1b1b', dim: '#4a4a4a', font: SERIF, radius: 0, deco: 'paper-grid', frame: 2, light: true },
    pixel: { bg: ['#0d0b22', '#151033', '#241a4d'], card: '#181433', line: '#05050a', accent: '#ffcd38', accent2: '#29adff', ink: '#f4f4ff', dim: 'rgba(244,244,255,.6)', font: MONO, radius: 0, deco: 'scanline', frame: 4 },
    dim3: { bg: ['#0b1220', '#122036', '#1b3350'], card: 'rgba(125,211,252,0.10)', line: 'rgba(125,211,252,0.28)', accent: '#7dd3fc', accent2: '#ffd45c', ink: '#eaf2ff', dim: 'rgba(234,242,255,.6)', font: SANS, radius: 18, deco: 'perspective' },
    neon: { bg: ['#07061a', '#120c2e', '#2a0a3a'], card: 'rgba(34,211,238,0.08)', line: 'rgba(255,46,136,0.42)', accent: '#ff2e88', accent2: '#22d3ee', ink: '#eafbff', dim: 'rgba(234,251,255,.6)', font: SANS, radius: 14, deco: 'rain' },
    paper: { bg: ['#f6efe2', '#f1e4cd', '#e8d9be'], card: '#fffdf8', line: '#d9c9ae', accent: '#c2451d', accent2: '#2e4057', ink: '#2b2620', dim: 'rgba(43,38,32,.62)', font: SERIF, radius: 5, deco: 'paper', light: true },
    plush: { bg: ['#fff3ec', '#ffe6da', '#ffd6c8'], card: '#fffdf9', line: '#f2d9c9', accent: '#d9573e', accent2: '#2f8f74', ink: '#4a3b32', dim: 'rgba(74,59,50,.62)', font: SANS, radius: 40, deco: 'plush', light: true },
    stele: { bg: ['#f2e9d8', '#eadfc9', '#e0d3b6'], card: '#fbf5e9', line: '#b9a684', accent: '#8c2f1f', accent2: '#3f5c52', ink: '#1c1a17', dim: 'rgba(28,26,23,.6)', font: SERIF, radius: 3, deco: 'rubbing', light: true },
    site: { bg: ['#14171c', '#1c2026', '#2a2f38'], card: 'rgba(255,255,255,0.06)', line: 'rgba(255,255,255,0.16)', accent: '#ffb020', accent2: '#9fb0bb', ink: '#e8e4dc', dim: 'rgba(232,228,220,.58)', font: SANS, radius: 8, deco: 'hazard' }
  };

  function roundRect(ctx, x, y, w, h, r) {
    r = Math.max(0, r);
    if (!r) { ctx.beginPath(); ctx.rect(x, y, w, h); return; }
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function seedRand(seed) {
    var s = seed || 1;
    return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  }

  /* 画风装饰：每套画风自己的底纹，不是同一张网格换颜色 */
  function deco(ctx, p, alt) {
    var R = seedRand(17);
    ctx.save();
    if (p.deco === 'grid') {
      ctx.strokeStyle = 'rgba(255,255,255,0.045)'; ctx.lineWidth = 1;
      for (var y = 80; y < H; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    } else if (p.deco === 'paper-grid') {
      ctx.strokeStyle = 'rgba(120,150,190,0.28)'; ctx.lineWidth = 1;
      for (var gx = 0; gx < W; gx += 30) { ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke(); }
      for (var gy = 0; gy < H; gy += 30) { ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke(); }
      ctx.strokeStyle = 'rgba(214,120,120,0.55)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(42, 0); ctx.lineTo(42, H); ctx.stroke();
    } else if (p.deco === 'watercolor') {
      for (var i = 0; i < 8; i++) {
        var cx = R() * W, cy = R() * H, cr = 120 + R() * 180;
        var g = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr);
        g.addColorStop(0, 'rgba(140,190,150,0.16)');
        g.addColorStop(1, 'rgba(140,190,150,0)');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
    } else if (p.deco === 'scanline') {
      ctx.globalAlpha = 0.18; ctx.fillStyle = '#000';
      for (var sy = 0; sy < H; sy += 4) ctx.fillRect(0, sy, W, 2);
      ctx.globalAlpha = 1;
    } else if (p.deco === 'perspective') {
      ctx.strokeStyle = 'rgba(125,211,252,0.14)'; ctx.lineWidth = 1;
      for (var k = -6; k <= 6; k++) { ctx.beginPath(); ctx.moveTo(W / 2 + k * 26, H); ctx.lineTo(W / 2 + k * 4, H * 0.42); ctx.stroke(); }
      for (var d = 1; d <= 10; d++) {
        var yy = H * 0.42 + Math.pow(d / 10, 2.1) * H * 0.58;
        ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(W, yy); ctx.stroke();
      }
    } else if (p.deco === 'rain') {
      ctx.strokeStyle = 'rgba(180,230,255,0.20)'; ctx.lineWidth = 2;
      for (var r2 = 0; r2 < 90; r2++) {
        var rx = R() * W, ry = R() * H;
        ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 10, ry + 30); ctx.stroke();
      }
    } else if (p.deco === 'paper') {
      ctx.strokeStyle = 'rgba(138,122,94,0.10)'; ctx.lineWidth = 1;
      for (var f = 0; f < 160; f++) {
        var fx = R() * W, fy = R() * H;
        ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx + 10 + R() * 18, fy + (R() - 0.5) * 4); ctx.stroke();
      }
    } else if (p.deco === 'plush') {
      for (var c2 = 0; c2 < 10; c2++) {
        var px2 = R() * W, py2 = R() * H, pr = 50 + R() * 90;
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath(); ctx.arc(px2, py2, pr, 0, 6.2832); ctx.fill();
      }
    } else if (p.deco === 'rubbing') {
      ctx.strokeStyle = 'rgba(28,26,23,0.10)'; ctx.lineWidth = 1;
      for (var v = 1; v < 10; v++) { ctx.beginPath(); ctx.moveTo((W / 10) * v, 0); ctx.lineTo((W / 10) * v, H); ctx.stroke(); }
      for (var h2 = 0; h2 < 120; h2++) {
        var hx = R() * W, hy = R() * H;
        ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + (R() - 0.5) * 22, hy + (R() - 0.5) * 5); ctx.stroke();
      }
    } else if (p.deco === 'hazard') {
      ctx.globalAlpha = 0.14; ctx.strokeStyle = '#ffb020'; ctx.lineWidth = 6;
      for (var s2 = -H; s2 < W; s2 += 64) {
        ctx.beginPath(); ctx.moveTo(s2, H); ctx.lineTo(s2 + H * 0.35, H - H * 0.35); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }

  function draw(canvas, data, iconImg) {
    var ctx = canvas.getContext('2d');
    canvas.width = W; canvas.height = H;
    var p = PALETTE[data && data.skin] || PALETTE.stone;
    var light = !!p.light;

    /* 底 */
    var g = ctx.createLinearGradient(0, 0, W * 0.4, H);
    g.addColorStop(0, p.bg[0]);
    g.addColorStop(0.55, p.bg[1]);
    g.addColorStop(1, p.bg[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    deco(ctx, p);

    /* 顶部辉光 */
    var rg = ctx.createRadialGradient(W / 2, 300, 40, W / 2, 300, 420);
    rg.addColorStop(0, light ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.10)');
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = rg; ctx.fillRect(0, 0, W, 820);

    /* 卡面 */
    ctx.fillStyle = p.card;
    roundRect(ctx, 48, 96, W - 96, H - 260, p.radius); ctx.fill();
    ctx.strokeStyle = p.line;
    ctx.lineWidth = p.frame || 2;
    roundRect(ctx, 48, 96, W - 96, H - 260, p.radius); ctx.stroke();
    /* 手绘/像素：再加一层错位硬边，像盖的章 */
    if (p.frame) {
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = p.line;
      ctx.lineWidth = p.frame;
      roundRect(ctx, 54, 102, W - 108, H - 272, p.radius); ctx.stroke();
      ctx.restore();
    }

    ctx.textAlign = 'center';

    /* 眉题 */
    ctx.fillStyle = p.dim;
    ctx.font = '600 26px ' + p.font;
    ctx.fillText('我这一手，稳住了', W / 2, 172);

    /* 段位图标 */
    if (iconImg && iconImg.complete && iconImg.naturalWidth) {
      var iw = 168, ix = (W - iw) / 2;
      ctx.drawImage(iconImg, ix, 218, iw, iw);
    }

    /* 段位 / 名次 */
    ctx.fillStyle = p.accent;
    ctx.font = '800 40px ' + p.font;
    ctx.fillText(data.label, W / 2, 434);

    /* 两个百分比 */
    ctx.fillStyle = p.ink;
    ctx.font = '800 46px ' + p.font;
    ctx.fillText('打败了全国 ' + pctText(data.percents.national) + '% 的玩家', W / 2, 528);

    ctx.fillStyle = p.accent2;
    ctx.font = '700 34px ' + p.font;
    ctx.fillText('「' + data.tierName + '」段位内超过 ' + data.percents.inTier + '% 的人', W / 2, 588);

    /* 主数据 */
    var rows = [
      ['叠到', data.layer + ' 层'],
      ['最高连击', data.combo + ' 连'],
      ['本局得分', String(data.score)]
    ];
    var boxW = 190, gap = 24, startX = (W - (boxW * 3 + gap * 2)) / 2;
    for (var i = 0; i < rows.length; i++) {
      var x = startX + i * (boxW + gap);
      ctx.fillStyle = light ? 'rgba(0,0,0,0.045)' : 'rgba(255,255,255,0.06)';
      roundRect(ctx, x, 650, boxW, 132, Math.max(2, p.radius * 0.7)); ctx.fill();
      ctx.strokeStyle = p.line; ctx.lineWidth = 1;
      roundRect(ctx, x, 650, boxW, 132, Math.max(2, p.radius * 0.7)); ctx.stroke();
      ctx.fillStyle = p.dim;
      ctx.font = '600 22px ' + p.font;
      ctx.fillText(rows[i][0], x + boxW / 2, 696);
      ctx.fillStyle = p.accent;
      ctx.font = '800 34px ' + p.font;
      ctx.fillText(rows[i][1], x + boxW / 2, 750);
    }

    /* 碑文 */
    if (data.epitaph) {
      ctx.fillStyle = light ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.07)';
      roundRect(ctx, 78, 822, W - 156, 192, Math.max(2, p.radius * 0.7)); ctx.fill();
      ctx.fillStyle = p.ink;
      ctx.font = '400 27px ' + p.font;
      wrapText(ctx, data.epitaph, W / 2, 878, W - 190, 40, 4);
    }

    /* 底部 */
    ctx.fillStyle = p.accent;
    ctx.font = '800 30px ' + p.font;
    ctx.fillText(data.footer || '稳住别歪 · 你能叠到几层？', W / 2, H - 132);
    ctx.fillStyle = p.dim;
    ctx.font = '500 22px ' + p.font;
    ctx.fillText('来 TapTap 搜「稳住别歪」试试你的手', W / 2, H - 84);

    return canvas;
  }

  function wrapText(ctx, text, cx, y, maxW, lineH, maxLines) {
    var line = '', lines = [];
    for (var i = 0; i < text.length; i++) {
      var test = line + text[i];
      if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = text[i]; }
      else line = test;
    }
    if (line) lines.push(line);
    lines = lines.slice(0, maxLines || 99);
    for (var k = 0; k < lines.length; k++) ctx.fillText(lines[k], cx, y + k * lineH);
    return lines.length;
  }

  root.ShareCard = { draw: draw, W: W, H: H, PALETTE: PALETTE };
})(typeof self !== 'undefined' ? self : this);
