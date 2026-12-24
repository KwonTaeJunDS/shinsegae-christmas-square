/*
 * 26_sky.js  --  별(반경 약 300 돔)과 눈. 조립과 무관하게 T=0 부터 보인다.
 * 별: TWINKLE, 층 옵션 fog 0.2.  눈: SNOW 3,500개, 상자 x ±90, y 0~70, z -40~50, 글자 * · .
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg, K = SQ.K, PAL = C.PAL.rgb;

  function build(ctx) {
    var R = ctx.R || ctx.renderer, rng = SQ.rng(2601), i;

    // ---- 별
    var LS = R.createLayer({ name: 'stars', order: C.ORDER.sky, mode: 'billboard', fog: 0.2, capacity: 1024 });
    var N = 650, chs = '..*.+', az, el, rad, c, big;
    for (i = 0; i < N; i++) {
      // 방위는 뒤쪽(-Z) 반원에 70% 를 몰아 둔다
      az = rng() < 0.7 ? Math.PI + (rng() - 0.5) * Math.PI * 1.25 : rng() * Math.PI * 2;
      el = (4 + Math.pow(rng(), 0.8) * 68) * Math.PI / 180;
      rad = 290 + rng() * 20;
      big = rng() < 0.08;
      c = rng() < 0.15 ? PAL.window : (rng() < 0.5 ? PAL.snow : PAL.glass);
      LS.add({
        p: [Math.sin(az) * Math.cos(el) * rad, Math.sin(el) * rad, Math.cos(az) * Math.cos(el) * rad],
        ch: big ? '*' : chs.charAt((rng() * chs.length) | 0), size: big ? 4.2 : 2.2 + rng() * 1.6,
        color: [c[0] * 0.85, c[1] * 0.85, c[2] * 0.85], glow: big ? 0.9 : 0.25, kind: K.TWINKLE,
        a: [rng(), 0.08 + rng() * 0.3, 0, 0]
      });
    }
    LS.commit();

    // ---- 눈
    var LN = R.createLayer({ name: 'snow', order: C.ORDER.snow, mode: 'billboard', capacity: 3600 });
    var sch = ['*', '·', '.', '·', '*', '.'], k;
    for (i = 0; i < 3500; i++) {
      k = rng();
      LN.add({
        p: [-90 + rng() * 180, rng() * 70, -40 + rng() * 75],
        ch: sch[(rng() * sch.length) | 0], size: 0.35 + rng() * rng() * 0.55,
        color: PAL.snow, glow: 0.15, kind: K.SNOW, a: [rng(), 1.2 + rng() * 2.2, 0.4 + rng() * 1.3, 0]
      });
    }
    LN.commit();
    SQ.skyStats = { stars: LS.count, snow: LN.count };
  }

  SQ.register({ name: 'sky', order: 26, build: build });
})();
