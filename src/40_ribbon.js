/*
 * 40_ribbon.js  --  엔딩 필기 (W4). 금색 리본이 공중에 "Merry Christmas" 를 써 내려간다.
 *
 *  초기화(build, 한 번): 필기체로 줄별 잉크 마스크 -> 연결 조각 -> 조각별 측지 거리(Dijkstra) ->
 *    줄기 경로 -> 시각표. 이후 모든 상태는 T 의 함수다(프레임 누적 없음).
 *  층: 잉크(정적, REVEAL) / 리본 머리와 꼬리(동적 가산) / 광택과 반짝임(동적 가산).
 *  공개 API: SQ.ribbon = { headPos(T), endPoint, board, info }
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg, K = SQ.K, PAL = C.PAL.rgb, ORDER = C.ORDER, clamp = SQ.clamp, sm = SQ.smoothstep;

  // ---- 시간표 (PLAN 6장)
  var T_ENTRY = [17.7, 18.3], T_UNDER = [22.0, 22.5], T_SHINE = [22.5, 23.0];
  var LINES = [
    { text: 'Merry', t0: 18.3, t1: 19.7, left: true },
    { text: 'Christmas', t0: 20.0, t1: 22.0, left: false }
  ];
  var GAP = 0.12;                                   // 같은 줄 조각 사이 펜 이동
  var CHR_W = 22, SC = CHR_W / 40;                    // "Christmas" 잉크 폭(m)과 원래 대비 배율
  var BOARD = { cx: 0, cy: 16.3, cz: 9, width: CHR_W + 4 };
  var BOLD = 0.06;                                  // 잉크를 사방으로 이만큼(m) 두껍게: 가는 획이 점선으로 흩어지지 않게
  var P = 22;                                       // 마스크 해상도 px/m
  var FONT_STACK = "'SQScript','Gabriola','Segoe Script',cursive";
  var TAIL_SEC = 0.5;

  var LI, LS, LH;                                   // 층: 잉크, 머리·꼬리, 광택
  var segs = [], samples = [], underlineEnd = null, lastHeadCommit = true, lastShineCommit = true;
  var uc = 0, vc = 0, info = {};
  var p0 = [-13.3, 8.2, -5.1], t0v = [0.36, 0, -0.93], entryReady = false, S0 = [0, 0, 0], S0dir = [1, 0, 0];

  function eio(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function lerp3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function norm3(a) { var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0]; }
  function cross3(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function bez(a, b, c, d, u) {
    var v = 1 - u, w0 = v * v * v, w1 = 3 * v * v * u, w2 = 3 * v * u * u, w3 = u * u * u;
    return [w0 * a[0] + w1 * b[0] + w2 * c[0] + w3 * d[0], w0 * a[1] + w1 * b[1] + w2 * c[1] + w3 * d[1], w0 * a[2] + w1 * b[2] + w2 * c[2] + w3 * d[2]];
  }
  function zWave(x, y) { return BOARD.cz + 0.6 * Math.sin(0.23 * x + 0.31 * y + 0.4); }
  function toWorld(u, v, dz) { var x = BOARD.cx + (u - uc), y = BOARD.cy + (v - vc); return [x, y, zWave(x, y) + (dz || 0)]; }

  // ------------------------------------------------------------ 마스크와 거리 변환
  function renderLine(text, fontPx, cx, baseV, W, H, centerU, leftU) {
    var cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    var g = cv.getContext('2d', { willReadFrequently: true });
    g.font = fontPx + 'px ' + FONT_STACK;
    g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.fillStyle = '#fff';
    var m = g.measureText(text), abl = m.actualBoundingBoxLeft, abr = m.actualBoundingBoxRight;
    var x = leftU !== null ? (W / 2 + leftU * P + abl) : (W / 2 + centerU * P - (abr - abl) / 2);
    g.fillText(text, x, H / 2 - baseV * P);
    if (BOLD > 0) { g.strokeStyle = '#fff'; g.lineJoin = 'round'; g.lineWidth = 2 * BOLD * P; g.strokeText(text, x, H / 2 - baseV * P); }
    var d = g.getImageData(0, 0, W, H).data, mask = new Uint8Array(W * H), i;
    for (i = 0; i < W * H; i++) mask[i] = d[i * 4 + 3] > 100 ? 1 : 0;
    return mask;
  }
  function measureInk(text, px) {
    var cv = document.createElement('canvas'), g = cv.getContext('2d');
    g.font = px + 'px ' + FONT_STACK;
    var m = g.measureText(text);
    return m.actualBoundingBoxLeft + m.actualBoundingBoxRight;
  }
  function chamfer(mask, W, H) {      // 배경까지 거리(px). 3-4 chamfer
    var d = new Float32Array(W * H), x, y, i, INF = 1e9, a;
    for (i = 0; i < W * H; i++) d[i] = mask[i] ? INF : 0;
    for (y = 0; y < H; y++) for (x = 0; x < W; x++) {
      i = y * W + x; if (!d[i]) continue;
      a = d[i];
      if (x > 0) a = Math.min(a, d[i - 1] + 3); else a = Math.min(a, 3);
      if (y > 0) { a = Math.min(a, d[i - W] + 3); if (x > 0) a = Math.min(a, d[i - W - 1] + 4); if (x < W - 1) a = Math.min(a, d[i - W + 1] + 4); } else a = Math.min(a, 3);
      d[i] = a;
    }
    for (y = H - 1; y >= 0; y--) for (x = W - 1; x >= 0; x--) {
      i = y * W + x; if (!d[i]) continue;
      a = d[i];
      if (x < W - 1) a = Math.min(a, d[i + 1] + 3); else a = Math.min(a, 3);
      if (y < H - 1) { a = Math.min(a, d[i + W] + 3); if (x < W - 1) a = Math.min(a, d[i + W + 1] + 4); if (x > 0) a = Math.min(a, d[i + W - 1] + 4); } else a = Math.min(a, 3);
      d[i] = a;
    }
    for (i = 0; i < W * H; i++) d[i] = d[i] / 3;
    return d;
  }
  function Heap(cap) { this.k = new Float64Array(cap); this.v = new Int32Array(cap); this.n = 0; this.top = 0; }
  Heap.prototype.push = function (key, val) {
    var i = this.n++, k = this.k, v = this.v, p;
    while (i > 0) { p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  };
  Heap.prototype.pop = function () {
    var k = this.k, v = this.v, n = --this.n, rv = v[0], i = 0, c, key, val;
    this.top = k[0];
    if (n > 0) {
      key = k[n]; val = v[n];
      while ((c = 2 * i + 1) < n) {
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= key) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = key; v[i] = val;
    }
    return rv;
  };

  // 한 줄 분석: 조각, 줄기, 표본별 (줄기 위치, 줄기 이탈 거리)
  function analyze(mask, W, H) {
    var N = W * H, dist = chamfer(mask, W, H), label = new Int32Array(N), comps = [], i, j, k, x, y;
    var stack = [];
    for (i = 0; i < N; i++) {
      if (!mask[i] || label[i]) continue;
      var id = comps.length + 1, pix = [], sx = 0, sy = 0;
      stack.length = 0; stack.push(i); label[i] = id;
      while (stack.length) {
        j = stack.pop(); pix.push(j); x = j % W; y = (j / W) | 0; sx += x; sy += y;
        for (var dy = -1; dy <= 1; dy++) for (var dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          var nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          var q = ny * W + nx;
          if (mask[q] && !label[q]) { label[q] = id; stack.push(q); }
        }
      }
      comps.push({ id: id, pix: pix, cx: sx / pix.length, cy: sy / pix.length });
    }
    var g = new Float64Array(N).fill(Infinity), pred = new Int32Array(N).fill(-1), done = new Uint8Array(N);
    var att = new Int32Array(N), bd = new Float32Array(N), tIdx = new Int32Array(N);
    var DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1];
    comps.forEach(function (c) {
      var pix = c.pix, n = pix.length, minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, best = 1e18, s = -1, p;
      for (k = 0; k < n; k++) {
        p = pix[k]; x = p % W; y = (p / W) | 0;
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y < minY) minY = y; if (y > maxY) maxY = y;
        var sc = x - 0.35 * y;                      // 왼쪽 아래 끝
        if (sc < best) { best = sc; s = p; }
      }
      c.area = n / (P * P); c.w = (maxX - minX) / P; c.h = (maxY - minY) / P; c.minX = minX; c.maxX = maxX;
      c.major = c.area >= 1.8 || Math.max(c.w, c.h) >= 3.0;
      if (n < 2) c.major = false;
      c.start = s;
      // Dijkstra (중심선 선호 가중)
      var heap = new Heap(n * 8 + 16), order = [], v, vx, vy, nb, w, nd;
      g[s] = 0; heap.push(0, s);
      while (heap.n > 0) {
        v = heap.pop();
        if (done[v] || heap.top > g[v]) continue;     // g, 힙 키 모두 Float64: 오래된 항목은 키가 더 크다
        done[v] = 1; order.push(v);
        vx = v % W; vy = (v / W) | 0;
        for (k = 0; k < 8; k++) {
          var ax = vx + DX[k], ay = vy + DY[k];
          if (ax < 0 || ay < 0 || ax >= W || ay >= H) continue;
          nb = ay * W + ax;
          if (!mask[nb] || done[nb]) continue;
          w = (k < 4 ? 1 : 1.4142) * (1 + 8 / (0.5 * (dist[v] + dist[nb]) + 0.5));
          nd = g[v] + w;
          if (nd < g[nb]) { g[nb] = nd; pred[nb] = v; heap.push(nd, nb); }
        }
      }
      // 줄기: 가장 먼 점에서 시작점까지
      var e = order[order.length - 1], path = [];
      for (v = e; v !== -1; v = pred[v]) path.push(v);
      path.reverse();
      var tn = path.length, tx = new Float32Array(tn), ty = new Float32Array(tn), r = 4, a, b, cnt, sxx, syy;
      for (k = 0; k < tn; k++) {
        a = Math.max(0, k - r); b = Math.min(tn - 1, k + r); sxx = 0; syy = 0; cnt = 0;
        for (j = a; j <= b; j++) { sxx += path[j] % W + 0.5; syy += ((path[j] / W) | 0) + 0.5; cnt++; }
        tx[k] = sxx / cnt; ty[k] = syy / cnt;
        tIdx[path[k]] = k + 1;
      }
      tx[0] = path[0] % W + 0.5; ty[0] = ((path[0] / W) | 0) + 0.5;
      tx[tn - 1] = path[tn - 1] % W + 0.5; ty[tn - 1] = ((path[tn - 1] / W) | 0) + 0.5;
      var L = new Float32Array(tn);
      for (k = 1; k < tn; k++) L[k] = L[k - 1] + Math.hypot(tx[k] - tx[k - 1], ty[k] - ty[k - 1]) / P;
      c.tx = tx; c.ty = ty; c.L = L; c.Lm = L[tn - 1]; c.path = path;
      if (!(c.Lm > 0)) c.major = false;             // 길이 0 줄기는 머리 경로에 쓰지 않는다
      // 표본별 줄기 부착점과 이탈 거리
      for (k = 0; k < order.length; k++) {
        v = order[k];
        if (tIdx[v]) { att[v] = tIdx[v] - 1; bd[v] = 0; }
        else {
          var pv = pred[v], dxp = Math.abs((v % W) - (pv % W)), dyp = Math.abs(((v / W) | 0) - ((pv / W) | 0));
          att[v] = att[pv]; bd[v] = bd[pv] + (dxp && dyp ? 1.4142 : 1) / P;
        }
      }
    });
    return { W: W, H: H, mask: mask, dist: dist, label: label, comps: comps, att: att, bd: bd };
  }

  // ------------------------------------------------------------ 머리 경로
  function addSeg(t0, t1, kind, f) { segs.push({ t0: t0, t1: t1, kind: kind, f: f }); }
  function headPos(T) { var h = headInfo(T); return h ? h.p : null; }

  function setEntry() {                        // 17.7 의 기차 꼬리 위치에서 첫 획까지
    var tail = SQ.train && SQ.train.sampleTail ? SQ.train.sampleTail(T_ENTRY[0], T_ENTRY[0]) : null;
    if (tail && tail.p && tail.t) { p0 = tail.p; t0v = tail.t; }
    entryReady = true;
  }

  // ------------------------------------------------------------ build
  async function build(ctx) {
    var R = ctx.R, i, j, k;
    try { if (document.fonts && document.fonts.load) await Promise.race([document.fonts.load('48px SQScript', 'Merry Christmas'), new Promise(function (r) { setTimeout(r, 1500); })]); } catch (e) { /* 무시 */ }

    // 글꼴 크기: "Christmas" 잉크 폭이 CHR_W(m)
    var wC100 = measureInk('Christmas', 100), fontPx = 100 * (CHR_W * P) / wC100;
    var W = Math.ceil(56 * P), H = Math.ceil(40 * P), Fm = fontPx / P;
    // Great Vibes 는 대문자가 커서(M 0.82em, C 0.80em) 줄 간격 0.80em 에, 첫 줄을 오른쪽으로 들여 써야 C 와 M 이 겹치지 않는다
    var vM = 0.42 * Fm, vC = -0.38 * Fm;       // 기준선 (판 좌표, 위가 +)
    var maskM = renderLine('Merry', fontPx, 0, vM, W, H, 0, -10.5 * SC);
    var maskC = renderLine('Christmas', fontPx, 0, vC, W, H, 0, null);
    var res = [analyze(maskM, W, H), analyze(maskC, W, H)];
    info.fontPx = fontPx; info.Fm = Fm; info.mask = [W, H];

    // 판 중심 맞추기 (잉크 + 밑줄 여유)
    var minU = 1e9, maxU = -1e9, minV = 1e9, maxV = -1e9;
    res.forEach(function (r) {
      for (var p = 0; p < r.mask.length; p++) if (r.mask[p]) {
        var x = p % r.W, y = (p / r.W) | 0;
        if (x < minU) minU = x; if (x > maxU) maxU = x; if (y < minV) minV = y; if (y > maxV) maxV = y;
      }
    });
    var uMinM = (minU - W / 2) / P, uMaxM = (maxU - W / 2) / P, vTop = (H / 2 - minV) / P, vBot = (H / 2 - maxV) / P - 1.8 * SC;
    uc = (uMinM + uMaxM) / 2; vc = (vTop + vBot) / 2;
    info.inkU = [uMinM, uMaxM]; info.inkV = [vBot, vTop];

    // ---- 시각표: 줄별 주요 조각(왼쪽부터)에 줄기 시간 배정
    res.forEach(function (r, li) {
      var ln = LINES[li], majors = r.comps.filter(function (c) { return c.major; });
      if (!majors.length) {                        // comps 원본은 정렬하지 않는다 (라벨 인덱스 보존)
        var big = null;
        r.comps.forEach(function (c) { if (c.Lm > 0 && (!big || c.area > big.area)) big = c; });
        if (big) { big.major = true; majors = [big]; }
      }
      if (!majors.length) { console.warn('[ribbon] "' + ln.text + '" 줄: 쓸 수 있는 줄기가 없어 건너뜀'); r.majors = []; return; }
      majors = majors.slice().sort(function (a, b) { return a.minX - b.minX; });
      var total = ln.t1 - ln.t0 - GAP * (majors.length - 1), sumL = 0, t = ln.t0;
      majors.forEach(function (c) { c.wL = Math.max(c.Lm, 0.8); sumL += c.wL; });
      majors.forEach(function (c) {
        c.t0 = t; c.dur = Math.max(0.05, total * c.wL / sumL); c.t1 = c.t0 + c.dur; t = c.t1 + GAP;
        c.speed = Math.max(4, c.Lm / c.dur);
      });
      r.majors = majors;
      // 작은 조각: 가장 가까운 줄기 점의 시각에 묶는다
      r.comps.forEach(function (c) {
        if (c.major) return;
        var best = 1e18, bt = ln.t0, mc, q, d;
        majors.forEach(function (m) {
          for (q = 0; q < m.tx.length; q += 2) {
            d = (m.tx[q] - c.cx) * (m.tx[q] - c.cx) + (m.ty[q] - c.cy) * (m.ty[q] - c.cy);
            if (d < best) { best = d; mc = m; bt = m.t0 + m.dur * (m.L[q] / Math.max(m.Lm, 1e-6)); }
          }
        });
        c.tie = bt;
      });
    });

    // ---- 머리 경로 구간
    var prev = null;                               // 이전 조각 끝 (세계 좌표)
    var first = null;
    res.forEach(function (r, li) {
      r.majors.forEach(function (c, ci) {        var n = c.tx.length, a, b;
        function wp(q, dz) { return toWorld((c.tx[q] - W / 2) / P, (H / 2 - c.ty[q]) / P, dz); }
        var pS = wp(0, 0.5), pE = wp(n - 1, 0.5);
        if (!first) { first = c; S0 = pS; var q2 = wp(Math.min(n - 1, 12), 0.5); S0dir = norm3([q2[0] - pS[0], q2[1] - pS[1], 0]); }
        if (prev) {
          var A = prev, B = pS, t1 = c.t0 - GAP, t0 = prev.tEnd, big = (ci === 0), dd = Math.hypot(B[0] - A[0], B[1] - A[1]);
          var lift = (big ? 2.0 : 1.0) + Math.min(1.0, dd / 12);
          (function (A, B, lift) {
            addSeg(t0, c.t0, 'move', function (u) {
              var e = eio(u), p = lerp3(A, B, e);
              p[2] += lift * Math.sin(Math.PI * e); p[1] += 0.5 * Math.sin(Math.PI * e);
              return p;
            });
          })(A, B, lift);
        }
        addSeg(c.t0, c.t1, 'ink', function (u) {
          var q = clamp(u, 0, 1) * c.Lm, lo = 0, hi = n - 1, mid;
          while (hi - lo > 1) { mid = (lo + hi) >> 1; if (c.L[mid] <= q) lo = mid; else hi = mid; }
          var f = (q - c.L[lo]) / Math.max(1e-6, c.L[hi] - c.L[lo]);
          var u2 = (c.tx[lo] + (c.tx[hi] - c.tx[lo]) * f - W / 2) / P, v2 = (H / 2 - (c.ty[lo] + (c.ty[hi] - c.ty[lo]) * f)) / P;
          return toWorld(u2, v2, 0.5);
        });
        prev = pE; prev.tEnd = c.t1;
      });
    });
    if (!prev) {                                   // 줄기가 하나도 없음: 필기를 통째로 건너뛴다
      console.warn('[ribbon] 글자 조각이 없어 필기를 건너뜀 (글꼴 확인)');
      SQ.ribbon = { headPos: function () { return null; }, endPoint: null, board: BOARD, info: info, samples: samples };
      return;
    }
    var lastEnd = prev, lastT = lastEnd.tEnd;

    // ---- 밑줄: 오른쪽에서 왼쪽으로, 끝은 왼쪽 아래
    var chr = res[1], cLast = chr.majors.length ? chr.majors[chr.majors.length - 1] : null;
    var uR = cLast ? (cLast.tx[cLast.tx.length - 1] - W / 2) / P + 1.2 : -1e9;
    var cMinU = 1e9, cMaxU = -1e9;
    for (i = 0; i < chr.mask.length; i++) if (chr.mask[i]) { var xx = i % W; if (xx < cMinU) cMinU = xx; if (xx > cMaxU) cMaxU = xx; }
    if (cMinU > cMaxU) { cMinU = minU; cMaxU = maxU; }   // 둘째 줄이 비었으면 전체 잉크 범위로 대체
    uR = Math.max(uR, (cMaxU - W / 2) / P + 0.6);
    var uL = (cMinU - W / 2) / P - 0.2, vU0 = vC - 1.3 * SC;
    var TU0 = T_UNDER[0] + 0.07, TU1 = T_UNDER[1];
    function uPath(w) {                            // w 0..1 -> [u, v, dz]
      var uu = uR + (uL - uR) * w;
      var vv = vU0 - 1.2 * SC * w + 0.6 * SC * Math.sin(2 * Math.PI * 1.4 * w + 0.5) * (1 - 0.35 * w);
      return [uu, vv, 1.0 * Math.sin(2 * Math.PI * 2.2 * w)];
    }
    var uS = uPath(0), uE = uPath(1);
    addSeg(lastT, TU0, 'move', function (u) {
      var A = lastEnd, B = toWorld(uS[0], uS[1], 0.8 + uS[2]), e = eio(u), p = lerp3(A, B, e);
      p[2] += 1.2 * Math.sin(Math.PI * e); return p;
    });
    addSeg(TU0, TU1, 'under', function (u) { var q = uPath(u); return toWorld(q[0], q[1], 0.8 + q[2]); });
    var qe = uPath(1); underlineEnd = toWorld(qe[0], qe[1], 0.8 + qe[2]);
    addSeg(TU1, 40, 'rest', function () { return underlineEnd; });

    // ---- 잉크 표본
    var rng = SQ.rng(1717), h = 0.1, SPK = 0.33, gold = PAL.gold, ivory = PAL.ivory;
    LI = R.createLayer({ name: 'write_ink', order: ORDER.write, mode: 'billboard', blend: 'alpha', capacity: 6000 });
    var THICK = '@#%&8', cnt = 0;
    function push(wx, wy, wz, ch, size, t, flash, ph, th, glow) {
      var tone = clamp(th * 2.2, 0, 0.55), rr = rng();
      var col = [gold[0] + (1.0 - gold[0]) * tone * 0.6, gold[1] + (0.94 - gold[1]) * tone * 0.6, gold[2] + (0.72 - gold[2]) * tone * 0.6];
      var k2 = 0.82 + 0.28 * rr; col = [Math.min(1, col[0] * k2), Math.min(1, col[1] * k2), Math.min(1, col[2] * k2)];
      LI.add({ p: [wx, wy, wz], ch: ch, size: size, color: col, glow: glow, kind: K.REVEAL, a: [t, flash, ph, 0] });
      samples.push({ x: wx, y: wy, z: wz, ch: ch, size: size, th: th });
      cnt++;
    }
    res.forEach(function (r, li) {
      var u0 = -W / 2 / P, v1 = H / 2 / P, gx, gy;
      if (!r.majors.length) return;
      for (gy = -v1; gy < v1; gy += h) for (gx = u0; gx < -u0; gx += h) {
        var jx = gx + (rng() - 0.5) * h * 0.9, jy = gy + (rng() - 0.5) * h * 0.9, rk = rng();
        var px = Math.floor(W / 2 + jx * P), py = Math.floor(H / 2 - jy * P);
        if (px < 0 || py < 0 || px >= W || py >= H) continue;
        var pi = py * W + px;
        if (!r.mask[pi]) continue;
        var th = r.dist[pi] / P, size = clamp(0.30 + 1.3 * th, 0.34, 0.95), spacing = SPK * size;
        if (rk > (h * h) / (spacing * spacing)) continue;
        var c = r.comps[r.label[pi] - 1], t, flash = 0.18, ch;
        if (c.major) {
          t = revealTime(c, r.att[pi], r.bd[pi]);
        } else {
          t = c.tie + 0.05 + Math.hypot(px - c.cx, py - c.cy) / P / 12; flash = 0.3;
        }
        if (th < 0.075) ch = '·'; else if (th < 0.15) ch = '*'; else if (th < 0.25) ch = rk < 0.5 ? 'o' : '+'; else ch = THICK.charAt(Math.floor(rng() * THICK.length));
        var wx = BOARD.cx + jx - uc, wy = BOARD.cy + jy - vc, wz = zWave(wx, wy);
        push(wx, wy, wz, ch, size, t, flash, (wx * 0.07 + wy * 0.05) % 1, th, th > 0.12 ? 0.6 : 0.45);
      }
    });
    // 밑줄 잉크 (꼬임: 두께가 오르내린다)
    var Lu = 46 * SC, nU = Math.ceil(Lu / 0.14);
    for (i = 0; i <= nU; i++) {
      var w = i / nU, q = uPath(w), tp = Math.pow(Math.sin(Math.PI * clamp(w, 0.001, 0.999)), 0.6);
      var tw = 0.07 + 0.2 * Math.abs(Math.cos(2 * Math.PI * 2.1 * w + 0.4)), thk = tw * tp, nAcross = Math.max(1, Math.round(thk / 0.07));
      for (j = 0; j < nAcross; j++) {
        var off = nAcross > 1 ? (j / (nAcross - 1) - 0.5) * 2 * thk : 0;
        var wx2 = BOARD.cx + q[0] - uc, wy2 = BOARD.cy + q[1] - vc + off, wz2 = zWave(wx2, wy2) + 0.8 * q[2];
        var sz = clamp(0.3 + 1.1 * thk, 0.34, 0.8), chu = thk < 0.1 ? '·' : (thk < 0.18 ? '*' : (rng() < 0.5 ? '+' : 'o'));
        push(wx2, wy2, wz2, chu, sz, TU0 + (TU1 - TU0) * w + 0.02, 0.2, w, thk, 0.9);
      }
    }
    LI.commit();

    LH = R.createLayer({ name: 'write_head', order: ORDER.additive, mode: 'billboard', blend: 'add', dynamic: true, capacity: 900 });
    LS = R.createLayer({ name: 'write_shine', order: ORDER.additive + 1, mode: 'billboard', blend: 'add', dynamic: true, capacity: 1800 });

    // 광택 훑기 기준
    var qmin = 1e9, qmax = -1e9;
    samples.forEach(function (s) { var q = s.x + 0.35 * s.y; if (q < qmin) qmin = q; if (q > qmax) qmax = q; });
    info.q = [qmin, qmax];
    samples.forEach(function (s, idx) { s.q = s.x + 0.35 * s.y; s.ph = SQ.hash01(idx * 7.13 + 3); s.sp = 0.25 + 0.5 * SQ.hash01(idx * 3.7 + 1); s.spark = s.ph < 0.07; });

    info.glyphs = cnt;
    info.comps = res.map(function (r) { return r.comps.map(function (c) { return { major: c.major, area: +c.area.toFixed(2), w: +c.w.toFixed(1), h: +c.h.toFixed(1), Lm: +(c.Lm || 0).toFixed(1), t0: c.t0 ? +c.t0.toFixed(2) : null, t1: c.t1 ? +c.t1.toFixed(2) : null }; }); });
    info.firstStart = S0; info.underlineEnd = underlineEnd;
    SQ.ribbon = { headPos: headPos, endPoint: underlineEnd, board: BOARD, info: info, samples: samples };
    S0 = S0.slice();
    // 진입 구간은 첫 획 위치가 확정된 뒤 추가 (앞에 끼워 넣는다)
    segs.unshift({
      t0: T_ENTRY[0], t1: T_ENTRY[1], kind: 'entry', f: function (u) {
        if (!entryReady) setEntry();
        var e = eio(u), a = p0, d = norm3(t0v);
        var P1 = [a[0] - d[0] * 9, a[1] + 3.0, a[2] - d[2] * 9];
        var P2 = [S0[0] - S0dir[0] * 7 - 3, S0[1] - S0dir[1] * 7 + 3.5, S0[2] + 7];
        var p = bez(a, P1, P2, S0, e);
        p[1] += 1.4 * Math.sin(Math.PI * e) * Math.sin(5 * Math.PI * e);
        return p;
      }
    });
    segs.sort(function (a, b) { return a.t0 - b.t0; });
  }

  // ------------------------------------------------------------ 갱신
  function headColor(k, bright) { return [PAL.gold[0] * bright + (1 - k) * 0.25, PAL.gold[1] * bright + (1 - k) * 0.2, PAL.gold[2] * bright + (1 - k) * 0.12]; }

  //#panel write | ribbon.js
  // 입자 공개 시각: 줄기가 부착점에 닿는 시각 + 곁가지 지연
  function revealTime(c, att, branch) {
    var along = c.L[att] / c.Lm;       // 줄기 위 위치 0..1
    var delay = Math.min(0.13, 0.012 + branch / c.speed / 0.8);
    return c.t0 + c.dur * along + delay;
  }
  // 리본 머리: 확정된 시각표의 구간을 T 로 샘플링 (T 의 함수)
  function headInfo(T) {
    var i, s, u;
    if (T < T_ENTRY[0]) return null;
    for (i = 0; i < segs.length; i++) {
      s = segs[i];
      if (T <= s.t1 || i === segs.length - 1) {
        u = clamp((T - s.t0) / (s.t1 - s.t0), 0, 1);
        return { p: s.f(u), kind: s.kind, u: u };
      }
    }
  }
  // 꼬리: 최근 0.5초를 샘플링해 폭과 꼬임을 준 띠
  function tailPoint(T, f) {
    return headPos(T - TAIL_SEC * f);
  }
  //#endpanel

  function updateHead(T, tau) {
    var active = T >= T_ENTRY[0] - 0.02 && T <= 23.0;
    if (!active) { if (lastHeadCommit) { LH.clear(); LH.commit(); lastHeadCommit = false; } return; }
    if (!entryReady) setEntry();
    lastHeadCommit = true;
    LH.clear();
    var N = 84, k, fade = 1 - sm(22.6, 23.0, T), hi = headInfo(T);
    var CH = ['*', '+', '·', '~'];
    for (k = N - 1; k >= 0; k--) {
      var f = k / N, ts = T - TAIL_SEC * f;
      if (ts < T_ENTRY[0]) continue;
      var p = headPos(ts), pa = headPos(ts - 0.006), pb = headPos(ts + 0.006);
      if (!p || !pa || !pb) continue;
      var tg = norm3([pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]]);
      if (tg[0] === 0 && tg[1] === 0 && tg[2] === 0) tg = [1, 0, 0];
      var B1 = norm3(cross3(tg, [0, 0, 1])); if (B1[0] === 0 && B1[1] === 0 && B1[2] === 0) B1 = [1, 0, 0];
      var B2 = norm3(cross3(tg, B1)), hh = headInfo(ts), wide = hh && (hh.kind === 'entry' || hh.kind === 'under' || hh.kind === 'move') ? 1.0 : 0.62;
      var ph = 17 * ts, a = wide * (1 - 0.7 * f) * (0.35 + 0.65 * Math.abs(Math.cos(ph * 0.5))), cs = Math.cos(ph), sn = Math.sin(ph);
      var wv = [(cs * B1[0] + sn * B2[0]) * a, (cs * B1[1] + sn * B2[1]) * a, (cs * B1[2] + sn * B2[2]) * a];
      var al = Math.pow(1 - f, 1.25) * fade, br = 1.0 - 0.4 * f, sz = 0.62 * (1 - 0.55 * f) + 0.16;
      var col = headColor(f, br);
      col = [col[0] * al, col[1] * al, col[2] * al];
      LH.add({ p: [p[0] + wv[0], p[1] + wv[1], p[2] + wv[2]], ch: CH[k & 1 ? 2 : 0], size: sz, color: col, glow: 0.8 });
      LH.add({ p: [p[0] - wv[0], p[1] - wv[1], p[2] - wv[2]], ch: CH[k & 1 ? 0 : 2], size: sz, color: col, glow: 0.8 });
      if (k % 2 === 0) LH.add({ p: p, ch: CH[(k >> 1) % 2 ? 1 : 3], size: sz * 1.05, color: col, glow: 0.9 });
    }
    // 머리
    if (hi) {
      var hp = hi.p, pulse = 0.85 + 0.15 * Math.sin(tau * 24);
      LH.add({ p: hp, ch: '*', size: 1.5 * pulse, color: [1.1 * fade, 0.95 * fade, 0.6 * fade], glow: 0.9 });
      LH.add({ p: hp, ch: '+', size: 2.0, color: [0.3 * fade, 0.23 * fade, 0.1 * fade], glow: 0.8 });
      for (var s = 0; s < 6; s++) {
        var an = tau * 5 + s * Math.PI / 3, rr = 0.7 + 0.35 * Math.sin(tau * 9 + s * 2.1);
        LH.add({ p: [hp[0] + Math.cos(an) * rr, hp[1] + Math.sin(an) * rr, hp[2] + 0.3], ch: '·', size: 0.55, color: [1.0 * fade, 0.85 * fade, 0.45 * fade], glow: 1.6 });
      }
    }
    LH.commit();
  }

  function updateShine(T, tau) {
    var active = T >= T_SHINE[0] - 0.01;
    if (!active) { if (lastShineCommit) { LS.clear(); LS.commit(); lastShineCommit = false; } return; }
    lastShineCommit = true;
    LS.clear();
    var w = clamp((T - T_SHINE[0]) / (T_SHINE[1] - T_SHINE[0]), 0, 1), qmin = info.q[0], qmax = info.q[1];
    var c = qmin - 4 + (qmax - qmin + 8) * eio(w), sweeping = T < T_SHINE[1] + 0.05;
    var fadeIn = sm(22.5, 22.9, T);
    for (var i = 0; i < samples.length; i++) {
      var s = samples[i], kern = sweeping ? Math.exp(-Math.pow((s.q - c) / 1.7, 2)) : 0, spk = 0;
      if (s.spark) {
        var x = 0.5 + 0.5 * Math.sin(6.2832 * (s.ph * 9 + tau * s.sp));
        spk = Math.pow(x, 8) * 0.55 * fadeIn;
      }
      var I = Math.min(1, kern * 1.0 + spk);
      if (I < 0.04) continue;
      var sz = s.size * (1.05 + 0.35 * I) + 0.1;
      LS.add({ p: [s.x, s.y, s.z + 0.15], ch: kern > spk ? s.ch : '+', size: sz, color: [0.38 * I, 0.30 * I, 0.16 * I], glow: 0.6 + 0.4 * kern });
    }
    LS.commit();
  }

  function update(ctx, T, tau) {
    if (!LI) return;
    updateHead(T, tau);
    updateShine(T, tau);
  }

  SQ.register({ name: 'ribbon', order: 80, build: build, update: update });
})();
