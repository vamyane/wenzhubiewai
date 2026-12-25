/* 稳住别歪 · 3D 版（真 WebGL，手写、无第三方库）
 * 只负责"把塔画成 3D"：塔块是实体方块，透视相机，一盏主光 + 边缘光，
 * 地面一块受光平面，落点用一个半透明投影面标出来。
 * 玩法、判定、计分仍由 core.js 负责；HUD 仍是 DOM。
 */
(function (root) {
  'use strict';

  function mat4() { return new Float32Array([1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]); }

  function mul(a, b) { /* a*b，列主序 */
    var o = new Float32Array(16);
    for (var i = 0; i < 4; i++) {
      for (var j = 0; j < 4; j++) {
        var s = 0;
        for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
        o[i * 4 + j] = s;
      }
    }
    return o;
  }

  function perspective(fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, 2 * far * near * nf, 0
    ]);
  }

  function lookAt(eye, center, up) {
    var zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
    var zl = Math.hypot(zx, zy, zz) || 1; zx /= zl; zy /= zl; zz /= zl;
    var xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
    var xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
    var yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1
    ]);
  }

  function trs(x, y, z, sx, sy, sz) {
    return new Float32Array([
      sx, 0, 0, 0,
      0, sy, 0, 0,
      0, 0, sz, 0,
      x, y, z, 1
    ]);
  }

  var VS = [
    'attribute vec3 aPos;',
    'attribute vec3 aNormal;',
    'uniform mat4 uMVP;',
    'uniform mat4 uModel;',
    'varying vec3 vN;',
    'varying vec3 vWorld;',
    'void main(){',
    '  vec4 wp = uModel * vec4(aPos, 1.0);',
    '  vWorld = wp.xyz;',
    '  vN = mat3(uModel) * aNormal;',
    '  gl_Position = uMVP * vec4(aPos, 1.0);',
    '}'
  ].join('\n');

  var FS = [
    'precision mediump float;',
    'varying vec3 vN;',
    'varying vec3 vWorld;',
    'uniform vec3 uColor;',
    'uniform vec3 uLight;',
    'uniform vec3 uEye;',
    'uniform vec3 uFog;',
    'uniform float uHeightMax;',
    'uniform float uAlpha;',
    'void main(){',
    '  vec3 n = normalize(vN);',
    '  float d = max(dot(n, normalize(uLight)), 0.0);',
    '  vec3 v = normalize(uEye - vWorld);',
    '  float rim = pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.45;',
    '  float top = max(n.y, 0.0) * 0.22;',
    '  vec3 col = uColor * (0.40 + d * 0.80 + top) + vec3(0.55, 0.62, 0.72) * rim;',
    '  float fog = clamp((vWorld.y + 0.6) / (uHeightMax + 2.6), 0.0, 1.0);',
    '  col = mix(col, uFog, 0.10 + 0.16 * fog);',
    '  gl_FragColor = vec4(col, uAlpha);',
    '}'
  ].join('\n');

  function compile(gl, type, src) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      throw new Error('shader: ' + gl.getShaderInfoLog(s));
    }
    return s;
  }

  function Dim3(canvas2d) {
    this.ok = false;
    this.canvas2d = canvas2d;
    try {
      var host = canvas2d.parentNode;
      var cv = document.createElement('canvas');
      cv.className = 'stage3d';
      host.insertBefore(cv, canvas2d);
      this.canvas = cv;
      var gl = cv.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: false })
        || cv.getContext('experimental-webgl', { alpha: true, antialias: true });
      if (!gl) return;
      this.gl = gl;

      var p = gl.createProgram();
      gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, VS));
      gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, FS));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return;
      gl.useProgram(p);
      this.prog = p;
      this.loc = {
        aPos: gl.getAttribLocation(p, 'aPos'),
        aNormal: gl.getAttribLocation(p, 'aNormal'),
        uMVP: gl.getUniformLocation(p, 'uMVP'),
        uModel: gl.getUniformLocation(p, 'uModel'),
        uColor: gl.getUniformLocation(p, 'uColor'),
        uLight: gl.getUniformLocation(p, 'uLight'),
        uEye: gl.getUniformLocation(p, 'uEye'),
        uFog: gl.getUniformLocation(p, 'uFog'),
        uHeightMax: gl.getUniformLocation(p, 'uHeightMax'),
        uAlpha: gl.getUniformLocation(p, 'uAlpha')
      };

      /* 立方体：24 顶点（每面独立法线） */
      var pos = [], nor = [], idx = [];
      var faces = [
        [[0, 0, 1], [[-.5, -.5, .5], [.5, -.5, .5], [.5, .5, .5], [-.5, .5, .5]]],
        [[0, 0, -1], [[.5, -.5, -.5], [-.5, -.5, -.5], [-.5, .5, -.5], [.5, .5, -.5]]],
        [[1, 0, 0], [[.5, -.5, .5], [.5, -.5, -.5], [.5, .5, -.5], [.5, .5, .5]]],
        [[-1, 0, 0], [[-.5, -.5, -.5], [-.5, -.5, .5], [-.5, .5, .5], [-.5, .5, -.5]]],
        [[0, 1, 0], [[-.5, .5, .5], [.5, .5, .5], [.5, .5, -.5], [-.5, .5, -.5]]],
        [[0, -1, 0], [[-.5, -.5, -.5], [.5, -.5, -.5], [.5, -.5, .5], [-.5, -.5, .5]]]
      ];
      faces.forEach(function (f, fi) {
        f[1].forEach(function (v) { pos.push(v[0], v[1], v[2]); nor.push(f[0][0], f[0][1], f[0][2]); });
        var b = fi * 4;
        idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      });
      this.cubeCount = idx.length;
      this.cubePos = this._buf(new Float32Array(pos));
      this.cubeNor = this._buf(new Float32Array(nor));
      this.cubeIdx = this._idx(new Uint16Array(idx));

      /* 平面（地面 / 落点投影），法线朝上 */
      var qp = new Float32Array([-.5, 0, -.5, .5, 0, -.5, .5, 0, .5, -.5, 0, .5]);
      var qn = new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]);
      this.planePos = this._buf(qp);
      this.planeNor = this._buf(qn);
      this.planeIdx = this._idx(new Uint16Array([0, 1, 2, 0, 2, 3]));

      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);
      this.ok = true;
      this.resize();
    } catch (e) {
      this.error = e && e.message;
      this.ok = false;
    }
  }

  Dim3.prototype._buf = function (arr) {
    var gl = this.gl, b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    return b;
  };
  Dim3.prototype._idx = function (arr) {
    var gl = this.gl, b = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    return b;
  };

  Dim3.prototype.resize = function () {
    if (!this.ok) return;
    var c2 = this.canvas2d;
    var w = Math.max(240, c2.clientWidth || window.innerWidth);
    var h = Math.max(320, c2.clientHeight || window.innerHeight);
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.W = w; this.H = h;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.canvas.style.width = w + 'px';
    this.canvas.style.height = h + 'px';
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  };

  Dim3.prototype.setVisible = function (on) {
    if (!this.canvas) return;
    this.canvas.style.display = on ? 'block' : 'none';
  };

  /* view: { blocks:[{x,w,layer,color:[r,g,b], alpha}], moving:{x,w,y,color}, guide:{x,w,y,color}, t } */
  Dim3.prototype.render = function (view) {
    if (!this.ok) return;
    var gl = this.gl, W = this.W, H = this.H;
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.prog);

    var n = view.blocks.length;
    var layerH = 0.17;
    var towerH = Math.max(2, (n + (view.moving ? 2 : 0))) * layerH;
    var maxW = 2.15;

    var fovy = 0.62;
    var aspect = W / H;
    /* 按"当前塔实际最宽的那块"取景：塔越窄，镜头越近 */
    var widest = 0.5;
    for (var q0 = 0; q0 < n; q0++) widest = Math.max(widest, view.blocks[q0].w);
    if (view.moving) widest = Math.max(widest, view.moving.w);
    var aimW = widest * maxW * 1.16;
    /* 取景只由「塔有多宽」决定，跟「塔有多高」无关。
       以前 camDist 里带 towerH 项，塔一高镜头就后退 + 层高被压小，
       看上去像下层在缩水；现在镜头整体升高，方块尺寸始终不变。 */
    var camDist = aimW / (Math.tan(fovy / 2) * aspect) + 0.95;
    var yaw = 0.46 + Math.sin(view.t * 0.22) * 0.06;
    var cx = 0, cn = 0;
    for (var q = 0; q < n; q++) { cx += view.blocks[q].x; cn++; }
    cx = cn ? (cx / cn - 0.5) * maxW : 0;
    /* 真正的相机跟随：抬到塔顶高度附近，塔顶保持在画面上部；地面顺着画面底沉出去 */
    var topY = (n + 1.05) * layerH;
    var camY = Math.max(1.0, topY);
    var eye = [cx + Math.sin(yaw) * camDist, camY + 0.62, Math.cos(yaw) * camDist];
    var center = [cx, camY - 0.42, 0];

    var proj = perspective(fovy, aspect, 0.1, 120);
    var viewM = lookAt(eye, center, [0, 1, 0]);
    var vp = mul(proj, viewM);

    gl.uniform3f(this.loc.uLight, 0.45, 0.86, 0.55);
    gl.uniform3f(this.loc.uEye, eye[0], eye[1], eye[2]);
    gl.uniform3f(this.loc.uFog, 0.055, 0.05, 0.09);
    gl.uniform1f(this.loc.uHeightMax, towerH);

    function bind(buf, loc) {
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    }
    bind(this.cubePos, this.loc.aPos);
    bind(this.cubeNor, this.loc.aNormal);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cubeIdx);

    var self = this;
    function drawBox(x, y, z, sx, sy, sz, color, alpha) {
      var model = trs(x, y, z, sx, sy, sz);
      var mvp = mul(vp, model);
      gl.uniformMatrix4fv(self.loc.uMVP, false, mvp);
      gl.uniformMatrix4fv(self.loc.uModel, false, model);
      gl.uniform3f(self.loc.uColor, color[0], color[1], color[2]);
      gl.uniform1f(self.loc.uAlpha, alpha === undefined ? 1 : alpha);
      gl.drawElements(gl.TRIANGLES, self.cubeCount, gl.UNSIGNED_SHORT, 0);
    }

    /* 地面 */
    var floorCol = [0.075, 0.072, 0.105];
    var fmodel = trs(0, -0.006, 0, 6.0, 1, 6.0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.planePos); gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.planeNor); gl.vertexAttribPointer(this.loc.aNormal, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.planeIdx);
    gl.uniformMatrix4fv(this.loc.uMVP, false, mul(vp, fmodel));
    gl.uniformMatrix4fv(this.loc.uModel, false, fmodel);
    gl.uniform3f(this.loc.uColor, floorCol[0], floorCol[1], floorCol[2]);
    gl.uniform1f(this.loc.uAlpha, 1);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

    /* ---- 环境：地面网格 + 周边城市体块 + 塔基座 ---- */
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubePos); gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeNor); gl.vertexAttribPointer(this.loc.aNormal, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cubeIdx);

    /* 网格：两条方向的细长体块，给地面一点尺度和透视 */
    var gc = [0.20, 0.46, 0.60];
    for (var gi = -7; gi <= 7; gi++) {
      drawBox(0, 0.002, gi * 0.62, 14.5, 0.004, 0.012, gc, gi === 0 ? 0.55 : 0.22);
      drawBox(gi * 0.62, 0.002, 0, 0.012, 0.004, 14.5, gc, gi === 0 ? 0.55 : 0.22);
    }

    /* 塔基座：一块略高的承台，让塔不是直接浮在灰板上 */
    drawBox(0, 0.035, 0, 2.75, 0.07, 2.75, [0.16, 0.24, 0.34], 1);
    drawBox(0, 0.085, 0, 2.35, 0.04, 2.35, [0.22, 0.33, 0.45], 1);

    /* 周边城市：确定性伪随机，每次进场一样，不抖 */
    var sd = 20261112;
    function rnd() { sd = (sd * 1664525 + 1013904223) % 4294967296; return sd / 4294967296; }
    for (var bi = 0; bi < 34; bi++) {
      var ang = (bi / 34) * Math.PI * 2 + rnd() * 0.12;
      var rad = 3.3 + rnd() * 5.4;
      var bx = Math.cos(ang) * rad, bz = Math.sin(ang) * rad;
      if (Math.abs(bx) < 1.6 && Math.abs(bz) < 1.6) continue;
      var bw = 0.34 + rnd() * 0.62;
      var bh = 0.5 + Math.pow(rnd(), 1.7) * 3.4;
      var shade = 0.05 + rnd() * 0.05;
      drawBox(bx, bh / 2, bz, bw, bh, bw, [shade, shade + 0.035, shade + 0.075], 1);
      /* 楼顶一盏小灯，远看有点城市气 */
      if (bh > 1.8) drawBox(bx, bh + 0.03, bz, 0.05, 0.05, 0.05, [0.95, 0.62, 0.30], 0.95);
    }

    /* 塔块 */
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubePos); gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeNor); gl.vertexAttribPointer(this.loc.aNormal, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cubeIdx);

    for (var i = 0; i < n; i++) {
      var b = view.blocks[i];
      var w = Math.max(0.06, b.w) * maxW;
      var depth = Math.min(w * 0.78, 1.5);
      drawBox((b.x - 0.5) * maxW, i * layerH + layerH / 2, 0, w, layerH * 0.94, depth, b.color);
    }

    /* 落点投影：塔顶上的一片半透明面 */
    if (view.guide) {
      var gw = Math.max(0.06, view.guide.w) * maxW;
      var gdepth = Math.min(gw * 0.78, 1.5);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.planePos); gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.planeNor); gl.vertexAttribPointer(this.loc.aNormal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.planeIdx);
      var gmodel = trs((view.guide.x - 0.5) * maxW, view.guide.y * layerH + layerH * 1.02, 0, gw, 1, gdepth);
      gl.uniformMatrix4fv(this.loc.uMVP, false, mul(vp, gmodel));
      gl.uniformMatrix4fv(this.loc.uModel, false, gmodel);
      gl.uniform3f(this.loc.uColor, view.guide.color[0], view.guide.color[1], view.guide.color[2]);
      gl.uniform1f(this.loc.uAlpha, 0.26);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
      /* 换个角度再叠一层，让它看起来是悬着的一块 */
      var gmodel2 = trs((view.guide.x - 0.5) * maxW, view.guide.y * layerH + layerH * 1.06, 0, gw, 1, gdepth);
      gl.uniformMatrix4fv(this.loc.uMVP, false, mul(vp, gmodel2));
      gl.uniformMatrix4fv(this.loc.uModel, false, gmodel2);
      gl.uniform1f(this.loc.uAlpha, 0.12);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }

    /* 摆动中的方块（实体，带一点自发光） */
    if (view.moving) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cubePos); gl.vertexAttribPointer(this.loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cubeNor); gl.vertexAttribPointer(this.loc.aNormal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.cubeIdx);
      var mw = Math.max(0.06, view.moving.w) * maxW;
      var md = Math.min(mw * 0.78, 1.5);
      drawBox((view.moving.x - 0.5) * maxW, view.moving.y * layerH + layerH / 2, 0, mw, layerH * 0.94, md, view.moving.color);
    }
  };

  function hexToRgb(hex) {
    var h = hex.replace('#', '');
    if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
    var n = parseInt(h, 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  root.Dim3 = Dim3;
  root.dim3hex = hexToRgb;
})(typeof self !== 'undefined' ? self : this);
