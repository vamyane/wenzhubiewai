/* 稳住别歪 · Canvas 渲染层（2.5D 重构版）
 * 纯 Canvas 2D：塔块 = 有厚度的立体石板（顶面高光 + 侧面进深 + 接触阴影 + 刻字凹刻），
 * 背景按章节换景（市井灯笼 / 霓虹网格 / 云端云层 / 深空星云 / 神话云纹）。
 */
(function (root) {
  'use strict';

  var CONFIG = root.GameConfig;
  var TAU = Math.PI * 2;

  function lerp(a, b, t) { return a + (b - a) * t; }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function rgba(hex, a) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  /* 简单可复现随机：同一层永远同一纹理，不会闪 */
  function rnd(seed) {
    var x = Math.sin(seed * 12.9898) * 43758.5453;
    return x - Math.floor(x);
  }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, Math.abs(w) / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  /* 一章节一套石材：face 主面、top 顶面、side 侧面、edge 勾边、ink 刻字 */
  var STONE = {
    street: { face: ['#ffd97a', '#f2a13c'], top: '#ffeeb6', side: '#c2741f', edge: '#8a4d10', ink: '#5c3410', glow: '#ffb648' },
    neon:   { face: ['#8ff4ff', '#3aa8f2'], top: '#d8fbff', side: '#1d6ba8', edge: '#0d3f66', ink: '#062a45', glow: '#7af0ff' },
    sky:    { face: ['#d8fff2', '#69dcbf'], top: '#f2fffb', side: '#2f9a83', edge: '#186354', ink: '#0f4038', glow: '#8affd1' },
    space:  { face: ['#dcd0ff', '#8b6ef0'], top: '#f0e9ff', side: '#5a3fbd', edge: '#331f7a', ink: '#251453', glow: '#b388ff' },
    myth:   { face: ['#ffeab0', '#e5b23f'], top: '#fff6d0', side: '#a87a1c', edge: '#6d4b08', ink: '#4a3006', glow: '#ffd700' }
  };

  function mix(a, b, t) {
    function p(h) { h = h.replace('#',''); if (h.length===3) h=h[0]+h[0]+h[1]+h[1]+h[2]+h[2];
      var n=parseInt(h,16); return [(n>>16)&255,(n>>8)&255,n&255]; }
    var x=p(a), y=p(b), o='#';
    for (var i=0;i<3;i++){ var v=Math.round(x[i]+(y[i]-x[i])*t).toString(16); o+= v.length<2?'0'+v:v; }
    return o;
  }

  function Renderer(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.W = 0; this.H = 0;
    this.anchor = 0.64;
    this.anchorSmooth = null;
    this.shake = 0;
    this.particles = [];
    this.rings = [];
    this.flash = 0;
    this.floatTexts = [];
    this.stars = null;
    this.t = 0;
    this.d3 = (root.Dim3) ? new root.Dim3(this.canvas) : null;
    this.resize();
  }

  Renderer.prototype.resize = function () {
    var rect = this.canvas.getBoundingClientRect();
    this.W = Math.max(240, rect.width || window.innerWidth);
    this.H = Math.max(320, rect.height || window.innerHeight);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.canvas.width = Math.round(this.W * this.dpr);
    this.canvas.height = Math.round(this.H * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.baseY = Math.round(this.H - Math.max(126, this.H * 0.15));  // 底座留出道具条空间
    this.blockH = clamp(this.H * 0.056, 24, 46);
    this.blockHNominal = this.blockH;
    this.stars = null;
    if (this.d3) this.d3.resize();
  };

  Renderer.prototype._ensureStars = function () {
    if (this.stars) return;
    var arr = [];
    for (var i = 0; i < 54; i++) {
      arr.push({ x: rnd(i * 3.1), y: rnd(i * 7.7), r: 0.5 + rnd(i * 2.3) * 1.7, sp: 0.1 + rnd(i * 5.5) * 0.5, ph: rnd(i) * TAU });
    }
    this.stars = arr;
  };

  Renderer.prototype.setChapter = function (key) { this.chapterKey = key; };

  /* 换皮肤：只换画法，不动玩法 */
  /* 皮肤把自己的一套色揉进章节色：章节该有的变化还在，但一眼能看出是哪套画风 */
  Renderer.prototype._tint = function (st) {
    var s = this.skin;
    if (!st || !s || !s.mix) return st;
    var m = s.mix;
    return {
      face: [mix(st.face[0], m.base, m.k), mix(st.face[1], m.base, m.k)],
      top: mix(st.top, m.top || '#ffffff', m.k * 0.55),
      side: mix(st.side, m.deep || m.base, m.k * 0.8),
      edge: st.edge,
      ink: st.ink,
      glow: mix(st.glow, m.glow || st.glow, m.k * 0.7)
    };
  };

  Renderer.prototype.setSkin = function (key) {
    this.skinKey = key || 'stone';
    this.skin = (root.SKINS && root.SKINS[this.skinKey]) || null;
    if (this.d3) this.d3.setVisible(!!(this.skin && this.skin.d3 && this.d3.ok));
    return this.skin;
  };

  /* 3D 版：塔交给 WebGL，2D 画布只留特效与提示 */
  Renderer.prototype._frame3d = function (dt, game, chapter) {
    var ctx = this.ctx, W = this.W, H = this.H;
    ctx.clearRect(0, 0, W, H);
    if (!this.d3 || !this.d3.ok) { this.drawBackground(chapter, game ? game.layer : 0, 0, game ? game.layer : 0); return; }
    this.altitude = game ? game.layer : 0;

    var blocks = [], i, blk, cols;
    if (game) {
      for (i = 0; i < game.blocks.length; i++) {
        blk = game.blocks[i];
        cols = this._tint(STONE[blk.chapter] || STONE[chapter.key] || STONE.street);
        blocks.push({ x: blk.x, w: blk.w, color: root.dim3hex(cols.face[1]) });
      }
    }
    var st = this._tint(STONE[chapter.key] || STONE.street);
    var view = { blocks: blocks, t: this.t };
    if (game && (game.status === 'ready' || game.status === 'playing')) {
      var n = blocks.length;
      view.guide = { x: game.swingX(), w: game.width, y: n, color: root.dim3hex(this._uiGuide()) };
      view.moving = { x: game.swingX(), w: game.width, y: n + 1.05, color: root.dim3hex(st.face[1]) };
    }
    this.d3.render(view);

    /* 落地评价、连击这些还是 2D 画在塔上面 */
    this.drawEffects(ctx, dt);

    if (this.flash > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.flash * 0.45;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      this.flash *= Math.pow(0.02, dt);
    }
  };
  Renderer.prototype._uiGuide = function () { return (this.skin && this.skin.guide) || '#6ff2d0'; };
  Renderer.prototype._uiLine = function () { return (this.skin && this.skin.line) || 'rgba(255,255,255,.26)'; };

  /* ---------------- 特效接口（main.js 用） ---------------- */
  Renderer.prototype.burst = function (px, py, color, count, spread) {
    for (var i = 0; i < (count || 12); i++) {
      var a = Math.random() * TAU;
      var sp = (Math.random() * 0.6 + 0.4) * (spread || 220);
      this.particles.push({
        x: px, y: py, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80,
        life: 0.45 + Math.random() * 0.5, age: 0,
        size: 1.6 + Math.random() * 3, color: color, gravity: 620
      });
    }
  };

  /* 落地尘土：横向散开的细屑，比重力粒子更"实" */
  Renderer.prototype.dust = function (px, py, color) {
    for (var i = 0; i < 10; i++) {
      var dir = i % 2 ? 1 : -1;
      this.particles.push({
        x: px + (Math.random() - 0.5) * 30, y: py,
        vx: dir * (40 + Math.random() * 150), vy: -10 - Math.random() * 60,
        life: 0.3 + Math.random() * 0.3, age: 0,
        size: 1.5 + Math.random() * 2.5, color: color, gravity: 260
      });
    }
  };

  Renderer.prototype.ring = function (px, py, color) { this.rings.push({ x: px, y: py, r: 6, age: 0, life: 0.5, color: color }); };
  Renderer.prototype.floatText = function (px, py, text, color) {
    /* 同时在屏的浮动字最多 3 条，多了挤在一起反而看不清 */
    if (this.floatTexts.length >= 3) this.floatTexts.shift();
    this.floatTexts.push({ x: px, y: py, text: text, age: 0, life: 0.9, color: color || '#fff' });
  };
  Renderer.prototype.hit = function (strength) { this.shake = Math.min(14, (this.shake || 0) + (strength || 5)); };
  Renderer.prototype.collapseFx = function () { this.flash = 1; this.hit(13); };

  /* ---------------- 背景：每章一套景 ---------------- */
  /* 真像素化：整屏先按 1/PX 分辨率采样，再用最近邻放大回去。
     这是开源像素引擎的常规做法（低分辨率帧缓冲 + 整数放大），不是画几条竖线冒充像素。 */
  Renderer.prototype._pixelate = function () {
    var PX = this.pxScale || 3;
    var cv0 = this.canvas, ctx = this.ctx;
    var cw = cv0.width, ch = cv0.height;                 // 设备像素
    var ratio = this.W > 0 ? cw / this.W : 1;
    var pxDev = Math.max(1, Math.round(PX * ratio));
    var sw = Math.max(1, Math.round(cw / pxDev)), sh = Math.max(1, Math.round(ch / pxDev));
    var cv = this._pxCanvas || (this._pxCanvas = document.createElement('canvas'));
    if (cv.width !== sw || cv.height !== sh) { cv.width = sw; cv.height = sh; }
    var c = cv.getContext('2d');
    c.imageSmoothingEnabled = true;
    c.clearRect(0, 0, sw, sh);
    c.drawImage(cv0, 0, 0, cw, ch, 0, 0, sw, sh);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, cw, ch);
    ctx.drawImage(cv, 0, 0, sw, sh, 0, 0, sw * pxDev, sh * pxDev);
    ctx.restore();
  };

  /* 高空空气透视 + 云层：云是固定海拔上的物体，镜头越高它越往下跑，地面被雾吞掉 */
  Renderer.prototype._aerial = function (ctx, chapter, altitude) {
    var W = this.W, H = this.H, sk = this.skin || {}, t = this.t;
    var k = Math.max(0, Math.min(1, altitude / 54));
    var px = this.blockH || 24;
    var light = !!sk.light;
    var haze = sk.haze || (light ? '226,218,198' : '18,20,32');
    var hazeMax = light ? 0.42 : 0.78;

    /* 底部：地面沉进空气里 */
    var g = ctx.createLinearGradient(0, H * (0.42 + 0.18 * (1 - k)), 0, H);
    g.addColorStop(0, 'rgba(' + haze + ',0)');
    g.addColorStop(0.55, 'rgba(' + haze + ',' + (0.16 + hazeMax * 0.6 * k).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + haze + ',' + (Math.min(hazeMax, 0.3 + hazeMax * 0.8 * k)).toFixed(3) + ')');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);

    /* 世界里的云：按海拔固定，越高越往下走 */
    var style = sk.cloudStyle || 'blob';
    for (var i = 0; style !== 'none' && i < 9; i++) {
      var altC = 7 + i * 6;
      var y = H * 0.52 + (altitude - altC) * px * 1.7;
      if (y < -140 || y > H + 140) continue;
      var cx = ((i * 0.618 + 0.17) % 1) * W + Math.sin(t * 0.12 + i) * 12;
      var cw = W * (0.22 + ((i * 37) % 10) / 40);
      var chh = Math.max(16, px * (0.9 + ((i * 13) % 7) / 9));
      var fade = 1 - Math.min(1, Math.abs(y - H * 0.5) / (H * 0.75));
      var a = (0.16 + 0.22 * k) * Math.max(0.15, fade);
      if (style === 'pixel') {
        var b = Math.max(3, Math.round(chh / 6) * 3);
        ctx.save();
        ctx.globalAlpha = Math.min(0.5, a * 1.2);
        ctx.fillStyle = light ? '#FFFFFF' : 'rgba(255,255,255,.85)';
        for (var q = 0; q < 3; q++) {
          ctx.fillRect(Math.round((cx - cw / 2 + q * cw / 5) / 3) * 3, Math.round(y / 3) * 3 + (q === 1 ? -b : 0),
            Math.round(cw / 2.4 / 3) * 3, b);
        }
        ctx.restore();
      } else if (style === 'sketch') {
        ctx.save();
        ctx.globalAlpha = a * 0.9;
        ctx.strokeStyle = light ? 'rgba(70,70,70,.5)' : 'rgba(255,255,255,.55)';
        ctx.lineWidth = 1.4;
        for (var n = 0; n < 3; n++) {
          ctx.beginPath();
          ctx.ellipse(cx - cw * 0.22 + n * cw * 0.22, y + (n % 2) * chh * 0.18, cw * 0.24, chh * 0.5, 0, 0, 6.2832);
          ctx.stroke();
        }
        ctx.restore();
      } else {
        var rg = ctx.createRadialGradient(cx, y, 0, cx, y, cw * 0.42);
        rg.addColorStop(0, 'rgba(255,255,255,' + a.toFixed(3) + ')');
        rg.addColorStop(0.6, 'rgba(255,255,255,' + (a * 0.45).toFixed(3) + ')');
        rg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.save();
        ctx.translate(cx, y);
        ctx.scale(1.9, 1);
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(0, 0, cw * 0.42, 0, 6.2832); ctx.fill();
        ctx.restore();
      }
    }

    /* 低空才看得到的鸟 */
    if (altitude < 9) {
      ctx.save();
      ctx.globalAlpha = (1 - altitude / 9) * 0.5;
      ctx.strokeStyle = light ? 'rgba(60,58,52,.75)' : 'rgba(226,232,255,.7)';
      ctx.lineWidth = 1.3;
      for (var bI = 0; bI < 3; bI++) {
        var bx = W * (0.2 + 0.28 * bI) + Math.sin(t * 0.5 + bI * 2) * 22;
        var by = H * 0.2 + Math.cos(t * 0.4 + bI) * 10;
        ctx.beginPath();
        ctx.moveTo(bx - 6, by); ctx.quadraticCurveTo(bx - 2, by - 4, bx, by);
        ctx.quadraticCurveTo(bx + 2, by - 4, bx + 6, by);
        ctx.stroke();
      }
      ctx.restore();
    }
  };

  Renderer.prototype.drawBackground = function (chapter, layer, camShift, altitude) {
    var ctx = this.ctx, W = this.W, H = this.H, t = this.t;
    if (this.skin && this.skin.bg) {
      /* 场景自己算高度视差（noAutoParallax），这里不再叠外面那层缩放，
         否则两套变换叠一起，地面物会跟着塔一起放大、越往上越糊 */
      var shift = camShift || 0;
      ctx.save();
      if (!this.skin.noAutoParallax) {
        var kk = Math.max(0, Math.min(0.42, (altitude || 0) * 0.0075));
        var sq = 1 - kk;
        if (this.skin.pixelArt) {
          shift = Math.round(shift / 4) * 4;
          sq = Math.round(sq * 16) / 16;
        }
        ctx.translate(0, shift * 0.52);
        ctx.translate(0, H * (1 - sq));
        ctx.scale(1, sq);
      }
      this.skin.bg(this, ctx, chapter, layer);
      ctx.restore();
      this._aerial(ctx, chapter, altitude || 0);
      var vg = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.34, W * 0.5, H * 0.5, Math.max(W, H) * 0.8);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, this.skin.light ? 'rgba(60,44,28,.22)' : 'rgba(0,0,0,.55)');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      this._horizon(chapter);
      return;
    }
    var g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, chapter.bg[0]);
    g.addColorStop(0.55, chapter.bg[1]);
    g.addColorStop(1, '#0a0812');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    /* 地平线方向的章节色雾 */
    var haze = ctx.createRadialGradient(W * 0.5, H * 0.78, 0, W * 0.5, H * 0.78, H * 0.62);
    haze.addColorStop(0, rgba(chapter.accent, 0.16));
    haze.addColorStop(1, rgba(chapter.accent, 0));
    ctx.fillStyle = haze;
    ctx.fillRect(0, 0, W, H);

    var key = chapter.key;
    if (key === 'street') this.sceneStreet(chapter, layer);
    else if (key === 'neon') this.sceneNeon(chapter, layer);
    else if (key === 'sky') this.sceneSky(chapter, layer);
    else if (key === 'space') this.sceneSpace(chapter, layer);
    else this.sceneMyth(chapter, layer);

    /* 暗角，把视线收到塔上 */
    var vig = ctx.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.32, W * 0.5, H * 0.5, Math.max(W, H) * 0.78);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,.55)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, W, H);
    this._horizon(chapter);
  };

  /* 章节交接处的水平辉光，塔每过 10 层会往上爬 */
  Renderer.prototype._horizon = function (chapter) {
    var ctx = this.ctx, W = this.W, H = this.H;
    ctx.save();
    ctx.globalAlpha = 0.5;
    var lg = ctx.createLinearGradient(0, H * 0.86, 0, H);
    lg.addColorStop(0, rgba(chapter.accent, 0));
    lg.addColorStop(1, rgba(chapter.accent, 0.22));
    ctx.fillStyle = lg;
    ctx.fillRect(0, H * 0.86, W, H * 0.14);
    ctx.restore();
  };

  Renderer.prototype.sceneStreet = function (chapter, layer) {
    var ctx = this.ctx, W = this.W, H = this.H, t = this.t;
    /* 远处屋脊剪影 */
    ctx.save();
    ctx.fillStyle = 'rgba(10,8,16,.72)';
    var base = H * 0.87;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (var i = 0; i <= 6; i++) {
      var x = (i / 6) * W;
      var hh = 26 + (i % 3) * 16;
      ctx.lineTo(x - W * 0.06, base);
      ctx.lineTo(x, base - hh);
      ctx.lineTo(x + W * 0.05, base);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    /* 灯笼：缓慢上浮的光点 + 光晕 */
    for (var k = 0; k < 7; k++) {
      var px = (rnd(k * 3.7) * W + t * (8 + k * 3)) % (W + 80) - 40;
      var py = H * 0.22 + rnd(k * 5.1) * H * 0.5 - (t * 6 % 40);
      var r = 4 + rnd(k) * 3;
      var gl = ctx.createRadialGradient(px, py, 0, px, py, r * 6);
      gl.addColorStop(0, 'rgba(255,196,96,.55)');
      gl.addColorStop(1, 'rgba(255,150,60,0)');
      ctx.fillStyle = gl;
      ctx.beginPath(); ctx.arc(px, py, r * 6, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,224,138,.9)';
      ctx.beginPath(); ctx.arc(px, py, r * 0.6, 0, TAU); ctx.fill();
    }
  };

  Renderer.prototype.sceneNeon = function (chapter, layer) {
    var ctx = this.ctx, W = this.W, H = this.H, t = this.t;
    var y0 = H * 0.74;
    ctx.save();
    ctx.strokeStyle = 'rgba(122,240,255,.16)';
    ctx.lineWidth = 1;
    for (var i = -6; i <= 6; i++) {
      ctx.beginPath();
      ctx.moveTo(W * 0.5 + i * 14, y0);
      ctx.lineTo(W * 0.5 + i * W * 0.22, H);
      ctx.stroke();
    }
    for (var j = 1; j <= 7; j++) {
      var y = y0 + Math.pow(j / 7, 1.8) * (H - y0);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.restore();

    /* 霓虹竖条 */
    for (var k = 0; k < 5; k++) {
      var x = W * (0.1 + k * 0.2) + Math.sin(t * 0.3 + k) * 4;
      var hgt = H * (0.1 + rnd(k * 2.9) * 0.12);
      var grd = ctx.createLinearGradient(0, y0 - hgt, 0, y0);
      grd.addColorStop(0, 'rgba(255,79,163,0)');
      grd.addColorStop(1, 'rgba(255,79,163,.45)');
      ctx.fillStyle = grd;
      ctx.fillRect(x - 1.5, y0 - hgt, 3, hgt);
    }
    /* 扫描线 */
    ctx.save();
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = '#ffffff';
    for (var s = 0; s < H; s += 4) ctx.fillRect(0, s, W, 1);
    ctx.restore();
  };

  Renderer.prototype.sceneSky = function (chapter, layer) {
    var ctx = this.ctx, W = this.W, H = this.H, t = this.t;
    for (var k = 0; k < 5; k++) {
      var speed = 6 + k * 5;
      var cx = ((rnd(k * 4.3) * W + t * speed) % (W + 220)) - 110;
      var cy = H * (0.18 + rnd(k * 2.1) * 0.5);
      var rw = 60 + rnd(k * 6.2) * 70;
      var rh = 16 + rnd(k * 1.7) * 12;
      var cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rw);
      cg.addColorStop(0, 'rgba(214,255,246,.16)');
      cg.addColorStop(1, 'rgba(214,255,246,0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, 0, 0, TAU);
      ctx.fill();
    }
    var moon = ctx.createRadialGradient(W * 0.78, H * 0.16, 0, W * 0.78, H * 0.16, 60);
    moon.addColorStop(0, 'rgba(255,255,255,.35)');
    moon.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = moon;
    ctx.beginPath(); ctx.arc(W * 0.78, H * 0.16, 60, 0, TAU); ctx.fill();
  };

  Renderer.prototype.sceneSpace = function (chapter, layer) {
    var ctx = this.ctx, W = this.W, H = this.H, t = this.t;
    this._ensureStars();
    var i, s;
    for (i = 0; i < this.stars.length; i++) {
      s = this.stars[i];
      var yy = (s.y + t * s.sp * 0.01) % 1;
      ctx.save();
      ctx.globalAlpha = 0.25 + 0.45 * Math.abs(Math.sin(t * 0.8 + s.ph));
      ctx.fillStyle = i % 7 === 0 ? chapter.accent : '#ffffff';
      ctx.beginPath(); ctx.arc(s.x * W, yy * H, s.r, 0, TAU); ctx.fill();
      ctx.restore();
    }
    /* 星云 */
    var neb = ctx.createRadialGradient(W * 0.3, H * 0.3, 0, W * 0.3, H * 0.3, H * 0.4);
    neb.addColorStop(0, 'rgba(155,123,255,.18)');
    neb.addColorStop(1, 'rgba(155,123,255,0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, W, H);
    /* 行星 + 环 */
    ctx.save();
    var cx = W * 0.82, cy = H * 0.2, r = Math.min(W, H) * 0.075;
    var pg = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    pg.addColorStop(0, 'rgba(224,212,255,.85)');
    pg.addColorStop(1, 'rgba(120,86,220,.85)');
    ctx.fillStyle = pg;
    ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(200,190,255,.5)';
    ctx.lineWidth = 2;
    ctx.ellipse(cx, cy, r * 1.8, r * 0.5, -0.5, 0, TAU);
    ctx.stroke();
    ctx.restore();
  };

  Renderer.prototype.sceneMyth = function (chapter, layer) {
    var ctx = this.ctx, W = this.W, H = this.H, t = this.t;
    /* 金色云纹：几层叠加的弧 */
    for (var k = 0; k < 6; k++) {
      var cx = ((rnd(k * 3.3) * W + t * (5 + k)) % (W + 160)) - 80;
      var cy = H * (0.25 + rnd(k * 8.1) * 0.55);
      ctx.save();
      ctx.globalAlpha = 0.12;
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (var a = 0; a < 3; a++) {
        ctx.arc(cx + a * 26, cy, 34 - a * 8, Math.PI * 0.9, Math.PI * 1.9);
      }
      ctx.stroke();
      ctx.restore();
    }
    /* 悬浮符文环 */
    ctx.save();
    ctx.globalAlpha = 0.10;
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '700 22px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    for (var i = 0; i < 8; i++) {
      var ang = t * 0.12 + i * TAU / 8;
      ctx.fillText('稳', W * 0.5 + Math.cos(ang) * W * 0.42, H * 0.3 + Math.sin(ang) * H * 0.16);
    }
    ctx.restore();
  };

  /* ---------------- 主循环 ---------------- */
  Renderer.prototype.frame = function (dt, game) {
    var ctx = this.ctx, W = this.W, H = this.H;
    this.t += dt;

    var chapter = game ? game.chapterFor(game.layer) : CONFIG.chapters[0];

    if (this.skin && this.skin.d3 && this.d3 && this.d3.ok) {
      this._frame3d(dt, game, chapter);
      return;
    }

    var sx = 0, sy = 0;
    if (this.shake > 0.1) {
      sx = (Math.random() * 2 - 1) * this.shake;
      sy = (Math.random() * 2 - 1) * this.shake;
      this.shake *= Math.pow(0.001, dt);
    } else this.shake = 0;

    ctx.save();
    ctx.clearRect(0, 0, W, H);
    /* 摄像机：塔往上长，镜头就往上跟——塔顶和摆动的方块永远留在画面上部安全区，
       底下的地面自然沉出画面（盖得越高，越看不到地面） */
    var nCam = game ? Math.max(game.layer, game.blocks.length, 1) : 1;
    var nTop = nCam + (game && (game.status === 'ready' || game.status === 'playing') ? 1.7 : 0);
    /* 真·摄像机跟随：每块高度恒定，靠 camShift 整体上移把塔顶留在安全区。
       以前是「层数越多、方块越小」，看着像塔在缩水，不像镜头在往上飞。 */
    var blockH = this.blockHNominal;
    this.blockH = blockH;
    var hudSafe = Math.max(96, Math.min(150, this.H * 0.17));
    var marginTop = Math.max(hudSafe + 26, this.H * 0.17);
    var wantCam = Math.max(0, marginTop - (this.baseY - nTop * blockH));
    if (this.camShift == null) this.camShift = wantCam;
    this.camShift += (wantCam - this.camShift) * Math.min(1, dt * 9);
    if (Math.abs(wantCam - this.camShift) < 0.4) this.camShift = wantCam;
    this.altitude = game ? Math.max(game.layer, game.blocks.length) : 0;

    this.drawBackground(chapter, game ? game.layer : 0, this.camShift, this.altitude);
    ctx.translate(sx, sy);

    var baseY = this.baseY + Math.round(this.camShift);
    var widthPx = function (w) { return Math.max(4, w * W); };

    if (game) {
      var blocks = game.blocks;
      for (var b = 0; b < blocks.length; b++) {
        var blk = blocks[b];
        var yTop = baseY - (b + 1) * blockH;
        if (yTop > H + blockH * 3) continue;
        var bw = widthPx(blk.w);
        var bx = blk.x * W - bw / 2;
        var ch = this._tint(STONE[blk.chapter] || STONE[chapter.key] || STONE.street);
        this.drawSlab(bx, yTop, bw, blockH * 0.88, ch, {
          char: blk.char, perfect: blk.perfect, seed: b + 3
        });
      }
      var baseBlk = blocks[0];
      if (baseBlk) this.drawGroundShadow(baseBlk.x * W, baseY + 6, widthPx(baseBlk.w));
    }

    /* 摆动中的方块：始终悬在塔顶上方 */
    if (game && (game.status === 'ready' || game.status === 'playing')) {
      var n = game.blocks.length;
      var topY = baseY - n * blockH;               // 塔顶
      var gx = game.swingX();
      var mw = widthPx(game.width);
      var mx = gx * W - mw / 2;
      var my = topY - blockH * 1.05;
      var st = this._tint(STONE[chapter.key] || STONE.street);

      /* 落点幽灵投影：告诉玩家"现在落会落在哪" */
      ctx.save();
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#000';
      roundRect(ctx, mx, topY + blockH * 0.28, mw, blockH * 0.3, 8);
      ctx.fill();
      ctx.restore();

      /* 两条侧边垂线：对齐用 */
      ctx.save();
      ctx.setLineDash([4, 7]);
      ctx.strokeStyle = this._uiLine();
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(mx, my + blockH * 0.9);
      ctx.lineTo(mx, topY + blockH * 0.5);
      ctx.moveTo(mx + mw, my + blockH * 0.9);
      ctx.lineTo(mx + mw, topY + blockH * 0.5);
      ctx.stroke();
      ctx.restore();

      /* 完美判定区（校准线道具开启时强化） */
      var pw = widthPx(game.perfectWindow() * 2);
      var guideOn = game.effects.guide > 0;
      ctx.save();
      ctx.globalAlpha = guideOn ? 0.55 : 0.24;
      ctx.fillStyle = this._uiGuide();
      roundRect(ctx, game.center * W - pw / 2, topY + blockH * 0.16, pw, blockH * 0.5, 6);
      ctx.fill();
      if (guideOn) {
        ctx.globalAlpha = 0.85;
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = this._uiGuide();
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(game.center * W, my - blockH * 0.4);
        ctx.lineTo(game.center * W, topY + blockH * 0.9);
        ctx.stroke();
      }
      ctx.restore();

      /* 运动残影 */
      for (var k = 3; k >= 1; k--) {
        ctx.save();
        ctx.globalAlpha = 0.045 * k;
        this.drawSlab(mx + k * 12 * (game.swingDir || 1), my + k * 2, mw, blockH * 0.88, st, { ghost: true, seed: 9 });
        ctx.restore();
      }

      this.drawSlab(mx, my, mw, blockH * 0.88, st, {
        char: game._nextChar, moving: true, seed: 11, glow: st.glow
      });
    }

    this.drawEffects(ctx, dt);
    ctx.restore();
    if (this.skin && this.skin.pixelArt) this._pixelate();

    if (this.flash > 0.01) {
      ctx.save();
      ctx.globalAlpha = this.flash * 0.5;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      this.flash *= Math.pow(0.02, dt);
    }
  };

  /* 地面接触阴影 */
  Renderer.prototype.drawGroundShadow = function (cx, y, w) {
    var ctx = this.ctx;
    ctx.save();
    var g = ctx.createRadialGradient(cx, y, 0, cx, y, w * 0.62);
    g.addColorStop(0, 'rgba(0,0,0,.45)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(cx, y);
    ctx.scale(1, 0.32);
    ctx.beginPath();
    ctx.arc(0, 0, w * 0.62, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.restore();
  };

  /* ---------------- 立体石板 ---------------- */
  Renderer.prototype.drawSlab = function (x, y, w, h, stone, opts) {
    opts = opts || {};
    if (this.skin && this.skin.slab) { this.skin.slab(this, this.ctx, x, y, w, h, stone, opts); return; }
    var ctx = this.ctx;
    var depth = Math.min(h * 0.46, 14);          // 厚度（向下进深）
    var r = Math.min(h * 0.34, 10);
    var seed = opts.seed || 1;
    var alpha = opts.ghost ? 0.5 : 1;

    ctx.save();
    ctx.globalAlpha = alpha;

    /* 1) 接触阴影 */
    if (!opts.ghost) {
      ctx.save();
      ctx.translate(x + w / 2, y + h + depth + 3);
      ctx.scale(1, 0.3);
      var sh = ctx.createRadialGradient(0, 0, 0, 0, 0, Math.max(10, w * 0.6));
      sh.addColorStop(0, 'rgba(0,0,0,.42)');
      sh.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sh;
      ctx.beginPath(); ctx.arc(0, 0, Math.max(10, w * 0.6), 0, TAU); ctx.fill();
      ctx.restore();
    }

    /* 2) 底部进深（侧面） */
    ctx.beginPath();
    roundRect(ctx, x, y, w, h + depth, r);
    ctx.fillStyle = stone.side;
    ctx.fill();

    /* 3) 正面 */
    var fg = ctx.createLinearGradient(x, y, x, y + h);
    fg.addColorStop(0, stone.face[0]);
    fg.addColorStop(0.55, stone.face[1]);
    fg.addColorStop(1, stone.side);
    roundRect(ctx, x, y, w, h, r);
    ctx.fillStyle = fg;
    ctx.fill();

    /* 4) 顶面亮边（2px 的"石台"高光） */
    ctx.save();
    roundRect(ctx, x, y, w, h, r);
    ctx.clip();
    var tg = ctx.createLinearGradient(x, y, x, y + h * 0.42);
    tg.addColorStop(0, stone.top);
    tg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = alpha * 0.85;
    ctx.fillStyle = tg;
    ctx.fillRect(x, y, w, h * 0.42);

    /* 5) 左右柱面明暗 */
    var lgg = ctx.createLinearGradient(x, y, x + w, y);
    lgg.addColorStop(0, 'rgba(255,255,255,.28)');
    lgg.addColorStop(0.12, 'rgba(255,255,255,.06)');
    lgg.addColorStop(0.62, 'rgba(0,0,0,0)');
    lgg.addColorStop(1, 'rgba(0,0,0,.22)');
    ctx.fillStyle = lgg;
    ctx.fillRect(x, y, w, h);

    /* 6) 石材颗粒（同层稳定，不闪） */
    ctx.globalAlpha = alpha * 0.5;
    for (var i = 0; i < 5; i++) {
      var gx = x + rnd(seed * 7 + i) * w;
      var gy = y + 4 + rnd(seed * 13 + i) * (h - 8);
      var gr = 1 + rnd(seed + i) * 2.2;
      ctx.fillStyle = i % 2 ? 'rgba(255,255,255,.16)' : 'rgba(0,0,0,.10)';
      ctx.beginPath(); ctx.arc(gx, gy, gr, 0, TAU); ctx.fill();
    }
    /* 7) 细刻纹（两道横向石缝） */
    ctx.globalAlpha = alpha * 0.16;
    ctx.strokeStyle = 'rgba(0,0,0,.5)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + r * 0.6, y + h * 0.72);
    ctx.lineTo(x + w - r * 0.6, y + h * 0.72);
    ctx.stroke();
    ctx.restore();

    /* 8) 勾边 */
    roundRect(ctx, x, y, w, h, r);
    ctx.strokeStyle = opts.moving ? rgba('#ffffff', 0.5) : stone.edge;
    ctx.lineWidth = opts.moving ? 1.6 : 1;
    ctx.globalAlpha = alpha * 0.75;
    ctx.stroke();
    ctx.globalAlpha = alpha;

    /* 9) 凹刻字 */
    if (!opts.ghost && w > 26 && h > 16 && opts.char) {
      var fs = Math.round(Math.min(h * 0.66, w * 0.42));
      ctx.font = '800 ' + fs + 'px -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      var cx = x + w / 2, cy = y + h / 2 + 1;
      /* 凹刻：先画亮边（下沿），再压深色字 */
      ctx.fillStyle = rgba('#ffffff', 0.35);
      ctx.fillText(opts.char, cx, cy + 1.6);
      ctx.fillStyle = stone.ink;
      ctx.fillText(opts.char, cx, cy);
    }

    /* 10) 完美块：薄荷描边 + 角标 */
    if (opts.perfect) {
      roundRect(ctx, x, y, w, h, r);
      ctx.strokeStyle = 'rgba(111,242,208,.9)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.fillStyle = 'rgba(111,242,208,.95)';
      for (var c = 0; c < 2; c++) {
        ctx.beginPath();
        ctx.arc(x + (c ? w - 5 : 5), y + 5, 2, 0, TAU);
        ctx.fill();
      }
    }

    /* 11) 摆动块：外发光 */
    if (opts.moving && opts.glow) {
      ctx.save();
      ctx.shadowColor = rgba(opts.glow, 0.85);
      ctx.shadowBlur = 18;
      roundRect(ctx, x, y, w, h, r);
      ctx.fillStyle = 'rgba(255,255,255,.02)';
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  };

  Renderer.prototype.drawEffects = function (ctx, dt) {
    var i;
    for (i = this.particles.length - 1; i >= 0; i--) {
      var p = this.particles[i];
      p.age += dt;
      if (p.age > p.life) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.gravity || 620) * dt;
      var a = 1 - p.age / p.life;
      ctx.save();
      if (this.skin && this.skin.particle) {
        this.skin.particle(ctx, p, a * 0.9, this);
      } else {
        ctx.globalAlpha = a * 0.9;
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.5 + a), 0, TAU); ctx.fill();
      }
      ctx.restore();
    }
    for (i = this.rings.length - 1; i >= 0; i--) {
      var r = this.rings[i];
      r.age += dt;
      if (r.age > r.life) { this.rings.splice(i, 1); continue; }
      var t2 = r.age / r.life;
      ctx.save();
      ctx.globalAlpha = (1 - t2) * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3 * (1 - t2) + 0.6;
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, r.r + t2 * 46, (r.r + t2 * 46) * 0.45, 0, 0, TAU);
      ctx.stroke();
      ctx.restore();
    }
    for (i = this.floatTexts.length - 1; i >= 0; i--) {
      var f = this.floatTexts[i];
      f.age += dt;
      if (f.age > f.life) { this.floatTexts.splice(i, 1); continue; }
      var k = f.age / f.life;
      ctx.save();
      ctx.globalAlpha = 1 - k;
      ctx.font = '800 22px ' + ((this.skin && this.skin.font) || '-apple-system, "PingFang SC", "Microsoft YaHei", sans-serif');
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(0,0,0,.45)';
      ctx.strokeText(f.text, f.x, f.y - k * 52);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y - k * 52);
      ctx.restore();
    }
  };

  Renderer.prototype.layerToScreen = function (game, layerIndex) {
    var i = layerIndex != null ? layerIndex : game.blocks.length - 1;
    return {
      y: this.baseY - (i + 1) * this.blockH,
      x: (game.blocks[i] ? game.blocks[i].x : 0.5) * this.W
    };
  };

  root.Renderer = Renderer;
})(typeof self !== 'undefined' ? self : this);
