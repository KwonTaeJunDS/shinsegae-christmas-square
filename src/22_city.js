/*
 * 22_city.js  --  주변 건물 (면세점 타워, L'ESCAPE, 유리 빌딩, 가로 건물, 먼 스카이라인)
 * 모듈 city. 건물마다 상자 헐(assemble) + 카메라 쪽 면(앞, 좌, 우)의 글자 층.
 * 구조선(층선, 기둥선)은 어둡게, 창문은 WINDOW 종류로 점등 시각을 가진다.
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg, K = SQ.K, PAL = C.PAL.rgb, F = SQ.facade, S2 = Math.SQRT1_2;
  var R, LC, LS, HC, HS, winId = 0, rngW, stats = { city: 0, skyline: 0, windows: 0 };

  function tint(c, k) { return [c[0] * k, c[1] * k, c[2] * k]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  //#panel finale | city.js
  // 창문 하나의 켜지는 시각 (WINDOW 종류의 a0)
  function windowOnTime(id, x, y, z, rnd) {
    // 약 15% 는 초반(간판과 함께) 켜진다
    if (SQ.finale.isEarly(id)) return 3.3 + 0.2 * rnd;
    // 나머지는 피날레 신호: 가운데 층에서 위아래로 번진다
    return SQ.finale.onTime([x, y, z]);
  }
  //#endpanel
  function addStatic(L, x, y, z, n, up, ch, size, color, rnd) {
    L.add({ p: [x, y, z], n: n, up: up, ch: ch, size: size, color: color, glow: 0, kind: K.STATIC,
      arrive: SQ.assemble.arrive(y, 0, false, rnd) });
  }

  // 건물마다 재질: ch 칸 높이(칸 너비 0.6배), bay 한 칸(기둥 1열 + 창 열들), fr 한 층의 줄 수(띠 1줄 + 창 줄들)
  // win 창 줄마다의 글자 무늬, band 층띠, pillar 기둥, wallCol 벽 색, fill 벽 채움률
  var IV = PAL.ivory, GL = PAL.glass, GD = PAL.gold;
  function winStyle(o) { o.glow = o.glow == null ? 0.4 : o.glow; o.off = 0.07; return o; }
  var STYLE = {
    tower:  winStyle({ ch: 1.3, bay: 4, fr: 3, win: ['HHH', '###'], band: '=', pillar: '|!', wallCol: tint(IV, 0.24), wc: PAL.window, wc2: [1, 0.86, 0.6], fill: 1 }),
    escape: winStyle({ ch: 1.3, bay: 5, fr: 3, win: ['%+%+', '+%+%'], band: '-', pillar: ':', wallCol: tint(mix(IV, GD, 0.5), 0.26), wc: PAL.window, wc2: [1, 0.9, 0.7], fill: 1 }),
    glass:  winStyle({ ch: 1.3, bay: 4, fr: 3, win: ['[=]', '[-]'], band: '-', pillar: '|', wallCol: tint(GL, 0.24), wc: [0.62, 0.78, 1.0], wc2: [0.78, 0.9, 1.0], glow: 0.45, fill: 1 }),
    far:    winStyle({ ch: 2.4, bay: 3, fr: 3, win: ['=+', '+='], band: '-', pillar: '|', wallCol: tint(GL, 0.2), wc: tint(PAL.window, 0.8), wc2: tint(GL, 0.7), glow: 0.3, fill: 0.3, wskip: 0.45, far: true })
  };
  var FLANK = [
    winStyle({ ch: 1.3, bay: 4, fr: 3, win: ['O0O', '0O0'], band: '_', pillar: 'I', wallCol: tint(IV, 0.2), wc: PAL.window, wc2: [1, 0.8, 0.55], fill: 1 }),
    winStyle({ ch: 1.3, bay: 4, fr: 3, win: ['WWW', 'MMM'], band: '=', pillar: '/', wallCol: tint(mix(IV, GL, 0.3), 0.2), wc: [1, 0.86, 0.6], wc2: [0.8, 0.9, 1], fill: 1 }),
    winStyle({ ch: 1.3, bay: 4, fr: 3, win: ['@8@', '8@8'], band: '-', pillar: '!', wallCol: tint(GD, 0.2), wc: PAL.window, wc2: [1, 0.7, 0.45], fill: 1 }),
    winStyle({ ch: 1.3, bay: 4, fr: 3, win: ['#=#', '=#='], band: '_', pillar: '[', wallCol: tint(IV, 0.18), wc: PAL.window, wc2: [1, 0.8, 0.6], fill: 1 }),
    winStyle({ ch: 1.3, bay: 4, fr: 3, win: ['E3E', '3E3'], band: '=', pillar: '\\', wallCol: tint(mix(IV, GD, 0.3), 0.2), wc: [1, 0.85, 0.55], wc2: [1, 0.72, 0.5], fill: 1 })
  ];

  // 면 하나: o = 왼쪽 아래 모서리(바깥에서 볼 때) [x,z], r = 오른쪽 방향 [x,z], n = 바깥 법선 [x,z]
  // 칸 격자(칸 너비 = 높이 x 0.6)에 글자를 채운다: 층띠 줄, 기둥 열, 창 덩어리(덩어리마다 점등 시각 하나)
  function face(L, st, o, r, n, w, h, skip) {
    var n3 = [n[0], 0, n[1]], up = [0, 1, 0], ch = st.ch, cw = ch * 0.6, cnt0 = L.count;
    var cols = Math.max(1, Math.floor(w / cw)), rows = Math.max(1, Math.floor(h / ch));
    var u0 = (w - cols * cw) / 2, c, rr, fl, bc, u, y, x, z, bi, rnd, wgrp = null, gk = -1, wins = {}, chr, col, pc, wr;
    for (rr = 0; rr < rows; rr++) {
      y = (rr + 0.5) * ch;
      fl = Math.floor(rr / st.fr); wr = rr % st.fr;
      for (c = 0; c < cols; c++) {
        u = u0 + (c + 0.5) * cw; x = o[0] + r[0] * u; z = o[1] + r[1] * u;
        if (skip && skip(u, y)) continue;
        bc = c % st.bay;
        if (rr === rows - 1 || wr === 0 || bc === 0) {          // 벽: 옥상 띠, 층띠, 기둥
          if (st.fill < 1 && rngW() > st.fill) continue;
          if (rr === rows - 1) { chr = '='; col = tint(st.wallCol, 1.25); }
          else if (rr === 0) { chr = '_'; col = tint(st.wallCol, 1.1); }
          else if (wr === 0) { chr = st.band; col = tint(st.wallCol, 0.85 + 0.3 * rngW()); }
          else { chr = SQ.ascii.from(st.pillar, rngW()); col = tint(st.wallCol, 0.8 + 0.4 * rngW()); }
          addStatic(L, x, y, z, n3, up, chr, ch, col, rngW());
        } else {                                                  // 창 덩어리: 같은 (칸, 층)은 같은 시각
          bi = Math.floor(c / st.bay);
          gk = fl * 1000 + bi;                                     // 면 안에서 (층, 칸) 마다 창 하나: 행이 달라도 공유
          wgrp = wins[gk];
          if (!wgrp) {
            var uc = u0 + (bi * st.bay + (st.bay + 1) / 2) * cw, yc = (fl * st.fr + (st.fr + 1) / 2) * ch;
            rnd = rngW();
            wgrp = wins[gk] = { id: winId++, rnd: rnd, c: mix(st.wc, st.wc2 || st.wc, rnd),
              t: windowOnTime(winId - 1, o[0] + r[0] * uc, yc, o[1] + r[1] * uc, rnd), ph: rngW() * 6.28 };
            stats.windows++;
          }
          if (st.far && rngW() < (st.wskip || 0.3)) continue;
          var row = st.win[(wr - 1) % st.win.length];
          chr = row.charAt((bc - 1) % row.length);
          if (chr === ' ') continue;
          L.add({ p: [x, y, z], n: n3, up: up, ch: chr, size: ch, color: tint(wgrp.c, 0.8 + 0.4 * rngW()),
            glow: st.glow, kind: K.WINDOW, a: [wgrp.t, wgrp.ph, st.off, 0],
            arrive: SQ.assemble.arrive(y, 0, false, wgrp.rnd) });
        }
      }
    }
    return L.count - cnt0;
  }

  function roof(L, st, O, r, n, w, d, h) {
    var up = [0, 0, 0], u, v, nn = [0, 1, 0], x, z, chs = '.:+';
    up[0] = -n[0]; up[2] = -n[1];
    var col = st.wallCol, pitch = st.far ? 3.6 : 1.9, sz = st.far ? 2.4 : 1.3;
    for (v = pitch / 2; v < d; v += pitch) for (u = pitch / 2; u < w; u += pitch) {
      x = O[0] + r[0] * u - n[0] * v; z = O[1] + r[1] * u - n[1] * v;
      if (rngW() < 0.4) continue;
      addStatic(L, x, h, z, nn, up, chs.charAt((rngW() * 3) | 0), sz, tint(col, 0.6 + 0.5 * rngW()), rngW());
    }
  }

  // 건물 하나. O = 앞면 왼쪽 아래 모서리 [x,z], r, n, w(앞면 폭), d(깊이), h, faces: 'F','R'(오른쪽 끝),'L'(왼쪽 끝)
  function building(HH, L, st, O, r, n, w, d, h, faces, skip, noRoof) {
    var p0 = O, p1 = [O[0] + r[0] * w, O[1] + r[1] * w], p2 = [p1[0] - n[0] * d, p1[1] - n[1] * d], p3 = [O[0] - n[0] * d, O[1] - n[1] * d];
    HH.prism([p0, p1, p2, p3], 0, h);
    if (faces.indexOf('F') >= 0) face(L, st, O, r, n, w, h, skip);
    if (faces.indexOf('R') >= 0) face(L, st, p1, [r[1], -r[0]], r, d, h);
    if (faces.indexOf('L') >= 0) face(L, st, p3, [-r[1], r[0]], [-r[0], -r[1]], d, h);
    if (!noRoof) roof(L, st, O, r, n, w, d, h);
  }

  function build(ctx) {
    R = ctx.R || ctx.renderer;
    rngW = SQ.rng(2201);
    HC = R.createHull({ name: 'city', assemble: true });
    LC = R.createLayer({ name: 'city', order: C.ORDER.city, mode: 'surface', assemble: true, capacity: 22000 });
    var up = [0, 1, 0], ex = [1, 0], nz = [0, 1];

    // ---- 면세점 타워 (중심 (-6,-84), 46x30, 높이 51)
    building(HC, LC, STYLE.tower, [-29, -69], ex, nz, 46, 30, 51, 'FRL');
    // ---- L'ESCAPE (중심 (38,-66), 26x24, 높이 44)
    building(HC, LC, STYLE.escape, [25, -54], ex, nz, 26, 24, 44, 'FRL', function (u, y) { return y > 34.7 && y < 44.0 && u > 0.7 && u < 25.3; });
    // ---- 유리 빌딩 (중심 (-46,-58), 28x26, 높이 50)
    building(HC, LC, STYLE.glass, [-60, -45], ex, nz, 28, 26, 50, 'FRL');

    // ---- 가로 건물: 왼쪽 면 끝에서 이어지는 2동 (n = nL, r = 면을 따라 s 증가 방향)
    var nL = [-S2, S2], rL = [S2, S2], EL = C.FACADE.EL;
    function leftAt(s) { return [EL[0] + rL[0] * s, EL[1] + rL[1] * s]; }
    building(HC, LC, FLANK[0], leftAt(-13), rL, nL, 11, 12, 26, 'FR');
    building(HC, LC, FLANK[1], leftAt(-23.5), rL, nL, 8.5, 7, 19, 'FR');
    // ---- 오른쪽 면 끝에서 이어지는 3동 (n = nR, r = s 증가 방향)
    var nR = [S2, S2], rR = [S2, -S2], ER = C.FACADE.ER;
    function rightAt(k) { return [ER[0] + rR[0] * k, ER[1] + rR[1] * k]; }
    building(HC, LC, FLANK[2], rightAt(2), rR, nR, 13, 12, 28, 'FL');
    building(HC, LC, FLANK[3], rightAt(17), rR, nR, 12, 9, 20, 'FL');
    building(HC, LC, FLANK[4], rightAt(31), rR, nR, 13, 8, 26, 'FL');
    HC.commit();

    // ---- 간판: 타워 옥상 2줄, L'ESCAPE 위쪽. +Z 를 보고 glow. 3.3 초에 켜진다.
    // 간판은 광원이라 거리 안개를 덜 받는다 (fog 0.3: 깊이 177m 에서 약 85% 밝기)
    var LG = R.createLayer({ name: 'city_signs', order: C.ORDER.city + 2, mode: 'surface', assemble: true, fog: 0.5, capacity: 1500 });
    // 도트 글꼴 간판: 점 하나가 작은 글자(그 글자 자신). 타워 SHINSEGAE 5x7 칸 1.15m, DUTY FREE 5x5 칸 1.0m, L'ESCAPE 3x5 칸 1.15m
    // 아포스트로피(작은 ')는 굵은 * 로 채운다. 나머지는 그 글자 자신
    function bold(i) { return i.ch === "'" ? '*' : i.ch; }
    function sign(str, font, cx, y, z, cell, color, glow) {
      return SQ.text.block(LG, str, { font: font, cell: cell, cellW: cell * 0.62, origin: [cx, y, z], right: [1, 0, 0], up: [0, 1, 0], align: 'center',
        n: [0, 0, 1], color: color, glow: glow, kind: K.WINDOW, a: [3.3, 0, 0.05, 0], fill: bold });
    }
    var sc = [1.0, 0.96, 0.88];
    sign('SHINSEGAE', '5x7', -3, 63.0, -68.4, 1.3, sc, 0.5);
    sign('DUTY FREE', '5x5', -3, 55.2, -68.4, 1.1, [1.0, 0.84, 0.62], 0.5);
    sign("L'ESCAPE", '3x5', 38, 40.0, -53.4, 1.2, sc, 0.5);
    // 간판 지지대
    var yy;
    [-17, 11].forEach(function (x) {
      for (yy = 51.6; yy < 52.4; yy += 1.0) LG.add({ p: [x, yy, -68.4], n: [0, 0, 1], up: up, ch: '|', size: 1.0, color: tint(PAL.ivory, 0.3), glow: 0, kind: K.STATIC, arrive: SQ.assemble.arrive(yy, 0, false, 0.5) });
    });
    LG.commit();

    LC.commit();
    buildSkyline();
    stats.city = LC.count + LG.count;
    SQ.cityStats = stats;
  }

  // ---- 먼 스카이라인 고리: 반경 170~200, 상자 36개. 큰 글자로 성기게, 어둡게.
  function buildSkyline() {
    HS = R.createHull({ name: 'skyline', assemble: true });
    LS = R.createLayer({ name: 'skyline', order: C.ORDER.skyline, mode: 'surface', assemble: true, fog: 0.5, capacity: 12000 });
    var rng = SQ.rng(2202), N = 40, i, a, rad, w, d, h, px, pz, nx, nz, r, st = STYLE.far, stS = Object.assign({}, st, { fill: 0.2, wskip: 0.75 });
    for (i = 0; i < N; i++) {
      a = (i + 0.5 * rng()) / N * Math.PI * 2;
      rad = 170 + rng() * 30;
      w = 18 + rng() * 14; d = 16 + rng() * 8; h = 26 + rng() * 48;
      px = Math.sin(a) * rad; pz = -Math.cos(a) * rad;
      nx = -px / rad; nz = -pz / rad;           // 바깥 법선(안쪽, 원점을 향함)
      r = [nz, -nx];                             // cross(up, n)
      var O = [px - r[0] * w / 2 + 0, pz - r[1] * w / 2 + 0];
      // 앞면 왼쪽 아래 모서리 O, 앞면 가운데가 (px,pz)
      var p0 = O, p1 = [O[0] + r[0] * w, O[1] + r[1] * w], p2 = [p1[0] - nx * d, p1[1] - nz * d], p3 = [O[0] - nx * d, O[1] - nz * d];
      HS.prism([p0, p1, p2, p3], 0, h);
      face(LS, st, O, r, [nx, nz], w, h, function () { return rng() < 0.3; });
      // 두 옆면: 극각에서 속이 비어 보이지 않게 성기게
      face(LS, stS, p1, [r[1], -r[0]], r, d, h, function () { return rng() < 0.35; });
      face(LS, stS, p3, [-r[1], r[0]], [-r[0], -r[1]], d, h, function () { return rng() < 0.35; });
    }
    HS.commit(); LS.commit();
    stats.skyline = LS.count;
  }

  // 오프닝: 첫 1초 동안 주변 건물·스카이라인 글자를 약하게 두어 본관이 먼저 보이게 한다 (간판 층은 제외)
  function update(ctx, T, tau, dt) {
    var g = 0.55 + 0.45 * SQ.smoothstep(0.8, 1.8, T);
    if (LC) LC.gain = g;
    if (LS) LS.gain = g;
  }

  SQ.register({ name: 'city', order: 22, build: build, update: update });
})();
