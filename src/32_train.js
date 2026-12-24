/*
 * 32_train.js  --  선로(SQ.track, 해석적 경로 + 3D 누적 거리표)와 증기 기차(모듈 train)
 *
 *  SQ.track.at(d, out)   d = 터널 입구 Q1 에서 잰 3D 거리(m, 첫 통과 때 0). out = {x,y,z,tx,ty,tz,bw}
 *  SQ.track.dExit, dEntry, dEnd(두 번째로 Q1 을 지남), dJret, length   랜드마크 거리
 *  SQ.train = { sampleTail(T, tau) -> {p, t}, headDistance(T) }   (build 안에서 공개)
 *
 *  차량 국소 좌표: x 왼쪽, y 위(레일 윗면 0), z 앞. 헐과 글자는 같은 행렬을 쓴다.
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg, K = SQ.K, PAL = C.PAL.rgb, v3 = SQ.v3, m4 = SQ.m4, ss = SQ.smoothstep, clamp = SQ.clamp;
  var DEG = Math.PI / 180, S2 = Math.SQRT1_2;

  // ===================================================================== 선로
  var TR = (SQ.track = {});
  (function buildTrack() {
    var R = C.ORBIT.R, RB = 14, STEP = 0.05, TAB = 0.25, HID = 72;
    var xs = [], zs = [], ph = [], yk = [];   // 평면 표본, 호 위 각(도, 없으면 -1), 높이 종류(0 실내식 1 실외식)
    var mk = {};
    function push(x, z, phi, kind) { xs.push(x); zs.push(z); ph.push(phi); yk.push(kind); }

    var qz = -46.5, c1x = 8, c1z = -Math.sqrt(Math.pow(R + RB, 2) - c1x * c1x);
    var jz = c1z, i, n, a;
    // 1) 숨은 직선 + 공용 직선 (x = -6, 남쪽으로)
    n = Math.round(HID / STEP);
    for (i = 0; i < n; i++) push(-6, qz - HID + i * STEP, -1, 0);
    mk.Q1 = xs.length;
    n = Math.round((jz - qz) / STEP);
    for (i = 0; i < n; i++) push(-6, qz + i * STEP, -1, 0);
    mk.J = xs.length;
    // 2) 내려오는 호 (중심 (8, jz), 반지름 14)
    var aEnd;
    var tx = c1x / (R + RB) * R, tz = c1z / (R + RB) * R;                // 접점(원 위)
    aEnd = Math.atan2((tz - c1z) / RB, -(tx - c1x) / RB);                // sin a = dz/14, cos a = -dx/14
    n = Math.round(aEnd * RB / STEP);
    for (i = 0; i < n; i++) { a = aEnd * i / n; push(c1x - RB * Math.cos(a), c1z + RB * Math.sin(a), -1, 0); }
    mk.arc1 = xs.length;
    // 3) 궤도 원 φ0 -> 315
    var phi0 = Math.atan2(tx, -tz) / DEG, phi, p;
    n = Math.round((315 - phi0) * DEG * R / STEP);
    for (i = 0; i < n; i++) {
      phi = phi0 + (315 - phi0) * i / n;
      p = SQ.orbit.point(phi);
      push(p.x, p.z, phi, phi >= 45 ? 1 : 0);
      if (phi >= 45 && mk.XR === undefined) mk.XR = xs.length - 1;
    }
    mk.XL = xs.length;
    // 4) 귀환 호 (왼쪽으로 45도, 반지름 14)
    var p315 = SQ.orbit.point(315), h315 = [Math.cos(315 * DEG), Math.sin(315 * DEG)];
    var cx = p315.x + RB * h315[1], cz = p315.z - RB * h315[0];          // 왼쪽 = (hz, -hx)
    n = Math.round(RB * Math.PI / 4 / STEP);
    for (i = 0; i < n; i++) {
      a = Math.PI / 4 * (1 - i / n);
      push(cx + RB * Math.cos(a), cz + RB * Math.sin(a), -1, 0);
    }
    var rx = cx + RB, rz = cz;                                           // 귀환 직선 시작 (북쪽으로)
    mk.ret = xs.length;
    n = Math.round((rz - (qz - HID)) / STEP);
    for (i = 0; i < n; i++) {
      push(rx, rz - i * STEP, -1, 0);
      if (mk.Jret === undefined && rz - i * STEP <= jz) mk.Jret = xs.length - 1;
      if (mk.Q2 === undefined && rz - i * STEP <= qz) mk.Q2 = xs.length - 1;
    }
    var N = xs.length;

    // 높이: 실내 = 무대 + 0.8, 실외 = 7 + 6.5 sin(...). 꺾임은 이동 평균 두 번으로 풀어 준다.
    var ys = new Float64Array(N);
    for (i = 0; i < N; i++) {
      if (yk[i] === 1) ys[i] = 7.0 + 6.5 * Math.sin(Math.PI * (ph[i] - 45) / 270);
      else ys[i] = SQ.stage.height(xs[i], Math.max(zs[i], -53.5)) + 0.8;
    }
    function smooth(arr, w) {
      var pre = new Float64Array(N + 1), k, lo, hi, out = new Float64Array(N);
      for (k = 0; k < N; k++) pre[k + 1] = pre[k] + arr[k];
      for (k = 0; k < N; k++) {
        lo = Math.max(0, k - w); hi = Math.min(N - 1, k + w);
        out[k] = (pre[hi + 1] - pre[lo]) / (hi - lo + 1);
      }
      return out;
    }
    ys = smooth(smooth(ys, 30), 30);

    // 3D 누적 거리 -> 0.25 m 간격 표
    var cum = new Float64Array(N), dx, dy, dz;
    for (i = 1; i < N; i++) {
      dx = xs[i] - xs[i - 1]; dz = zs[i] - zs[i - 1]; dy = ys[i] - ys[i - 1];
      cum[i] = cum[i - 1] + Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
    var total = cum[N - 1], M = Math.floor(total / TAB) + 1;
    var PX = new Float32Array(M), PY = new Float32Array(M), PZ = new Float32Array(M), PB = new Float32Array(M);
    var j = 0, f, bw0, bw1;
    function bwOf(k) {
      var f2 = ph[k];
      return f2 < 45 ? 0 : ss(70, 100, f2) * (1 - ss(260, 290, f2));
    }
    for (i = 0; i < M; i++) {
      var s = i * TAB;
      while (j < N - 2 && cum[j + 1] < s) j++;
      f = (s - cum[j]) / Math.max(1e-9, cum[j + 1] - cum[j]);
      PX[i] = xs[j] + (xs[j + 1] - xs[j]) * f; PZ[i] = zs[j] + (zs[j + 1] - zs[j]) * f; PY[i] = ys[j] + (ys[j + 1] - ys[j]) * f;
      bw0 = bwOf(j); bw1 = bwOf(j + 1); PB[i] = bw0 + (bw1 - bw0) * f;
    }
    var dQ1 = cum[mk.Q1];
    TR.length = total - dQ1;           // Q1 이후 숨은 끝까지
    TR.dQ1 = dQ1;
    TR.dExit = cum[mk.XR] - dQ1;
    TR.dEntry = cum[mk.XL] - dQ1;
    TR.dJ = cum[mk.J] - dQ1;
    TR.dJret = cum[mk.Jret] - dQ1;
    TR.dEnd = cum[mk.Q2] - dQ1;        // 귀환 때 Q1 통과
    TR.total3D = TR.dEnd;              // Q1 -> Q1 선로 3D 길이
    TR.visibleLen = TR.dJret;          // 눈에 보이는 선로(공용 직선 + 가지 + 원 + 귀환 직선 일부)

    TR.at = function (d, o) {
      var u = (d + dQ1) / TAB, i0, f1, tx1, ty1, tz1, l;
      o = o || {};
      i0 = Math.floor(u);
      if (i0 < 0) i0 = 0; else if (i0 > M - 2) i0 = M - 2;
      tx1 = PX[i0 + 1] - PX[i0]; ty1 = PY[i0 + 1] - PY[i0]; tz1 = PZ[i0 + 1] - PZ[i0];
      l = Math.sqrt(tx1 * tx1 + ty1 * ty1 + tz1 * tz1) || 1;
      tx1 /= l; ty1 /= l; tz1 /= l;
      f1 = u - i0;                       // 범위 밖이면 접선 방향으로 연장
      o.x = PX[i0] + tx1 * TAB * f1; o.y = PY[i0] + ty1 * TAB * f1; o.z = PZ[i0] + tz1 * TAB * f1;
      o.tx = tx1; o.ty = ty1; o.tz = tz1;
      o.bw = u < 0 || u > M - 1 ? 0 : PB[i0] + (PB[Math.min(i0 + 1, M - 1)] - PB[i0]) * f1;
      return o;
    };
  })();

  // ===================================================================== 기차
  var CARS = [
    { t: 'loco', len: 9 }, { t: 'tender', len: 5 }, { t: 'coach', len: 8 }, { t: 'coach', len: 8 }, { t: 'coach', len: 8 }
  ];
  var SC = 1.15, GAP = 0.9, TRAIN_LEN = 41.6, BANK = 20 * DEG, BW = 1.5, CH = 0.35;
  (function () { var o = 0; CARS.forEach(function (c) { c.off = o; o += c.len + GAP; }); })();

  // ---- 속도표: [T, 머리 거리 d, 속도 v]
  var KEY = [];
  function buildKeys() {
    var De = TR.dExit, d18 = TR.dEntry + TRAIN_LEN * SC;
    KEY = [
      { T: 3.8, d: -30, v: 25 }, { T: 5.0, d: 0, v: 25 }, { T: 7.5, d: De + 16 * SC, v: 1.0 },
      { T: 13.5, d: De + 19 * SC, v: 0.0 }, { T: 18.0, d: d18, v: 20 }
    ];
  }

  //#panel burst | train.js 속도표와 차량 자세
  function headDistance(T) {
    var i = 0, a, b, h, t, t2, t3;
    if (T <= KEY[0].T)
      return KEY[0].d + KEY[0].v * (T - KEY[0].T);
    if (T >= KEY[4].T)
      return KEY[4].d + 20 * (T - KEY[4].T);
    while (T > KEY[i + 1].T) i++;
    a = KEY[i]; b = KEY[i + 1]; h = b.T - a.T;
    t = (T - a.T) / h; t2 = t * t; t3 = t2 * t;
    // C1 에르미트 보간
    return (2 * t3 - 3 * t2 + 1) * a.d
         + (t3 - 2 * t2 + t) * h * a.v
         + (-2 * t3 + 3 * t2) * b.d
         + (t3 - t2) * h * b.v;
  }
  var P1 = {}, P2 = {};
  function carMatrix(k, head, tau, m) {
    var c = CARS[k], len = c.len * SC;
    var dF = head - c.off * SC, dC = dF - len / 2;
    // 앞뒤 대차 위치로 자세를 정한다
    TR.at(dC + len * 0.3, P1); TR.at(dC - len * 0.3, P2);
    var fwd = v3.norm([P1.x - P2.x, P1.y - P2.y,
      P1.z - P2.z]);
    var pos = [(P1.x + P2.x) / 2, (P1.y + P2.y) / 2,
      (P1.z + P2.z) / 2];
    var bank = BANK * (P1.bw + P2.bw) / 2;
    var cd = v3.norm([-pos[0], 0, -pos[2]]);
    var up = v3.norm([cd[0] * Math.sin(bank),
      Math.cos(bank), cd[2] * Math.sin(bank)]);
    var wob = ss(0, 3, dC - len / 2 - TR.dExit)
      * ss(0, 3, TR.dEntry - dF);
    up = v3.norm(v3.sub(up,
      v3.scale(fwd, v3.dot(up, fwd))));
    pos[1] += 0.25 * Math.sin(tau * 1.6 + k * 0.8) * wob;
    return m4.fromBasis(
      v3.scale(v3.cross(up, fwd), SC),
      v3.scale(up, SC), v3.scale(fwd, SC), pos, m);
  }
  //#endpanel

  // ---- 헐 도우미 (물체 공간)
  function extrudeZ(h, poly, z0, z1) {          // 단면 [[x,y],..] 을 z 방향으로 늘린 닫힌 덩어리
    var t = [], n = poly.length, i, a, b;
    function tri(p, q, r) { t.push(p[0], p[1], p[2], q[0], q[1], q[2], r[0], r[1], r[2]); }
    for (i = 0; i < n; i++) {
      a = poly[i]; b = poly[(i + 1) % n];
      tri([a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1]);
      tri([a[0], a[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]);
    }
    var tt = SQ.geo.triangulate(poly), k;
    for (k = 0; k < tt.length; k += 3) {
      tri([poly[tt[k]][0], poly[tt[k]][1], z0], [poly[tt[k + 1]][0], poly[tt[k + 1]][1], z0], [poly[tt[k + 2]][0], poly[tt[k + 2]][1], z0]);
      tri([poly[tt[k]][0], poly[tt[k]][1], z1], [poly[tt[k + 1]][0], poly[tt[k + 1]][1], z1], [poly[tt[k + 2]][0], poly[tt[k + 2]][1], z1]);
    }
    h.tris(new Float32Array(t));
  }
  function cylZ(h, cx, cy, r, z0, z1, N) {      // 누운 원통
    var t = [], i, a0, a1;
    function tri(p, q, r2) { t.push(p[0], p[1], p[2], q[0], q[1], q[2], r2[0], r2[1], r2[2]); }
    for (i = 0; i < N; i++) {
      a0 = i / N * Math.PI * 2; a1 = (i + 1) / N * Math.PI * 2;
      var p0 = [cx + r * Math.cos(a0), cy + r * Math.sin(a0)], p1 = [cx + r * Math.cos(a1), cy + r * Math.sin(a1)];
      tri([p0[0], p0[1], z0], [p1[0], p1[1], z0], [p1[0], p1[1], z1]);
      tri([p0[0], p0[1], z0], [p1[0], p1[1], z1], [p0[0], p0[1], z1]);
      tri([cx, cy, z0], [p1[0], p1[1], z0], [p0[0], p0[1], z0]);
      tri([cx, cy, z1], [p0[0], p0[1], z1], [p1[0], p1[1], z1]);
    }
    h.tris(new Float32Array(t));
  }
  function octo(cx, cz, r) {
    var p = [], q;
    for (q = 0; q < 8; q++) p.push([cx + r * Math.cos(q / 8 * Math.PI * 2 + 0.39), cz + r * Math.sin(q / 8 * Math.PI * 2 + 0.39)]);
    return p;
  }
  function chamfBox(hw, hl, c) {                 // 모따기한 직사각형 XZ 다각형
    return [[-hw + c, -hl], [hw - c, -hl], [hw, -hl + c], [hw, hl - c], [hw - c, hl], [-hw + c, hl], [-hw, hl - c], [-hw, -hl + c]];
  }
  function tint(c, k) { return [Math.min(1, c[0] * k), Math.min(1, c[1] * k), Math.min(1, c[2] * k)]; }

  // ---- 글자 도우미 (층 L 은 물체 공간). 편성 전체가 SC 배로 커지므로 글자 크기도 SC 배로 보낸다
  //      칸 높이 CELL = 0.61 (월드 0.70 m, 기본 시점에서 화면 12 px), 칸 너비 = 높이 x 0.62
  var RED = PAL.red, GOLD = PAL.gold, WIN = [1, 0.84, 0.5], DARK = [0.2, 0.21, 0.27], STEEL = [0.78, 0.82, 0.9];
  var CELL = 0.61, DU = CELL * 0.62, Y0 = 0.35;
  var BODY_CH = ['#', '#', '%', '#', '@', '#'];
  function redPick(f) { return { ch: BODY_CH[Math.floor(f.rnd * 6)], color: tint(RED, 0.82 + 0.4 * f.rnd) }; }
  // 기관차 차체 빨강: 기본 빨강보다 15% 밝게 (객차는 RED 그대로)
  var LOCO_RED = tint(RED, 1.15);
  function locoPick(f) { return { ch: BODY_CH[Math.floor(f.rnd * 6)], color: tint(LOCO_RED, 0.82 + 0.4 * f.rnd) }; }
  function scaled(L) {
    var add0 = L.add;
    L.add = function (g) { g.size = (g.size === undefined ? C.G.building : g.size) * SC; return add0.call(L, g); };
    return L;
  }
  // 옆면 글자 한 칸 크기 그대로 줄 맞춤. (O) 바퀴 한 개: 화면 오른쪽 방향이 sx>0 면 -z
  function smallWheel(L, sx, z, y) {
    var zr = -sx, x = sx * (BW + 0.02);
    L.add({ p: [x, y, z - zr * DU], n: [sx, 0, 0], up: [0, 1, 0], ch: '(', size: CELL, color: STEEL });
    L.add({ p: [x, y, z], n: [sx, 0, 0], up: [0, 1, 0], ch: 'O', size: CELL, color: GOLD, glow: 0.15 });
    L.add({ p: [x, y, z + zr * DU], n: [sx, 0, 0], up: [0, 1, 0], ch: ')', size: CELL, color: STEEL });
  }
  function bigWheel(L, sx, x0, z, y, r) {          // 큰 동륜: 'O' 고리 + 금색 '@' 중심
    var i, a, n = 9, x = sx * x0;
    for (i = 0; i < n; i++) {
      a = i / n * Math.PI * 2 + 0.3;
      L.add({ p: [x, y + Math.sin(a) * r, z + Math.cos(a) * r], n: [sx, 0, 0], up: [0, 1, 0], ch: 'O', size: CELL, color: STEEL });
    }
    L.add({ p: [x, y, z], n: [sx, 0, 0], up: [0, 1, 0], ch: '@', size: CELL, color: GOLD, glow: 0.15 });
  }
  function nearZ(z, list, d) { for (var i = 0; i < list.length; i++) if (Math.abs(z - list[i]) < d) return true; return false; }
  function chamferCols(L, hw, hl, c, y0, rows, zc, color) {  // 모따기 면 글자 한 줄
    var sx, sz, k;
    for (sx = -1; sx <= 1; sx += 2) for (sz = -1; sz <= 1; sz += 2) {
      for (k = 0; k < rows; k++) {
        L.add({ p: [sx * (hw - c / 2), y0 + CELL * (k + 0.5), zc + sz * (hl - c / 2)], n: v3.norm([sx, 0, sz]), up: [0, 1, 0], ch: '#', size: CELL, color: color });
      }
    }
  }
  function sideGrid(L, sign, z0, z1, y0, rows, seed, pick, x) {  // 옆면: sign +1 은 +x 면
    var xx = sign * (x === undefined ? BW : x);
    SQ.fill.grid(L, { origin: [xx, y0, sign > 0 ? z1 : z0], uAxis: [0, 0, sign > 0 ? -1 : 1], vAxis: [0, 1, 0],
      uLen: z1 - z0, vLen: rows * CELL, cell: CELL, seed: seed, pick: pick });
  }
  function endGrid(L, zFace, dirx, rows, seed, pick) {          // 앞뒤 면 (dirx +1: +x 쪽에서 -x 로 읽음)
    SQ.fill.grid(L, { origin: [dirx > 0 ? -(BW - CH) : (BW - CH), Y0, zFace], uAxis: [dirx > 0 ? 1 : -1, 0, 0], vAxis: [0, 1, 0],
      uLen: 2 * (BW - CH), vLen: rows * CELL, cell: CELL, seed: seed, pick: pick });
  }
  function windowRow(f, i0, n, wcols) {   // '[###]' 반복. 창 열이면 문자 객체, 아니면 null
    var m = f.i - i0;
    if (m < 0 || m >= n) return null;
    m = m % wcols;
    if (m === 0) return { ch: '[', color: GOLD };
    if (m === wcols - 1) return { ch: ']', color: GOLD };
    return { ch: '#', color: WIN, glow: 1.3 };
  }

  function mkCar(R, k) {
    var def = CARS[k], len = def.len, hl = len / 2, hull = R.createHull({ name: 'car' + k, space: 'object' });
    var L = scaled(R.createLayer({ name: 'car' + k, order: C.ORDER.train, mode: 'surface', space: 'object', capacity: 1800 }));
    var hw = BW - 0.04, c = CH, sd = 100 + k * 17, extra = {};
    var i, sx, y, rc;
    if (def.t === 'coach') {
      var wz = [hl * 0.6 + 0.8, hl * 0.6 - 0.5, -hl * 0.6 + 0.5, -hl * 0.6 - 0.8];
      hull.prism(chamfBox(hw, hl - 0.04, c), 0.3, 3.45);
      extrudeZ(hull, [[-hw, 3.45], [hw, 3.45], [1.1, 3.95], [0.55, 4.12], [-0.55, 4.12], [-1.1, 3.95]], -hl + 0.3, hl - 0.3);
      for (sx = -1; sx <= 1; sx += 2) {
        sideGrid(L, sx, -(hl - c), hl - c, Y0, 5, sd + sx, function (f) {
          var j = f.j, w;
          if (j === 0) return nearZ(f.z, wz, 0.62) ? null : { ch: '=', color: tint(DARK, 1.5) };
          if (j === 4) return { ch: '=', color: GOLD };
          if (j === 2 || j === 3) { w = windowRow(f, 2, 15, 5); if (w) return w; }
          return redPick(f);
        });
        for (i = 0; i < 4; i++) smallWheel(L, sx, wz[i], Y0 + CELL / 2);
      }
      rc = tint(RED, 0.6);
      // 지붕: 양쪽 비탈 한 줄, 가운데 평평한 곳은 금색 능선
      SQ.fill.grid(L, { origin: [1.46, 3.45, hl - c], uAxis: [0, 0, -1], vAxis: [-0.584, 0.811, 0], uLen: 2 * (hl - c), vLen: CELL, cell: CELL, seed: sd + 3, color: rc, ch: '%' });
      SQ.fill.grid(L, { origin: [-1.46, 3.45, -(hl - c)], uAxis: [0, 0, 1], vAxis: [0.584, 0.811, 0], uLen: 2 * (hl - c), vLen: CELL, cell: CELL, seed: sd + 4, color: rc, ch: '%' });
      SQ.fill.grid(L, { origin: [-0.58, 4.14, hl - c], uAxis: [1, 0, 0], vAxis: [0, 0, -1], uLen: 1.16, vLen: 2 * (hl - c), cell: CELL, seed: sd + 5,
        pick: function (f) { return f.i === 1 ? { ch: '=', color: GOLD } : { ch: '#', color: tint(DARK, 1.2 + f.rnd * 0.4) }; } });
      endGrid(L, hl, 1, 5, sd + 6, function (f) {
        if (f.j === 0) return { ch: '=', color: tint(DARK, 1.5) };
        if (f.j === 4) return { ch: '=', color: GOLD };
        if ((f.j === 2 || f.j === 3) && f.i >= 1 && f.i <= 4) return f.i === 1 ? { ch: '[', color: GOLD } : (f.i === 4 ? { ch: ']', color: GOLD } : { ch: '#', color: WIN, glow: 1.0 });
        return redPick(f);
      });
      endGrid(L, -hl, -1, 5, sd + 7, function (f) { return f.j === 4 ? { ch: '=', color: GOLD } : (f.j === 0 ? { ch: '=', color: tint(DARK, 1.5) } : redPick(f)); });
      chamferCols(L, BW, hl, c, Y0, 5, 0, tint(RED, 0.65));
    } else if (def.t === 'tender') {
      var tz = [1.4, -1.4];
      hull.prism(chamfBox(hw, hl - 0.04, c), 0.3, 2.95);
      extrudeZ(hull, [[-1.2, 2.95], [1.2, 2.95], [0.95, 3.55], [-0.95, 3.55]], -hl + 0.25, hl - 0.25);
      for (sx = -1; sx <= 1; sx += 2) {
        sideGrid(L, sx, -(hl - c), hl - c, Y0, 4, sd + sx, function (f) {
          if (f.j === 0) return nearZ(f.z, tz, 0.62) ? null : { ch: '=', color: tint(DARK, 1.5) };
          if (f.j === 3) return { ch: '=', color: GOLD };
          if (f.j === 2 && f.fu > 0.1 && f.fu < 0.9) return null;      // 이름표 자리
          return redPick(f);
        });
        SQ.text.line(L, 'SHINSEGAE', { origin: [sx * (BW + 0.02), Y0 + CELL * 2.5, 0], right: [0, 0, -sx], up: [0, 1, 0],
          n: [sx, 0, 0], size: CELL, align: 'center', color: GOLD, glow: 0.5 });
        smallWheel(L, sx, tz[0], Y0 + CELL / 2); smallWheel(L, sx, tz[1], Y0 + CELL / 2);
      }
      // 석탄: 어둡게 쌓인 '@ % o'
      SQ.fill.grid(L, { origin: [-0.95, 3.57, hl - 0.25], uAxis: [1, 0, 0], vAxis: [0, 0, -1], uLen: 1.9, vLen: 2 * (hl - 0.25), cell: CELL, seed: sd + 3,
        pick: function (f) { return { ch: f.rnd < 0.4 ? '@' : (f.rnd < 0.75 ? '%' : 'o'), color: tint(DARK, 0.9 + f.rnd * 1.1) }; } });
      SQ.fill.grid(L, { origin: [1.2, 2.95, hl - 0.25], uAxis: [0, 0, -1], vAxis: [-0.384, 0.923, 0], uLen: 2 * (hl - 0.25), vLen: CELL, cell: CELL, seed: sd + 4, color: tint(DARK, 1.1), ch: '%' });
      SQ.fill.grid(L, { origin: [-1.2, 2.95, -(hl - 0.25)], uAxis: [0, 0, 1], vAxis: [0.384, 0.923, 0], uLen: 2 * (hl - 0.25), vLen: CELL, cell: CELL, seed: sd + 5, color: tint(DARK, 1.1), ch: '%' });
      endGrid(L, hl, 1, 4, sd + 6, function (f) { return f.j === 3 ? { ch: '=', color: GOLD } : (f.j === 0 ? { ch: '=', color: tint(DARK, 1.5) } : redPick(f)); });
      endGrid(L, -hl, -1, 4, sd + 7, function (f) { return f.j === 3 ? { ch: '=', color: GOLD } : (f.j === 0 ? { ch: '=', color: tint(DARK, 1.5) } : redPick(f)); });
      chamferCols(L, BW, hl, c, Y0, 4, 0, tint(RED, 0.65));
    } else { // 기관차
      var CY = 2.1, RB = 1.0, zA = -1.3, zB = 3.7, zC = 4.4, zc = -2.9;
      var dz = [-0.5, 1.0, 2.5];
      hull.prism(chamfBox(hw, 1.6 - 0.04 + 0, c).map(function (p) { return [p[0], p[1] - 2.9]; }), 0.3, 3.65);   // 운전실 z -4.5..-1.3
      hull.box([-1.5, 3.65, -4.5], [1.5, 4.0, -1.2]);
      hull.box([-1.25, 0.3, zA], [1.25, 0.95, 4.3]);
      cylZ(hull, 0, CY, RB - 0.04, zA, zB, 14);
      cylZ(hull, 0, CY, RB + 0.05 - 0.04, zB, zC, 14);
      hull.prism(octo(0, 3.0, 0.36), 3.0, 4.1); hull.prism(octo(0, 3.0, 0.6), 4.1, 4.42);   // 굵고 높은 굴뚝과 나팔 모양 끝
      hull.prism(octo(0, 1.0, 0.58), 3.05, 3.7);                                           // 증기 돔
      hull.box([-0.5, CY + 0.12, zC - 0.05], [0.5, CY + 1.0, zC + 0.28]);                    // 헤드라이트 상자
      hull.tris(new Float32Array([-1.15, 0.95, 3.9, 1.15, 0.95, 3.9, 1.15, 0.3, 4.5, -1.15, 0.95, 3.9, 1.15, 0.3, 4.5, -1.15, 0.3, 4.5,
        -1.15, 0.95, 3.9, -1.15, 0.3, 3.9, -1.15, 0.3, 4.5, 1.15, 0.95, 3.9, 1.15, 0.3, 4.5, 1.15, 0.3, 3.9]));
      for (sx = -1; sx <= 1; sx += 2) {
        // 운전실 옆면: 빨간 벽, 창 '[###]', 금 띠
        sideGrid(L, sx, -4.5 + c, zA, Y0, 5, sd + sx, function (f) {
          var j = f.j, w;
          if (j === 0) return Math.abs(f.z + 3.3) < 0.62 ? null : { ch: '=', color: tint(DARK, 1.5) };
          if (j === 4) return { ch: '=', color: GOLD };
          if (j === 2 || j === 3) { w = windowRow(f, 1, 5, 5); if (w) return w; }
          return locoPick(f);
        });
        // 보일러 아래 틀: 한 줄
        sideGrid(L, sx, zA, 4.2, Y0, 1, sd + 9 + sx, function (f) { return nearZ(f.z, dz, 0.7) ? null : { ch: '=', color: tint(DARK, 1.5) }; }, 1.29);
        for (i = 0; i < 3; i++) bigWheel(L, sx, 1.4, dz[i], 0.85, 0.58);
        for (y = dz[0] + 0.36; y < dz[2]; y += DU) {                 // 연결봉
          if (nearZ(y, dz, 0.2)) continue;
          L.add({ p: [sx * 1.47, 0.85, y], n: [sx, 0, 0], up: [0, 1, 0], ch: '=', size: CELL, color: GOLD });
        }
        smallWheel(L, sx, 3.85, Y0 + CELL / 2);     // 선륜
        smallWheel(L, sx, -3.3, Y0 + CELL / 2);     // 종륜
      }
      // 운전실 뒤벽(창), 앞벽, 지붕, 모따기
      endGrid(L, -4.5, -1, 5, sd + 6, function (f) {
        if (f.j === 0) return { ch: '=', color: tint(DARK, 1.5) };
        if (f.j === 4) return { ch: '=', color: GOLD };
        if ((f.j === 2 || f.j === 3) && f.i >= 1 && f.i <= 4) return f.i === 1 ? { ch: '[', color: GOLD } : (f.i === 4 ? { ch: ']', color: GOLD } : { ch: '#', color: WIN, glow: 1.0 });
        return locoPick(f);
      });
      endGrid(L, zA, 1, 5, sd + 7, locoPick);
      chamferCols(L, BW, 1.6, c, Y0, 5, zc, tint(LOCO_RED, 0.65));
      SQ.fill.grid(L, { origin: [-1.5, 4.02, -1.2], uAxis: [1, 0, 0], vAxis: [0, 0, -1], uLen: 3.0, vLen: 3.3, cell: CELL, seed: sd + 8,
        pick: function (f) { return f.j === 0 ? { ch: '=', color: GOLD } : { ch: f.rnd < 0.25 ? '=' : '#', color: tint(DARK, 1.0 + f.rnd * 0.5) }; } });
      // 보일러: 원통 둘레를 칸 간격(0.36 x 0.63)으로. 빨강 몸통 + 금 띠 + 어두운 연기 상자
      var z, a, ca, sa, band, kk = 0, rr, r2, nn;
      for (z = zA + 0.2; z < zB; z += DU) {
        kk++;
        band = kk % 5 === 2;
        for (i = 0; i < 8; i++) {
          a = (-36 + 36 * i) * DEG;
          ca = Math.cos(a); sa = Math.sin(a);
          L.add({ p: [ca * RB, CY + sa * RB, z], n: [ca, sa, 0], up: ca >= 0 ? [-sa, ca, 0] : [sa, -ca, 0],
            ch: band ? '=' : ((i + kk) % 3 ? '#' : '%'), size: CELL,
            color: band ? GOLD : tint(LOCO_RED, 0.85 + 0.3 * ((i * 7 + kk * 3) % 5) / 5) });
        }
      }
      for (z = zB + 0.18; z < zC; z += DU) {                          // 연기 상자
        for (i = 0; i < 8; i++) {
          a = (-36 + 36 * i) * DEG; ca = Math.cos(a); sa = Math.sin(a); rr = RB + 0.05;
          L.add({ p: [ca * rr, CY + sa * rr, z], n: [ca, sa, 0], up: ca >= 0 ? [-sa, ca, 0] : [sa, -ca, 0],
            ch: z > zC - 0.3 ? '=' : '#', size: CELL, color: z > zC - 0.3 ? tint(STEEL, 0.7) : tint(DARK, 1.9) });
        }
      }
      // 굴뚝 '||' 와 나팔 끝, 증기 돔 '0'
      function ring(cx, cz, r, yy, n2, ch, col, sz) {
        for (var q = 0; q < n2; q++) { var an = q / n2 * Math.PI * 2 + 0.2; L.add({ p: [cx + Math.cos(an) * r, yy, cz + Math.sin(an) * r], n: [Math.cos(an), 0, Math.sin(an)], up: [0, 1, 0], ch: ch, size: sz, color: col }); }
      }
      ring(0, 3.0, 0.4, 3.3, 6, '|', tint(DARK, 2.8), CELL); ring(0, 3.0, 0.4, 3.9, 6, '|', tint(DARK, 2.8), CELL);
      ring(0, 3.0, 0.63, 4.25, 10, '=', GOLD, CELL);
      L.add({ p: [0, 4.45, 3.0], n: [0, 1, 0], up: [0, 0, -1], ch: 'O', size: CELL, color: tint(DARK, 0.7) });
      ring(0, 1.0, 0.6, 3.38, 9, '0', GOLD, CELL);
      // 연기 상자 앞면 원판(어두운 '#', 가운데 금 '@')
      for (y = -1; y <= 1; y++) {
        nn = y === 0 ? 2 : 1;
        for (i = -nn; i <= nn; i++) {
          if (y === 0 && i === 0) { L.add({ p: [0, CY, zC + 0.05], n: [0, 0, 1], up: [0, 1, 0], ch: '@', size: CELL, color: GOLD }); continue; }
          L.add({ p: [i * DU * (y === 0 ? 1.0 : 1.0), CY + y * CELL, zC + 0.05], n: [0, 0, 1], up: [0, 1, 0], ch: i % 2 ? '#' : '%', size: CELL, color: tint(DARK, 1.5) });
        }
      }
      // 배장기: 앞쪽 경사판 '/\'
      SQ.fill.grid(L, { origin: [1.15, 0.95, 3.9], uAxis: [-1, 0, 0], vAxis: [0, -0.734, 0.678], uLen: 2.3, vLen: 0.885, cell: CELL, seed: sd + 11,
        pick: function (f) { return { ch: (f.i % 2) ? '/' : '\\', color: GOLD }; } });
      // 헤드라이트 상자 앞면 금 테두리 '(@)'
      for (i = 0; i < 8; i++) {
        a = i / 8 * Math.PI * 2;
        L.add({ p: [Math.cos(a) * 0.4, CY + 0.62 + Math.sin(a) * 0.4, zC + 0.3], n: [0, 0, 1], up: [0, 1, 0], ch: 'O', size: 0.5, color: GOLD });
      }
      extra.headY = CY + 0.62;
    }
    L.commit(); hull.commit();
    return { hull: hull, layer: L, extra: extra };
  }

  // ===================================================================== 모듈
  var R, ctx, CARM = [], mats = [], lamp, smoke, Tcut = 99, TOUT_IN = 3.8, DCUT = 0;
  var scratchM = new Float32Array(16), pp = {};
  for (var q = 0; q < 5; q++) mats.push(new Float32Array(16));

  function build(c) {
    ctx = c; R = c.R;
    buildKeys();
    DCUT = TR.dEnd;
    // 두 번째로 Q1 을 지나는 시각
    var lo = 18, hi = 40, mid, i;
    for (i = 0; i < 40; i++) { mid = (lo + hi) / 2; if (headDistance(mid) < DCUT) lo = mid; else hi = mid; }
    Tcut = hi;
    for (i = 0; i < CARS.length; i++) CARM.push(mkCar(R, i));

    // 헤드라이트: 기관차 행렬을 따르는 가산 층
    lamp = scaled(R.createLayer({ name: 'headlamp', order: C.ORDER.additive, mode: 'billboard', blend: 'add', space: 'object', capacity: 500, fog: 0.5 }));
    var hy = CARM[0].extra.headY, rng = SQ.rng(33), t, zz, rr, n = 90;
    // 큰 헤드라이트: 밝은 렌즈 + 번짐 세 겹 + 십자 광채
    lamp.add({ p: [0, hy, 4.75], ch: '@', size: 0.95, color: [1, 0.96, 0.8], glow: 1.2 });
    lamp.add({ p: [0, hy, 4.9], ch: 'O', size: 2.0, color: [1, 0.9, 0.6, 0.5], glow: 1.08 });
    lamp.add({ p: [0, hy, 5.1], ch: '*', size: 3.6, color: [1, 0.85, 0.5, 0.24], glow: 0.66 });
    lamp.add({ p: [0, hy, 5.3], ch: '+', size: 5.0, color: [1, 0.85, 0.5, 0.1], glow: 0.42 });
    // 빛줄기: 앞으로 퍼지는 원뿔. 중심선은 촘촘하게, 가장자리는 성기게
    for (i = 0; i < n; i++) {
      t = (i + rng()) / n; zz = 5.6 + 17 * Math.pow(t, 1.1); rr = 0.15 + zz * 0.07;
      lamp.add({ p: [(rng() - 0.5) * 2 * rr * (i % 3 ? 1 : 0.3), hy - 0.02 * zz + (rng() - 0.5) * rr, zz], ch: i % 3 ? (rng() < 0.5 ? ':' : '.') : '=',
        size: 0.34 + 0.4 * t, color: [1, 0.92, 0.68, (0.62 * Math.pow(1 - t, 1.3) + 0.04) * 0.606], glow: 1.1 * (1 - t) });
    }
    lamp.commit();

    smoke = R.createLayer({ name: 'smoke', order: C.ORDER.smoke, mode: 'billboard', dynamic: true, capacity: 1500 });

    var cnt = 0; CARM.forEach(function (m) { cnt += m.layer.count; });
    SQ.train = { sampleTail: sampleTail, headDistance: headDistance, scale: SC, glyphs: cnt + lamp.count,
      pose: function (k, T, tau) { return carMatrix(k, headDistance(T), tau || 0, new Float32Array(16)); },
      cars: CARS.map(function (c) { return { len: c.len * SC, off: c.off * SC, w: 2 * BW * SC }; }) };
    setVis(false);
  }

  function setVis(v) {
    for (var i = 0; i < CARM.length; i++) CARM[i].hull.visible = CARM[i].layer.visible = v;
  }

  //#panel loop | train.js 연기: 이동 거리로 나이를 잰다
  var PUFF = 0.8, AGE_D = 22, LIFE = 3.5;
  function updateSmoke(T, tau) {
    var D = Math.min(headDistance(T), DCUT);
    var eye = ctx.cam.eye;
    var kmax = Math.floor(D / PUFF);
    var kmin = Math.max(0,
      Math.ceil((D - AGE_D * LIFE) / PUFF));
    var fade = 1 - clamp((T - Tcut) / 1.5, 0, 1);
    var list = [], k, e, q;
    smoke.clear();
    for (k = kmax; k >= kmin && fade > 0; k--) {
      // 그때의 기관차 자세에서 굴뚝 위치
      carMatrix(0, k * PUFF, 0, scratchM);
      e = m4.transformPoint(scratchM, [0, 4.5, 3.0]);
      q = { k: k, age: (D - k * PUFF) / AGE_D,
        x: e[0], y: e[1], z: e[2],
        room: SQ.room.inside(e[0], e[2]) };
      q.dist = Math.pow(q.x - eye[0], 2)
        + Math.pow(q.y - eye[1], 2)
        + Math.pow(q.z - eye[2], 2);
      list.push(q);
    }
    // 먼 것부터 그린다
    list.sort(function (a, b) { return b.dist - a.dist; });
    list.forEach(function (p) {
      addPuff(p, tau, fade);
    });
    smoke.commit();
  }
  //#endpanel
  function addPuff(p, tau, fade) {
    var age = p.age, a, j, h, sp = 0.12 + 0.5 * age, rise = 0.9 * age + 0.3 * age * age, life = 1 - age / LIFE;
    if (life <= 0) return;
    var near = 1 - clamp(age / 0.5, 0, 1);                       // 굴뚝 가까이는 촘촘하고 밝게
    var cntj = age < 0.2 ? 3 : (age < 0.6 ? 2 : 1);
    var al = (0.45 + 0.5 * near) * Math.pow(life, 1.5) * Math.min(1, 0.5 + age * 6) * fade * (p.room ? 0.5 : 1);
    for (j = 0; j < cntj; j++) {
      h = SQ.hash01(p.k * 7.3 + j * 3.1);
      if (age > 0.9 && h > 0.6) continue;                         // 멀어질수록 성기게
      a = SQ.hash01(p.k * 1.7 + j * 9.7) * 6.2832;
      smoke.add({ p: [p.x + Math.cos(a) * sp * (0.4 + h) + 0.2 * Math.sin(tau * 0.8 + p.k * 1.7 + j),
                      p.y + rise + (h - 0.4) * sp * 0.8,
                      p.z + Math.sin(a) * sp * (0.4 + h) + 0.2 * Math.cos(tau * 0.7 + p.k + j * 2)],
        ch: 'oO@*'.charAt((p.k + j) % 4), size: 0.55 + 0.5 * age + 0.08 * h,
        color: [0.97 - 0.12 * age, 0.97 - 0.06 * age, 1.0, al], glow: 0.35 * near * fade });
    }
  }

  function update(c, T, tau) {
    var head = headDistance(T), k, cr, dF, on = T >= TOUT_IN;
    for (k = 0; k < CARS.length; k++) {
      cr = CARM[k]; dF = head - CARS[k].off * SC;
      var vis = on && dF > -1.5 && dF - CARS[k].len * SC < DCUT + 1.0;
      cr.hull.visible = cr.layer.visible = vis;
      if (!vis && k > 0) continue;
      carMatrix(k, head, tau, mats[k]);
      if (vis) { cr.hull.setMatrix(mats[k]); cr.layer.setMatrix(mats[k]); }
    }
    var g = 1 - 0.4 * ss(18.3, 18.8, T) * (1 - ss(19.3, 19.5, T));  // 필기 동안 살짝 낮춘다
    for (k = 0; k < CARS.length; k++) CARM[k].layer.gain = g;
    lamp.setMatrix(mats[0]);
    lamp.visible = on && head > -60 && head < DCUT + 12;
    lamp.gain = g * (1 - ss(19.0, 19.8, T));
    smoke.visible = on;
    if (on) updateSmoke(T, tau);
  }

  function sampleTail(T, tau) {
    var head = headDistance(T), m = carMatrix(4, head, tau || 0, new Float32Array(16));
    var p = m4.transformPoint(m, [0, 1.0, -4.0]);   // 행렬에 배율이 들어 있어 월드 거리는 SC 배
    return { p: p, t: v3.norm([m[8], m[9], m[10]]) };
  }

  SQ.register({ name: 'train', order: 32, build: build, update: update });
})();
