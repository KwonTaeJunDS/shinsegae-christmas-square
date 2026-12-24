/*
 * 07_camera.js  --  궤도 카메라와 입력 (끌기, 휠)
 *
 *  SQ.hash         해시 파라미터 {문자열}   SQ.hashNum(k) -> 숫자 또는 null
 *  SQ.cam = { yaw, pitch, dist (도, 도, m), dragging, view, proj, eye, update(dt, aspect), reset() }
 *
 *  자세 = 대본(SQ.show.camScript(T,tau)) + 사용자 오프셋 + 자동 흔들림. 한계는 최종 자세에 적용한다.
 *  SQ.ptr = { id, target, claim(e), release(), on('claim'|'release', fn) }  포인터 소유권. 카메라 끌기와 시계(VIEW 대기)가 하나를 공유한다.
 *  왼쪽 버튼만 끌기를 시작한다. pointerup, 왼쪽 mouseup, pointercancel, lostpointercapture, blur, 재진입 때 buttons 가 0 이면 모두 release() 한 길로 풀린다.
 *  끌기(포인터 캡처)와 휠은 모든 상태에서 된다. playing 에서만 놓으면 오프셋이 0.8초 스프링으로 0 으로 돌아가고,
 *  idle/paused/done/frozen 에서는 놓은 자세를 유지한다(재생이 다시 시작되면 그때 복귀). 휠 확대는 2초 동안 입력이 없으면 같은 규칙으로 돌아간다.
 *  자동 흔들림은 playing/done/idle 에서만 흐르고, paused/frozen 에서는 그 순간 값으로 고정한다.
 *  해시 yaw/pitch/dist 는 카메라의 초기 자세다(대본 대체, 흔들림 없음). 이후 끌기와 휠은 그대로 동작한다. reset()(R 키)이 이 오버라이드를 푼다.
 *  입력은 #stage 안에서 시작된 것만 받는다(window 캡처 단계 리스너라 합성 이벤트도 받는다).
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var C = SQ.cfg.CAM, DP = SQ.cfg.DEPTH, clamp = SQ.clamp, D2R = Math.PI / 180;

  // ---- 해시 ----
  var hash = {};
  String(location.hash || '').replace(/^#/, '').split('&').forEach(function (kv) {
    if (!kv) return;
    var i = kv.indexOf('=');
    var k = i < 0 ? kv : kv.slice(0, i);
    try { hash[decodeURIComponent(k)] = i < 0 ? '' : decodeURIComponent(kv.slice(i + 1)); } catch (e) { hash[k] = kv.slice(i + 1); }
  });
  SQ.hash = hash;
  SQ.hashNum = function (k) {
    if (!(k in hash)) return null;
    var v = parseFloat(hash[k]);
    return isFinite(v) ? v : null;
  };
  var fixed = { yaw: SQ.hashNum('yaw'), pitch: SQ.hashNum('pitch'), dist: SQ.hashNum('dist') };
  var anyFixed = fixed.yaw !== null || fixed.pitch !== null || fixed.dist !== null;

  // ---- 상태 ----
  var off = { yaw: 0, pitch: 0, dist: 0 };
  var vel = { yaw: 0, pitch: 0, dist: 0 };
  var base = { yaw: 0, pitch: 0, dist: C.dist };
  var swayGain = 1, swayVal = 0, swayClock = 0, clock = 0, lastWheel = -1e9;
  var touchedDone = false;   // done 에서 사용자가 끌거나 휠을 쓴 적이 있으면 흔들림을 멈추고 놓은 자세를 유지한다
  var lastX = 0, lastY = 0;
  var YAW_PER_PX = 0.22, PITCH_PER_PX = 0.15, SPRING_W = 7.5, WHEEL_IDLE = 2.0;

  var cam = (SQ.cam = {
    yaw: C.yaw, pitch: C.pitch, dist: C.dist, dragging: false,
    view: new Float32Array(16), proj: new Float32Array(16), eye: [0, 0, C.dist],
    update: update, reset: reset
  });

  // ---- 포인터 소유권 (카메라와 시계 공유) ----
  var ptrL = { claim: [], release: [] };
  var ptr = (SQ.ptr = {
    id: null, target: null,
    on: function (k, fn) { if (ptrL[k]) ptrL[k].push(fn); },
    claim: claim, release: release
  });
  function fire(k, a) { var l = ptrL[k]; for (var i = 0; i < l.length; i++) { try { l[i](a); } catch (err) { console.error(err); } } }
  function claim(e) {
    ptr.id = e.pointerId; ptr.target = e.target;
    lastX = e.clientX; lastY = e.clientY;
    cam.dragging = true;
    markTouch();
    vel.yaw = vel.pitch = 0;
    try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* 합성 이벤트 */ }
    fire('claim', e.pointerId);
  }
  // 소유자를 풀고 실제 캡처도 놓는다. 소유자가 없으면 아무 일도 하지 않으므로 어떤 경로로 몇 번 불려도 한 번만 탄다
  function release() {
    if (ptr.id === null) return;
    var id = ptr.id, tg = ptr.target;
    ptr.id = null; ptr.target = null;
    cam.dragging = false;
    try { if (tg && tg.hasPointerCapture && tg.hasPointerCapture(id)) tg.releasePointerCapture(id); } catch (err) { /* 무시 */ }
    fire('release', id);
  }

  function markTouch() { if (SQ.tl && SQ.tl.state === 'done') touchedDone = true; }
  function inStage(t) { return !!(t && t.closest && t.closest('#stage')); }

  function computeBase(T, tau) {
    var sc = (SQ.show && SQ.show.camScript) ? SQ.show.camScript(T, tau) : null;
    base.yaw = fixed.yaw !== null ? fixed.yaw : (sc && sc.yaw != null ? sc.yaw : C.yaw);
    base.pitch = fixed.pitch !== null ? fixed.pitch : (sc && sc.pitch != null ? sc.pitch : C.pitch);
    base.dist = fixed.dist !== null ? fixed.dist : (sc && sc.dist != null ? sc.dist : C.dist);
  }
  // 오프셋은 대본 + 오프셋이 한계 안에 머물도록 자른다
  function clampOffsets() {
    off.yaw = clamp(off.yaw, -C.yawLimit - base.yaw, C.yawLimit - base.yaw);
    off.pitch = clamp(off.pitch, C.pitchMin - base.pitch, C.pitchMax - base.pitch);
    off.dist = clamp(off.dist, C.distMin - base.dist, C.distMax - base.dist);
  }
  function spring(k, dt) {
    var x = off[k], v = vel[k], e = Math.exp(-SPRING_W * dt), tmp = v + SPRING_W * x;
    off[k] = e * (x + tmp * dt);
    vel[k] = e * (v - SPRING_W * tmp * dt);
    if (Math.abs(off[k]) < 1e-4 && Math.abs(vel[k]) < 1e-4) { off[k] = 0; vel[k] = 0; }
  }

  function update(dt, aspect) {
    var tl = SQ.tl;
    var T = tl ? tl.T : 0, tau = tl ? tl.tau : 0, st = tl ? tl.state : 'idle';
    dt = clamp(dt || 0, 0, 0.1);
    clock += dt;
    computeBase(T, tau);
    if (!cam.dragging && st === 'playing') {
      spring('yaw', dt); spring('pitch', dt);
      if (clock - lastWheel > WHEEL_IDLE) spring('dist', dt);
    }
    clampOffsets();
    // 흔들림은 사용자가 만지는 동안 서서히 꺼진다
    // paused/frozen 에서는 흔들림을 그 순간 값(swayVal)으로 고정한다. frozen 은 tau 가 고정이라 같은 시각이면 같은 값이다
    var calm = !cam.dragging && Math.abs(off.yaw) < 0.5 && Math.abs(off.pitch) < 0.5;
    if (st !== 'done') touchedDone = false;
    else if (cam.dragging) touchedDone = true;   // 완료 전에 잡은 끌기가 완료 뒤까지 이어져도 사용자 조작으로 친다
    var swaying = st !== 'paused' && !(st === 'done' && touchedDone);
    if (st === 'frozen') swayClock = tau; else if (swaying) swayClock += dt;
    if (swaying) {
      swayGain += ((calm ? 1 : 0) - swayGain) * (1 - Math.exp(-4 * dt));
      swayVal = anyFixed ? 0 : C.swayYawDeg * Math.sin(2 * Math.PI * swayClock / C.swayPeriod) * swayGain;
    }
    var sway = swayVal;

    cam.yaw = clamp(base.yaw + off.yaw + sway, -C.yawLimit, C.yawLimit);
    cam.pitch = clamp(base.pitch + off.pitch, C.pitchMin, C.pitchMax);
    cam.dist = clamp(base.dist + off.dist, C.distMin, C.distMax);

    var y = cam.yaw * D2R, p = cam.pitch * D2R, cp = Math.cos(p);
    var pv = C.pivot, e = cam.eye;
    e[0] = pv[0] + cam.dist * Math.sin(y) * cp;
    e[1] = pv[1] + cam.dist * Math.sin(p);
    e[2] = pv[2] + cam.dist * Math.cos(y) * cp;
    SQ.m4.lookAt(e, pv, [0, 1, 0], cam.view);
    SQ.m4.perspective(C.fovDeg * D2R, aspect > 0 ? aspect : 16 / 9, DP.near, DP.far, cam.proj);
  }

  function reset() {
    off.yaw = off.pitch = off.dist = 0;
    vel.yaw = vel.pitch = vel.dist = 0;
    release();
    cam.dragging = false;
    fixed.yaw = fixed.pitch = fixed.dist = null; anyFixed = false;   // 해시 카메라 오버라이드를 풀어 원래 오프닝 구도로
    swayGain = 1; swayVal = 0; swayClock = 0; touchedDone = false; lastWheel = -1e9;
  }

  // ---- 입력 ----
  window.addEventListener('pointerdown', function (e) {
    if (e.button > 0 || !inStage(e.target)) return;      // 왼쪽 버튼(터치/펜 접촉)만 시작
    if (ptr.id !== null) { if (e.pointerId !== ptr.id) return; release(); }   // 같은 포인터의 재진입이면 낡은 소유를 먼저 푼다
    claim(e);
  }, true);
  window.addEventListener('pointermove', function (e) {
    if (ptr.id === null || e.pointerId !== ptr.id) return;
    if (e.pointerType === 'mouse' && (e.buttons & 1) === 0) { release(); return; }   // 창 밖에서 놓은 경우
    var dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    off.yaw -= dx * YAW_PER_PX;
    off.pitch += dy * PITCH_PER_PX;
    clampOffsets();
  }, true);
  function endDrag(e) { if (ptr.id !== null && e.pointerId === ptr.id) release(); }
  window.addEventListener('pointerup', endDrag, true);
  window.addEventListener('pointercancel', endDrag, true);
  window.addEventListener('lostpointercapture', endDrag, true);
  // 오른쪽 버튼을 누른 채 왼쪽만 놓으면 pointerup 이 오지 않는다 -> 왼쪽 mouseup 으로 푼다
  window.addEventListener('mouseup', function (e) { if (e.button === 0) release(); }, true);
  window.addEventListener('blur', release);
  document.addEventListener('visibilitychange', function () { if (document.hidden) release(); });
  window.addEventListener('wheel', function (e) {
    if (ptr.id === null && !inStage(e.target)) return;   // 끌기 중에는 패널 위에서도 카메라가 받는다
    e.preventDefault();
    var d = e.deltaY * (e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? 100 : 1));
    var cur = clamp(base.dist + off.dist, C.distMin, C.distMax);
    off.dist = clamp(cur * Math.exp(d * 0.0012), C.distMin, C.distMax) - base.dist;
    vel.dist = 0; lastWheel = clock;
    markTouch();
  }, { passive: false, capture: true });
  window.addEventListener('contextmenu', function (e) { if (inStage(e.target)) e.preventDefault(); });
})();
