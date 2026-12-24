// 헤드리스 캡처: 크롬/엣지 + CDP(내장 WebSocket). 의존성 없음.
// 사용: node tools/shot.mjs --shots "t=1=>shots/a.png;t=2=>shots/b.png" [--size 1600x1000] [--wait 600]
//        [--eval "<식>"] [--drag "x0,y0,x1,y1,ms"] [--keys "Space ArrowLeft"] [--file index.html] [--gpu auto|hw|sw]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'];
const o = { shots: '', size: '1600x1000', wait: 600, eval: '', drag: '', keys: '', file: 'index.html', gpu: 'auto' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const k = argv[i].replace(/^--/, '');
  if (!(k in o)) { console.error('알 수 없는 옵션: ' + argv[i]); process.exit(2); }
  o[k] = argv[++i];
}
o.wait = Number(o.wait);
const [W, H] = o.size.split('x').map(Number);
const fileUrl = pathToFileURL(path.resolve(o.file)).href;
const shots = (o.shots || '=>').split(';').map((s) => s.trim()).filter(Boolean).map((s) => {
  const j = s.indexOf('=>');
  return j < 0 ? { hash: s, png: '' } : { hash: s.slice(0, j), png: s.slice(j + 2) };
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// GPU 옵션: 하드웨어(ANGLE D3D11) 우선, 실패 시 SwiftShader
const GPU_FLAGS = {
  hw: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-webgl', '--enable-unsafe-swiftshader'],
  sw: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'],
};

async function launch(mode) {
  const exe = CHROME.find((p) => fs.existsSync(p));
  if (!exe) throw new Error('크롬/엣지를 찾을 수 없음');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sqshot-'));
  const proc = spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-background-networking',
    '--hide-scrollbars', '--mute-audio', '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required',
    `--window-size=${W},${H}`, ...GPU_FLAGS[mode], 'about:blank',
  ], { stdio: 'ignore' });
  const port = await (async () => {
    const f = path.join(dir, 'DevToolsActivePort');
    for (let i = 0; i < 100; i++) {
      if (fs.existsSync(f)) { const t = fs.readFileSync(f, 'utf8').split(/\r?\n/)[0]; if (t) return Number(t); }
      if (proc.exitCode !== null) throw new Error('브라우저가 바로 종료됨');
      await sleep(100);
    }
    throw new Error('DevToolsActivePort 대기 시간 초과');
  })();
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('CDP 연결 실패')); });
  let id = 0; const pend = new Map(); const handlers = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pend.has(m.id)) { const { res, rej } = pend.get(m.id); pend.delete(m.id); m.error ? rej(new Error(m.error.message)) : res(m.result); }
    else if (m.method) handlers.forEach((h) => h(m));
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  const rmTree = (p) => {
    let st; try { st = fs.lstatSync(p); } catch { return; }
    if (st.isDirectory()) { for (const n of fs.readdirSync(p)) rmTree(path.join(p, n)); fs.rmdirSync(p); } else fs.unlinkSync(p);
  };
  const kill = async () => {
    try { await send('Browser.close'); } catch {}
    try { ws.close(); } catch {}
    try { execFileSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore' }); } catch {}
    await sleep(700);
    for (let i = 0; i < 20; i++) { try { rmTree(dir); if (!fs.existsSync(dir)) break; } catch (e) { if (i === 19) console.error('임시 프로필 삭제 실패: ' + e.message); await sleep(250); } }
  };
  return { send, on: (h) => handlers.push(h), kill, proc };
}

const evalIn = async (c, expr) => {
  const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
};

const KEYS = { Space: [' ', 'Space', 32], Enter: ['Enter', 'Enter', 13], Escape: ['Escape', 'Escape', 27], Tab: ['Tab', 'Tab', 9],
  ArrowLeft: ['ArrowLeft', 'ArrowLeft', 37], ArrowUp: ['ArrowUp', 'ArrowUp', 38], ArrowRight: ['ArrowRight', 'ArrowRight', 39], ArrowDown: ['ArrowDown', 'ArrowDown', 40] };
