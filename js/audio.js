/* 稳住别歪 · 音效（WebAudio 实时合成，零外部素材、零加载等待） */
(function (root) {
  'use strict';

  var ctx = null;
  var master = null;
  var enabled = true;

  function ensure() {
    if (ctx) return ctx;
    var AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.5;
    master.connect(ctx.destination);
    return ctx;
  }

  function now() { return ctx.currentTime; }

  /* 单个音：正弦/三角/方波 + 指数衰减包络 */
  function tone(freq, dur, opts) {
    if (!enabled) return;
    if (!ensure()) return;
    opts = opts || {};
    var osc = ctx.createOscillator();
    var gain = ctx.createGain();
    osc.type = opts.type || 'triangle';
    osc.frequency.setValueAtTime(freq, now());
    if (opts.slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(40, opts.slideTo), now() + dur);

    var peak = (opts.gain == null ? 0.22 : opts.gain);
    gain.gain.setValueAtTime(0.0001, now());
    gain.gain.exponentialRampToValueAtTime(peak, now() + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now() + dur);

    osc.connect(gain);
    gain.connect(master);
    osc.start();
    osc.stop(now() + dur + 0.02);
  }

  /* 噪声爆发：用于塔塌、重击 */
  function noise(dur, opts) {
    if (!enabled) return;
    if (!ensure()) return;
    opts = opts || {};
    var len = Math.floor(ctx.sampleRate * dur);
    var buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    var data = buffer.getChannelData(0);
    for (var i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    var src = ctx.createBufferSource();
    src.buffer = buffer;
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(opts.cutoff || 1800, now());
    filter.frequency.exponentialRampToValueAtTime(200, now() + dur);
    var gain = ctx.createGain();
    gain.gain.value = opts.gain == null ? 0.3 : opts.gain;
    src.connect(filter); filter.connect(gain); gain.connect(master);
    src.start();
  }

  var Audio = {
    get enabled() { return enabled; },
    setEnabled: function (v) {
      enabled = !!v;
      if (enabled) ensure();
    },
    /* 首次交互后才能创建 AudioContext */
    unlock: function () { ensure(); if (ctx && ctx.state === 'suspended') ctx.resume(); },

    ui: function () { tone(520, 0.07, { type: 'square', gain: 0.09 }); },
    drop: function () { tone(180, 0.1, { type: 'triangle', gain: 0.2, slideTo: 120 }); },
    perfect: function (combo) {
      var base = 660 * Math.pow(1.06, Math.min(combo, 12));
      tone(base, 0.12, { type: 'sine', gain: 0.2 });
      setTimeout(function () { tone(base * 1.5, 0.14, { type: 'sine', gain: 0.16 }); }, 55);
    },
    milestone: function () {
      [523, 659, 784, 1046].forEach(function (f, i) {
        setTimeout(function () { tone(f, 0.16, { type: 'triangle', gain: 0.17 }); }, i * 70);
      });
    },
    collapse: function () {
      noise(0.5, { cutoff: 2400, gain: 0.32 });
      tone(160, 0.5, { type: 'sawtooth', gain: 0.14, slideTo: 48 });
    },
    prop: function () {
      tone(880, 0.1, { type: 'sine', gain: 0.16 });
      setTimeout(function () { tone(1320, 0.12, { type: 'sine', gain: 0.13 }); }, 60);
    },
    revive: function () {
      [392, 523, 784].forEach(function (f, i) {
        setTimeout(function () { tone(f, 0.22, { type: 'sine', gain: 0.18 }); }, i * 90);
      });
    },
    adDone: function () {
      [784, 988, 1175].forEach(function (f, i) {
        setTimeout(function () { tone(f, 0.14, { type: 'triangle', gain: 0.16 }); }, i * 80);
      });
    }
  };

  root.GameAudio = Audio;
})(typeof self !== 'undefined' ? self : this);
