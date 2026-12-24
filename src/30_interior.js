/*
 * 30_interior.js  --  LED 무대 안쪽: 눈 바닥, 터널 산, 밤하늘 뒷벽, 소나무, 선로 (모듈 interior)
 *
 *  선로 기하(SQ.track)는 32_train.js 에 있다 (build 때 쓰므로 로드 순서는 상관없다).
 *  모든 글자는 led 층이라 LED 점등(3.5~5.0)과 함께 켜진다. 소나무 전구는 가산 층 WINDOW(23.3초 이후).
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg, K = SQ.K, PAL = C.PAL.rgb, v3 = SQ.v3, F = SQ.facade, ss = SQ.smoothstep, clamp = SQ.clamp;
  var S2 = Math.SQRT1_2;

  var R, ctx, mouth, mouthC = [-6, 0, -46.5];
  function tint(c, k) { return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)]; }
  function mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }

  var BK = SQ.room.back, kL = BK[0] + BK[1], kR = -BK[0] + BK[1];
  function inPlanes(x, z, tol) { return x + z >= kL - tol && -x + z >= kR - tol; }

  // ---- 선로 근처 판정용 표본 (평면)
  var trackPts = [];
  function minTrackDist(x, z) {
    var best = 1e9, i, dx, dz, d;
    for (i = 0; i < trackPts.length; i++) {
      dx = trackPts[i][0] - x; dz = trackPts[i][1] - z; d = dx * dx + dz * dz;
      if (d < best) best = d;
    }
    return Math.sqrt(best);
  }

  // ---- 눈 덮인 바닥: 성긴 점 몇 개. 선로 둘레는 비운다
  function buildFloor() {
    var W = F.W, ssp = SQ.gl.sSplit(0.8, W - 0.8, 0.5), poly = [], i, p;
    for (i = 0; i < ssp.length; i++) { p = F.offset(ssp[i], 0); poly.push([p.x, p.z]); }
    poly.push([BK[0], BK[1]]);
    function clip(pts, sign) {
      var out = [], n = pts.length, a, b, ia, ib, t;
      for (var k = 0; k < n; k++) {
        a = pts[k]; b = pts[(k + 1) % n]; ia = sign * a[0] >= 0; ib = sign * b[0] >= 0;
        if (ia) out.push(a);
        if (ia !== ib) { t = a[0] / (a[0] - b[0]); out.push([0, a[1] + (b[1] - a[1]) * t]); }
      }
      return out;
    }
    var hull = R.createHull({ name: 'stage-floor', assemble: true });
    [-1, 1].forEach(function (sg) {
      var h = clip(poly, sg);
      if (h.length < 3) return;
      hull.poly(h.map(function (q) { return [q[0], SQ.stage.height(q[0], q[1]) - 0.05, q[1]]; }));
    });
    hull.commit();

    var L = R.createLayer({ name: 'stage-snow', order: C.ORDER.stage, mode: 'billboard', led: true, capacity: 1500 });
    var rng = SQ.rng(21), step = 1.6, stepZ = 1.6, x, z, gx, gz, t, sz, ch, r, bright, ci = 0, cj;
    for (x = -34; x < 30; x += step) { ci++; cj = 0; for (z = -57; z < -1; z += stepZ) {
      cj++; gx = x; gz = z; r = rng();
      t = clamp((-gz - 3) / 50, 0, 1);
      if (rng() > 0.55 + 0.12 * (1 - t)) continue;
      if (!SQ.room.inside(gx, gz) || !inPlanes(gx, gz, -0.8)) continue;
      if (mountainSolid(gx, gz) || minTrackDist(gx, gz) < 3.0) continue;
      sz = 0.9;
      bright = r < 0.12;
      ch = bright ? '*' : (r < 0.5 ? '.' : (r < 0.8 ? '_' : 'o'));
      if (!bright && ch === 'o' && r > 0.9) ch = '.';
      L.add({ p: [gx, SQ.stage.height(gx, gz) + sz * 0.35, gz], ch: ch, size: sz,
        color: bright ? tint(PAL.snow, 0.95) : tint(PAL.snow, 0.55 + 0.35 * rng()), glow: bright ? 0.3 : 0 });
    } }
    // 눈더미 결: 짧은 줄무늬
    var ns = 0, tries, sx, sz2, k, gxy, ex = [1, 0, 0];
    for (tries = 0; tries < 900 && ns < 40; tries++) {
      sx = -30 + rng() * 56; sz2 = -55 + rng() * 52;
      if (!SQ.room.inside(sx, sz2) || !inPlanes(sx, sz2, -2) || mountainSolid(sx, sz2) || minTrackDist(sx, sz2) < 3.6) continue;
      ns++;
      for (k = -1; k <= 1; k++) {
        gx = sx + k * 0.9; gz = sz2 + k * 0.2 * (sx > -4 ? 1 : -1);
        if (minTrackDist(gx, gz) < 3.0 || !SQ.room.inside(gx, gz)) continue;
        L.add({ p: [gx, SQ.stage.height(gx, gz) + 0.2, gz], ch: k === 0 ? '~' : '-', size: 0.9, color: tint(PAL.snow, 0.42 + 0.3 * rng()) });
      }
    }
    L.commit();
    return L.count;
  }

  // ---- 터널 산: 격자 높이장(닫힌 덩어리). 정면에는 짧은 홈과 돌 아치 입구
  var MCX = -6, MCZ = -49.5, MRX = 22, MRZ = 11.5, MA = 12.4, GX0 = -10.5, GZ0 = -46.5, CS = 1.5;
  var NI0 = -10, NI1 = 18, NJ0 = -9, NJ1 = 10;
  var nodeTop = {}, solidCell = {}, portalYQ = 13.3, ARCH_HW = 2.55, ARCH_UP = 2.8, SNOWK = {};
  function bump(x, z, cx, cz, rx, rz, a) {
    var dx = (x - cx) / rx, dz = (z - cz) / rz, d = Math.sqrt(dx * dx + dz * dz);
    return d >= 1 ? 0 : a * Math.pow(1 - d, 1.4);
  }
  function mh(x, z) {                              // 바닥 위 산 높이
    var dx = (x - MCX) / MRX, dz = (z - MCZ) / MRZ, d = Math.sqrt(dx * dx + dz * dz);
    var h = (d >= 1 ? 0 : MA * Math.pow(1 - d, 1.0)) + bump(x, z, -14, -45, 9, 7, 7.2) + bump(x, z, 4, -43.5, 9, 7, 6.6) + bump(x, z, -6, -48.5, 7, 4.5, 3.4);
    h += (1 - Math.abs(2 * SQ.noise2(x * 0.3 + 3, z * 0.3 + 7) - 1) - 0.45) * 3.2 * Math.min(1, h / 4) * clamp(Math.hypot(x + 6, (z + 47.5) * 1.6) / 9, 0, 1);
    return Math.max(0, h - 0.3);
  }
  function nodeX(i) { return GX0 + CS * i; }
  function nodeZ(j) { return GZ0 - CS * j; }
  function nk(i, j) { return i + ',' + j; }
  function isPocket(cx, cz) { return Math.abs(cx + 6) < 4.5 && cz > -46.5; }
  function cellSolid(i, j) { return !!solidCell[nk(i, j)]; }
  function mountainSolid(x, z) {
    var i = Math.floor((x - GX0) / CS), j = Math.floor((GZ0 - z) / CS);
    return cellSolid(i, j);
  }
  function topAt(x, z) {                          // 바닥 + 산 높이(쌍선형)
    var fi = (x - GX0) / CS, fj = (GZ0 - z) / CS, i = Math.floor(fi), j = Math.floor(fj), u = fi - i, v = fj - j;
    function t(a, b) { var k = nk(a, b); return nodeTop[k] !== undefined ? nodeTop[k] : SQ.stage.height(nodeX(a), nodeZ(b)); }
    return (t(i, j) * (1 - u) + t(i + 1, j) * u) * (1 - v) + (t(i, j + 1) * (1 - u) + t(i + 1, j + 1) * u) * v;
  }
  function prepMountain() {
    var i, j, cx, cz, x, z, fl;
    for (i = NI0; i <= NI1 + 1; i++) for (j = NJ0; j <= NJ1 + 1; j++) {
      x = nodeX(i); z = nodeZ(j); fl = SQ.stage.height(x, z);
      nodeTop[nk(i, j)] = Math.min(fl + mh(x, z), 25.3);
    }
    for (i = NI0; i <= NI1; i++) for (j = NJ0; j <= NJ1; j++) {
      cx = nodeX(i) + CS / 2; cz = nodeZ(j) - CS / 2;
      if (mh(cx, cz) > 0.35 && inPlanes(cx, cz, 1.0) && !isPocket(cx, cz)) solidCell[nk(i, j)] = 1;
    }
  }

  var STONE = [0.74, 0.76, 0.84], ROCK = [0.38, 0.38, 0.5];
  function archDist(x, y) {                       // 포털 아치까지의 부호 거리 (안쪽이면 음수)
    var dx = Math.abs(x - mouthC[0]), yS = portalYQ + ARCH_UP;
    if (y < yS) return dx - ARCH_HW;
    return Math.hypot(dx, y - yS) - ARCH_HW;
  }
  function buildMountain(Ls, Lr) {
    var hull = R.createHull({ name: 'stage-mountain', assemble: true });
    var rng = SQ.rng(55), i, j, a, b, c, d, cx, cz;
    var LIGHT = v3.norm([-0.3, 0.7, 0.65]);
    function surf(x, z) {                          // 윗면 글자 한 개: 위쪽은 흰 눈, 아래쪽과 가파른 곳은 어두운 바위
      var y = topAt(x, z), e = 0.5, hx = (topAt(x + e, z) - topAt(x - e, z)) / (2 * e), hz = (topAt(x, z + e) - topAt(x, z - e)) / (2 * e);
      var n = v3.norm([-hx, 1, -hz]), l = clamp(v3.dot(n, LIGHT), 0, 1), r = rng(), r2 = rng();
      var hr = y - SQ.stage.height(x, z), steep = n[1] < 0.58;
      var sk = ss(2.4, 4.6, hr + (SQ.noise2(x * 0.55 + 9, z * 0.55 + 2) - 0.5) * 3.4) * (steep ? 0.6 : 1);
      var ch, col, br;
      if (r < sk) {
        br = 0.5 + 0.5 * l;
        ch = br > 0.7 ? '#' : (br > 0.55 ? '%' : (br > 0.45 ? '*' : '+'));
        col = tint(PAL.snow, 0.7 + 0.45 * br);
      } else {
        ch = r2 < 0.3 ? 'A' : (r2 < 0.65 ? '%' : '#');
        col = tint(ROCK, 0.55 + 0.8 * l * (0.7 + 0.5 * r2));
      }
      Ls.add({ p: [x + n[0] * 0.1, y + n[1] * 0.1, z + n[2] * 0.1], n: n, up: v3.norm(v3.sub([0, 0, -1], v3.scale(n, -n[2]))),
        ch: ch, size: 0.9, color: col, glow: 0 });
    }
    function wall(x0, z0, x1, z1, nx, nz, i0, j0, pocket) {
      var tA, tB, ib = i0, jb = j0;
      if (z0 === z1) { ib = i0 + 1; } else { jb = j0 + 1; }
      tA = nodeTop[nk(i0, j0)]; tB = nodeTop[nk(ib, jb)];
      var fA = SQ.stage.height(x0, z0) - 0.6, fB = SQ.stage.height(x1, z1) - 0.6;
      hull.quad([x0, fA, z0], [x1, fB, z1], [x1, tB, z1], [x0, tA, z0]);
      if (!pocket) return;
      var steps = 2, q, t, x, z, yt, yb, y, r, ch, col, ar, k, front = (z0 === GZ0 && nz > 0);
      for (q = 0; q < steps; q++) {
        t = (q + 0.5) / steps; x = x0 + (x1 - x0) * t; z = z0 + (z1 - z0) * t;
        yt = tA + (tB - tA) * t; yb = SQ.stage.height(x, z);
        for (y = yb + 0.4; y < yt - 0.1; y += 0.9) {
          r = rng();
          if (front) {                                      // 포털 앞면: 아치 둘레는 밝은 돌, 안쪽은 비움(어둡다)
            ar = archDist(x, y);
            if (ar < 0) continue;
            if (ar < 1.1) {
              k = Math.floor(Math.atan2(y - (portalYQ + ARCH_UP), x - mouthC[0]) * 6.5 + 50);
              Ls.add({ p: [x, y, z], n: [nx, 0, nz], up: [0, 1, 0], ch: (k % 2) ? 'H' : '#', size: 0.9, color: tint(STONE, 0.78 + 0.3 * r), glow: 0.06 });
              continue;
            }
          }
          if (y > yt - 1.2) { col = tint(PAL.snow, 0.7 + 0.3 * r); ch = r < 0.5 ? '*' : 'o'; }
          else { col = tint(ROCK, 0.65 + 0.7 * r); ch = r < 0.5 ? '%' : '#'; }
          Ls.add({ p: [x, y, z], n: [nx, 0, nz], up: [0, 1, 0], ch: ch, size: 0.9, color: col });
        }
      }
    }
    for (i = NI0; i <= NI1; i++) for (j = NJ0; j <= NJ1; j++) {
      if (!cellSolid(i, j)) continue;
      cx = nodeX(i); cz = nodeZ(j);
      a = [cx, nodeTop[nk(i, j)], cz]; b = [cx + CS, nodeTop[nk(i + 1, j)], cz];
      c = [cx + CS, nodeTop[nk(i + 1, j + 1)], cz - CS]; d = [cx, nodeTop[nk(i, j + 1)], cz - CS];
      hull.quad(a, b, c, d);
      var nb = [[1, 0], [-1, 0], [0, 1], [0, -1]], q, ni, nj, ncx, ncz, pk;
      for (q = 0; q < 4; q++) {
        ni = i + nb[q][0]; nj = j + nb[q][1];
        if (cellSolid(ni, nj)) continue;
        ncx = nodeX(ni) + CS / 2; ncz = nodeZ(nj) - CS / 2;
        if (!inPlanes(ncx, ncz, 1.0)) continue;
        pk = isPocket(ncx, ncz);
        if (q === 0) wall(cx + CS, cz, cx + CS, cz - CS, 1, 0, i + 1, j, pk);
        else if (q === 1) wall(cx, cz, cx, cz - CS, -1, 0, i, j, pk);
        else if (q === 2) wall(cx, cz - CS, cx + CS, cz - CS, 0, -1, i, j + 1, false);
        else wall(cx, cz, cx + CS, cz, 0, 1, i, j, pk);
      }
      var su, sv;                                           // 윗면 글자 2x2 (격자)
      for (su = 0; su < 2; su++) for (sv = 0; sv < 2; sv++) {
        surf(cx + (su + 0.5) * CS / 2, cz - (sv + 0.5) * CS / 2);
      }
    }
    hull.commit();

    // 능선 윤곽: 정면에서 본 실루엣을 / \ ^ 로 따라간다 (산 표면 위의 점)
    var x, zz, best, bz, S = [], xs = [], step = 0.6, prev, nxt, sl, ch;
    for (x = -22; x <= 12; x += step) {
      best = -1; bz = 0;
      for (zz = -60; zz <= -38; zz += 0.5) {
        if (!mountainSolid(x, zz)) continue;
        d = topAt(x, zz) - SQ.stage.height(x, zz);
        if (d > best) { best = d; bz = zz; }
      }
      xs.push(x); S.push(best > 1.4 ? [topAt(x, bz), bz, best] : null);
    }
    for (i = 0; i < xs.length; i++) {
      if (!S[i]) continue;
      prev = S[i - 1] || S[i]; nxt = S[i + 1] || S[i];
      sl = (nxt[0] - prev[0]) / (2 * step);
      ch = sl > 0.55 ? '/' : (sl < -0.55 ? '\\' : '^');
      Lr.add({ p: [xs[i], S[i][0] + 0.32, S[i][1] + 0.4], ch: ch, size: 0.9, color: S[i][2] > 5.5 ? tint(PAL.snow, 0.95) : tint([0.62, 0.68, 0.86], 0.9), glow: 0 });
    }
  }

  // ---- 뒷벽: 밤하늘, 별, 능선, 달
  function ridgeY(u) { return 18.2 + 3.2 * SQ.noise2(u * 0.11 + 5, 1.5) + 1.4 * SQ.noise2(u * 0.37, 9.3); }
  function buildWalls(Ls) {
    var out = SQ.room.outline, o0 = out[0], oN = out[out.length - 2], back = BK;
    function wall(origin, dir, len, seed, moonU) {
      SQ.fill.grid(Ls, { origin: [origin[0], 6, origin[1]], uAxis: dir, vAxis: [0, 1, 0], uLen: len, vLen: 20, cell: 0.9, seed: seed,
        pick: function (f) {
          var u = f.fu * len, yr = ridgeY(u + seed * 3), fl = SQ.stage.height(f.x, f.z), y = f.y, r = f.rnd, dm;
          if (y < fl + 0.4 || y > 25.5) return null;
          dm = Math.hypot(u - moonU, y - 22.6);
          if (dm < 2.1) return { ch: r < 0.7 ? '@' : '0', color: tint(PAL.ivory, 0.9 + 0.1 * r), glow: 0.9, size: 0.9 };
          if (y > yr + 0.35) {
            if (r > 0.1) return null;
            return { ch: r < 0.03 ? '*' : (r < 0.07 ? '+' : '.'), color: r < 0.02 ? PAL.window : tint(PAL.glass, 0.7 + 0.3 * r * 8),
              glow: 0.5, kind: K.TWINKLE, a: [r * 70, 0.1 + r * 3, 0, 0], size: 0.4 + 5 * r };
          }
          if (y > yr - 0.35) return { ch: (f.i % 3 === 0) ? '/' : ((f.i % 3 === 1) ? '\\' : '^'), color: tint(PAL.glass, 0.5 + 0.2 * r), size: 0.9 };
          // 바닥 쪽 두 줄은 A·+ 를 섞어 점무늬로 보이지 않게 한다 (칸 위치·색·밝기는 그대로)
          if (r < 0.34) return { ch: y < fl + 2.2 ? ((f.i % 2) ? 'A' : '+') : (r < 0.12 ? ':' : (r < 0.24 ? '^' : '.')), color: tint([0.25, 0.35, 0.6], 0.5 + 1.2 * r), size: 0.9 };
          return null;
        } });
    }
    var l1 = Math.hypot(back[0] - o0[0], back[1] - o0[1]), l2 = Math.hypot(oN[0] - back[0], oN[1] - back[1]);
    wall(o0, [S2, 0, -S2], l1, 31, -99);
    wall(back, [S2, 0, S2], l2, 32, 24);
  }

  // ---- 소나무: 몇 그루만 크게. 삼각형 층과 층마다 흰 눈 끝
  function cone(hull, cx, cz, y0, ht, r) {
    var t = [], N = 8, i, a0, a1, p0, p1;
    for (i = 0; i < N; i++) {
      a0 = i / N * Math.PI * 2; a1 = (i + 1) / N * Math.PI * 2;
      p0 = [cx + Math.cos(a0) * r, cz + Math.sin(a0) * r]; p1 = [cx + Math.cos(a1) * r, cz + Math.sin(a1) * r];
      t.push(cx, y0 + ht, cz, p1[0], y0, p1[1], p0[0], y0, p0[1]);
      t.push(cx, y0, cz, p0[0], y0, p0[1], p1[0], y0, p1[1]);
    }
    hull.tris(new Float32Array(t));
  }
  function buildTrees(Ls, Lb) {
    var hull = R.createHull({ name: 'stage-trees', assemble: true });
    var rng = SQ.rng(8), trees = [], tries, x, z, ok, k, h, base, t, rows, nc, a, row, f, rad, y, n, up, r2, ang, col;
    var facadePts = [];
    for (k = 0; k <= 77; k++) { var fp = F.point(k); facadePts.push([fp.x, fp.z]); }
    var BULB = [[1, 0.28, 0.25], [1, 0.82, 0.35], [0.5, 0.72, 1], [1, 0.96, 0.9]];
    for (tries = 0; tries < 9000 && trees.length < 8; tries++) {
      x = -30 + rng() * 56; z = -50 + rng() * 44; ok = SQ.room.inside(x, z) && inPlanes(x, z, -5);
      if (!ok) continue;
      for (k = 0; k < facadePts.length && ok; k++) if (Math.hypot(facadePts[k][0] - x, facadePts[k][1] - z) < 5.4) ok = false;
      if (!ok || minTrackDist(x, z) < 7.2 || mountainSolid(x, z) || mountainSolid(x + 3, z) || mountainSolid(x - 3, z) || mountainSolid(x, z - 3)) continue;
      for (k = 0; k < trees.length && ok; k++) if (Math.hypot(trees[k].x - x, trees[k].z - z) < 8.6) ok = false;
      if (!ok) continue;
      trees.push({ x: x, z: z });
    }
    trees.forEach(function (tr, ti) {
      var depth = clamp((-tr.z - 4) / 46, 0, 1), TN = 4;
      h = 13.2 - 3.2 * depth + rng();
      base = SQ.stage.height(tr.x, tr.z) - 0.1;
      for (t = 0; t < TN; t++) {
        var y0 = base + h * (0.07 + 0.2 * t), ht = h * 0.36, r = h * 0.25 * (1 - 0.2 * t);
        cone(hull, tr.x, tr.z, y0, ht, r * 0.97);
        rows = Math.max(4, Math.round(Math.hypot(ht, r) / 1.05));
        for (row = 0; row < rows; row++) {
          f = (row + 0.5) / rows; rad = r * (1 - f); y = y0 + ht * f;
          nc = Math.max(4, Math.round(Math.PI * 2 * rad / 1.0));
          for (a = 0; a < nc; a++) {
            ang = (a + (row % 2) * 0.5) / nc * Math.PI * 2 + ti;
            n = v3.norm([Math.cos(ang) * ht, r, Math.sin(ang) * ht]);
            up = v3.norm([-Math.cos(ang) * r, ht, -Math.sin(ang) * r]);
            r2 = rng();
            if (row < 1.4 && r2 < 0.55) { col = tint(PAL.snow, 0.8 + 0.3 * rng()); }          // 층 끝의 눈
            else col = tint(PAL.green, 0.85 + 0.6 * rng());
            Ls.add({ p: [tr.x + Math.cos(ang) * rad, y, tr.z + Math.sin(ang) * rad], n: n, up: up,
              ch: row < 1.4 && r2 < 0.55 ? (r2 < 0.25 ? '*' : '^') : (r2 < 0.8 ? 'A' : '^'), size: 0.95, color: col });
            if (rng() < 0.1) {
              Lb.add({ p: [tr.x + Math.cos(ang) * (rad + 0.2), y, tr.z + Math.sin(ang) * (rad + 0.2)], ch: rng() < 0.5 ? '*' : 'o',
                size: 0.9, color: BULB[Math.floor(rng() * 4)], glow: 1.3, kind: K.WINDOW, a: [23.3 + rng() * 0.6, rng() * 6, 0, 0] });
            }
          }
        }
      }
      // 꼭대기 흰 눈 끝과 별
      Ls.add({ p: [tr.x, base + h * 1.0, tr.z], n: [0, 0, 1], ch: '^', size: 1.3, color: tint(PAL.snow, 1.0) });
      Lb.add({ p: [tr.x, base + h * 1.06, tr.z], ch: '*', size: 1.1, color: PAL.window, glow: 1.8, kind: K.WINDOW, a: [23.3 + rng() * 0.3, 1, 0, 0] });
    });
    hull.commit();
    return trees.length;
  }

  // ---- 선로: 레일 두 줄 + 침목. 위에서 내려다보는 글자라 카메라 쪽으로 눕혀 세워 또렷하게 읽히게 한다
  var NT = v3.norm([0, 0.5, 0.87]);
  function buildRails(Ls) {
    var TR = SQ.track, P = {}, d, end = TR.dJret, i;
    var RAIL = [0.9, 0.93, 1.0], TIE = [0.66, 0.44, 0.27], GAUGE = 0.8, lastTie = -9;
    for (d = 0; d < end; d += 0.6) {
      TR.at(d, P);
      var air = d > TR.dExit && d < TR.dEntry, t = [P.tx, P.ty, P.tz];
      var lf = v3.norm(v3.cross([0, 1, 0], t)), al = air ? 0.10 : 1, sd;
      var upL = v3.norm(v3.sub(lf, v3.scale(NT, v3.dot(lf, NT)))), upT = v3.norm(v3.sub(t, v3.scale(NT, v3.dot(t, NT))));
      for (sd = -1; sd <= 1; sd += 2) {
        Ls.add({ p: [P.x + lf[0] * GAUGE * sd, P.y + lf[1] * GAUGE * sd + 0.12, P.z + lf[2] * GAUGE * sd],
          n: NT, up: upL, ch: '=', size: 0.9, color: [RAIL[0], RAIL[1], RAIL[2], al], glow: air ? 0 : 0.04 });
      }
      if (d - lastTie >= (air ? 2.6 : 1.5)) {
        lastTie = d;
        for (i = -1.8; i <= 1.8; i += 1.8) {
          Ls.add({ p: [P.x + lf[0] * i * 0.78, P.y + lf[1] * i * 0.78 + 0.05, P.z + lf[2] * i * 0.78],
            n: NT, up: upT, ch: '#', size: 0.9, color: [TIE[0], TIE[1], TIE[2], al] });
        }
      }
    }
  }

  var rglow, stats = { floor: 0, total: 0, trees: 0 };
  function build(c) {
    ctx = c; R = c.R;
    var TR = SQ.track, d;
    for (d = 0; d < TR.dJret; d += 1) { var q = TR.at(d); trackPts.push([q.x, q.z]); }
    var q0 = TR.at(0); portalYQ = q0.y; mouthC[1] = q0.y;
    prepMountain();
    var Ls = R.createLayer({ name: 'stage', order: C.ORDER.stage, mode: 'surface', led: true, capacity: 8192 });
    var Lr = R.createLayer({ name: 'stage-ridge', order: C.ORDER.stage, mode: 'billboard', led: true, capacity: 256 });
    var Lb = R.createLayer({ name: 'stage-bulbs', order: C.ORDER.additive, mode: 'billboard', blend: 'add', capacity: 1024, fog: 0.5 });
    stats.floor = buildFloor();
    buildMountain(Ls, Lr);
    buildWalls(Ls);
    stats.trees = buildTrees(Ls, Lb);
    buildRails(Ls);
    Ls.commit(); Lb.commit(); Lr.commit();
    stats.total = Ls.count + Lb.count + Lr.count + stats.floor;
    SQ.interior = stats;
    mouth = R.createLayer({ name: 'tunnel-glow', order: C.ORDER.additive, mode: 'billboard', blend: 'add', dynamic: true, capacity: 400, fog: 0.4 });
    rglow = R.createLayer({ name: 'rail-glow', order: C.ORDER.additive, mode: 'billboard', blend: 'add', dynamic: true, capacity: 200, fog: 0.5 });
  }

  function update(c, T, tau) {
    var k = ss(3.7, 5.0, T) * (1 - ss(5.0, 6.2, T)), x, y, yS = portalYQ + ARCH_UP, yb = mouthC[1] - 0.8, ar, i;
    mouth.clear();
    var lp = (c.state && c.state.ledPower !== undefined) ? c.state.ledPower : 1;   // LED 전원: 꺼져 있으면 기본 글자도 숨긴다
    // 입구 안쪽: 평소엔 어두운 점, 헤드라이트가 다가오면 따뜻하게 빛난다
    for (x = mouthC[0] - ARCH_HW; x <= mouthC[0] + ARCH_HW; x += 0.9) for (y = yb + 0.45; y < yS + ARCH_HW; y += 0.9) {
      ar = archDist(x, y);
      if (ar > -0.3) continue;
      mouth.add({ p: [x, y, mouthC[2] + 0.35], ch: ':', size: 0.9, color: [0.5 + 0.5 * k, 0.28 + 0.4 * k, 0.15 + 0.2 * k, (0.16 + 0.55 * k) * lp], glow: 0.9 * k });
    }
    if (k > 0.01) {
      mouth.add({ p: [mouthC[0], mouthC[1] + 2.6, mouthC[2] + 0.6], ch: '@', size: 1.0 + 2.6 * k, color: [1, 0.93, 0.7, 0.9 * k], glow: 2.2 * k });
      mouth.add({ p: [mouthC[0], mouthC[1] + 2.6, mouthC[2] + 0.7], ch: 'O', size: 2.0 + 4.5 * k, color: [1, 0.88, 0.55, 0.5 * k], glow: 1.8 * k });
      mouth.add({ p: [mouthC[0], mouthC[1] + 2.6, mouthC[2] + 0.8], ch: '*', size: 3.2 + 7 * k, color: [1, 0.85, 0.5, 0.25 * k], glow: 1.3 * k });
    }
    mouth.commit();

    // 공중 레일: 기차 주변에서만 조금 밝게
    rglow.clear();
    if (SQ.train && T > 5 && T < 21) {
      var TR = SQ.track, P = {}, head = SQ.train.headDistance(T), d, lf, t, a, sd, lo = Math.max(TR.dExit, head - 52), hi = Math.min(TR.dEntry, head + 20);
      for (d = lo; d < hi; d += 1.1) {
        TR.at(d, P); t = [P.tx, P.ty, P.tz]; lf = v3.norm(v3.cross([0, 1, 0], t));
        a = 0.30 * (1 - clamp(Math.abs(d - (head - 14)) / 36, 0, 1));
        for (sd = -1; sd <= 1; sd += 2) {
          rglow.add({ p: [P.x + lf[0] * 0.8 * sd, P.y + 0.15, P.z + lf[2] * 0.8 * sd], ch: '=', size: 0.9, color: [1, 0.92, 0.7, a], glow: 0.4 * a });
        }
      }
    }
    rglow.commit();
  }

  SQ.register({ name: 'interior', order: 30, build: build, update: update });
})();
