// 터미널 실행기: 쇼를 앱 창(주소창 없음)으로 띄워 자동 재생한다. 의존성 없음(Windows 전용).
// 사용: node play.mjs [--scale 0.86] [--size 1400x880] [--pos 100,60] [--hud 0|1] [--delay 1]
//                     [--browser chrome|edge|경로] [--no-play] [--quiet] [--file <html>] [--close] [--help]
// 쇼 창이 뜬 화면의 작업 영역 가운데에 scale 배 크기로 놓는다. 좌표와 크기는 모두 CDP 의 DIP 단위(배율 환산 없음).
// 브라우저별·폴더별 전용 프로필(+ DevTools 포트)을 쓰므로 평소 브라우저에는 영향이 없다.
// 다시 실행하면 전용 프로필의 이전 쇼 창을 CDP 로 닫고 새로 띄운다. --close 는 이전 창을 닫기만 한다.
// 창 배치가 끝난 뒤에 window.__SQ_GO 를 켜서 오프닝(카운트다운)을 시작시킨다(URL 해시 hold=1).
// 프로세스를 강제로 종료하지 않는다(정상 경로는 자연 종료). 안전장치: 전체 15초 상한, 종료 직전 2초 타이머.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const T0 = Date.now();
const LIMIT = 15000;
// 강제 종료 안전 타이머: 시작할 때 등록(unref: 이 타이머가 프로세스를 붙잡지 않는다)
setTimeout(() => { console.error('실행이 15초를 넘겨 중단합니다.'); process.exit(1); }, LIMIT).unref();

const HERE = path.dirname(fileURLToPath(import.meta.url));
const o = { scale: '0.86', size: '', pos: '', hud: '', delay: '1', browser: '', 'no-play': false, quiet: false, close: false, help: false, file: path.join(HERE, 'index.html') };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const k = argv[i].replace(/^--/, '');
  if (!(k in o)) { console.error('알 수 없는 옵션: ' + argv[i] + '  (--help 참고)'); process.exit(2); }
  if (typeof o[k] === 'boolean') o[k] = true;
  else { if (argv[i + 1] === undefined) { console.error('옵션 값이 없습니다: ' + argv[i]); process.exit(2); } o[k] = argv[++i]; }
}
if (o.help) {
  console.log('node play.mjs [--scale 0.86] [--size 가로x세로] [--pos x,y] [--hud 0|1] [--delay 초] [--browser chrome|edge|경로] [--no-play] [--quiet] [--file html] [--close]');
  console.log('--size, --pos 는 화면 좌표(DIP, CSS 픽셀) 단위, 기준은 쇼 창이 뜬 화면의 작업 영역.');
  console.log('쇼는 지난번에 뜬 모니터에 다시 뜬다(저장된 배치값을 쓴다).');
  console.log('--close 는 이전 쇼 창만 닫고 끝낸다(새로 띄우지 않음). 촬영 뒤 --close 로 닫으면 디버깅 포트도 닫힌다.');
  console.log('다른 폴더에서는 절대 경로로 실행: node ' + path.join(HERE, 'play.mjs'));
  process.exit(0);
}

// ---- 배너: SHINSEGAE 를 5x5 도트 글꼴로, 점마다 그 글자 자신을 찍는다 ----
const GLYPH = {
  S: '.####/#..../.###./....#/####.',
  H: '#...#/#...#/#####/#...#/#...#',
  I: '#####/..#../..#../..#../#####',
  N: '#...#/##..#/#.#.#/#..##/#...#',
  E: '#####/#..../###../#..../#####',
  G: '.####/#..../#..##/#...#/.###.',
  A: '.###./#...#/#####/#...#/#...#',
};
const WORD = 'SHINSEGAE';
const TTY = !!process.stdout.isTTY;
const C_ON = TTY ? '\x1b[93m' : '', C_OFF = TTY ? '\x1b[0m' : '';
if (!o.quiet) {
  for (let r = 0; r < 5; r++) {
    const line = [...WORD].map((ch) => [...GLYPH[ch].split('/')[r]].map((c) => (c === '#' ? ch : ' ')).join('')).join(' ');
    console.log(C_ON + '  ' + line.trimEnd() + C_OFF);
  }
  console.log('  christmas square :: 3d ascii, webgl2, no library');
}

