/*
 * 20_building.js  --  본관 (신세계백화점 본점) : 외벽 헐, 외관 글자, 기둥 틀
 *
 * 모듈 이름 'building'.  좌표는 파사드 곡선의 호 길이 s (0..W) 와 높이 y 로 놓는다.
 *   층 'main'      (assemble)  외관 글자: 1층, 간판, 개구부 테두리, 처마, 난간층, 옥상, 지붕 장식
 *   층 'main_win'  (assemble)  불 켜지는 글자: 쇼윈도, 출입구, 간판, 난간층 창문 (WINDOW 종류)
 *   층 'cols'      (led)       개구부 안쪽 기둥 틀 (아이보리), 처마 띠, 받침 띠
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg, K = SQ.K, PAL = C.PAL.rgb, H = C.H, F = SQ.facade, FC = C.FACADE, v3 = SQ.v3;
  var W = F.W, S2 = Math.SQRT1_2, UP = [0, 1, 0], DEG = Math.PI / 180;
  var rnd;

  function tint(c, k) { return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)]; }
  //#panel assemble | building.js
  // 외벽 글자 하나: 파사드 위 s, 높이 y 에 붙인다
  function put(L, s, y, off, ch, size, color, o) {
    var p = F.point(s);            // 곡선 위의 점과 바깥 법선
    return L.add({
      p: [p.x + p.nx * off, y, p.z + p.nz * off],
      n: [p.nx, 0, p.nz], up: UP,
      ch: ch, size: size, color: color,
      glow: o.glow || 0, kind: o.kind || 0, a: o.a,
      // 낮을수록 먼저 도착. prio 는 0.3~0.9초에 먼저
      arrive: SQ.assemble.arrive(y, 0, !!o.prio, rnd())
    });
  }
  // 수평선. 모서리 윤곽과 1층 선은 prio 로 먼저 쌓는다
  function row(L, s0, s1, step, y, off, ch, size, k, o) {
    var s, i = 0, c, j = o.j || 0;       // j: 위치 흔들림
    for (s = s0; s <= s1; s += step, i++) {
      c = typeof ch === 'function' ? ch(i, s) : ch;
      if (!c) continue;
      put(L, s + (rnd() - 0.5) * j, y + (rnd() - 0.4) * j,
        off, c, size, k, o);
    }
  }
  //#endpanel

  function col(L, s, y0, y1, step, off, ch, size, color, o) {
    var y;
    for (y = y0; y <= y1 + 1e-6; y += step) put(L, s, y, off, ch, size, color, o);
  }

  // ------------------------------------------------------------------ 헐
  function buildHull(R) {
    var h = R.createHull({ name: 'main', assemble: true });
    var ss = SQ.gl.sSplit(0, W, 0.5), i, p0, p1, q0, q1;
    // 1층 띠(약간 높게: 무대 바닥과 틈이 안 생기게), 상부 띠
    h.facadeWall(0, W, 0, H.floor1 + 0.2, 0);
    h.facadeWall(0, W, H.openTop, H.roof, 0);
    // 처마: 앞면, 아랫면, 윗면
    h.facadeWall(0, W, H.openTop, H.eaveTop, H.eaveOut);
    for (i = 1; i < ss.length; i++) {
      p0 = F.offset(ss[i - 1], 0); p1 = F.offset(ss[i], 0);
      q0 = F.offset(ss[i - 1], H.eaveOut); q1 = F.offset(ss[i], H.eaveOut);
      h.quad([p0.x, H.openTop, p0.z], [p1.x, H.openTop, p1.z], [q1.x, H.openTop, q1.z], [q0.x, H.openTop, q0.z]);
      h.quad([p0.x, H.eaveTop, p0.z], [p1.x, H.eaveTop, p1.z], [q1.x, H.eaveTop, q1.z], [q0.x, H.eaveTop, q0.z]);
      // 개구부 아래턱(1층 위 바닥 덮개, 안쪽으로 0.5)
      q0 = F.offset(ss[i - 1], -0.5); q1 = F.offset(ss[i], -0.5);
      h.quad([p0.x, H.floor1 + 0.2, p0.z], [p1.x, H.floor1 + 0.2, p1.z], [q1.x, H.floor1 + 0.2, q1.z], [q0.x, H.floor1 + 0.2, q0.z]);
    }
    // 뒷벽(= 건물 양 끝 벽)
    var EL = FC.EL, ER = FC.ER, B = FC.B, top = H.roof;
    h.quad([EL[0], 0, EL[1]], [B[0], 0, B[1]], [B[0], top, B[1]], [EL[0], top, EL[1]]);
    h.quad([ER[0], 0, ER[1]], [B[0], 0, B[1]], [B[0], top, B[1]], [ER[0], top, ER[1]]);
    // 옥상 면
    var roof = [], p;
    for (i = 0; i < ss.length; i++) { p = F.point(ss[i]); roof.push([p.x, top, p.z]); }
    roof.push([B[0], top, B[1]]);
    h.poly(roof);
    // 방 천장 (26)
    var ceil = SQ.room.outline.map(function (o) { return [o[0], H.ground + C.ROOM.ceiling, o[1]]; });
    h.poly(ceil);
    // 모서리 둥근 지붕: 타원체 헐
    var d = dome(), la, sg, a0, a1, r0, r1, y0, y1, N = 16;
    for (la = 0; la < 5; la++) {
      a0 = la * 22 * DEG; a1 = la === 4 ? 90 * DEG : (la + 1) * 22 * DEG;
      r0 = d.rh * Math.cos(a0); r1 = d.rh * Math.cos(a1);
      y0 = top + d.rv * Math.sin(a0); y1 = top + d.rv * Math.sin(a1);
      for (sg = 0; sg < N; sg++) {
        var f0 = sg / N * Math.PI * 2, f1 = (sg + 1) / N * Math.PI * 2;
        h.quad([d.x + r0 * Math.cos(f0), y0, d.z + r0 * Math.sin(f0)], [d.x + r0 * Math.cos(f1), y0, d.z + r0 * Math.sin(f1)],
               [d.x + r1 * Math.cos(f1), y1, d.z + r1 * Math.sin(f1)], [d.x + r1 * Math.cos(f0), y1, d.z + r1 * Math.sin(f0)]);
      }
    }
    h.commit();
  }

  var S_MID = FC.sL1 + FC.lenArc / 2;              // 모서리 호의 가운데 s (피날레 시작 위치)
  function dome() {
    var p = F.offset(S_MID, -4.2);
    return { x: p.x, z: p.z, rh: 4.0, rv: H.dome - H.roof };
  }

  // ------------------------------------------------------------------ 외관 글자
  // 한 면의 글자는 같은 칸 격자: 칸 높이 = 글자 크기, 칸 너비 = 크기 × 0.6, 위치 흔들림 없음.
  var PIERS = (function () {
    var a = [0.35], m;
    for (m = -8; m <= 6; m++) a.push(S_MID + 2.4 + 4.8 * m);
    a.push(W - 0.35);
    return a;
  })();
  var DOORS = [S_MID - 24, S_MID, S_MID + 24];
  // SHINSEGAE 도트 간판 (3x5, 칸 0.8×0.43). 크기를 먼저 재서 자리를 예약하고 그 자리의 벽·창 글자를 비운다
  var SIGN_CELL = 0.8, SIGN_CW = 0.43, SIGN_W = SQ.text.blockSize('SHINSEGAE', { font: '3x5', cell: SIGN_CELL, cellW: SIGN_CW }).width;
  var SIGNS = [10.0, S_MID, 74.0], SIGN_Y0 = 5.95 - 5 * SIGN_CELL;
  function inSign(s) { return SIGNS.some(function (c) { return Math.abs(s - c) < SIGN_W / 2 + SIGN_CW / 2; }); }

  var STONE = ':.\'=|_';
  var GOLDWALL = '#%H';

  // 격자 한 줄: fn(i, s, n) -> null | 문자 | {ch,color,glow,kind,a,off}
  function gridRow(L, y, size, off, fn, o) {
    var cw = size * 0.6, n = Math.floor(W / cw), i, s, r, c;
    for (i = 0; i < n; i++) {
      s = (i + 0.5) * cw;
      r = fn(i, s, n);
      if (!r) continue;
      if (typeof r === 'string') r = { ch: r };
      put(L, s, y, off, r.ch, size, r.color || ivory0(0.5),
        { glow: r.glow !== undefined ? r.glow : (o.glow || 0), kind: r.kind || o.kind || 0, a: r.a, prio: o.prio });
    }
  }
  function ivory0(k) { return tint(PAL.ivory, k); }

  function buildFacade(R) {
    var L = R.createLayer({ name: 'main', order: C.ORDER.main, mode: 'surface', assemble: true, capacity: 8192 });
    var LW = R.createLayer({ name: 'main_win', order: C.ORDER.main + 1, mode: 'surface', assemble: true, capacity: 4096 });
    var GD = PAL.gold, WN = PAL.window, i;
    var RH = 0.85, CW = RH * 0.6, P = { prio: true }, N = {};
    function rowY(r) { return RH * (r + 0.5); }
    function nearCorner(s, cw) { return Math.abs(s - FC.sL1) < cw / 2 || Math.abs(s - FC.sA1) < cw / 2; }
    var pierCol = {};
    PIERS.forEach(function (ps, n) {
      var ci = Math.round(ps / CW - 1);
      if (n === 0) ci = 0;
      if (n === PIERS.length - 1) ci = Math.floor(W / CW) - 2;
      pierCol[ci] = 1; pierCol[ci + 1] = 1;
    });
    var doorAt = function (s) { for (var d = 0; d < 3; d++) if (Math.abs(s - DOORS[d]) < 2.55) return DOORS[d]; return null; };

    // ---- 1층 (0~6m, 7줄)
    // 바닥선: 금빛 문턱 (문 앞), 나머지는 어두운 석재
    gridRow(L, rowY(0), RH, 0, function (i, s) { return doorAt(s) ? { ch: '=', color: tint(GD, 0.8) } : { ch: '=', color: ivory0(0.55) }; }, P);
    // 벽기둥과 위쪽 벽 (석재 문자 세트). 간판 아래 폭은 비운다
    [rowY(1), rowY(2)].forEach(function (y, n) {
      gridRow(L, y, RH, 0, function (i, s) {
        if (doorAt(s) || (n === 1 && inSign(s))) return null;
        if (pierCol[i]) return { ch: '|', color: ivory0(0.8) };
        return null;
      }, N);
    });
    [3, 4, 5, 6].forEach(function (r) {
      gridRow(L, rowY(r), RH, 0, function (i, s) {
        if (inSign(s)) return null;
        if (nearCorner(s, CW)) return { ch: '|', color: ivory0(0.95) };
        if (pierCol[i]) return { ch: '|', color: ivory0(0.7) };
        var q = rnd();
        if (q < 0.1) return null;
        return { ch: STONE.charAt(Math.floor(rnd() * STONE.length)), color: ivory0(0.34 + 0.2 * q) };
      }, N);
    });
    // 1층 지붕선
    gridRow(L, rowY(7), RH, 0, function (i, s) { return { ch: nearCorner(s, CW) ? '+' : '=', color: ivory0(0.9) }; }, P);

    // 쇼윈도 (금색 # % H 블록, 불 켜짐) 와 출입구
    // 쇼윈도 한 칸(베이)의 글자는 모두 같은 점등 시각을 쓴다
    var bayR = [];
    function bayOf(s) { var b = 0; while (b < PIERS.length && PIERS[b] < s) b++; if (bayR[b] === undefined) bayR[b] = rnd(); return bayR[b]; }
    [1, 2].forEach(function (rw) {
      gridRow(LW, rowY(rw), RH, 0, function (i, s) {
        if (doorAt(s) || pierCol[i] || (rw === 2 && inSign(s))) return null;
        var r = bayOf(s);
        return { ch: GOLDWALL.charAt((i + rw) % 3), color: tint(WN, 0.8 + 0.2 * r), glow: 0.5, kind: K.WINDOW, a: [3.3 + 0.2 * r, r * 6, 0.1, 0] };
      }, N);
    });
    DOORS.forEach(function (gc) { door(L, LW, gc, RH, CW); });

    // ---- SHINSEGAE 간판 3개: 5x5 도트 글꼴, 점 하나가 작은 글자(S 는 작은 S 들)
    SIGNS.forEach(function (sc, n) {
      var s0 = sc - SIGN_W / 2, spec = { ch: 'S', color: tint(GD, 1.05), glow: 0.38, kind: K.WINDOW, a: null };
      SQ.text.block(LW, 'SHINSEGAE', {
        font: '3x5', cell: SIGN_CELL, cellW: SIGN_CW, gap: 1, seed: 11 + n,
        place: function (u, v) {
          var p = F.point(s0 + u);
          return { p: [p.x + p.nx * 0.05, SIGN_Y0 + v, p.z + p.nz * 0.05], n: [p.nx, 0, p.nz] };
        },
        fill: function (f) {
          var lt = Math.floor(f.col / 4);
          spec.ch = f.ch; spec.a = [3.3 + 0.03 * lt + 0.02 * n, lt * 0.7, 0.3, 0];
          spec.color = tint(GD, 0.95 + 0.15 * f.rnd);
          return spec;
        }
      });
    });

    // ---- 개구부 테두리 (6.8~24m): 양 끝 벽기둥 2칸 폭
    for (i = 8; i <= 27; i++) {
      gridRow(L, rowY(i), RH, 0, function (k, s, nn) {
        if (k === 0 || k === nn - 1) return { ch: i % 3 ? 'H' : '#', color: ivory0(0.9) };
        if (k === 1 || k === nn - 2) return { ch: '|', color: ivory0(0.75) };
        return null;
      }, P);
    }
    // 모서리 곡면 윤곽 (개구부 안쪽 가장자리)
    [FC.sL1, FC.sA1].forEach(function (sc) {
      var y;
      for (y = rowY(8); y <= rowY(27); y += RH) put(L, sc, y, 0, '|', RH, ivory0(0.5), P);
    });

    // ---- 처마 (24~25.2, 0.8 돌출): 한 줄, 칸 0.48×0.8
    gridRow(L, 24.6, 0.8, H.eaveOut, function (i, s) { return { ch: i % 2 ? '"' : 'v', color: i % 4 < 2 ? ivory0(0.8) : tint(GD, 0.75) }; }, P);

    // ---- 난간층 (25.2~27.6): 줄 + 작은 창 [#] (칸 0.48×0.8)
    gridRow(L, 25.6, 0.8, 0, function (i, s) { return { ch: nearCorner(s, 0.48) ? '+' : '=', color: tint(GD, 0.8) }; }, N);
    gridRow(L, 27.2, 0.8, 0, function (i, s) { return { ch: nearCorner(s, 0.48) ? '+' : '=', color: ivory0(0.9) }; }, P);
    var kc = Math.round((S_MID / 0.48 - 0.5) / 4);
    // 창 하나(글자 [ # ])는 가운데 칸 '#'의 위치와 창 번호로 점등 인자를 한 번만 정한다 (세 글자 동일)
    var winArg = {};
    function winLight(k) {
      if (winArg[k] === undefined) {
        var wsc = (4 * k + 1.5) * 0.48, wp = F.point(wsc), early = k !== kc && SQ.finale.isEarly(1000 + k);
        winArg[k] = early ? 3.3 + 0.2 * rnd() : SQ.finale.onTime([wp.x, 26.4, wp.z]) + 0.0035 * Math.abs(wsc - S_MID);
      }
      return winArg[k];
    }
    gridRow(L, 26.4, 0.8, 0, function (i, s) {
      var m = i % 4, k = Math.floor(i / 4);
      if (m === 3) return { ch: nearCorner(s, 0.48) ? '+' : '|', color: ivory0(0.65) };
      var on = winLight(k);
      return { ch: m === 1 ? '#' : (m === 0 ? '[' : ']'), color: WN, glow: 0.9, kind: K.WINDOW, a: [on, k * 0.9, 0.08, 0] };
    }, N);
    L.commit(); LW.commit();
  }

  // 출입구: 유리문(따뜻한 빛) + 문틀. 칸은 쇼윈도와 같은 격자
  function door(L, LW, sc, RH, CW) {
    var rowsY = [RH * 1.5, RH * 2.5], i0 = Math.round((sc - 1.7) / CW - 0.5), i1 = Math.round((sc + 1.7) / CW - 0.5), i, j, s, mull;
    var im = Math.round(sc / CW - 0.5), q = rnd();      // 문 한 짝의 글자는 같은 점등 시각
    for (i = i0 - 1; i <= i1 + 1; i++) {
      s = (i + 0.5) * CW;
      for (j = 0; j < 2; j++) {
        if (j === 1 && inSign(s)) continue;
        if (i < i0 || i > i1) { put(L, s, rowsY[j], 0, 'H', RH, tint(PAL.ivory, 0.95), {}); continue; }
        mull = i === im;
        put(LW, s, rowsY[j], 0, mull ? '|' : (j ? '#' : 'H'), RH, mull ? PAL.gold : tint(PAL.window, 0.9 + 0.1 * q),
          { glow: 0.6, kind: K.WINDOW, a: [3.3 + 0.2 * q, q * 6, 0.12, 0] });
      }
    }
  }

  // ------------------------------------------------------------------ 옥상 면, 끝 벽, 둥근 지붕
  function buildTop(R) {
    var L = R.createLayer({ name: 'main_top', order: C.ORDER.main, mode: 'surface', assemble: true, capacity: 4096 });
    var d = dome(), i, la;
    var out = SQ.room.outline;
    // 옥상 면 글자 (위에서 볼 때만 보임, 성기게)
    var x0 = -31, z0 = -1.5;
    SQ.fill.grid(L, { origin: [x0, H.roof, z0], uAxis: [1, 0, 0], vAxis: [0, 0, -1], uLen: 58, vLen: 56, cell: 1.8, seed: 8,
      pick: function (f) {
        if (!SQ.room.inside(f.x, f.z) || f.rnd > 0.3) return null;
        if (Math.hypot(f.x - d.x, f.z - d.z) < d.rh + 0.7) return null;
        return { ch: f.rnd < 0.2 ? '+' : (f.rnd < 0.35 ? ':' : '.'), color: tint(PAL.ivory, 0.35 + 0.4 * f.rnd) };
      } });
    // 건물 양 끝 벽(밖에서 비스듬히 볼 때), 성기게
    var EL = FC.EL, ER = FC.ER, B = FC.B;
    var uL = v3.norm([EL[0] - B[0], 0, EL[1] - B[1]]), lenL = Math.hypot(EL[0] - B[0], EL[1] - B[1]);
    var uR = v3.norm([B[0] - ER[0], 0, B[1] - ER[1]]), lenR = Math.hypot(ER[0] - B[0], ER[1] - B[1]);
    function endPick(f) {
      if (f.rnd > 0.25) return null;
      var line = f.j === 0 || f.j === 14 || f.j === 15;
      return { ch: line ? '=' : (f.rnd < 0.15 ? '|' : '.'), color: tint(PAL.ivory, 0.3 + 0.35 * f.rnd) };
    }
    SQ.fill.grid(L, { origin: [B[0], 0, B[1]], uAxis: uL, vAxis: [0, 1, 0], uLen: lenL, vLen: H.roof, cell: 1.8, seed: 5, pick: endPick });
    SQ.fill.grid(L, { origin: [ER[0], 0, ER[1]], uAxis: uR, vAxis: [0, 1, 0], uLen: lenR, vLen: H.roof, cell: 1.8, seed: 6, pick: endPick });
    // 둥근 지붕: 위도 줄마다 밝기 사다리(아래 어둡게 → 위 밝게), 금색과 아이보리를 번갈아
    var LATS = [0, 11, 22, 33, 44, 55, 66, 77];
    var no = F.point(S_MID);
    LATS.forEach(function (deg, n) {
      var lat = deg * DEG, rr = d.rh * Math.cos(lat), yy = H.roof + d.rv * Math.sin(lat);
      var cnt = Math.max(6, Math.round(2 * Math.PI * rr / 0.5)), ph, ch = SQ.ascii.ramp(0.45 + 0.5 * deg / 90);
      for (i = 0; i < cnt; i++) {
        ph = i / cnt * Math.PI * 2 + (n % 2) * 0.5 * Math.PI * 2 / cnt;
        var cx = Math.cos(ph), sz = Math.sin(ph);
        if (cx * no.nx + sz * no.nz < -0.55) continue;           // 뒤쪽 반은 생략
        var nn = v3.norm([cx * Math.cos(lat) * d.rv, Math.sin(lat) * d.rh, sz * Math.cos(lat) * d.rv]);
        var right = [sz, 0, -cx];
        var up = v3.cross(nn, right);
        L.add({ p: [d.x + rr * cx, yy, d.z + rr * sz], n: nn, up: up, ch: ch, size: 0.8,
          color: n % 2 ? tint(PAL.gold, 0.8 + 0.2 * deg / 80) : tint(PAL.ivory, 0.6 + 0.4 * deg / 80), glow: 0,
          arrive: SQ.assemble.arrive(yy, 0, false, rnd()) });
      }
    });
    L.add({ p: [d.x, H.dome + 0.6, d.z], n: [no.nx, 0, no.nz], up: UP, ch: '*', size: 1.2, color: PAL.gold, glow: 0.5,
      arrive: SQ.assemble.arrive(H.dome, 0, false, 0.5) });
    L.commit();
  }

  // ------------------------------------------------------------------ 기둥 틀 (led)
  function buildCols(R) {
    var CL = C.COLS, IV = PAL.ivory, SZ = 0.8;
    var hull = R.createHull({ name: 'cols', assemble: false });
    var L = R.createLayer({ name: 'cols', order: C.ORDER.cols, mode: 'surface', led: true, capacity: 6144 });
    function octagon(cx, cz, r) {
      var poly = [], q;
      for (q = 0; q < 8; q++) poly.push([cx + Math.cos(q / 8 * Math.PI * 2 + Math.PI / 8) * r, cz + Math.sin(q / 8 * Math.PI * 2 + Math.PI / 8) * r]);
      return poly;
    }
    function ring(cx, cz, th0, y, r, ch, n, color, span) {
      var q, a;
      for (q = 0; q < n; q++) {
        a = th0 + (q / (n - 1) - 0.5) * 2 * span * DEG;
        L.add({ p: [cx + Math.cos(a) * r, y, cz + Math.sin(a) * r], n: [Math.cos(a), 0, Math.sin(a)], up: UP,
          ch: ch, size: SZ, color: color, glow: 0 });
      }
    }
    var SHAFT = ['[', 'H', ']'];
    CL.s.forEach(function (s) {
      var p = F.offset(s, -CL.inset), fp = F.point(s), th0 = Math.atan2(fp.nz, fp.nx), y, k, a, b, row;
      hull.prism(octagon(p.x, p.z, 0.62), CL.y0, CL.y1);
      hull.prism(octagon(p.x, p.z, 0.95), CL.y0, CL.y0 + 0.9);          // 받침
      hull.prism(octagon(p.x, p.z, 0.95), CL.y1 - 1.0, CL.y1);          // 주두
      // 몸통: 세로 3줄 [H] (앞쪽 반원)
      for (k = 0; k < 3; k++) {
        a = th0 + (k / 2 - 0.5) * 2 * 52 * DEG;
        b = 0.65 + 0.3 * Math.cos((k / 2 - 0.5) * 2 * 52 * DEG * 0.8);
        for (y = CL.y0 + 2.0, row = 0; y <= CL.y1 - 2.0 + 1e-6; y += SZ, row++) {
          L.add({ p: [p.x + Math.cos(a) * CL.radius, y, p.z + Math.sin(a) * CL.radius], n: [Math.cos(a), 0, Math.sin(a)], up: UP,
            ch: k === 1 ? (row % 2 ? 'H' : '#') : SHAFT[k], size: SZ, color: tint(IV, b * (k === 1 ? 0.95 : 0.85)), glow: 0 });
        }
      }
      // 받침과 주두
      ring(p.x, p.z, th0, CL.y0 + 0.4, 1.0, '#', 6, tint(IV, 0.85), 85);
      ring(p.x, p.z, th0, CL.y0 + 1.2, 0.82, '=', 6, tint(IV, 0.95), 85);
      ring(p.x, p.z, th0, CL.y1 - 0.4, 1.0, '#', 6, tint(IV, 0.9), 85);
      ring(p.x, p.z, th0, CL.y1 - 1.2, 0.85, 'T', 6, tint(IV, 0.9), 85);
    });

    // 처마 띠(22~24)와 받침 띠(6~7): 파사드 안쪽 0.6, 베이는 비운다. 칸 0.42×0.7
    var off = -0.6, bays = [C.BAYS.entry.s, C.BAYS.exit.s], hw = C.BAYS.clear / 2 + 0.3, CWB = SZ * 0.6;
    function inBay(s) { return Math.abs(s - bays[0]) < hw || Math.abs(s - bays[1]) < hw; }
    hull.facadeWall(0, W, CL.bandY0, CL.bandY1, off);
    function bandRow(y, ch, color, skipBay) {
      var s, i, p, c, n = Math.floor(W / CWB);
      for (i = 0; i < n; i++) {
        s = (i + 0.5) * CWB;
        if (skipBay && inBay(s)) continue;
        c = typeof ch === 'function' ? ch(i) : ch;
        if (!c) continue;
        p = F.point(s);
        L.add({ p: [p.x + p.nx * off, y, p.z + p.nz * off], n: [p.nx, 0, p.nz], up: UP, ch: c, size: SZ, color: color, glow: 0 });
      }
    }
    bandRow(23.2, '=', tint(IV, 0.9), false);
    bandRow(22.4, function (i) { return i % 2 ? '.' : 'H'; }, tint(IV, 0.85), false);
    // 받침 띠 헐은 베이를 피해 조각으로
    var segs = [[0, bays[0] - hw], [bays[0] + hw, bays[1] - hw], [bays[1] + hw, W]];
    segs.forEach(function (sg) { hull.facadeWall(sg[0], sg[1], CL.y0, CL.y0 + 1.0, off); });
    bandRow(7.4, function (i) { return i % 2 ? 'n' : '='; }, tint(IV, 0.8), true);
    hull.commit(); L.commit();
    return L;
  }

  function build(ctx) {
    var R = ctx.R;
    rnd = SQ.rng(17);
    buildHull(R);
    buildFacade(R);
    buildTop(R);
    var cl = buildCols(R);
    SQ.building = { S_MID: S_MID, colsCount: cl.count };
  }

  SQ.register({ name: 'building', order: 20, build: build });
})();