async function pressKey(c, name) {
  let [key, code, vk] = KEYS[name] || [name, /^[a-z]$/i.test(name) ? 'Key' + name.toUpperCase() : /^\d$/.test(name) ? 'Digit' + name : name, name.length === 1 ? name.toUpperCase().charCodeAt(0) : 0];
  const text = key.length === 1 ? key : undefined;
  await c.send('Input.dispatchKeyEvent', { type: text ? 'keyDown' : 'rawKeyDown', key, code, windowsVirtualKeyCode: vk, text });
  await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
}
async function drag(c, spec) {
  const [x0, y0, x1, y1, ms = 300] = spec.split(',').map(Number);
  const steps = Math.max(5, Math.round(ms / 16));
  const ev = (type, x, y, buttons) => c.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !buttons ? 'none' : 'left', buttons, clickCount: type === 'mouseMoved' ? 0 : 1 });
  await ev('mouseMoved', x0, y0, 0);
  await ev('mousePressed', x0, y0, 1);
  for (let i = 1; i <= steps; i++) {
    await ev('mouseMoved', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps, 1);
    await sleep(ms / steps);
  }
  await ev('mouseReleased', x1, y1, 0);
}

async function run(mode) {
  const c = await launch(mode);
  const result = { gpu: mode, size: o.size, shots: [], errors: [] };
  try {
    c.on((m) => {
      if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
        result.errors.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
      else if (m.method === 'Runtime.exceptionThrown')
        result.errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
      else if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error')
        result.errors.push('log: ' + m.params.entry.text + ' ' + (m.params.entry.url || ''));
    });
    await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Log.enable');
    await c.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    const hasGl = await evalIn(c, `!!document.createElement('canvas').getContext('webgl2')`);
    result.webgl2Available = hasGl;
    if (!hasGl && mode === 'hw') { await c.kill(); return null; }
    for (const s of shots) {
      const item = { hash: s.hash, png: s.png };
      await c.send('Page.navigate', { url: 'about:blank' });
      await sleep(50);
      await c.send('Page.navigate', { url: fileUrl + (s.hash ? '#' + s.hash : '') });
      let ready = false; const t0 = Date.now();
      while (Date.now() - t0 < 15000) {
        try { if (await evalIn(c, 'window.__SQ_READY === true')) { ready = true; break; } } catch {}
        await sleep(100);
      }
      item.ready = ready;
      if (!ready) result.errors.push(`__SQ_READY 15초 내 안 옴 (${s.hash})`);
      if (ready) {
        if (o.drag) await drag(c, o.drag);
        if (o.keys) for (const k of o.keys.split(/\s+/).filter(Boolean)) { await pressKey(c, k); await sleep(30); }
        await sleep(o.wait);
        if (o.eval) { try { item.eval = await evalIn(c, o.eval); } catch (e) { item.evalError = e.message; result.errors.push('eval: ' + e.message); } }
      }
      try { item.stats = await evalIn(c, 'window.__SQ_STATS || null'); } catch {}
      if (s.png) {
        fs.mkdirSync(path.dirname(path.resolve(s.png)), { recursive: true });
        const r = await c.send('Page.captureScreenshot', { format: 'png' });
        fs.writeFileSync(path.resolve(s.png), Buffer.from(r.data, 'base64'));
      }
      result.shots.push(item);
    }
  } catch (e) {
    result.errors.push('shot.mjs: ' + (e.stack || e.message));
  } finally {
    await c.kill();
  }
  return result;
}

let res = null;
if (o.gpu === 'auto' || o.gpu === 'hw') res = await run('hw');
if (!res && (o.gpu === 'auto' || o.gpu === 'sw')) res = await run('sw');
if (!res) res = { errors: ['WebGL2 컨텍스트를 만들 수 없음'], shots: [] };
console.log(JSON.stringify(res));
process.exit(res.errors.length ? 1 : 0);
