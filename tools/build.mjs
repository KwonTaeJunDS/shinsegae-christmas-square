// 빌드: <src>/index.template.html + <src>/*.js(+*.css) + 글꼴 -> 단일 HTML
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = { src: 'src', out: 'index.html', check: false };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--check') opt.check = true;
  else if (a === '--src') opt.src = args[++i];
  else if (a === '--out') opt.out = args[++i];
  else { console.error('알 수 없는 옵션: ' + a); process.exit(2); }
}
const srcDir = path.resolve(opt.src);
const outFile = path.resolve(opt.out);
const fontDir = path.join(ROOT, 'assets', 'fonts');

const tplPath = path.join(srcDir, 'index.template.html');
if (!fs.existsSync(tplPath)) { console.error('템플릿 없음: ' + tplPath); process.exit(1); }
let html = fs.readFileSync(tplPath, 'utf8');

const list = (ext) => fs.readdirSync(srcDir)
  .filter((f) => f.endsWith(ext) && !f.startsWith('_'))
  .sort();
const jsFiles = list('.js');
const cssFiles = list('.css');

// 구문 검사
let bad = 0;
const jsParts = [];
for (const f of jsFiles) {
  const code = fs.readFileSync(path.join(srcDir, f), 'utf8');
  try { new vm.Script(code, { filename: f }); }
  catch (e) {
    bad++;
    console.error(`[구문 오류] ${f}: ${e.message}\n${(e.stack || '').split('\n').slice(0, 3).join('\n')}`);
  }
  jsParts.push(`/* ---- ${f} ---- */\n` + code);
}
if (bad) { console.error(`구문 검사 실패: ${bad}개 파일`); process.exit(1); }
if (opt.check) console.log(`구문 검사 통과: ${jsFiles.length}개 파일`);

// 코드 패널 발췌
const panel = {};
for (const f of jsFiles) {
  const lines = fs.readFileSync(path.join(srcDir, f), 'utf8').split(/\r?\n/);
  let cur = null;
  for (const ln of lines) {
    const m = ln.match(/^\s*\/\/#panel\s+([^|]+?)\s*\|\s*(.+?)\s*$/);
    if (m) { cur = { scene: m[1], title: m[2], lines: [] }; continue; }
    if (/^\s*\/\/#endpanel\b/.test(ln)) {
      if (cur) {
        const inds = cur.lines.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length);
        const ind = inds.length ? Math.min(...inds) : 0;
        const code = cur.lines.map((l) => l.slice(ind)).join('\n').replace(/\s+$/, '');
        (panel[cur.scene] = panel[cur.scene] || []).push({ title: cur.title, code });
        cur = null;
      }
      continue;
    }
    if (cur) cur.lines.push(ln);
  }
  if (cur) console.warn(`경고: ${f} 의 //#panel 이 //#endpanel 없이 끝남`);
}

const safeScript = (s) => s.replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const panelJson = JSON.stringify(panel)
  .replace(/</g, '\\u003c')
  .split(String.fromCharCode(0x2028)).join("\\u2028")
  .split(String.fromCharCode(0x2029)).join("\\u2029");
const panelJs = `window.SQ=window.SQ||{};SQ.PANEL=${panelJson};`;

// 글꼴
const fontSpecs = [
  ['SQMono', 'JetBrainsMono-Regular.ttf', true],
  ['SQScript', 'GreatVibes-Regular.ttf', false],
];
let fontCss = '';
for (const [fam, file, req] of fontSpecs) {
  const p = path.join(fontDir, file);
  if (!fs.existsSync(p)) {
    console.warn(`경고: 글꼴 없음 ${file} (${fam}) - 건너뜀${req ? ' [필수]' : ''}`);
    continue;
  }
  const b64 = fs.readFileSync(p).toString('base64');
  fontCss += `@font-face{font-family:'${fam}';src:url(data:font/ttf;base64,${b64}) format('truetype');font-weight:400;font-style:normal;font-display:block;}\n`;
}
let licenses = '';
if (fs.existsSync(fontDir)) {
  for (const f of fs.readdirSync(fontDir).filter((x) => /OFL.*\.txt$/i.test(x)).sort()) {
    licenses += `<!-- ${f}\n${fs.readFileSync(path.join(fontDir, f), 'utf8').replace(/--/g, '- -')}\n-->\n`;
  }
}

const css = cssFiles.map((f) => fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n').replace(/<\/style/gi, '<\\/style');
const js = safeScript(jsParts.join('\n'));

// 치환은 함수 형태로 해서 $ 패턴 해석을 피한다. 빈 값도 자리표시자는 제거.
const fill = (key, val) => {
  const tag = `/*__${key}__*/`;
  if (!html.includes(tag)) { console.warn(`경고: 템플릿에 ${tag} 없음`); return; }
  html = html.split(tag).map((s, i) => (i === 0 ? s : val + s)).join('');
};
fill('CSS', css);
fill('FONTS', fontCss);
fill('PANEL', safeScript(panelJs));
fill('JS', js);
if (licenses) html = html.replace(/<html[^>]*>/i, (m) => m + '\n' + licenses);

if (opt.check && !html.includes('<script')) { console.error('출력에 script 없음'); process.exit(1); }
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, html);
const panelCount = Object.values(panel).reduce((n, a) => n + a.length, 0);
const fontCount = (fontCss.match(/@font-face/g) || []).length;
console.log(`빌드 완료: ${outFile}  ${(Buffer.byteLength(html) / 1024).toFixed(1)} KB  (js ${jsFiles.length}개, 발췌 ${panelCount}개, 글꼴 ${fontCount}개)`);
