/*
 * 02_facade.js  --  공유 기하 (순수 계산)
 *
 *  SQ.facade.point(s) -> {x,z,nx,nz,tx,tz}   s = 호 길이 매개변수 (0..W, 범위 밖은 clamp). n = 바깥 법선, t = s 증가 방향 접선, n = (-tz, tx)
 *  SQ.facade.offset(s, d) -> {x,z}           바깥으로 d 만큼 민 점 (음수면 안쪽)
 *  SQ.facade.W, .S1 (왼쪽 평면 끝 36.6), .S2 (호 끝 46.653), .bounds = [0, S1, S2, W]
 *  SQ.facade.segment(s) -> 0 왼쪽 평면 / 1 호 / 2 오른쪽 평면
 *  SQ.room.outline -> [[x,z],...]   (파사드를 0.3 안쪽으로 민 선 0.5m 간격 + 뒷벽 안쪽 0.8 의 뒤쪽 구석)
 *  SQ.room.inside(x,z) -> bool       SQ.room.back -> 뒤쪽 구석 [x,z]
 *  SQ.stage.height(x,z) -> 무대 바닥 높이 = 6.2 + 0.22 * min(a,b)  (a,b = 왼쪽/오른쪽 면 평면에서 안쪽으로 잰 거리)
 *  SQ.orbit.point(phiDeg) -> {x,z,tx,tz}   x = R sin(phi), z = -R cos(phi), 진행 방향 (cos phi, sin phi)
 *  SQ.assemble.arrive(y, yMax, prio, rnd) -> 도착 T   SQ.assemble.buildY(T) -> 조립 높이 (0..70)
 *      도착 곡선은 절대 높이 기준(70 m = 3.3 s)이다. yMax 는 y 를 넘지 않게 자르는 데만 쓴다.
 *      rnd 는 도착을 최대 0.25 초 "앞당기기만" 하므로, 높이 y 의 글자는 buildY 가 y 에 닿기 전에 모두 도착한다.
 *  SQ.finale.ORIGIN, .onTime(p) (p = {x,y,z} 또는 [x,y,z]), .isEarly(id)
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var F = SQ.cfg.FACADE, RM = SQ.cfg.ROOM;
  var clamp = SQ.clamp;
  var S2 = Math.SQRT1_2;
  var W = F.W, S1 = F.sL1, S2e = F.sA1;

  function point(s) {
    s = clamp(s, 0, W);
    if (s <= S1) {
      return { x: F.EL[0] + s * S2, z: F.EL[1] + s * S2, nx: F.nL[0], nz: F.nL[1], tx: S2, tz: S2 };
    }
    if (s <= S2e) {
      var th = -Math.PI / 4 + (s - S1) / F.arcR;
      var sn = Math.sin(th), cs = Math.cos(th);
      return { x: F.arcC[0] + F.arcR * sn, z: F.arcC[1] + F.arcR * cs, nx: sn, nz: cs, tx: cs, tz: -sn };
    }
    var d = s - S2e;
    return { x: F.TR[0] + d * S2, z: F.TR[1] - d * S2, nx: F.nR[0], nz: F.nR[1], tx: S2, tz: -S2 };
  }
  function offset(s, d) {
    var p = point(s);
    return { x: p.x + p.nx * d, z: p.z + p.nz * d };
  }
  SQ.facade = {
    point: point, offset: offset, W: W, S1: S1, S2: S2e, bounds: [0, S1, S2e, W],
    segment: function (s) { return s < S1 ? 0 : (s < S2e ? 1 : 2); }
  };

  // ---- 방 ----
  // 뒷벽 안쪽 0.8 선과 파사드 안쪽 선의 교점은 s = 0.8, W - 0.8 이다 (뒷벽이 면에 수직).
  var bi = RM.backInset;
  var k1 = (F.EL[0] + F.EL[1]) + bi / S2;            // x + z = k1   (E_L -> B 벽 안쪽)
  var k2 = (-F.ER[0] + F.ER[1]) + bi / S2;           // -x + z = k2  (E_R -> B 벽 안쪽)
  var back = [(k1 - k2) / 2, (k1 + k2) / 2];
  var outline = [];
  (function () {
    var step = RM.sampleStep, a = bi, b = W - bi, n = Math.ceil((b - a) / step), i, p;
    for (i = 0; i <= n; i++) {
      p = offset(Math.min(a + i * step, b), -RM.facadeInset);
      outline.push([p.x, p.z]);
    }
    outline.push(back);
  })();
  SQ.room = {
    outline: outline,
    back: back,
    inside: function (x, z) {
      var c = false, n = outline.length, i, j = n - 1, xi, zi, xj, zj;
      for (i = 0; i < n; j = i++) {
        xi = outline[i][0]; zi = outline[i][1]; xj = outline[j][0]; zj = outline[j][1];
        if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
      }
      return c;
    }
  };
  SQ.stage = {
    height: function (x, z) {
      // 왼쪽 면 평면: nL 쪽이 바깥. 안쪽 거리 a = (x - z) * S2.  오른쪽: b = -(x + z) * S2.
      var a = Math.max(0, (x - z) * S2), b = Math.max(0, -(x + z) * S2);
      return RM.floorBase + RM.slope * Math.min(a, b);
    }
  };

  SQ.orbit = {
    R: SQ.cfg.ORBIT.R,
    point: function (phiDeg) {
      var p = phiDeg * Math.PI / 180, R = SQ.cfg.ORBIT.R, c = Math.cos(p), s = Math.sin(p);
      return { x: R * s, z: -R * c, tx: c, tz: s };
    }
  };

  // ---- 조립 ----
  var A_T0 = 0.25, A_T1 = 3.3, A_Y = 70, A_JIT = 0.25;
  SQ.assemble = {
    Y_MAX: A_Y,
    arrive: function (y, yMax, prio, rnd) {
      rnd = rnd || 0;
      if (prio) return 0.3 + 0.6 * rnd;
      var yy = clamp(y, 0, yMax > 0 ? Math.min(yMax, A_Y) : A_Y);
      var base = A_T0 + (A_T1 - A_T0) * (yy / A_Y);
      return Math.max(A_T0, base - A_JIT * rnd);
    },
    buildY: function (T) {
      return A_Y * clamp((T - A_T0) / (A_T1 - A_T0), 0, 1);
    }
  };

  // ---- 피날레 ----
  var ORIGIN = [0, 26.4, -2.6];
  SQ.finale = {
    ORIGIN: ORIGIN,
    onTime: function (p) {
      var x, y, z;
      if (p.length !== undefined) { x = p[0]; y = p[1]; z = p[2]; } else { x = p.x; y = p.y; z = p.z; }
      var band = Math.round((y - ORIGIN[1]) / 3.5);
      var dist = Math.sqrt((x - ORIGIN[0]) * (x - ORIGIN[0]) + (z - ORIGIN[2]) * (z - ORIGIN[2]));
      // 빛이 ORIGIN 에 닿는 23.3 부터 층별로 켜진다 (전환 0.28초가 24.5 안에 끝나도록 상한 24.2)
      return Math.min(24.2, 23.3 + 0.095 * Math.abs(band) + 0.05 * clamp(dist / 110, 0, 1));
    },
    isEarly: function (id) {
      var n = typeof id === 'number' ? id : 0, i;
      if (typeof id === 'string') for (i = 0; i < id.length; i++) n = (Math.imul(n, 31) + id.charCodeAt(i)) | 0;
      return SQ.hash01(n) < 0.15;
    }
  };
})();
