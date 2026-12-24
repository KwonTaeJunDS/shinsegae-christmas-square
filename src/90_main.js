/*
 * 90_main.js  --  부트스트랩과 프레임 루프
 *
 *  글꼴 로드(3초 제한) -> SQ.createRenderer(canvas) -> SQ.modules 를 order 순으로 build(ctx)
 *  (해시 mods=a,b 가 있으면 그 이름만) -> __SQ_READY=true -> 루프.
 *  쇼 시계 T 는 화면이 보이는 동안의 실제 경과 시간을 쓴다. 0.1 초 제한(dt)은 카메라, tau, 모듈 적분에만 쓴다.
 *  탭이 숨겨졌다 돌아오면 기준 시각을 다시 잡고, 숨겨진 간격은 frameP95 에도 넣지 않는다.
 *  프레임 순서: 시계 -> 카메라 -> 쇼 상태 -> 모듈 update(ctx,T,tau,dt) -> R.render -> SQ.emit('frame')
 *  ctx = { R, cfg, cam, tl, state, rng }   rng 는 SQ.rng(seed) 팩토리
 *  렌더러가 없으면 빈 렌더러로 대체한다.
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var cfg = SQ.cfg;

  var stats = (window.__SQ_STATS = window.__SQ_STATS || {});
  var own = { fps: 0, frameP95: 0, errors: 0, T: 0, scene: 'idle', state: 'idle', yaw: 0, pitch: 0, dist: 0,
              glyphsTotal: 0, glyphsSubmitted: 0, overflow: 0 };
  Object.keys(own).forEach(function (k) { if (!(k in stats)) stats[k] = own[k]; });
  stats.errorLog = stats.errorLog || [];
  window.__SQ_READY = false;
  var OWN_KEYS = { fps: 1, frameP95: 1, errors: 1, T: 1, scene: 1, state: 1, yaw: 1, pitch: 1, dist: 1, errorLog: 1 };

  function fail(where, e) {
    stats.errors++;
    if (stats.errorLog.length < 20) stats.errorLog.push(where + ': ' + (e && e.message ? e.message : e));
    console.error('[SQ] ' + where, e);
  }

  var stage = document.getElementById('stage');
  var canvas = document.getElementById('c');
  if (document.body) document.body.style.background = cfg.PAL.hex.bg;
  if (stage) stage.style.background = cfg.PAL.hex.bg;

  // ---- 글꼴 (3초 제한, 실패해도 진행) ----
  function loadFonts() {
    var F = cfg.FONTS;
    var jobs = [];
    try {
      if (document.fonts && document.fonts.load) {
        jobs.push(document.fonts.load('16px ' + F.mono, 'ABC abc 123'));
        jobs.push(document.fonts.load('48px ' + F.script, 'Merry Christmas'));
      }
    } catch (e) { /* 무시 */ }
    var timeout = new Promise(function (res) { setTimeout(res, 3000); });
    return Promise.race([Promise.all(jobs.map(function (p) { return Promise.resolve(p).catch(function () {}); })), timeout]);
  }

  // ---- 빈 렌더러 ----
  function nullRenderer(cv) {
    return {
      isNull: true,
      stats: { glyphsTotal: 0, glyphsSubmitted: 0 },
      resize: function (w, h, dpr) { cv.width = Math.max(1, Math.round(w * dpr)); cv.height = Math.max(1, Math.round(h * dpr)); },
      render: function () {},
      createLayer: function () {
        return { add: function () {}, commit: function () {}, clear: function () {}, setMatrix: function () {}, visible: true, gain: 1 };
      },
      createHull: function () {
        var n = function () {};
        return { box: n, quad: n, prism: n, poly: n, facadeWall: n, tris: n, commit: n, setMatrix: n, visible: true };
      }
    };
  }

  // ---- 크기 ----
  var size = { w: 0, h: 0, dpr: 1, aw: 0, ah: 0 };
  var R = null;
  function applySize(w, h) {
    if (!R || w < 1 || h < 1) return;
    var dpr = Math.min(window.devicePixelRatio || 1, cfg.DPR_MAX);
    if (w * h * dpr * dpr > cfg.MAX_PIXELS) dpr = Math.sqrt(cfg.MAX_PIXELS / (w * h));
    if (w === size.w && h === size.h && dpr === size.dpr) return;
    size.w = w; size.h = h; size.dpr = dpr;
    try {
      var rb = R.resize(w, h, dpr);   // 실제 버퍼 크기 {width,height}, 없으면 css 크기
      size.aw = rb && rb.width > 0 ? rb.width : w; size.ah = rb && rb.height > 0 ? rb.height : h;
    } catch (e) { fail('resize', e); }
    SQ.emit('resize', size);
  }
  function measure() {
    if (!stage) return;
    var r = stage.getBoundingClientRect();
    applySize(r.width, r.height);
  }

  // ---- 프레임 ----
  var ctx = null, mods = [], cam = SQ.cam, tl = SQ.tl;
  var renderArg = { view: null, proj: null, eye: null, T: 0, tau: 0, state: null };
  var ivals = new Float32Array(120), ivN = 0, ivI = 0, lastNow = null;
  var rendered = false, lastT = 0, fpsT0 = 0, fpsN = 0, frameNo = 0, renderFails = 0;

  function p95() {
    var a = Array.prototype.slice.call(ivals, 0, ivN).sort(function (x, y) { return x - y; });
    return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * 0.95))] : 0;
  }

  var resumed = false;   // 탭 숨김/복귀 직후 첫 프레임: rAF 시각이 낡았을 수 있어 실제 시각으로 기준을 다시 잡는다
  function step(now) {
    var real;
    if (resumed) { resumed = false; real = 0; lastNow = performance.now(); }
    else { real = lastNow === null ? 0 : (now - lastNow) / 1000; lastNow = now; }
    if (real > 0) { ivals[ivI] = real * 1000; ivI = (ivI + 1) % 120; if (ivN < 120) ivN++; }
    var dt = Math.min(Math.max(real, 0), 0.1);

    // R(재시작) 등으로 T 가 뒤로 감기면 꺼진 모듈을 다시 시도한다
    if (tl.T < lastT - 0.5) for (var j = 0; j < mods.length; j++) { mods[j].dead = false; mods[j].fails = 0; }
    tl.update(Math.max(real, 0));
    cam.update(dt, size.ah > 0 ? size.aw / size.ah : 16 / 9);
    var T = tl.T, tau = tl.tau;
    lastT = T;
    SQ.show.update(ctx, T, tau, dt);

    for (var i = 0; i < mods.length; i++) {
      var m = mods[i];
      if (m.dead || !m.mod.update || !m.mod.built) continue;
      try { m.mod.update(ctx, T, tau, dt); m.fails = 0; }
      catch (e) { fail('update ' + m.mod.name, e); if (++m.fails >= 3) m.dead = true; }   // 연속 3회 실패만 끈다
    }

    renderArg.view = cam.view; renderArg.proj = cam.proj; renderArg.eye = cam.eye;
    renderArg.T = T; renderArg.tau = tau; renderArg.state = ctx.state;
    if (renderFails < 3) {
      try { R.render(renderArg); if (!R.isNull) rendered = true; } catch (e) { fail('render', e); renderFails++; }
    }
    SQ.emit('frame');

    // 통계
    frameNo++; fpsN++;
    if (now - fpsT0 >= 500) { stats.fps = Math.round(fpsN * 1000 / (now - fpsT0) * 10) / 10; fpsN = 0; fpsT0 = now; }
    if (frameNo % 10 === 1) stats.frameP95 = Math.round(p95() * 10) / 10;
    stats.T = T; stats.scene = tl.scene; stats.state = tl.state;
    stats.yaw = cam.yaw; stats.pitch = cam.pitch; stats.dist = cam.dist;
    var rs = R.stats;
    if (rs) for (var k in rs) if (!OWN_KEYS[k]) stats[k] = rs[k];
  }
  document.addEventListener('visibilitychange', function () { lastNow = null; resumed = true; });   // 숨김/복귀 모두 기준 시각 재설정
  function loop(now) {
    try { step(now); } catch (e) { fail('frame', e); }
    if (rendered) autoCheck();   // 실제 첫 프레임을 그린 뒤부터
    requestAnimationFrame(loop);
  }

  // ---- 시작 ----
  async function boot() {
    await loadFonts();
    try {
      if (typeof SQ.createRenderer === 'function') R = SQ.createRenderer(canvas);
    } catch (e) { fail('createRenderer', e); }
    if (!R) R = nullRenderer(canvas);
    if (R.isNull) { stats.renderFailed = true; SQ.emit('renderfail'); }   // 자동 재생이어도 화면에 짧은 오류 문구를 보인다(60_ui)

    ctx = { R: R, cfg: cfg, cam: cam, tl: tl, state: {
      scene: tl.scene, buildY: 0, ledPower: 0, ledSweepY: 6, ledDim: 1, pointerDown: false, hudVisible: tl.hudVisible, waiting: false
    }, rng: SQ.rng };

    measure();
    if (window.ResizeObserver && stage) new ResizeObserver(measure).observe(stage);
    window.addEventListener('resize', measure);
    SQ.on('hud', function () { measure(); });

    var only = SQ.hash && SQ.hash.mods ? SQ.hash.mods.split(',').map(function (s) { return s.trim(); }).filter(Boolean) : null;
    var list = SQ.modules.filter(function (m) {
      m.active = !only || only.indexOf(m.name) >= 0; m.built = false;
      return m.active;
    });
    for (var i = 0; i < list.length; i++) {
      var ok = true;
      try { if (list[i].build) await list[i].build(ctx); }
      catch (e) { ok = false; fail('build ' + list[i].name, e); }
      list[i].built = ok;
      mods.push({ mod: list[i], fails: 0, dead: false });
    }

    SQ.show.update(ctx, tl.T, tl.tau, 0);
    SQ.emit('state', tl.state); SQ.emit('scene', tl.scene); SQ.emit('hud', tl.hudVisible);
    try { step(performance.now()); } catch (e) { fail('frame', e); }
    window.__SQ_READY = true;
    requestAnimationFrame(loop);
  }
  // 자동 재생: #play=1&delay=초(기본 1.0, 0 허용)&hold=1. t= 가 유효하면(타임라인과 같은 기준: SQ.hashNum) 무시한다.
  // 카운트다운은 "첫 정상 프레임 + 문서 보임 + (hold 면) window.__SQ_GO" 뒤에 시작한다. hold 는 6초가 지나면 풀린다.
  // 카운트다운 중 문서가 숨겨지면 취소하고, 다시 보일 때 처음부터 센다. 시작은 idle 일 때만.
  var autoTimer = null, autoDone = false;
  var autoH = SQ.hash || {};
  var autoOn = (autoH.play === '1' || autoH.play === 'true') && SQ.hashNum('t') === null;
  var autoHold = autoH.hold === '1' || autoH.hold === 'true';
  var autoDelay = autoH.delay === undefined ? 1 : parseFloat(autoH.delay);
  if (!isFinite(autoDelay) || autoDelay < 0) autoDelay = 1;
  function autoFire() { autoTimer = null; autoDone = true; if (tl.state === 'idle') tl.play(); }
  function autoCheck() {
    if (!autoOn || autoDone || autoTimer !== null || document.hidden) return;
    if (autoHold && window.__SQ_GO !== true && performance.now() < 6000) return;
    autoTimer = setTimeout(autoFire, autoDelay * 1000);
  }
  document.addEventListener('visibilitychange', function () {
    if (document.hidden && autoTimer !== null) { clearTimeout(autoTimer); autoTimer = null; }
  });
  boot().catch(function (e) { fail('boot', e); window.__SQ_READY = true; });
})();