const say = (s) => { if (!o.quiet) console.log(s); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Fail extends Error { constructor(m, code = 1) { super(m); this.code = code; } }
const die = (m, code = 1) => { throw new Fail(m, code); };
// 남은 전체 시간 안에서의 마감(ms). 안전 타이머(15초)보다 먼저 정상 실패 경로가 돌도록 0.5초 여유를 둔다.
const tmo = (ms) => Math.max(50, Math.min(ms, T0 + LIMIT - 500 - Date.now()));
const checkTime = (what) => { if (Date.now() > T0 + LIMIT - 500) die(what + ' 중에 제한 시간(15초)을 넘겼습니다.'); };

// ---- 옵션 검증(브라우저를 띄우기 전, 잘못이면 종료 코드 2) ----
const delay = Number(o.delay);
if (o.delay.trim() === '' || !(Number.isFinite(delay) && delay >= 0)) { console.error('--delay 는 0 이상의 숫자여야 합니다.'); process.exit(2); }
const scale = Number(o.scale);
if (o.scale.trim() === '' || !(scale > 0.2 && scale <= 1)) { console.error('--scale 은 0.2 초과 1 이하여야 합니다.'); process.exit(2); }
if (o.hud !== '' && o.hud !== '0' && o.hud !== '1') { console.error('--hud 는 0 또는 1 이어야 합니다.'); process.exit(2); }
let sizeWH = null, posXY = null;
if (o.size) {
  const m = /^(\d{2,5})x(\d{2,5})$/.exec(o.size);
  if (!m || +m[1] < 200 || +m[2] < 150) { console.error('--size 는 가로x세로(예: 1400x880, 200x150 이상)여야 합니다.'); process.exit(2); }
  sizeWH = [+m[1], +m[2]];
}
if (o.pos) {
  const m = /^(-?\d{1,5}),(-?\d{1,5})$/.exec(o.pos);
  if (!m) { console.error('--pos 는 x,y(예: 100,60)여야 합니다.'); process.exit(2); }
  posXY = [+m[1], +m[2]];
}

const file = path.resolve(o.file);
const showKey = (u) => { try { return decodeURIComponent(String(u).split('#')[0]).replace(/\\/g, '/').toLowerCase(); } catch { return String(u).split('#')[0].toLowerCase(); } };
const isShow = (u, extra) => { const k = showKey(u); return k === showKey(pathToFileURL(file).href) || (!!extra && k === showKey(extra)); };

const sockets = new Set();

// ---- HTTP 조회(전역 fetch 대신 node:http, 에이전트 없음, 시간 제한) ----
const jget = (port, p, ms = 800) => new Promise((resolve, reject) => {
  const req = http.get({ host: '127.0.0.1', port, path: p, agent: false, timeout: tmo(ms) }, (res) => {
    let body = '';
    res.setEncoding('utf8');
    res.on('data', (c) => { body += c; });
    res.on('end', () => { try { resolve(JSON.parse(body)); } catch (e) { reject(e); } });
    res.on('error', reject);
  });
  req.on('timeout', () => req.destroy(new Error('응답 시간 초과')));
  req.on('error', reject);
});

// ---- CDP 클라이언트(Origin 헤더 없이): 연결 2초, 명령 3초 마감 ----
async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  sockets.add(ws);
  await new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('CDP 연결 시간 초과(2초)')), tmo(2000));
    ws.onopen = () => { clearTimeout(t); res(); };
    ws.onerror = () => { clearTimeout(t); rej(new Error('CDP 연결 실패')); };
  });
  let id = 0; const pend = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { const { res, rej, t } = pend.get(m.id); clearTimeout(t); pend.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
  };
  ws.onclose = () => { for (const { rej, t } of pend.values()) { clearTimeout(t); rej(new Error('CDP 연결 끊김')); } pend.clear(); };
  return {
    send: (method, params = {}) => new Promise((res, rej) => {
      const i = ++id;
      const t = setTimeout(() => { pend.delete(i); rej(new Error('CDP 명령 시간 초과(3초): ' + method)); }, tmo(3000));
      pend.set(i, { res, rej, t });
      try { ws.send(JSON.stringify({ id: i, method, params })); } catch (e) { clearTimeout(t); pend.delete(i); rej(e); }
    }),
    // close 이벤트를 기다리되 최대 500ms
    close: () => new Promise((res) => {
      if (ws.readyState === WebSocket.CLOSED) return res();
      const t = setTimeout(res, 500);
      ws.addEventListener('close', () => { clearTimeout(t); res(); }, { once: true });
      try { ws.close(); } catch { clearTimeout(t); res(); }
    }),
  };
}
async function closeSockets() {
  const all = [...sockets];
  sockets.clear();
  await Promise.all(all.map((ws) => new Promise((res) => {
    if (ws.readyState === WebSocket.CLOSED) return res();
    const t = setTimeout(res, 500);
    ws.addEventListener('close', () => { clearTimeout(t); res(); }, { once: true });
    try { ws.close(); } catch { clearTimeout(t); res(); }
  })));
}

const unlink = (f) => { try { fs.unlinkSync(f); } catch { /* 없음 */ } };

