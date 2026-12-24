/*
 * 60_ui.js  --  코드 패널, 수치 표시(HUD), 전용 커서, 대기 안내  (DOM + CSS 전용)
 *
 *  - 요소는 여기서 만들어 document.body 에 붙인다. 스타일은 60_ui.css.
 *  - 읽는 것: SQ.PANEL[scene] = [{title, code}], SQ.tl, SQ.cam, window.__SQ_STATS
 *  - 이벤트: 'scene'(발췌 교체), 'state'(대기 안내), 'frame'(4Hz 로 솎아 HUD 갱신)
 *  - body.hud-off 는 CSS 가 처리한다(패널, HUD, 안내 숨김. 커서는 남는다).
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});

  var ARROW = [
    '@',
    '@@',
    '@@@',
    '@@@@',
    '@@@@@',
    '@@@@@@',
    '@@@@@@@',
    '@@@@@@@@',
    '@@@@@@',
    '@@ @@@',
    '@   @@@',
    '     @@@',
    '      @@'
  ].join('\n');
  var GRAB = [
    '   .@@@@.',
    ' .@@@@@@@@.',
    '.@@@@@@@@@@.',
    '@@@@@@@@@@@@',
    '@@@@@@@@@@@@',
    '@@@@@@@@@@@@',
    '.@@@@@@@@@@.',
    ' .@@@@@@@@.',
    '   .@@@@.'
  ].join('\n');

  function el(tag, cls, parent) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function esc(s) {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ---- 문법 색칠 (한 줄씩, 정규식) ----
  var TOK = /(\/\/.*$|\/\*.*?\*\/|^\s*\*.*$)|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`(?:[^`\\]|\\.)*`)|(\b\d+(?:\.\d+)?\b)|(\b(?:var|let|const|function|return|if|else|for|while|do|new|this|true|false|null|undefined|typeof|break|continue|switch|case|default|in|of|throw|try|catch|void)\b)/g;
  function colorize(line) {
    var out = '', last = 0, m;
    TOK.lastIndex = 0;
    while ((m = TOK.exec(line)) !== null) {
      if (m[0].length === 0) { TOK.lastIndex++; continue; }
      out += esc(line.slice(last, m.index));
      var c = m[1] !== undefined ? 'c' : m[2] !== undefined ? 's' : m[3] !== undefined ? 'n' : 'k';
      out += '<i class="t' + c + '">' + esc(m[0]) + '</i>';
      last = m.index + m[0].length;
    }
    return out + esc(line.slice(last));
  }

  // ---- DOM ----
  var body = document.body;
  var panel = el('div', 'ui-panel', body);
  var tabs = el('div', 'ui-tabs', panel);
  var tabLang = el('span', 'ui-lang', tabs); tabLang.textContent = 'JS';
  var tabTitle = el('span', 'ui-title', tabs);
  var tabRun = el('span', 'ui-run', tabs);
  var view = el('div', 'ui-view', panel);
  var code = el('div', 'ui-code', view);

  var hud = el('pre', 'ui-hud', body);
  var hint = el('div', 'ui-hint', body); hint.textContent = '[ SPACE ]  start';
  var cursor = el('pre', 'ui-cursor', body); cursor.textContent = ARROW;
  cursor.style.display = 'none';

  // ---- 코드 패널 ----
  var curKey = null, curScene = null;
  function pick(scene) {
    var P = SQ.PANEL || {};
    if (P[scene] && P[scene].length) return { key: scene, ex: P[scene][0] };
    if (curKey) return null;                       // 직전 발췌 유지
    for (var k in P) if (P[k] && P[k].length) return { key: k, ex: P[k][0] };
    return null;
  }
  function showScene(scene) {
    curScene = scene;
    var p = pick(scene);
    if (!p || p.key === curKey) return;
    curKey = p.key;
    tabTitle.textContent = p.ex.title;
    var lines = p.ex.code.split('\n'), html = '';
    for (var i = 0; i < lines.length; i++) html += '<div class="l">' + (colorize(lines[i]) || ' ') + '</div>';
    code.innerHTML = html;
    measureScroll();
  }
  // 한 번만 측정해 CSS 애니메이션으로 천천히 오간다(프레임마다 JS 없음)
  function measureScroll() {
    code.classList.remove('scroll');
    requestAnimationFrame(function () {
      var excess = code.offsetHeight - view.clientHeight;
      if (excess > 4) {
        code.style.setProperty('--dy', '-' + excess + 'px');
        code.style.setProperty('--dur', Math.max(10, excess / 14).toFixed(1) + 's');
        code.classList.add('scroll');
      }
    });
  }
  SQ.on('scene', showScene);
  window.addEventListener('resize', measureScroll);
  SQ.on('hud', function () { setTimeout(measureScroll, 50); });
  if (SQ.tl) showScene(SQ.tl.scene);

  // ---- 대기 안내 ----
  var auto = !!(SQ.hash && (SQ.hash.play === '1' || SQ.hash.play === 'true') && SQ.hashNum('t') === null);   // 자동 재생이면 안내를 숨긴다
  function onState(s) { body.classList.toggle('ui-idle', s === 'idle' && !auto); }
  SQ.on('state', onState);
  if (SQ.tl) onState(SQ.tl.state);
  // 렌더러를 못 띄웠으면 자동 재생·HUD 숨김이어도 짧은 오류 문구를 보인다(안내가 없는 검은 화면 방지)
  SQ.on('renderfail', function () {
    hint.textContent = '렌더러를 시작하지 못했습니다 (WebGL2 필요)';
    hint.style.setProperty('display', 'block', 'important');
  });

  // ---- HUD / 탭 줄 (4Hz) ----
  var lastHud = 0;
  function fmt(v, d) { return typeof v === 'number' && isFinite(v) ? (v.toFixed(d).replace(/^-(0(.0*)?)$/, '$1')) : '-'; }
  function refresh() {
    var st = window.__SQ_STATS || {}, tl = SQ.tl || {}, cam = SQ.cam || {};
    var fps = typeof st.fps === 'number' ? Math.round(st.fps) : 0;
    var state = tl.state === 'playing' ? 'running' : (tl.state || '-');
    tabRun.textContent = '● ' + state + ' · ' + fps + ' fps';
    tabRun.className = 'ui-run' + (tl.state === 'playing' || tl.state === 'frozen' ? ' on' : '');
    hud.textContent =
      'SCENE  ' + String(tl.scene || '-').toUpperCase() + '   T ' + fmt(tl.T, 1) + 's\n' +
      'GLYPH  ' + (st.glyphsTotal | 0) + ' total   ' + (st.glyphsSubmitted | 0) + ' drawn\n' +
      'CAM    yaw ' + fmt(cam.yaw, 0) + '  pitch ' + fmt(cam.pitch, 0) + '  dist ' + fmt(cam.dist, 0) + '\n' +
      'FPS    ' + fps;
  }
  SQ.on('frame', function () {
    var now = performance.now();
    if (now - lastHud < 250) return;
    lastHud = now;
    if (body.classList.contains('hud-off')) return;
    refresh();
  });
  SQ.on('hud', refresh);
  refresh();

  // ---- 전용 커서 ----
  var shown = false, isGrab = false, cx = 0, cy = 0;
  function inStage(t) { return !!(t && t.closest && t.closest('#stage')); }
  function paint() {
    var g = !!(SQ.ptr && SQ.ptr.id !== null);
    if (g !== isGrab) {
      isGrab = g;
      cursor.textContent = g ? GRAB : ARROW;
      cursor.classList.toggle('down', g);
    }
    cursor.style.transform = 'translate(' + cx + 'px,' + cy + 'px)';
  }
  function show(v) {
    if (v === shown) return;
    shown = v; cursor.style.display = v ? 'block' : 'none';
  }
  window.addEventListener('pointermove', function (e) {
    cx = e.clientX; cy = e.clientY;
    show(inStage(e.target) || (SQ.ptr && SQ.ptr.id !== null));
    if (shown) paint();
  }, true);
  window.addEventListener('pointerdown', function (e) {
    if (!inStage(e.target) || e.button > 0) return;
    cx = e.clientX; cy = e.clientY; show(true); paint();
  }, true);
  // 잡기 모양은 엔진의 포인터 소유(SQ.ptr)에만 연결한다. R·캡처 상실·blur 로 풀려도 같은 길로 즉시 돌아온다
  if (SQ.ptr && SQ.ptr.on) {
    SQ.ptr.on('claim', function () { show(true); paint(); });
    SQ.ptr.on('release', function () { if (shown) paint(); });
  }
  window.addEventListener('blur', function () { show(false); });
  document.documentElement.addEventListener('mouseleave', function () { show(false); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) show(false); });
})();
