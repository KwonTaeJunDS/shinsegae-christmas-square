/*
 * 42_finale.js  --  피날레 빛 (W4). 23.0~23.3 밑줄 끝의 빛이 SQ.finale.ORIGIN 으로 날아가고,
 * 닿는 순간 고리 파동, 이어서 건물 위로 반짝임이 한 번 퍼진다. 24.5 이후는 잔잔한 반짝임만.
 * 창문 점등 자체는 다른 모듈의 몫. 모든 상태는 T(와 tau)의 함수. 동적 가산 층만 쓴다.
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg, PAL = C.PAL.rgb, ORDER = C.ORDER, clamp = SQ.clamp, sm = SQ.smoothstep;
  var T_FLY = [23.0, 23.3];   // 날아가는 빛 0.3초. 건물 반짝임은 onTime(23.3 기준) 그대로
  var LF, LG, glints = [], lastFx = true, lastGl = true;

  function bez3(a, b, c, u) {
    var v = 1 - u;
    return [v * v * a[0] + 2 * v * u * b[0] + u * u * c[0], v * v * a[1] + 2 * v * u * b[1] + u * u * c[1], v * v * a[2] + 2 * v * u * b[2] + u * u * c[2]];
  }
  function origin() { return SQ.finale && SQ.finale.ORIGIN ? SQ.finale.ORIGIN : [0, 26.4, -2.6]; }
  function startPt() { return SQ.ribbon && SQ.ribbon.endPoint ? SQ.ribbon.endPoint : [-19, 7, 9.8]; }

  function build(ctx) {
    var R = ctx.R, rng = SQ.rng(4242), W = SQ.facade.W, i;
    LF = R.createLayer({ name: 'finale_fx', order: ORDER.additive + 3, mode: 'billboard', blend: 'add', dynamic: true, capacity: 400 });
    LG = R.createLayer({ name: 'finale_glint', order: ORDER.additive + 2, mode: 'billboard', blend: 'add', dynamic: true, capacity: 900 });
    var chars = ['*', '+', '·', '*'], cols = [PAL.gold, PAL.ivory, PAL.window];
    for (i = 0; i < 640; i++) {
      var s = rng() * W, y = 3 + Math.pow(rng(), 0.8) * 29, fp = SQ.facade.offset(s, 0.6);
      if (rng() < 0.25) y = 24 + rng() * 8;        // 처마, 난간, 지붕 장식 쪽을 더
      glints.push({
        p: [fp.x, y, fp.z], ch: chars[(rng() * 4) | 0], size: 0.5 + rng() * 0.9, col: cols[(rng() * 3) | 0],
        ph: rng(), sp: 0.15 + rng() * 0.35, calm: rng() < 0.3, on: SQ.finale.onTime([fp.x, y, fp.z])
      });
    }
  }

  //#panel finale | finale.js
  // 빛 한 덩이: 밑줄 끝에서 ORIGIN 까지 0.3초 호
  function lightBall(T) {
    var a = startPt(), o = origin();
    var mid = [(a[0] + o[0]) / 2, Math.max(a[1], o[1]) + 7,
               (a[2] + o[2]) / 2 + 6];
    var u = clamp((T - T_FLY[0]) / (T_FLY[1] - T_FLY[0]), 0, 1);
    return bez3(a, mid, o, u * u * (3 - 2 * u));
  }
  // 닿은 뒤: 고리 파동이 퍼진다 (나이 = T - T_FLY[1])
  function ringRadius(age) {
    var k = 1 - clamp(age / 0.55, 0, 1);
    return 16 * (1 - k * k);
  }
  // 건물 위 반짝임: 창문 점등 시각(onTime)에 맞춰 번쩍이고 가라앉는다
  function flare(T, g) {
    var age = T - g.on;                 // onTime 은 이미 23.3 기준 (지연 없음)
    if (age < 0) return 0;
    var f = age < 0.05 ? age / 0.05
                       : Math.exp(-(age - 0.05) / 0.13);
    return f * (1 - sm(24.1, 24.5, T)); // 일회성 섬광은 24.5 에 모두 끝난다
  }
  //#endpanel

  function updateFx(T, tau) {
    var o = origin(), active = T >= T_FLY[0] && T < 24.2;
    if (!active) { if (lastFx) { LF.clear(); LF.commit(); lastFx = false; } return; }
    lastFx = true;
    LF.clear();
    var i, n, a;
    if (T < T_FLY[1]) {
      var u = (T - T_FLY[0]) / (T_FLY[1] - T_FLY[0]);
      for (i = 0; i < 18; i++) {                     // 꼬리 (길고 굵게)
        var pj = lightBall(T - i * 0.016), k = 1 - i / 18;
        LF.add({ p: pj, ch: i % 2 ? '+' : '*', size: 0.7 + 1.7 * k, color: [1.0 * k, 0.78 * k, 0.4 * k], glow: 1.1 });
      }
      var bp = lightBall(T);
      LF.add({ p: bp, ch: '*', size: 2.8, color: [1.0, 0.92, 0.65], glow: 2.0 });
      LF.add({ p: bp, ch: '+', size: 4.6, color: [0.45, 0.34, 0.15], glow: 1.0 });
    } else {
      var age = T - T_FLY[1], z = o[2] + 1.2;
      if (age < 0.3) {
        var f0 = 1 - age / 0.3;
        LF.add({ p: [o[0], o[1], z], ch: '*', size: 2.0 + 3.5 * f0, color: [1.0 * f0, 0.88 * f0, 0.55 * f0], glow: 1.5 });
      }
      [0, 0.1].forEach(function (dl, ri) {
        var ag = age - dl;
        if (ag < 0 || ag > 0.6) return;
        var r = ringRadius(ag) * (ri ? 0.7 : 1), fade = Math.pow(1 - ag / 0.6, 1.4), cnt = ri ? 36 : 52;
        for (n = 0; n < cnt; n++) {
          a = n / cnt * Math.PI * 2 + ri * 0.3;
          LF.add({ p: [o[0] + Math.cos(a) * r, o[1] + Math.sin(a) * r, z + 0.2 * ri], ch: n % 2 ? '*' : '+', size: 0.7 + 0.5 * fade,
            color: [0.85 * fade, 0.68 * fade, 0.36 * fade], glow: 0.9 });
        }
      });
    }
    LF.commit();
  }

  function updateGlints(T, tau) {
    var active = T >= 23.3;
    if (!active) { if (lastGl) { LG.clear(); LG.commit(); lastGl = false; } return; }
    lastGl = true;
    LG.clear();
    for (var i = 0; i < glints.length; i++) {
      var g = glints[i], I = flare(T, g);
      if (g.calm) {
        var x = 0.5 + 0.5 * Math.sin(6.2832 * (g.ph + tau * g.sp));
        I += 0.28 * Math.pow(x, 5) * sm(23.4, 24.2, T);
      }
      if (I < 0.03) continue;
      I = Math.min(I, 1);
      var c = g.col;
      LG.add({ p: g.p, ch: g.ch, size: g.size * (0.6 + 0.9 * I), color: [c[0] * I * 0.75, c[1] * I * 0.75, c[2] * I * 0.75], glow: 0.8 + 0.5 * I });
    }
    LG.commit();
  }

  function update(ctx, T, tau) {
    if (!LF) return;
    updateFx(T, tau);
    updateGlints(T, tau);
  }

  SQ.register({ name: 'finale', order: 90, build: build, update: update });
})();