async function main() {
  if (process.platform !== 'win32') die('Windows 에서만 동작합니다.');
  if (!fs.existsSync(file)) die('열 파일이 없습니다: ' + file);

  // ---- 브라우저 찾기 ----
  const pf = process.env.ProgramFiles || 'C:\\Program Files', pf86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', la = process.env.LOCALAPPDATA || '';
  const CHROME = [pf + '\\Google\\Chrome\\Application\\chrome.exe', pf86 + '\\Google\\Chrome\\Application\\chrome.exe', la + '\\Google\\Chrome\\Application\\chrome.exe'];
  const EDGE = [pf86 + '\\Microsoft\\Edge\\Application\\msedge.exe', pf + '\\Microsoft\\Edge\\Application\\msedge.exe'];
  const list = o.browser === 'edge' ? EDGE : o.browser === 'chrome' ? CHROME : o.browser ? [o.browser] : [...CHROME, ...EDGE];
  const exe = list.find((p) => p && fs.existsSync(p));
  if (!exe) die('Chrome 또는 Edge 를 찾을 수 없습니다.');
  const exeName = path.basename(exe).toLowerCase();
  const kind = exeName === 'chrome.exe' ? 'chrome' : exeName === 'msedge.exe' ? 'edge' : exeName.replace(/\W+/g, '_');

  // 프로필 폴더 이름에 실행기 폴더의 짧은 해시를 넣어, 다른 프로젝트·복사본과 창이 섞이지 않게 한다.
  const hash8 = crypto.createHash('sha1').update(HERE.toLowerCase()).digest('hex').slice(0, 8);
  const profile = path.join(os.tmpdir(), `shinsegae-square-${kind}-${hash8}`);
  fs.mkdirSync(profile, { recursive: true });
  const portFile = path.join(profile, 'DevToolsActivePort');
  const stateFile = path.join(profile, 'play.json');
  const readPort = () => {
    try { const [p, bp] = fs.readFileSync(portFile, 'utf8').split(/\r?\n/); return p ? { port: Number(p), browserPath: bp } : null; } catch { return null; }
  };
  let saved = null;
  try { saved = JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { /* 첫 실행 */ }
  const lastUrl = saved && typeof saved.url === 'string' ? saved.url : null;

  // ---- 이전 쇼 닫기: 포트가 응답하고 그 브라우저에 우리 쇼 page 가 있을 때만 Browser.close. 닫았으면 true ----
  async function closeOld() {
    const old = readPort();
    if (!old) return false;
    let alive = false;
    try { await jget(old.port, '/json/version'); alive = true; } catch { /* 낡은 파일 */ }
    if (!alive) { unlink(portFile); return false; }
    let targets = [];
    try { targets = await jget(old.port, '/json'); } catch { /* 목록 실패 = 쇼 없음으로 본다 */ }
    if (!Array.isArray(targets) || !targets.some((t) => t.type === 'page' && isShow(t.url, lastUrl))) {
      die('전용 프로필을 쓰는 다른 창이 열려 있어 닫지 않았습니다. 그 창을 직접 닫고 다시 실행해 주세요.');
    }
    try {
      const b = await cdp(`ws://127.0.0.1:${old.port}${old.browserPath || '/devtools/browser'}`);
      await b.send('Browser.close').catch(() => {});
      await b.close();
    } catch { /* 이미 닫히는 중 */ }
    let gone = false;
    for (let i = 0; i < 100; i++) {   // 최대 5초
      try { await jget(old.port, '/json/version', 300); checkTime('이전 창 닫기'); await sleep(50); } catch (e) { if (e instanceof Fail) throw e; gone = true; break; }
    }
    if (!gone) die('이전 쇼 창이 닫히지 않았습니다. 직접 닫고 다시 실행해 주세요.');
    unlink(portFile);
    await sleep(150);   // 프로필 잠금이 풀릴 시간
    return true;
  }

  const closedOld = await closeOld();

  if (o.close) {
    say(closedOld ? '  > closed previous window' : '  > no window to close');
    return;
  }

  // ---- 띄우기 ----
  const hash = [];
  if (!o['no-play']) { hash.push('play=1'); hash.push('delay=' + delay); hash.push('hold=1'); }
  if (o.hud !== '') hash.push('hud=' + o.hud);
  const showUrl = pathToFileURL(file).href;
  const url = showUrl + (hash.length ? '#' + hash.join('&') : '');
  const args = ['--app=' + url, '--user-data-dir=' + profile, '--remote-debugging-port=0', '--no-first-run', '--no-default-browser-check',
    '--disable-session-crashed-bubble', '--hide-crash-restore-bubble', '--disable-features=Translate'];
  if (saved && [saved.x, saved.y, saved.w, saved.h].every(Number.isFinite)) args.push(`--window-position=${saved.x},${saved.y}`, `--window-size=${saved.w},${saved.h}`);
  let spawnErr = null;
  const child = spawn(exe, args, { detached: true, stdio: 'ignore', windowsHide: false });
  child.on('error', (e) => { spawnErr = e; });
  child.unref();

  // ---- CDP 접속 ----
  let info = null;
  while (!info) {
    if (spawnErr) die('브라우저를 띄우지 못했습니다: ' + spawnErr.message);
    info = readPort();
    if (!info) { checkTime('DevTools 포트 대기'); await sleep(50); }
  }
  let page = null;
  while (!page) {
    if (spawnErr) die('브라우저를 띄우지 못했습니다: ' + spawnErr.message);
    try { page = (await jget(info.port, '/json')).find((t) => t.type === 'page' && isShow(t.url)); } catch { /* 아직 */ }
    if (!page) { checkTime('쇼 창 페이지 대기'); await sleep(50); }
  }
  const pg = await cdp(page.webSocketDebuggerUrl);
  const br = await cdp(`ws://127.0.0.1:${info.port}${info.browserPath || '/devtools/browser'}`);
  const ev = await pg.send('Runtime.evaluate', { expression: 'JSON.stringify([screen.availLeft,screen.availTop,screen.availWidth,screen.availHeight])', returnByValue: true });
  const [aL, aT, aW, aH] = JSON.parse(ev.result.value);

  let w, h;
  if (sizeWH) [w, h] = sizeWH; else { w = Math.round(aW * scale); h = Math.round(aH * scale); }
  w = Math.min(w, aW); h = Math.min(h, aH);
  let x, y;
  if (posXY) [x, y] = posXY; else { x = Math.round(aL + (aW - w) / 2); y = Math.round(aT + (aH - h) / 2); }
  x = Math.max(aL, Math.min(x, aL + aW - w)); y = Math.max(aT, Math.min(y, aT + aH - h));

  const { windowId } = await br.send('Browser.getWindowForTarget', { targetId: page.id });
  await br.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
  await br.send('Browser.setWindowBounds', { windowId, bounds: { left: x, top: y, width: w, height: h } });
  let b = (await br.send('Browser.getWindowBounds', { windowId })).bounds;
  let tries = 0;
  while ((b.windowState !== 'normal' || Math.abs(b.left - x) > 2 || Math.abs(b.top - y) > 2 || Math.abs(b.width - w) > 2 || Math.abs(b.height - h) > 2) && tries++ < 3) {
    await sleep(100);
    await br.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'normal' } });
    await br.send('Browser.setWindowBounds', { windowId, bounds: { left: x, top: y, width: w, height: h } });
    b = (await br.send('Browser.getWindowBounds', { windowId })).bounds;
  }
  const err = Math.max(Math.abs(b.left - x), Math.abs(b.top - y), Math.abs(b.width - w), Math.abs(b.height - h));
  await pg.send('Page.bringToFront').catch(() => {});   // 실패해도 무시
  try { fs.writeFileSync(stateFile, JSON.stringify({ x: b.left, y: b.top, w: b.width, h: b.height, url: showUrl })); } catch { /* 무시 */ }

  say(`  > window ${b.width}x${b.height} @ ${b.left},${b.top} (${kind})${closedOld ? ' (previous closed)' : ''}`);
  if (err > 2 || b.windowState !== 'normal') console.error('경고: 창 사각형이 목표(' + [x, y, w, h].join(',') + ')와 ' + err + 'px 다릅니다.');

  // 배치가 끝났으니 오프닝을 시작시킨다. 문서가 아직 file: 로 넘어오지 않았으면 신호가 사라지므로 잠깐 기다린다(페이지는 6초 뒤 스스로 시작).
  if (!o['no-play']) {
    let ok = false;
    for (let i = 0; i < 40 && !ok; i++) {
      try {
        const r = await pg.send('Runtime.evaluate', { expression: "location.protocol === 'file:' && document.readyState !== 'loading' ? (window.__SQ_GO = true) : false", returnByValue: true });
        ok = r.result.value === true;
      } catch { /* 다시 */ }
      if (!ok) { checkTime('시작 신호'); await sleep(50); }
    }
    if (!ok) console.error('경고: 시작 신호를 보내지 못했습니다(페이지가 6초 뒤 스스로 시작합니다).');
  }
  say(o['no-play'] ? '  > press [space] to start' : `  > play in ${delay}s   [space] pause  [r] replay  [h] hud`);
}

try {
  await main();
} catch (e) {
  console.error(e instanceof Fail ? e.message : '오류: ' + (e && e.message ? e.message : e));
  process.exitCode = e instanceof Fail ? e.code : 1;
} finally {
  await closeSockets();
}
// 정상 경로는 자연 종료. 그래도 2초 안에 안 끝나면 강제 종료(종료 코드는 위에서 정한 값 그대로).
setTimeout(() => process.exit(), 2000).unref();
