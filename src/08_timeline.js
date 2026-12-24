/*
 * 08_timeline.js  --  쇼 시계(T), 주변 시계(tau), 상태와 키
 *
 *  SQ.tl = { T, tau, scene, state, hudVisible, waiting, pointerDown,
 *            phase(name), play(), pause(), restart(), seek(t), update(dtReal) }
 *   update(dtReal): T 와 감기는 화면이 보이는 동안의 실제 경과 시간을 그대로 쓴다. tau 만 0.1 초로 제한한다.
 *   state : 'idle' | 'playing' | 'paused' | 'done' | 'frozen'   (해시 t 가 있으면 frozen)
 *   scene : 'idle' | 'assemble' | 'led' | 'burst' | 'view' | 'loop' | 'write' | 'finale' | 'done'
 *   tau   : 항상 흐른다. frozen 에서는 해시 tau 또는 T 로 고정.
 *   waiting : VIEW 대기 중(포인터를 누르고 있어 T 가 13.45 에서 멈춘 상태)
 *   seek(t) : 시험용. 상태를 유지한 채 T 만 옮긴다(idle/done 이 중간 T 로 가면 paused).
 *  이벤트: 'scene'(이름), 'state'(상태), 'hud'(보임 여부).  키: Space, R, H.
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var TLC = SQ.cfg.TL, clamp = SQ.clamp;
  var END = TLC.END, VIEW = TLC.VIEW;
  var HOLD_T = VIEW[1] - 0.05;   // 대기 중 T 가 멈추는 곳 (13.45)
  var REWIND_MAX = 0.4;          // 해제 뒤 13.5 까지 감는 최대 시간(초)
  var NAMES = [['assemble', 'ASSEMBLE'], ['led', 'LED_ON'], ['burst', 'BURST'], ['view', 'VIEW'],
               ['loop', 'LOOP'], ['write', 'WRITE'], ['finale', 'FINALE']];

  var hashNum = SQ.hashNum || function () { return null; };
  var hashT = hashNum('t'), hashTau = hashNum('tau'), hashHud = SQ.hash ? SQ.hash.hud : undefined;

  var tl = (SQ.tl = {
    T: 0, tau: 0, scene: 'idle', state: 'idle', hudVisible: true,
    waiting: false, pointerDown: false,
    phase: phase, play: play, pause: pause, restart: restart, seek: seek, update: update
  });

  var rewinding = false, rewRate = 1;
  var holding = false;                 // 대기를 건 소유 포인터가 있다(소유권은 SQ.ptr 가 카메라와 공유)

  function sceneAt(T) {
    if (T >= END) return 'done';
    for (var i = 0; i < NAMES.length; i++) {
      var r = TLC[NAMES[i][1]];
      if (T >= r[0] && T < r[1]) return NAMES[i][0];
    }
    return 'assemble';
  }
  function refresh() {
    var s = tl.state === 'idle' ? 'idle' : sceneAt(tl.T);
    if (s !== tl.scene) { tl.scene = s; SQ.emit('scene', s); }
  }
  function setState(s) {
    if (s === tl.state) return;
    tl.state = s;
    SQ.emit('state', s);
  }
  function phase(name) {
    name = String(name).toLowerCase();
    if (name === 'done') return tl.T >= END ? 1 : 0;
    for (var i = 0; i < NAMES.length; i++) {
      if (NAMES[i][0] === name || NAMES[i][1].toLowerCase() === name) {
        var r = TLC[NAMES[i][1]];
        return clamp((tl.T - r[0]) / (r[1] - r[0]), 0, 1);
      }
    }
    return 0;
  }
  function clearHold() {
    holding = false;
    tl.waiting = false; rewinding = false;
  }
  function frozenTau() { return hashTau !== null ? hashTau : tl.T; }

  function play() {
    if (tl.state === 'idle' || tl.state === 'paused') { setState('playing'); refresh(); }
  }
  function pause() {
    if (tl.state !== 'playing') return;
    clearHold();            // 정지하면 대기와 감기를 취소하고 T 를 유지한다
    setState('paused');
  }
  function restart() {
    var wasFrozen = tl.state === 'frozen';
    clearHold();
    if (SQ.ptr) SQ.ptr.release();    // 끌기 소유와 실제 포인터 캡처를 푼다(카메라 reset 도 부른다)
    tl.pointerDown = false;
    if (wasFrozen) tl.tau = frozenTau();
    tl.T = 0;
    if (SQ.cam && SQ.cam.reset) SQ.cam.reset();
    setState('playing');
    refresh();
  }
  function seek(t) {
    clearHold();
    tl.T = clamp(+t || 0, 0, END);
    if (tl.state === 'frozen') tl.tau = frozenTau();
    else if (tl.T >= END) setState('done');
    else if (tl.state === 'idle' || tl.state === 'done') setState('paused');
    refresh();
  }

  function update(dtReal) {
    var real = Math.max(dtReal || 0, 0);   // 쇼 시계: 실제 경과(숨김 간격은 호출 쪽이 기준 시각을 다시 잡아 빼 준다)
    var dt = real;
    if (tl.state === 'frozen') { tl.tau = frozenTau(); refresh(); return; }
    tl.tau += Math.min(real, 0.1);
    if (tl.state === 'playing') {
      var nT;
      if (rewinding) {
        // 해제 뒤 13.5 까지 연속으로 감고, 남은 시간은 정상 속도로 이어 간다
        var step = rewRate * dt;
        if (tl.T + step >= VIEW[1]) { nT = VIEW[1] + (tl.T + step - VIEW[1]) / rewRate; rewinding = false; }
        else nT = tl.T + step;
      } else {
        nT = tl.T + dt;
        if (tl.waiting) nT = Math.min(nT, Math.max(tl.T, HOLD_T));
      }
      tl.T = nT;
      if (tl.T >= END) { tl.T = END; clearHold(); setState('done'); }
    }
    refresh();
  }

  //#panel view | timeline.js 대기 로직
  // VIEW 안에서 새로 눌렀을 때만 대기를 건다
  function onDown() {
    var inView = tl.T >= VIEW[0] && tl.T < VIEW[1];
    if (tl.state === 'playing' && inView) {
      holding = true;
      tl.waiting = true;      // T 는 13.45 에서 멈춘다
      rewinding = false;
    }
  }
  // 놓기, 취소, 포커스 상실은 모두 이 길을 한 번만 탄다
  function release() {
    holding = false;
    if (!tl.waiting) return;
    tl.waiting = false;
    var remain = VIEW[1] - tl.T;   // 13.5 까지 감는다
    if (tl.state === 'playing' && remain > 1e-3) {
      rewRate = remain / Math.min(REWIND_MAX, remain);
      rewinding = true;
    }
  }
  //#endpanel

  // ---- 포인터: 소유권은 07_camera.js 의 SQ.ptr (왼쪽 버튼 하나) ----
  if (SQ.ptr) {
    SQ.ptr.on('claim', function () { tl.pointerDown = true; onDown(); });
    SQ.ptr.on('release', function () { tl.pointerDown = false; release(); });
  }

  // ---- HUD ----
  function applyHud(emit) {
    var b = document.body;
    if (b) {
      b.classList.remove(tl.hudVisible ? 'hud-off' : 'hud-on');
      b.classList.add(tl.hudVisible ? 'hud-on' : 'hud-off');
    }
    if (emit) SQ.emit('hud', tl.hudVisible);
  }
  tl.hudVisible = !(hashHud === '0' || hashHud === 'false' || hashHud === 'off');
  if (document.body) applyHud(false);
  else document.addEventListener('DOMContentLoaded', function () { applyHud(false); });

  // ---- 키 ----
  window.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    var t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ''))) return;
    var k = e.code || '';
    if (k === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (e.repeat) return;
      if (tl.state === 'idle' || tl.state === 'paused') play();
      else if (tl.state === 'playing') pause();
    } else if (k === 'KeyR' || e.key === 'r' || e.key === 'R') {
      if (e.repeat) return;
      restart();
    } else if (k === 'KeyH' || e.key === 'h' || e.key === 'H') {
      if (e.repeat) return;
      tl.hudVisible = !tl.hudVisible;
      applyHud(true);
    }
  });

  // ---- 시작 상태 ----
  if (hashT !== null) {
    tl.T = clamp(hashT, 0, END);
    tl.state = 'frozen';
    tl.tau = frozenTau();
    tl.scene = sceneAt(tl.T);
  }
})();
