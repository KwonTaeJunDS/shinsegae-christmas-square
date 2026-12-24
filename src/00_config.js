/*
 * 00_config.js  --  SQ.cfg 와 이벤트 버스 / 모듈 등록
 *
 * 단위 m, Y 위, 오른손 좌표계. 평면 좌표는 (x, z). 시간은 초.
 *
 * SQ.cfg 키 목록
 *   FACADE  { dL,nL,dR,nR:[x,z], arcR, arcC:[x,z], TL,TR,EL,ER,B:[x,z],
 *             lenL,lenArc,lenR, sL1(=36.6), sA1(=46.653), W }   파사드 곡선 (s: 왼쪽 끝 0 -> 오른쪽 끝 W)
 *   H       { ground,floor1,openTop,eaveTop,eaveOut,parapetTop,roof,dome }  높이
 *   ROOM    { facadeInset:0.3, backInset:0.8, floorBase:6.2, slope:0.22, ceiling:26, ridgeX:0, sampleStep:0.5 }
 *   COLS    { inset:1.6, radius:0.7, y0:6, y1:22, bandY0:22, bandY1:24, s:[10개] }
 *   ORBIT   { R:14.25, center:[0,0], phiExit:45, phiFront:180, phiEntry:315, bayClear:8.6, sExit:54.5, sEntry:28.75 }
 *   BAYS    { entry:{phi,s,x,z}, exit:{phi,s,x,z}, clear:8.6 }
 *   CAM     { pivot:[0,19,-2], yaw:0, pitch:0, dist:74, fovDeg:36, yawLimit:70, pitchMin:-6, pitchMax:30,
 *             distMin:56, distMax:110, springSec:0.8, swayYawDeg:1.5, swayPeriod:9, introDist:86 }
 *   TL      { ASSEMBLE:[0,3.5], LED_ON:[3.5,5], BURST:[5,7.5], VIEW:[7.5,13.5], LOOP:[13.5,18],
 *             WRITE:[18,23], FINALE:[23,24.5], END:24.5 }
 *   PAL     { hex:{bg,fog,ivory,gold,window,red,green,snow,glass}  -> '#rrggbb'
 *             rgb:{ 같은 키 } -> [r,g,b] 0~1 (sRGB 값을 255로 나눔, 선형 변환 없음) }
 *   G       { building:0.85, mid:0.6, fine:0.42, signMin:2.2, signMax:3.2, aspect:0.6 }  글자 높이 m (폭 = 높이 x aspect)
 *   BUDGET  { building:6000, cols:3000, city:10000, street:5000, sky:4000, stage:10000, train:5000,
 *             write:4000, other:3000, total:50000, max:80000 }
 *   ORDER   { sky:0, skyline:10, city:20, main:30, cols:35, stage:40, train:50, street:60, snow:70,
 *             smoke:75, write:80, additive:90 }
 *   FONTS   { mono:'SQMono', script:'SQScript', scriptFallback:['Gabriola','Segoe Script','cursive'] }
 *   BLOOM   { enabled:true, strength:0.9, threshold:0, scale:0.5, passes:4 }
 *   DEPTH   { near:1.5, far:380 }
 *   DPR_MAX 2          렌더 해상도 배율 상한
 *   MAX_PIXELS 4.1e6   캔버스 총 픽셀 상한 (초과 시 dpr 낮춤)
 *   SURFACE_LIFT 0.06  표면 글자를 면에서 띄우는 거리
 *
 * 이벤트 버스   SQ.on(name, fn) -> off()   SQ.emit(name, data)   (이름: 'scene','state','hud','resize')
 * 모듈 등록     SQ.register({name, order, build(ctx), update(ctx,T,tau,dt)})   SQ.modules (order 오름차순 배열)
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});

  function hexToRgb(h) {
    var n = parseInt(h.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  var palHex = {
    bg: '#05070f', fog: '#0a1230', ivory: '#f3e9d2', gold: '#e9c46a', window: '#ffd27a',
    red: '#c1121f', green: '#1f7a4d', snow: '#eef4ff', glass: '#9fc4ff'
  };
  var palRgb = {};
  Object.keys(palHex).forEach(function (k) { palRgb[k] = hexToRgb(palHex[k]); });

  var S2 = Math.SQRT1_2; // 0.70710678
  var arcR = 6.4;
  var arcC = [0, -9.051];
  var lenL = 36.6, lenArc = arcR * Math.PI / 2, lenR = 30.7;
  var TL = [-arcR * S2, arcC[1] + arcR * S2];
  var TR = [arcR * S2, arcC[1] + arcR * S2];
  var EL = [TL[0] - lenL * S2, TL[1] - lenL * S2];
  var ER = [TR[0] + lenR * S2, TR[1] - lenR * S2];

  var R = 14.25;
  function orbitPt(phiDeg) {
    var p = phiDeg * Math.PI / 180;
    return [R * Math.sin(p), -R * Math.cos(p)];
  }
  var bx = orbitPt(45), bl = orbitPt(315);

  SQ.cfg = {
    FACADE: {
      dL: [-S2, -S2], nL: [-S2, S2], dR: [S2, -S2], nR: [S2, S2],
      arcR: arcR, arcC: arcC, TL: TL, TR: TR, EL: EL, ER: ER, B: [-4.17, -56.64],
      lenL: lenL, lenArc: lenArc, lenR: lenR,
      sL1: lenL, sA1: lenL + lenArc, W: lenL + lenArc + lenR
    },
    H: { ground: 0, floor1: 6.0, openTop: 24.0, eaveTop: 25.2, eaveOut: 0.8, parapetTop: 27.6, roof: 27.6, dome: 32 },
    ROOM: { facadeInset: 0.3, backInset: 0.8, floorBase: 6.2, slope: 0.22, ceiling: 26, ridgeX: 0, sampleStep: 0.5 },
    COLS: { inset: 1.6, radius: 0.7, y0: 6, y1: 22, bandY0: 22, bandY1: 24,
            s: [2.5, 13.0, 23.75, 33.75, 39.5, 43.8, 49.5, 59.5, 68.0, 75.0] },
    ORBIT: { R: R, center: [0, 0], phiExit: 45, phiFront: 180, phiEntry: 315, bayClear: 8.6, sExit: 54.5, sEntry: 28.75 },
    BAYS: {
      entry: { phi: 315, s: 28.75, x: bl[0], z: bl[1] },
      exit: { phi: 45, s: 54.5, x: bx[0], z: bx[1] },
      clear: 8.6
    },
    CAM: { pivot: [0, 18.7, -2], yaw: 0, pitch: 0, dist: 110, fovDeg: 37.5, yawLimit: 70, pitchMin: -6, pitchMax: 30,
           distMin: 56, distMax: 110, springSec: 0.8, swayYawDeg: 1.5, swayPeriod: 9, introDist: 110 },
    TL: { ASSEMBLE: [0, 3.5], LED_ON: [3.5, 5.0], BURST: [5.0, 7.5], VIEW: [7.5, 13.5], LOOP: [13.5, 18.0],
          WRITE: [18.0, 23.0], FINALE: [23.0, 24.5], END: 24.5 },
    PAL: { hex: palHex, rgb: palRgb },
    G: { building: 0.85, mid: 0.6, fine: 0.42, signMin: 2.2, signMax: 3.2, aspect: 0.6 },
    BUDGET: { building: 9000, cols: 3000, city: 26000, street: 9000, sky: 4000, stage: 12000, train: 6000,
              write: 4000, other: 3000, total: 76000, max: 80000 },
    ORDER: { sky: 0, skyline: 10, city: 20, main: 30, cols: 35, stage: 40, train: 50, street: 60, snow: 70,
             smoke: 75, write: 80, additive: 90 },
    FONTS: { mono: 'SQMono', script: 'SQScript', scriptFallback: ['Gabriola', 'Segoe Script', 'cursive'] },
    BLOOM: { enabled: true, strength: 0.9, threshold: 0, scale: 0.25, passes: 2 },
    DEPTH: { near: 1.5, far: 380 },
    DPR_MAX: 2,
    MAX_PIXELS: 4.1e6,
    SURFACE_LIFT: 0.06
  };

  // ---- 이벤트 버스 ----
  var handlers = {};
  SQ.on = function (name, fn) {
    (handlers[name] = handlers[name] || []).push(fn);
    return function off() {
      var a = handlers[name];
      if (!a) return;
      var i = a.indexOf(fn);
      if (i >= 0) a.splice(i, 1);
    };
  };
  SQ.emit = function (name, data) {
    var a = handlers[name];
    if (!a) return;
    a = a.slice();
    for (var i = 0; i < a.length; i++) a[i](data);
  };

  // ---- 모듈 등록 ----
  SQ.modules = SQ.modules || [];
  SQ.register = function (mod) {
    if (!mod || !mod.name) throw new Error('SQ.register: name 필요');
    if (typeof mod.order !== 'number') mod.order = 0;
    SQ.modules.push(mod);
    SQ.modules.sort(function (a, b) { return a.order - b.order; });
    return mod;
  };
})();
