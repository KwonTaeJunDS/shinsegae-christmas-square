/*
 * 50_demo.js  --  W0c 판정 컷 (임시 본관 + 임시 기차 + 눈 + 불빛). M1 시작 때 삭제한다.
 * 해시 stress=1 이면 3만 글자 시험 층을 더한다.
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg, K = SQ.K, PAL = C.PAL.rgb, F = SQ.facade, FC = C.FACADE, m4 = SQ.m4, v3 = SQ.v3;
  var W = F.W, S2 = Math.SQRT1_2;
  var R, cars = [], stress = /stress=1/.test(location.hash);
  var TEXT = 'THE SHINSEGAE SQUARE MERRY CHRISTMAS ';

  function ch(i, j) { return TEXT.charAt(((i + j * 7) % TEXT.length + TEXT.length) % TEXT.length); }
  function tint(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }

  function build(ctx) {
    R = ctx.R || ctx.renderer;
    buildShell();
    buildTower();
    buildRoom();
    buildTrain();
    buildSky();
  }

  // ---- 본관 외벽: 1층 띠 + 상부 띠 (사이는 개구부)
  function buildShell() {
    var h = R.createHull({ name: 'shell', assemble: true });
    h.facadeWall(0, W, 0, C.H.floor1, 0);
    h.facadeWall(0, W, C.H.openTop, C.H.roof, 0);
    var EL = FC.EL, ER = FC.ER, B = FC.B, top = C.H.roof;
    h.quad([EL[0], 0, EL[1]], [B[0], 0, B[1]], [B[0], top, B[1]], [EL[0], top, EL[1]]);
    h.quad([ER[0], 0, ER[1]], [B[0], 0, B[1]], [B[0], top, B[1]], [ER[0], top, ER[1]]);
    var roof = [], ss = SQ.gl.sSplit(0, W, 0.5), i, p;
    for (i = 0; i < ss.length; i++) { p = F.point(ss[i]); roof.push([p.x, top, p.z]); }
    roof.push([B[0], top, B[1]]);
    h.poly(roof);
    h.commit();

    var L = R.createLayer({ name: 'main', order: C.ORDER.main, mode: 'surface', assemble: true, capacity: 8192 });
    var wins = [[4, 8], [12, 16], [20, 24], [60, 64], [68, 72]]; // 쇼윈도 s 구간
    function inWin(s, y) {
      if (y < 1.2 || y > 4.8) return false;
      for (var k = 0; k < wins.length; k++) if (s >= wins[k][0] && s <= wins[k][1]) return true;
      return false;
    }
    function pickBand(top) {
      return function (f) {
        if (inWin(f.s, f.y)) return null;
        var corner = f.s > FC.sL1 - 4 && f.s < FC.sA1 + 4;
        var c = top && f.j === 0 ? C.PAL.rgb.gold : tint(PAL.ivory, 0.75 + 0.25 * f.rnd);
        return { ch: ch(f.i, f.j), color: c, prio: corner || f.y < 1.0 };
      };
    }
    SQ.fill.facade(L, { s0: 0, s1: W, y0: 0, y1: C.H.floor1, cell: C.G.building, seed: 3, pick: pickBand(false) });
    SQ.fill.facade(L, { s0: 0, s1: W, y0: C.H.openTop, y1: C.H.roof, cell: C.G.building, seed: 4, pick: pickBand(true) });
    // 뒤쪽 외벽 (밖에서 보이는 면)
    var uL = v3.norm([EL[0] - B[0], 0, EL[1] - B[1]]), lenL = Math.hypot(EL[0] - B[0], EL[1] - B[1]);
    SQ.fill.grid(L, { origin: [B[0], 0, B[1]], uAxis: uL, vAxis: [0, 1, 0], uLen: lenL, vLen: top, cell: 1.3, seed: 5,
      pick: function (f) { return { ch: ch(f.i, f.j), color: tint(PAL.ivory, 0.5 + 0.3 * f.rnd) }; } });
    var uR = v3.norm([B[0] - ER[0], 0, B[1] - ER[1]]), lenR = Math.hypot(ER[0] - B[0], ER[1] - B[1]);
    SQ.fill.grid(L, { origin: [ER[0], 0, ER[1]], uAxis: uR, vAxis: [0, 1, 0], uLen: lenR, vLen: top, cell: 1.3, seed: 6,
      pick: function (f) { return { ch: ch(f.i, f.j), color: tint(PAL.ivory, 0.5 + 0.3 * f.rnd) }; } });
    L.commit();

    // 쇼윈도 (WINDOW 종류)
    var LW = R.createLayer({ name: 'windows', order: C.ORDER.main + 1, mode: 'surface', assemble: true, capacity: 1024 });
    wins.forEach(function (w, k) {
      SQ.fill.facade(LW, { s0: w[0], s1: w[1], y0: 1.2, y1: 4.8, cell: C.G.mid, seed: 10 + k, prio: true,
        pick: function (f) {
          var on = SQ.finale.isEarly(k * 100 + f.i) ? 3.3 + 0.2 * f.rnd : SQ.finale.onTime([f.x, f.y, f.z]);
          return { ch: '#', color: PAL.window, glow: 1.1, kind: K.WINDOW, a: [on, f.rnd * 6, 0.12, 0] };
        } });
    });
    LW.commit();
  }

  // ---- 높은 건물 (조립 낙하 확인용, 높이 56)
  function buildTower() {
    var h = R.createHull({ name: 'tower', assemble: true });
    h.box([-29, 0, -99], [17, 56, -69]).commit();
    var L = R.createLayer({ name: 'tower', order: C.ORDER.city, mode: 'surface', assemble: true, capacity: 4096 });
    SQ.fill.grid(L, { origin: [-29, 0, -69], uAxis: [1, 0, 0], vAxis: [0, 1, 0], uLen: 46, vLen: 56, cell: 1.2, seed: 9,
      pick: function (f) {
        var lit = f.rnd < 0.18;
        return { ch: lit ? '#' : ch(f.i, f.j), color: lit ? PAL.window : tint(PAL.glass, 0.45), glow: lit ? 0.8 : 0 };
      } });
    L.commit();
  }

  // ---- 방: 바닥, 뒷벽(안쪽), 기둥
  function buildRoom() {
    var out = SQ.room.outline, back = SQ.room.back, i, j;
    // 바닥 헐: 2m 격자 높이장
    var hf = R.createHull({ name: 'floor', assemble: true });
    var x0 = -34, x1 = 30, z0 = -58, z1 = -2, step = 2, ax, az, c;
    function hgt(x, z) { return SQ.stage.height(x, z) - 0.03; }
    for (ax = x0; ax < x1; ax += step) for (az = z0; az < z1; az += step) {
      if (!SQ.room.inside(ax + 1, az + 1)) continue;
      var a = [ax, hgt(ax, az), az], b = [ax + step, hgt(ax + step, az), az], cc = [ax + step, hgt(ax + step, az + step), az + step], d = [ax, hgt(ax, az + step), az + step];
      SQ.geo.quad(a, b, cc, d, { tri: function () { hf.tris(Array.prototype.slice.call(arguments)); } });
    }
    hf.commit();

    var LS = R.createLayer({ name: 'stage', order: C.ORDER.stage, mode: 'surface', led: true, capacity: 8192 });
    // 바닥 눈 글자
    var rng = SQ.rng(21), n;
    for (ax = x0; ax < x1; ax += 0.9) for (az = z0; az < z1; az += 0.9) {
      var gx = ax + rng() * 0.3, gz = az + rng() * 0.3;
      if (!SQ.room.inside(gx, gz)) continue;
      var e = 0.5, hx = (SQ.stage.height(gx + e, gz) - SQ.stage.height(gx - e, gz)) / (2 * e), hz = (SQ.stage.height(gx, gz + e) - SQ.stage.height(gx, gz - e)) / (2 * e);
      n = v3.norm([-hx, 1, -hz]);
      LS.add({ p: [gx, SQ.stage.height(gx, gz), gz], n: n, ch: rng() < 0.5 ? '*' : '.', size: C.G.fine * 1.4, color: tint(PAL.snow, 0.6 + 0.4 * rng()), glow: 0.2 });
    }
    // 뒷벽(안쪽) 별과 글줄
    var o0 = out[0], oN = out[out.length - 2];
    var lenA = Math.hypot(back[0] - o0[0], back[1] - o0[1]), lenB = Math.hypot(oN[0] - back[0], oN[1] - back[1]);
    function sky(f) {
      if (f.rnd < 0.7) return null;
      return { ch: f.rnd < 0.85 ? '.' : '*', color: f.rnd > 0.95 ? PAL.window : tint(PAL.glass, 0.9), glow: 0.5, kind: K.TWINKLE, a: [f.rnd * 7, 0.15 + f.rnd * 0.3, 0, 0] };
    }
    SQ.fill.grid(LS, { origin: [o0[0], 8, o0[1]], uAxis: [S2, 0, -S2], vAxis: [0, 1, 0], uLen: lenA, vLen: 17.5, cell: C.G.mid, seed: 31, pick: sky });
    SQ.fill.grid(LS, { origin: [back[0], 8, back[1]], uAxis: [S2, 0, S2], vAxis: [0, 1, 0], uLen: lenB, vLen: 17.5, cell: C.G.mid, seed: 32, pick: sky });
    SQ.text.line(LS, 'MERRY CHRISTMAS', { origin: [back[0] + S2 * 6, 16, back[1] + S2 * 6 - 1.5], right: [S2, 0, S2], up: [0, 1, 0], n: [-S2, 0, S2], size: 1.6, color: PAL.gold, glow: 1.0, align: 'left' });
    LS.commit();

    // 기둥
    var colS = [13.0, 23.75, 33.75, 49.5, 59.5, 68.0];
    var hc = R.createHull({ name: 'cols', assemble: false });
    var LC = R.createLayer({ name: 'cols', order: C.ORDER.cols, mode: 'surface', led: true, capacity: 4096 });
    colS.forEach(function (s, k) {
      var p = F.offset(s, -C.COLS.inset), poly = [], q, y, ang;
      for (q = 0; q < 8; q++) { ang = q / 8 * Math.PI * 2; poly.push([p.x + Math.cos(ang) * C.COLS.radius, p.z + Math.sin(ang) * C.COLS.radius]); }
      hc.prism(poly, C.COLS.y0, C.COLS.y1);
      for (y = C.COLS.y0 + 0.4; y < C.COLS.y1; y += 0.6) for (q = 0; q < 10; q++) {
        ang = (q + (Math.round((y - 6) / 0.6) % 2) * 0.5) / 10 * Math.PI * 2;
        LC.add({ p: [p.x + Math.cos(ang) * C.COLS.radius, y, p.z + Math.sin(ang) * C.COLS.radius], n: [Math.cos(ang), 0, Math.sin(ang)], up: [0, 1, 0],
          ch: ch(q, Math.round(y)), size: C.G.mid, color: tint(PAL.ivory, 0.8), glow: 0.35 });
      }
    });
    hc.commit(); LC.commit();
  }

  // ---- 기차 (출구 베이 φ45° 에 반쯤 걸침)
  var CAR_DEF = [{ len: 9, t: 'loco' }, { len: 5, t: 'tender' }, { len: 8, t: 'coach' }, { len: 8, t: 'coach' }, { len: 8, t: 'coach' }];
  var GAP = 0.9, BW = 1.5, BH = 4.2;
  function buildTrain() {
    var off = 0;
    CAR_DEF.forEach(function (d, k) {
      var hl = d.len / 2, hull = R.createHull({ name: 'car' + k, space: 'object' });
      hull.box([-BW + 0.04, 0.1, -hl + 0.04], [BW - 0.04, BH - 0.04, hl - 0.04]).commit();
      var L = R.createLayer({ name: 'car' + k, order: C.ORDER.train, mode: 'surface', space: 'object', capacity: 2048 });
      var red = d.t === 'loco' ? tint(PAL.red, 1.1) : PAL.red;
      function sidePick(f) {
        var top = f.j === Math.floor(BH / 0.42) - 1, win = d.t === 'coach' && f.j >= 4 && f.j <= 7 && (f.i % 7) < 5;
        if (top || f.j === 0) return { ch: '=', color: PAL.gold };
        if (win) return { ch: '#', color: PAL.window, glow: 0.9 };
        return { ch: ch(f.i, f.j), color: tint(red, 0.8 + 0.4 * f.rnd) };
      }
      function plain(f) { return { ch: ch(f.i, f.j), color: tint(red, 0.8 + 0.4 * f.rnd) }; }
      var cell = C.G.fine;
      SQ.fill.grid(L, { origin: [BW, 0, hl], uAxis: [0, 0, -1], vAxis: [0, 1, 0], uLen: d.len, vLen: BH, cell: cell, seed: 41 + k, pick: sidePick });
      SQ.fill.grid(L, { origin: [-BW, 0, -hl], uAxis: [0, 0, 1], vAxis: [0, 1, 0], uLen: d.len, vLen: BH, cell: cell, seed: 51 + k, pick: sidePick });
      SQ.fill.grid(L, { origin: [-BW, BH, hl], uAxis: [1, 0, 0], vAxis: [0, 0, -1], uLen: 2 * BW, vLen: d.len, cell: cell, seed: 61 + k, pick: plain });
      SQ.fill.grid(L, { origin: [-BW, 0, hl], uAxis: [1, 0, 0], vAxis: [0, 1, 0], uLen: 2 * BW, vLen: BH, cell: cell, seed: 71 + k, pick: plain });
      SQ.fill.grid(L, { origin: [BW, 0, -hl], uAxis: [-1, 0, 0], vAxis: [0, 1, 0], uLen: 2 * BW, vLen: BH, cell: cell, seed: 81 + k, pick: plain });
      L.commit();
      cars.push({ hull: hull, layer: L, len: d.len, off: off });
      off += d.len + GAP;
    });
  }

  // 출구에서 d m 지난 위치(원 위, 안쪽은 같은 원을 따라 무대 바닥 높이)
  function track(d) {
    var phi = 45 + d / C.ORBIT.R * 180 / Math.PI, p = SQ.orbit.point(phi), y;
    if (d >= 0) y = 7.0 + 6.5 * Math.sin(Math.PI * (phi - 45) / 270); else y = SQ.stage.height(p.x, p.z) + 0.8;
    return [p.x, y, p.z];
  }
  function headDist(T) { // 속도표 근사 (T -> 머리의 출구 통과 거리)
    var tbl = [[3.8, -30], [5.0, 0], [7.5, 16], [13.5, 19], [18, 60]], i, a, b, t;
    if (T <= tbl[0][0]) return tbl[0][1] - (tbl[0][0] - T) * 20;
    for (i = 1; i < tbl.length; i++) if (T <= tbl[i][0]) { a = tbl[i - 1]; b = tbl[i]; t = SQ.ease.smooth((T - a[0]) / (b[0] - a[0])); return a[1] + (b[1] - a[1]) * t; }
    return 60;
  }
  function update(ctx, T, tau) {
    var head = headDist(T), k, c, dc, pf, pr, fwd, pos, cdir, bank, upv, left, m;
    for (k = 0; k < cars.length; k++) {
      c = cars[k];
      dc = head - c.off - c.len / 2;
      c.hull.visible = c.layer.visible = dc > -20;
      if (!c.layer.visible) continue;
      pf = track(dc + c.len * 0.35); pr = track(dc - c.len * 0.35);
      fwd = v3.norm(v3.sub(pf, pr));
      pos = v3.lerp(pf, pr, 0.5);
      if (T > 12.5 && T < 14.5) pos[1] += 0; // 위아래 흔들림은 W3 몫
      cdir = v3.norm([-pos[0], 0, -pos[2]]);
      bank = dc > 0 ? 20 * Math.PI / 180 * SQ.smoothstep(0, 10, dc) : 0;
      upv = v3.norm([cdir[0] * Math.sin(bank), Math.cos(bank), cdir[2] * Math.sin(bank)]);
      upv = v3.norm(v3.sub(upv, v3.scale(fwd, v3.dot(upv, fwd))));
      left = v3.norm(v3.cross(upv, fwd));
      m = m4.fromBasis(left, upv, fwd, pos);
      c.hull.setMatrix(m); c.layer.setMatrix(m);
    }
  }

  // ---- 하늘: 눈, 별, 가산 불빛
  function buildSky() {
    var rng = SQ.rng(77), i;
    var LN = R.createLayer({ name: 'snow', order: C.ORDER.snow, mode: 'billboard', capacity: 2048 });
    for (i = 0; i < 1500; i++) {
      LN.add({ p: [-90 + rng() * 180, rng() * 70, -40 + rng() * 130], ch: rng() < 0.5 ? '*' : '·', size: 0.35 + rng() * 0.35, color: PAL.snow,
        kind: K.SNOW, a: [rng(), 1.5 + rng() * 2, 0.4 + rng() * 1.2, 0] });
    }
    LN.commit();
    var LA = R.createLayer({ name: 'lights', order: C.ORDER.additive, mode: 'billboard', blend: 'add', fog: 0.3, capacity: 512 });
    for (i = 0; i < 80; i++) {
      LA.add({ p: [-220 + rng() * 440, 50 + rng() * 120, -260 + rng() * 60], ch: '*', size: 2.5 + rng() * 2, color: rng() < 0.5 ? PAL.snow : PAL.glass,
        glow: 1.0, kind: K.TWINKLE, a: [rng(), 0.1 + rng() * 0.3, 0, 0] });
    }
    [[-16, 9, 22], [-6, 9, 24], [6, 9, 24], [16, 9, 22], [26, 9, 12], [-26, 9, 12]].forEach(function (p) {
      LA.add({ p: p, ch: '·', size: 4, color: PAL.window, glow: 1.6 });
    });
    LA.commit();
    if (stress) {
      var LT = R.createLayer({ name: 'stress', order: 76, mode: 'billboard', capacity: 30000 });
      for (i = 0; i < 30000; i++) {
        LT.add({ p: [-70 + rng() * 140, rng() * 60, -30 + rng() * 70], ch: String.fromCharCode(65 + (i % 26)), size: 0.5, color: tint(PAL.ivory, 0.5 + 0.5 * rng()),
          glow: rng() < 0.1 ? 0.6 : 0, kind: K.TWINKLE, a: [rng(), 0.2 + rng() * 0.5, 0, 0] });
      }
      LT.commit();
    }
  }

  SQ.register({ name: 'demo', order: 50, build: build, update: update });
})();
