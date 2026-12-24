/*
 * 10_show.js  --  쇼 상태(ctx.state)와 카메라 대본
 *
 *  SQ.show.camScript(T, tau) -> {yaw, pitch, dist}     거리는 항상 C.distMax(110), yaw·pitch 만 움직인다
 *  SQ.show.update(ctx, T, tau, dt)                      매 프레임 ctx.state 를 채운다 (모듈은 읽기만 한다)
 *  ctx.state = { scene, buildY, ledPower, ledSweepY, ledDim, pointerDown, hudVisible, waiting }
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg.CAM, TLC = SQ.cfg.TL, clamp = SQ.clamp, sm = SQ.smoothstep;

  // 키 구간 표: [t0, t1, yaw0, yaw1, dist0, dist1, pitch0, pitch1, 이징]  (경계에서 값이 이어진다)
  //   0~3.5 조립 yaw -5->0 | 5~7.5 돌출 yaw 0->16, pitch 0->1 | 7.5~13.5 시점 yaw 16->22 천천히
  //   13.5~15 궤도: yaw 0 으로 (18 까지 유지) | 18~24.5 필기·피날레 정면
  function easeOut3(u) { return 1 - Math.pow(1 - u, 3); }
  function easeIO(u) { return u * u * (3 - 2 * u); }
  function lin(u) { return u; }
  // 거리는 처음부터 끝까지 가장 먼 값(C.distMax)이다: 전체가 한눈에 보이게 한다. 확대는 휠이나 영상 편집에서 한다.
  var D = C.distMax;
  var KEYS = [
    [0, 3.5, -5, 0, D, D, 0, 0, easeOut3],
    [3.5, 5.0, 0, 0, D, D, 0, 0, easeIO],
    [5.0, 7.5, 0, 16, D, D, 0, 1, easeIO],
    [7.5, 13.5, 16, 22, D, D, 1, 1, easeIO],
    [13.5, 15.0, 22, 0, D, D, 1, 0, easeIO],
    [15.0, 18.0, 0, 0, D, D, 0, 0, lin],
    [18.0, 23.0, 0, 0, D, D, 0, 0, easeIO],
    [23.0, 24.5, 0, 0, D, D, 0, 0, easeIO]
  ];

  function camScript(T, tau) {
    var t = isFinite(T) ? T : 0, i, k;
    if (t <= 0) k = KEYS[0], t = 0;
    else if (t >= KEYS[KEYS.length - 1][1]) { k = KEYS[KEYS.length - 1]; t = k[1]; }
    else for (i = 0; i < KEYS.length; i++) if (t < KEYS[i][1]) { k = KEYS[i]; break; }
    var u = k[8](clamp((t - k[0]) / (k[1] - k[0]), 0, 1));
    return { yaw: k[2] + (k[3] - k[2]) * u, pitch: k[6] + (k[7] - k[6]) * u + (C.scriptPitch || 0), dist: k[4] + (k[5] - k[4]) * u };
  }

  // 짧은 깜박임: 중심 시각 근처에서 밝기가 잠깐 떨어진다
  var FLICKER = [[3.9, 0.55], [4.15, 0.4], [4.45, 0.3]];
  function flicker(T) {
    var d = 0;
    for (var i = 0; i < FLICKER.length; i++) {
      d = Math.max(d, FLICKER[i][1] * Math.max(0, 1 - Math.abs(T - FLICKER[i][0]) / 0.06));
    }
    return d;
  }

  function update(ctx, T, tau, dt) {
    var s = ctx.state, tl = ctx.tl;
    s.scene = tl.scene;
    s.buildY = SQ.assemble ? SQ.assemble.buildY(T) : 70;

    //#panel led | show.js LED 점등 상태
    // 3.5~5.0 초에 0 -> 1, 사이에 짧게 깜박인다. 빛은 아래에서 위로 훑는다
    s.ledPower = sm(3.5, 5.0, T) * (1 - flicker(T));
    s.ledSweepY = T >= 4.6 ? Infinity : 6 + 18 * sm(3.5, 4.6, T);
    //#endpanel

    // 필기 시작에 1 -> 0.42, 피날레에 0.60 (글자가 커진 무대가 금색 글씨 뒤에서 튀지 않게, Codex)
    s.ledDim = 1 - 0.58 * sm(18.0, 18.6, T) + 0.18 * sm(23.0, 23.5, T);

    s.pointerDown = tl.pointerDown;
    s.hudVisible = tl.hudVisible;
    s.waiting = tl.waiting;
  }

  SQ.show = { camScript: camScript, update: update };
})();
