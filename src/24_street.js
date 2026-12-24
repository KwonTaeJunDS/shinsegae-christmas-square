/*
 * 24_street.js  --  지면, 도로, 횡단보도, 인도 경계, 가로등, 버스 정류장, 차량, 바닥 반사
 * 모듈 street. 도로 A(왼쪽 면을 따라), B(오른쪽 면을 따라)가 (0, 18.4) 에서 교차한다. 각 도로는 면에서 5~21m 띠.
 * 정적 글자층은 assemble. 차량·불빛·반사는 T 로 서서히 나타난다(gain).
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg, K = SQ.K, PAL = C.PAL.rgb, F = SQ.facade, m4 = SQ.m4, v3 = SQ.v3, S2 = Math.SQRT1_2;
  var R, LG, LP, LH, LF, LL, hullGround, vehicles = [], fadeLayers = [], fadeHulls = [], rng;
  var CZ = 18.4, TA = [-75, 45], TB = [-45, 95], UP = [0, 1, 0], DN = [0, 1, 0];

  function tint(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }
  function dL(x, z) { return (z - x) * S2; }
  function dR(x, z) { return (x + z) * S2; }
  function inA(x, z) { var d = dL(x, z); return d > 5 && d < 21; }
  function inB(x, z) { var d = dR(x, z); return d > 5 && d < 21; }
  function ptA(t, q) { return [t * S2 - q * S2, CZ + t * S2 + q * S2]; }
  function ptB(t, q) { return [t * S2 + q * S2, CZ - t * S2 + q * S2]; }
  function arr(y, rnd) { return SQ.assemble.arrive(y, 0, false, rnd); }

  // 바닥에 누운 글자. dir = 글자가 읽히는 방향(ref=false) 또는 글자 위쪽 방향(ref=true)
  function flat(L, x, z, ch, size, color, dx, dz, o) {
    o = o || {};
    var g = { p: [x, o.y || 0.02, z], n: DN, up: o.lengthwise ? [dx, 0, dz] : [dz, 0, -dx], ch: ch, size: size, color: color,
      glow: o.glow || 0, kind: o.kind || K.STATIC, a: o.a || null };
    if (L.assemble) g.arrive = arr(0.05, o.rnd === undefined ? rng() : o.rnd);
    L.add(g);
  }
  // 점등 시각 3.3 의 불빛용
  function litA(rnd) { return [3.3 + 0.2 * rnd, rnd * 6, 0, 0]; }

  // 파사드 시스템 확장 점: s<0 왼쪽 연장, s>W 오른쪽 연장
  function facePt(s, d) {
    var W = F.W, p;
    if (s < 0) return [C.FACADE.EL[0] + S2 * s + C.FACADE.nL[0] * d, C.FACADE.EL[1] + S2 * s + C.FACADE.nL[1] * d];
    if (s > W) { var k = s - W; return [C.FACADE.ER[0] + S2 * k + C.FACADE.nR[0] * d, C.FACADE.ER[1] - S2 * k + C.FACADE.nR[1] * d]; }
    p = F.offset(s, d);
    return [p.x, p.z];
  }

  function build(ctx) {
    R = ctx.R || ctx.renderer;
    rng = SQ.rng(2401);
    var i, t, q, d, p, rr;

    // ---- 지면 헐 (반경 220, y=0)
    hullGround = R.createHull({ name: 'ground', assemble: false });
    var circ = [];
    for (i = 0; i < 64; i++) circ.push([Math.cos(i / 64 * Math.PI * 2) * 220, -0.03, Math.sin(i / 64 * Math.PI * 2) * 220]);
    hullGround.poly(circ).commit();

    LG = R.createLayer({ name: 'street', order: C.ORDER.street, mode: 'surface', assemble: true, capacity: 6000 });
    LP = R.createLayer({ name: 'street_poles', order: C.ORDER.street + 1, mode: 'billboard', assemble: true, capacity: 600 });
    LH = R.createLayer({ name: 'street_heads', order: C.ORDER.additive + 1, mode: 'billboard', blend: 'add', capacity: 200 });
    LF = R.createLayer({ name: 'street_flat', order: C.ORDER.additive + 2, mode: 'surface', blend: 'add', capacity: 3000 });
    LL = R.createLayer({ name: 'street_led', order: C.ORDER.additive + 3, mode: 'surface', blend: 'add', led: true, capacity: 1500 });
    fadeLayers.push(LH, LF, LL);

    // ---- 노면 질감: 2m 격자에 옅은 글자(채움 약 30%), 바닥은 눌려 보이므로 1.6m
    function road(P, tr, otherIn) {
      var row = 0, ts;
      for (q = -8; q <= 8; q += 2, row++) for (t = tr[0] + (row % 2) * 1.0; t < tr[1]; t += 2) {
        rr = rng(); ts = rng();
        if (rr > 0.4) continue;
        p = P(t, q);
        if (otherIn && otherIn(p[0], p[1])) continue;
        flat(LG, p[0], p[1], ts < 0.35 ? '.' : (ts < 0.6 ? ',' : (ts < 0.85 ? ':' : '-')), 1.6, tint(PAL.glass, 0.3 + 0.25 * rng()), 1, 0);
      }
    }
    road(ptA, TA, null); road(ptB, TB, inA);
    // 인도(건물 쪽, 면에서 0~5m): 1.4m 글자
    var sr = 0;
    for (d = 0.9; d < 5; d += 1.6, sr++) for (var s = -75 + (sr % 2); s < F.W + 70; s += 2) {
      if (rng() < 0.55) continue;
      p = facePt(s, d);
      flat(LG, p[0], p[1], rng() < 0.5 ? '.' : ',', 1.4, tint(PAL.ivory, 0.2 + 0.15 * rng()), 1, 0);
    }

    // ---- 인도 경계(연석)와 차선, 횡단보도
    function curbs(P, tr, otherIn) {
      [-8, 8].forEach(function (qq) {
        for (t = tr[0]; t < tr[1]; t += 1.0) {
          p = P(t, qq);
          if (otherIn && otherIn(p[0], p[1])) continue;
          flat(LG, p[0], p[1], '=', 1.6, tint(PAL.ivory, 0.42), P(1, 0)[0] - P(0, 0)[0], P(1, 0)[1] - P(0, 0)[1]);
        }
      });
    }
    curbs(ptA, TA, inB); curbs(ptB, TB, inA);
    function lanes(P, tr, otherIn) {
      var u = [P(1, 0)[0] - P(0, 0)[0], P(1, 0)[1] - P(0, 0)[1]], k;
      for (t = tr[0]; t < tr[1]; t += 8) for (k = 0; k < 2; k++) {
        p = P(t + k * 2.3, 0);
        if (otherIn(p[0], p[1])) continue;
        if (Math.abs(t) < 15) continue; // 교차로와 횡단보도 구간
        flat(LG, p[0], p[1], '|', 2.2, tint(PAL.gold, 0.7), u[0], u[1], { lengthwise: true });
      }
    }
    lanes(ptA, TA, inB); lanes(ptB, TB, inA);
    function zebra(P, tc) {
      var u = [P(1, 0)[0] - P(0, 0)[0], P(1, 0)[1] - P(0, 0)[1]], k, j;
      for (q = -7; q <= 7; q += 1.2) for (j = 0; j < 2; j++) {
        p = P(tc + (j - 0.5) * 1.9, q);
        flat(LG, p[0], p[1], '|', 2.0, tint(PAL.ivory, 0.8), u[0], u[1], { lengthwise: true });
      }
    }
    zebra(ptA, -11); zebra(ptA, 11); zebra(ptB, -11); zebra(ptB, 11);

    // ---- 가로등: 기둥 글자 + 불빛(가산) + 빛 웅덩이 + 바닥 반사 줄무늬
    function lamp(s, dd) {
      p = facePt(s, dd);
      if (inA(p[0], p[1]) || inB(p[0], p[1])) return;
      var y, rnd = rng(), h = 6.6;
      for (y = 0.4; y < h; y += 0.6) LP.add({ p: [p[0], y, p[1]], ch: '|', size: 0.8, color: tint(PAL.ivory, 0.5), glow: 0, arrive: arr(y, rnd) });
      LP.add({ p: [p[0], h + 0.3, p[1]], ch: 'T', size: 1.1, color: tint(PAL.ivory, 0.55), glow: 0, arrive: arr(h, rnd) });
      LH.add({ p: [p[0], h + 1.0, p[1]], ch: '*', size: 1.5, color: [1, 0.82, 0.5], glow: 1.5, kind: K.WINDOW, a: litA(rnd) });
      // 빛 웅덩이: 바닥에 퍼지는 점
      var a, rad, k;
      for (k = 0; k < 14; k++) {
        a = k * 2.4; rad = 0.8 + Math.sqrt(k / 14) * 4.2;
        flat(LF, p[0] + Math.cos(a) * rad, p[1] + Math.sin(a) * rad, k % 3 === 0 ? 'o' : '.', 1.6, [1, 0.8, 0.45, 0.55 - 0.4 * rad / 5],
          1, 0, { glow: 0.5, kind: K.WINDOW, a: litA(rnd), rnd: 0 });
      }
      // 바닥 반사: 카메라 쪽(+Z)으로 세로로 늘어진 줄무늬
      for (k = 0; k < 5; k++) {
        flat(LF, p[0] + (rng() - 0.5) * 0.6, p[1] + 3 + k * 2.0, k % 2 ? '|' : 'I', 2.0, [1, 0.8, 0.45, 0.5 * (1 - k / 5)],
          0, 1, { lengthwise: true, glow: 0.4, kind: K.WINDOW, a: litA(rnd), rnd: 0 });
      }
    }
    for (s = -60; s <= -6; s += 13) lamp(s, 4.4);
    for (s = 8; s <= 34; s += 13) lamp(s, 4.4);
    lamp(39.6, 4.4);   // 본관 가운데 간판(S_MID≈41.6) 앞 가로등: 글줄 옆으로 2m 비킨다
    for (s = 49; s <= F.W + 50; s += 13) lamp(s, 4.4);

    // ---- 간판 아래 바닥 반사 (타워, L'ESCAPE)
    function signRefl(x0, x1, z0, nrep) {
      var x, k;
      for (x = x0; x <= x1; x += 1.9) for (k = 0; k < nrep; k++) {
        flat(LF, x, z0 + k * 2.0, k % 2 ? '|' : 'l', 1.6, [1, 0.9, 0.7, 0.45 * (1 - k / nrep)], 0, 1, { lengthwise: true, glow: 0.35, kind: K.WINDOW, a: litA(0.5), rnd: 0 });
      }
    }
    signRefl(-11, 5, -66, 6); signRefl(30, 46, -51, 6);

    // ---- LED 반사: 본관 두 면 앞 도로. led 층이라 LED 와 함께 밝아진다
    var sx, dd, pp, fade;
    for (sx = 1; sx < F.W; sx += 1.7) for (dd = 6.5; dd < 20; dd += 2.1) {
      pp = F.offset(sx + rng() * 0.8, dd);
      if (!inA(pp.x, pp.z) && !inB(pp.x, pp.z)) continue;
      fade = 1 - (dd - 6) / 15;
      var warm = rng() < 0.4 ? [1, 0.82, 0.55] : (rng() < 0.5 ? [1, 0.95, 0.85] : [0.8, 0.88, 1]);
      var fp = F.point(sx);
      LL.add({ p: [pp.x, 0.02, pp.z], n: DN, up: [fp.nx, 0, fp.nz], ch: dd > 14 ? '.' : '|', size: 1.4, color: [warm[0], warm[1], warm[2], 0.6 * fade], glow: 0.35, kind: K.STATIC });
    }

    // ---- 버스 정류장 (왼쪽 면 인도, s=13)
    busStop(13, 2.8);

    LG.commit(); LP.commit(); LH.commit(); LF.commit(); LL.commit();

    // ---- 차량
    makeBus();
    makeCar({ road: 'A', sgn: -1, t0: -5, v: 8, color: [0.85, 0.86, 0.9] });
    makeCar({ road: 'B', sgn: 1, t0: 10, v: 7, color: [0.85, 0.5, 0.1] });
    makeCar({ road: 'B', sgn: -1, t0: 64, v: 9, color: [0.2, 0.25, 0.4] });
    makeCar({ road: 'B', sgn: 1, t0: 60, v: 7, color: [0.7, 0.7, 0.72] });
    SQ.streetStats = { ground: LG.count, poles: LP.count, add: LH.count + LF.count + LL.count };
  }

  function busStop(s, dd) {
    var f = F.point(s), nx = f.nx, nz = f.nz, tx = f.tx, tz = f.tz, k, y, c = tint(PAL.ivory, 0.4);
    var base = facePt(s, dd), n3 = [nx, 0, nz], u, x, z, rnd;
    function at(u, y) { return [base[0] + tx * u, y, base[1] + tz * u]; }
    for (u = -2.4; u <= 2.4; u += 4.8) for (y = 0.4; y < 2.8; y += 0.6) LG.add({ p: at(u, y), n: n3, up: UP, ch: '|', size: 0.8, color: c, arrive: arr(y, rng()) });
    for (u = -2.8; u <= 2.8; u += 0.5) {
      LG.add({ p: at(u, 2.95), n: UP, up: [-nx, 0, -nz], ch: '=', size: 0.8, color: tint(PAL.ivory, 0.5), arrive: arr(2.95, rng()) });
    }
    for (u = -2.0; u <= 2.0; u += 0.5) for (y = 0.9; y < 2.6; y += 0.7) {
      rnd = rng();
      LG.add({ p: at(u, y), n: n3, up: UP, ch: '#', size: 0.7, color: [0.6, 0.78, 1.0], glow: 0.5, kind: K.WINDOW, a: [3.3 + 0.2 * rnd, rnd * 6, 0.1, 0], arrive: arr(y, rnd) });
    }
    // 표지판
    var sp = facePt(s + 5, dd + 0.5);
    for (y = 0.4; y < 3.4; y += 0.6) LP.add({ p: [sp[0], y, sp[1]], ch: '|', size: 0.8, color: c, arrive: arr(y, 0.3) });
    SQ.text.line(LG, 'BUS', { origin: [sp[0] - tx * 0.9, 3.9, sp[1] - tz * 0.9], right: [tx, 0, tz], up: UP, n: n3, size: 1.0, spacing: 1.1,
      color: [1, 0.85, 0.5], glow: 0.9, kind: K.WINDOW, a: [3.3, 0, 0.05, 0] });
  }

  // ---------------------------------------------------------------- 차량
  function pickCar(def) {
    return def;
  }
  function addVehicle(o) {
    o.rt = o.road === 'A' ? TA : TB;
    o.P = o.road === 'A' ? ptA : ptB;
    vehicles.push(o);
    fadeLayers.push(o.L, o.La, o.Lb); fadeHulls.push(o.hull);
  }
  function mkLayers(name, cap) {
    return {
      L: R.createLayer({ name: name, order: C.ORDER.street + 2, mode: 'surface', space: 'object', capacity: cap }),
      La: R.createLayer({ name: name + '_l', order: C.ORDER.additive + 4, mode: 'billboard', blend: 'add', space: 'object', capacity: 16 }),
      Lb: R.createLayer({ name: name + '_b', order: C.ORDER.additive + 5, mode: 'surface', blend: 'add', space: 'object', capacity: 32 }),
      hull: R.createHull({ name: name, space: 'object' })
    };
  }
  function lights(o, hw, hl, y, tailY) {
    var sgn, k;
    for (sgn = -1; sgn <= 1; sgn += 2) {
      o.La.add({ p: [sgn * hw * 0.65, y, hl + 0.1], ch: '*', size: 1.2, color: [1, 0.93, 0.75], glow: 2.0 });
      o.La.add({ p: [sgn * hw * 0.65, tailY, -hl - 0.1], ch: '*', size: 0.8, color: [1, 0.15, 0.1], glow: 1.8 });
      for (k = 1; k <= 4; k++) o.Lb.add({ p: [sgn * hw * 0.55, 0.05, hl + k * 1.6], n: DN, up: [0, 0, 1], ch: k < 3 ? 'o' : '.', size: 1.0 + k * 0.1,
        color: [1, 0.9, 0.65, 0.45 - k * 0.09], glow: 0.4 });
    }
    o.La.commit(); o.Lb.commit();
  }
  function box(o, hw, hl, y0, y1, cell, pick) {  // 옆 2면
    var n = y1 - y0;
    SQ.fill.grid(o.L, { origin: [hw, y0, hl], uAxis: [0, 0, -1], vAxis: [0, 1, 0], uLen: 2 * hl, vLen: n, cell: cell, seed: 5, pick: pick });
    SQ.fill.grid(o.L, { origin: [-hw, y0, -hl], uAxis: [0, 0, 1], vAxis: [0, 1, 0], uLen: 2 * hl, vLen: n, cell: cell, seed: 6, pick: pick });
  }
  var WHEEL = '(O)', WCOL = [0.75, 0.75, 0.8];
  function makeBus() {
    var o = mkLayers('bus', 1800), hw = 1.3, hl = 5.4, red = PAL.red, cell = 0.65;
    var nu = Math.floor(2 * hl / (cell * 0.62) + 1e-6), w0 = 3, w1 = nu - 6;
    o.hull.box([-hw, 0.3, -hl], [hw, 4.4, hl]).commit();
    // 옆면 6줄: 바퀴줄 / 붉은 띠 / 아래층 창 / 금색 띠 / 위층 창 / 지붕 가장자리
    function win(f) {
      var k = f.i % 3;
      if (f.i < 1 || f.i >= nu - 1) return { ch: '|', color: tint(red, 0.9) };
      return k === 1 ? { ch: '#', color: PAL.window, glow: 0.8 } : { ch: k === 0 ? '[' : ']', color: [0.9, 0.4, 0.35] };
    }
    box(o, hw, hl, 0.2, 4.4, cell, function (f) {
      var j = f.j, i = f.i;
      if (j === 0) {
        if (i >= w0 && i < w0 + 3) return { ch: WHEEL[i - w0], color: WCOL };
        if (i >= w1 && i < w1 + 3) return { ch: WHEEL[i - w1], color: WCOL };
        return { ch: '=', color: tint(red, 0.6 + 0.3 * f.rnd) };
      }
      if (j === 1) return { ch: i % 6 === 2 ? '|' : '=', color: tint(red, 0.75 + 0.3 * f.rnd) };
      if (j === 3) return { ch: '-', color: tint(PAL.gold, 0.85) };
      if (j === 2 || j === 4) return win(f);
      return { ch: '=', color: tint(red, 0.8 + 0.3 * f.rnd) };
    });
    SQ.fill.grid(o.L, { origin: [-hw, 4.4, hl], uAxis: [1, 0, 0], vAxis: [0, 0, -1], uLen: 2 * hw, vLen: 2 * hl, cell: cell, seed: 7, pick: function (f) { return { ch: f.i % 2 ? '=' : '-', color: tint(red, 0.75 + 0.3 * f.rnd) }; } });
    // 앞면(+Z)과 뒷면: 아래 범퍼 두 줄, 위는 앞유리
    SQ.fill.grid(o.L, { origin: [-hw, 0.2, hl], uAxis: [1, 0, 0], vAxis: [0, 1, 0], uLen: 2 * hw, vLen: 4.2, cell: cell, seed: 8, pick: function (f) { return (f.j === 2 || f.j === 4) ? { ch: '#', color: tint(PAL.window, 0.8), glow: 0.4 } : (f.j === 3 ? { ch: '-', color: tint(PAL.gold, 0.85) } : { ch: '=', color: tint(red, 0.9) }); } });
    SQ.fill.grid(o.L, { origin: [hw, 0.2, -hl], uAxis: [-1, 0, 0], vAxis: [0, 1, 0], uLen: 2 * hw, vLen: 4.2, cell: cell, seed: 9, pick: function (f) { return { ch: '=', color: tint(red, f.j > 1 ? 0.8 : 0.7) }; } });
    o.L.commit();
    lights(o, hw, hl, 1.0, 1.0);
    addVehicle({ road: 'A', sgn: 1, t0: -46, v: 4, L: o.L, La: o.La, Lb: o.Lb, hull: o.hull });
  }
  function makeCar(def) {
    var o = mkLayers('car' + vehicles.length, 600), hw = 0.95, hl = 2.2, col = def.color, cell = 0.6;
    var nu = Math.floor(2 * hl / (cell * 0.62) + 1e-6), w0 = 1, w1 = nu - 4;
    o.hull.box([-hw, 0.25, -hl], [hw, 1.45, hl]).box([-hw + 0.1, 1.45, -1.2], [hw - 0.1, 2.0, 1.0]).commit();
    function body(f) {
      var i = f.i;
      if (f.j === 0) {
        if (i >= w0 && i < w0 + 3) return { ch: WHEEL[i - w0], color: WCOL };
        if (i >= w1 && i < w1 + 3) return { ch: WHEEL[i - w1], color: WCOL };
        return { ch: '=', color: tint(col, 0.8) };
      }
      return { ch: i % 5 === 2 ? '#' : '=', color: tint(col, 1.0 + 0.3 * f.rnd) };
    }
    box(o, hw, hl, 0.25, 1.45, cell, body);
    function cabin(f) { var k = f.i % 3; return k === 1 ? { ch: '#', color: [0.8, 0.88, 1.0], glow: 0.3 } : { ch: k === 0 ? '[' : ']', color: tint(col, 0.9) }; }
    SQ.fill.grid(o.L, { origin: [hw - 0.1, 1.45, 1.0], uAxis: [0, 0, -1], vAxis: [0, 1, 0], uLen: 2.2, vLen: 0.55, cell: 0.55, seed: 10, pick: cabin });
    SQ.fill.grid(o.L, { origin: [-hw + 0.1, 1.45, -1.2], uAxis: [0, 0, 1], vAxis: [0, 1, 0], uLen: 2.2, vLen: 0.55, cell: 0.55, seed: 11, pick: cabin });
    SQ.fill.grid(o.L, { origin: [-hw + 0.1, 2.0, 1.0], uAxis: [1, 0, 0], vAxis: [0, 0, -1], uLen: 2 * hw - 0.2, vLen: 2.2, cell: 0.55, seed: 12, pick: function (f) { return { ch: f.i % 2 ? '=' : '-', color: tint(col, 0.7) }; } });
    SQ.fill.grid(o.L, { origin: [-hw, 0.25, hl], uAxis: [1, 0, 0], vAxis: [0, 1, 0], uLen: 2 * hw, vLen: 1.2, cell: cell, seed: 13, pick: function (f) { return { ch: '=', color: tint(col, 0.8) }; } });
    SQ.fill.grid(o.L, { origin: [hw, 0.25, -hl], uAxis: [-1, 0, 0], vAxis: [0, 1, 0], uLen: 2 * hw, vLen: 1.2, cell: cell, seed: 14, pick: function (f) { return { ch: '=', color: tint(col, 0.7) }; } });
    o.L.commit();
    lights(o, hw, hl, 0.7, 0.8);
    addVehicle({ road: def.road, sgn: def.sgn, t0: def.t0, v: def.v, L: o.L, La: o.La, Lb: o.Lb, hull: o.hull });
  }

  function update(ctx, T, tau) {
    var on = T >= 2.8, g = SQ.smoothstep(2.8, 3.4, T), i, o, span, t, e, p, u, fwd, left, m, gain, dz;
    for (i = 0; i < fadeLayers.length; i++) { fadeLayers[i].visible = on; }
    for (i = 0; i < fadeHulls.length; i++) fadeHulls[i].visible = on;
    for (i = 0; i < vehicles.length; i++) {
      o = vehicles[i];
      span = o.rt[1] - o.rt[0];
      t = o.rt[0] + ((((o.t0 + o.sgn * o.v * tau - o.rt[0]) % span) + span) % span);
      p = o.P(t, o.sgn * 3.2);
      u = [o.P(1, 0)[0] - o.P(0, 0)[0], 0, o.P(1, 0)[1] - o.P(0, 0)[1]];
      fwd = v3.scale(u, o.sgn);
      left = [fwd[2], 0, -fwd[0]];
      m = m4.fromBasis(left, UP, fwd, [p[0], 0, p[1]]);
      o.hull.setMatrix(m); o.L.setMatrix(m); o.La.setMatrix(m); o.Lb.setMatrix(m);
      e = Math.min(t - o.rt[0], o.rt[1] - t);
      gain = g * SQ.smoothstep(0, 10, e);
      // 카메라 쪽(교차점에서 +Z 로 22m 이상)으로 다가오는 구간은 사라진다
      dz = p[1] - CZ;
      if (dz > 0) gain *= 1 - SQ.smoothstep(15, 22, Math.hypot(p[0], dz));
      o.hull.visible = on && gain > 0.01;
      o.L.gain = o.La.gain = o.Lb.gain = gain;
    }
    LH.gain = LF.gain = LL.gain = g;
  }

  SQ.register({ name: 'street', order: 24, build: build, update: update });
})();
