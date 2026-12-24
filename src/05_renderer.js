/*
 * 05_renderer.js  --  WebGL2 렌더러 (헐 깊이 -> 글자 인스턴스 -> 블룸)
 * 사용법과 옵션은 docs/API.md.
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var K = (SQ.K = { STATIC: 0, WINDOW: 1, SNOW: 2, TWINKLE: 3, REVEAL: 4 });
  var FLOATS = 22, STRIDE = 88, NO_ARRIVE = -100;

  // ---------------------------------------------------------------- 셰이더
  var GLYPH_VS = [
    'layout(location=0) in vec4 aA;',   // p.xyz, size
    'layout(location=1) in vec4 aB;',   // n.xyz, arrive
    'layout(location=2) in vec4 aC;',   // up.xyz, glyph index
    'layout(location=3) in vec4 aCol;', // rgb, alpha
    'layout(location=4) in vec4 aPar;', // a0..a3
    'layout(location=5) in vec2 aGK;',  // glow, kind
    'uniform mat4 uVP; uniform mat4 uModel;',
    'uniform vec3 uEye; uniform vec3 uCamR; uniform vec3 uCamU; uniform vec3 uFogCol;',
    'uniform float uT; uniform float uTau; uniform float uIdle; uniform float uPxK;',
    'uniform float uBillboard; uniform float uAssemble; uniform float uLed; uniform float uLedP; uniform float uLedSweep;',
    'uniform float uGain; uniform float uFogK; uniform float uLift; uniform float uAdd;',
    'uniform vec4 uAtlasInfo; uniform vec4 uCell;',
    'out vec2 vUV; out vec4 vCol; out float vGlow; out float vLed;',
    'void killIt(){ vCol=vec4(0.0); vGlow=0.0; vLed=0.0; vUV=vec2(0.0); gl_Position=vec4(2.0,2.0,2.0,1.0); }',
    'void main(){',
    '  vec2 c = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1));',
    '  vec3 p = aA.xyz; float size = aA.w;',
    '  int kind = int(aGK.y + 0.5);',
    '  float glow = aGK.x;',
    '  vec3 col = aCol.rgb; float alpha = aCol.a;',
    '  float bright = 1.0; float ledMul = 1.0;',
    '  if (uIdle > 0.5 && kind != 2 && kind != 3) { killIt(); return; }',   // 대기 화면: 눈과 별만
    '  if (kind == 2) {',                                     // SNOW
    '    float yy = mod(p.y - aPar.y * uTau, 70.0);',
    '    p.y = yy;',
    '    p.x += aPar.z * sin(uTau * 0.7 + aPar.x * 6.2832);',
    '    p.z += aPar.z * cos(uTau * 0.53 + aPar.x * 9.1);',
    '    alpha *= smoothstep(0.0, 3.0, yy) * (1.0 - smoothstep(62.0, 70.0, yy));',
    '  } else if (kind == 1) {',                              // WINDOW
    '    float on = smoothstep(aPar.x - 0.02, aPar.x + 0.28, uT);',
    '    float tr = on * (1.0 - on) * 4.0;',
    '    float bq = (uT - aPar.x - 0.1) / 0.12;',
    '    float bump = exp(-bq * bq) * 0.8;',
    '    bright = mix(aPar.z, 1.0, on) * (1.0 + bump + sin(uT * 60.0 + aPar.y * 50.0) * 0.3 * tr);',
    '    bright *= 1.0 + 0.07 * sin(uTau * 1.7 + aPar.y * 6.2832) * on;',
    '  } else if (kind == 3) {',                              // TWINKLE
    '    float s = 0.5 + 0.5 * sin(6.2832 * (aPar.x + uTau * aPar.y));',
    '    bright = 0.25 + 0.75 * s * s;',
    '  } else if (kind == 4) {',                              // REVEAL
    '    float r = uT - aPar.x;',
    '    if (r < 0.0) { killIt(); return; }',
    '    float f = 1.0 - clamp(r / max(aPar.y, 0.01), 0.0, 1.0);',
    '    col = mix(col, vec3(1.0), f * 0.8); glow += f * 2.0; size *= 1.0 + 0.25 * f;',
    '    bright = 1.0 + 0.15 * (0.5 + 0.5 * sin(uTau * 3.0 + aPar.z * 6.2832));',
    '  }',
    '  col *= bright; glow *= bright;',
    '  vec3 wp = (uModel * vec4(p, 1.0)).xyz;',
    '  if (uAssemble > 0.5 && aB.w > -50.0) {',
    '    float u = (uT - (aB.w - 0.9)) / 0.9;',
    '    if (u < 0.0) { killIt(); return; }',
    '    if (u < 1.0) {',
    '      float h = fract(sin(dot(aA.xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);',
    '      wp.y += 30.0 * (1.0 - u * u);',
    '      wp.x += sin(uTau * 7.0 + h * 40.0) * 0.5 * (1.0 - u);',
    '      wp.z += cos(uTau * 6.0 + h * 30.0) * 0.5 * (1.0 - u);',
    '      col = vec3(1.0); alpha *= smoothstep(0.0, 0.15, u);',
    '    } else {',
    '      float f = 1.0 - clamp((uT - aB.w) / 0.2, 0.0, 1.0);',
    '      col = mix(col, vec3(1.0), f * 0.55); glow += f * 0.35; size *= 1.0 + 0.2 * f;',
    '    }',
    '  }',
    '  if (uLed > 0.5) {',
    '    float lit = 1.0 - smoothstep(uLedSweep - 0.6, uLedSweep + 0.8, wp.y);',
    '    float fq = (wp.y - uLedSweep) / 0.9;',
    '    float fr = exp(-fq * fq) * 0.9 * step(0.001, uLedP);',   // 훑기 앞부분 섬광: 별도 가산분
    '    ledMul = uLedP * (lit + fr);',                           // 배율은 FS 에서 최종 출력에 한 번만
    '    alpha *= clamp(ledMul * 3.0, 0.0, 1.0);',                // 꺼진 글자를 가리는 문턱(밝기 배율 아님)
    '  }',
    '  vec3 right, up;',
    '  float pol = 1.0;',
    '  if (uBillboard > 0.5) { right = uCamR; up = uCamU; }',
    '  else {',
    '    vec3 n = normalize(mat3(uModel) * aB.xyz);',
    '    up = normalize(mat3(uModel) * aC.xyz);',
    '    right = normalize(cross(up, n));',
    '    vec3 v = uEye - wp; float nv = dot(n, normalize(v));',
    '    if (nv <= 0.0) { killIt(); return; }',
    '    pol = smoothstep(0.06, 0.32, nv);',
    '    wp += n * uLift;',
    '  }',
    '  float d = length(wp - uEye);',
    '  if (kind == 2) alpha *= smoothstep(5.0, 14.0, d);',               // 근접 눈 페이드(14m 에서 1, 5m 에서 0)
    '  alpha *= smoothstep(0.5, 1.5, size * uPxK / max(d, 0.001));',     // 투영 높이 1.5px 아래는 서서히 투명
    '  float fg = 1.0 - exp(-d * uFogK);',
    '  if (uAdd > 0.5) col *= 1.0 - fg * 0.65; else col = mix(col, uFogCol * 1.2, fg * 0.85);',
    '  glow *= 1.0 - fg * 0.7;',
    '  alpha *= pol * uGain;',
    '  if (alpha < 0.004) { killIt(); return; }',
    '  vec3 pos = wp + right * ((c.x - 0.5) * size * 0.6) + up * ((c.y - 0.5) * size);',
    '  float idx = floor(aC.w + 0.5);',
    '  float cl = mod(idx, uAtlasInfo.x); float rw = floor(idx / uAtlasInfo.x);',
    '  vec2 inner = uCell.xy - 2.0 * uCell.zw;',
    '  vec2 px = vec2(cl * uCell.x, rw * uCell.y) + uCell.zw + vec2(c.x, 1.0 - c.y) * inner;',
    '  vUV = px / uAtlasInfo.yz;',
    '  vCol = vec4(col, alpha); vGlow = glow; vLed = ledMul;',
    '  gl_Position = uVP * vec4(pos, 1.0);',
    '}'
  ].join('\n');

  var GLYPH_FS = [
    'uniform sampler2D uAtlas; uniform float uAdd;',
    'in vec2 vUV; in vec4 vCol; in float vGlow; in float vLed;',
    'layout(location=0) out vec4 oColor;',
    '#ifdef MRT',
    'layout(location=1) out vec4 oGlow;',
    '#endif',
    'void main(){',
    '  float a = texture(uAtlas, vUV, -0.4).a;',
    '  a = pow(a, 0.85);',
    '  float al = a * vCol.a;',
    '  if (al < 0.01) discard;',
    '  oColor = vec4(vCol.rgb * al * vLed, uAdd > 0.5 ? 0.0 : al);',
    '#ifdef MRT',
    '  oGlow = vec4(vCol.rgb * vGlow * al * vLed, uAdd > 0.5 ? 0.0 : al);',
    '#endif',
    '}'
  ].join('\n');

  var HULL_VS = [
    'layout(location=0) in vec3 aPos;',
    'uniform mat4 uVP; uniform mat4 uModel; out float vY;',
    'void main(){ vec4 w = uModel * vec4(aPos, 1.0); vY = w.y; gl_Position = uVP * w; }'
  ].join('\n');
  var HULL_FS = [
    'uniform float uAssemble; uniform float uBuildY; in float vY; out vec4 o;',
    'void main(){ if (uAssemble > 0.5 && vY > uBuildY) discard; o = vec4(0.0); }'
  ].join('\n');

  var FS_VS = [
    'out vec2 vUv;',
    'void main(){ vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));',
    '  vUv = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }'
  ].join('\n');
  var BLUR_FS = [
    'uniform sampler2D uSrc; uniform vec2 uStep; uniform float uThr; in vec2 vUv; out vec4 o;',
    'void main(){',
    '  vec3 s = texture(uSrc, vUv).rgb * 0.227027;',
    '  s += texture(uSrc, vUv + uStep * 1.3846).rgb * 0.3162162; s += texture(uSrc, vUv - uStep * 1.3846).rgb * 0.3162162;',
    '  s += texture(uSrc, vUv + uStep * 3.2308).rgb * 0.0702703; s += texture(uSrc, vUv - uStep * 3.2308).rgb * 0.0702703;',
    '  o = vec4(max(s - vec3(uThr), 0.0), 1.0); }'
  ].join('\n');
  var COMP_FS = [
    'uniform sampler2D uScene; uniform sampler2D uBloom; uniform float uStrength; in vec2 vUv; out vec4 o;',
    'void main(){ o = vec4(texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * uStrength, 1.0); }'
  ].join('\n');

  // ---------------------------------------------------------------- 렌더러
  SQ.createRenderer = function (canvas) {
    var gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 를 쓸 수 없음');
    var cfg = SQ.cfg, m4 = SQ.m4;
    var R = { gl: gl, canvas: canvas, width: canvas.width, height: canvas.height, fogDensity: 1 / 320,
              stats: { glyphsTotal: 0, glyphsSubmitted: 0, overflow: 0, drawCalls: 0 } };
    var atlas = SQ.createAtlas(gl);
    R.atlas = atlas;
    var layers = [], hulls = [], idCounter = 0;
    var progs = {};
    var emptyVao = gl.createVertexArray();
    var bg = cfg.PAL.rgb.bg, fogCol = cfg.PAL.rgb.fog;

    function glyphProg(mrt) {
      var k = mrt ? 'g1' : 'g0';
      if (!progs[k]) {
        var p = SQ.gl.program(gl, GLYPH_VS, GLYPH_FS, 'glyph', mrt ? '#define MRT\n' : '');
        progs[k] = { p: p, u: SQ.gl.uniforms(gl, p) };
      }
      return progs[k];
    }
    function simpleProg(k, vs, fs) {
      if (!progs[k]) { var p = SQ.gl.program(gl, vs, fs, k); progs[k] = { p: p, u: SQ.gl.uniforms(gl, p) }; }
      return progs[k];
    }

    // ---- 렌더 타깃
    var T = { fbo: null, color: null, glow: null, depth: null, pp: [null, null], ppFbo: [null, null], bw: 0, bh: 0, ok: false };
    function mkTex(w, h) {
      var t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    function fboWith(tex) {
      var f = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, f);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      return f;
    }
    function freeTargets() {
      [T.fbo, T.ppFbo[0], T.ppFbo[1]].forEach(function (f) { if (f) gl.deleteFramebuffer(f); });
      [T.color, T.glow, T.pp[0], T.pp[1]].forEach(function (t) { if (t) gl.deleteTexture(t); });
      if (T.depth) gl.deleteRenderbuffer(T.depth);
    }
    function allocTargets() {
      freeTargets();
      var w = R.width, h = R.height;
      T.color = mkTex(w, h); T.glow = mkTex(w, h);
      T.depth = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, T.depth);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      T.fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, T.fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, T.color, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, T.glow, 0);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.depth);
      gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
      T.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      if (!T.ok) console.warn('[renderer] 블룸용 FBO 불완전: 블룸 끔');
      var sc = Math.max(0.1, Math.min(1, cfg.BLOOM.scale || 0.5));
      T.bw = Math.max(1, Math.round(w * sc)); T.bh = Math.max(1, Math.round(h * sc));
      for (var i = 0; i < 2; i++) { T.pp[i] = mkTex(T.bw, T.bh); T.ppFbo[i] = fboWith(T.pp[i]); }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    R.resize = function (cssW, cssH, dpr) {
      dpr = Math.min(dpr || 1, cfg.DPR_MAX);
      var w = Math.max(1, Math.round(cssW * dpr)), h = Math.max(1, Math.round(cssH * dpr));
      if (w * h > cfg.MAX_PIXELS) { var k = Math.sqrt(cfg.MAX_PIXELS / (w * h)); w = Math.max(1, Math.floor(w * k)); h = Math.max(1, Math.floor(h * k)); }
      canvas.width = w; canvas.height = h;
      R.width = w; R.height = h;
      allocTargets();
      return { width: w, height: h };
    };
    allocTargets();

    // ---- 글자 층
    R.createLayer = function (o) {
      o = o || {};
      var L = { name: o.name || 'layer', order: o.order || 0, mode: o.mode === 'billboard' ? 'billboard' : 'surface',
                blend: o.blend === 'add' ? 'add' : 'alpha', space: o.space === 'object' ? 'object' : 'world',
                dynamic: !!o.dynamic, assemble: !!o.assemble, led: !!o.led, fog: o.fog === undefined ? 1 : o.fog,
                visible: true, gain: 1, count: 0, overflow: 0, _id: idCounter++ };
      var cap = Math.max(16, (o.capacity | 0) || 1024);
      var data = new Float32Array(cap * FLOATS), n = 0;
      var buf = gl.createBuffer(), vao = gl.createVertexArray(), gpuCap = 0;
      var mat = m4.identity();
      var mn = [1e30, 1e30, 1e30], mx = [-1e30, -1e30, -1e30], maxSize = 0, bs = null;

      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      var offs = [[0, 4], [16, 4], [32, 4], [48, 4], [64, 4], [80, 2]], i;
      for (i = 0; i < 6; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, offs[i][1], gl.FLOAT, false, STRIDE, offs[i][0]);
        gl.vertexAttribDivisor(i, 1);
      }
      gl.bindVertexArray(null);

      L.add = function (g) {
        if (n >= cap) {
          if (L.dynamic) { L.overflow++; return false; }
          cap *= 2;
          var nd = new Float32Array(cap * FLOATS); nd.set(data); data = nd;
        }
        var b = n * FLOATS, p = g.p, nn = g.n, up = g.up, col = g.color, a = g.a, size = g.size === undefined ? cfg.G.building : g.size;
        var px = p[0], py = p[1], pz = p[2], kind = g.kind || 0;
        var nx = 0, ny = 0, nz = 1, ux, uy, uz, l;
        if (nn) { nx = nn[0]; ny = nn[1]; nz = nn[2]; }
        if (up) { ux = up[0]; uy = up[1]; uz = up[2]; }
        else if (Math.abs(ny) > 0.99) { ux = 0; uy = 0; uz = -1; }
        else { l = ny; ux = -nx * l; uy = 1 - ny * l; uz = -nz * l; l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= l; uy /= l; uz /= l; }
        data[b] = px; data[b + 1] = py; data[b + 2] = pz; data[b + 3] = size;
        data[b + 4] = nx; data[b + 5] = ny; data[b + 6] = nz; data[b + 7] = g.arrive === undefined ? NO_ARRIVE : g.arrive;
        data[b + 8] = ux; data[b + 9] = uy; data[b + 10] = uz; data[b + 11] = SQ.atlas.index(g.ch === undefined ? '#' : g.ch);
        if (col) { data[b + 12] = col[0]; data[b + 13] = col[1]; data[b + 14] = col[2]; data[b + 15] = col.length > 3 ? col[3] : 1; }
        else { data[b + 12] = 1; data[b + 13] = 1; data[b + 14] = 1; data[b + 15] = 1; }
        if (a) { data[b + 16] = a[0] || 0; data[b + 17] = a[1] || 0; data[b + 18] = a[2] || 0; data[b + 19] = a[3] || 0; }
        else { data[b + 16] = data[b + 17] = data[b + 18] = data[b + 19] = 0; }
        data[b + 20] = g.glow || 0; data[b + 21] = kind;
        var sw = 0, lo = py, hi = py;
        if (kind === 2) { // 눈: 로컬 y 는 0~70 으로 되감기고 x/z 는 a2 만큼 흔들린다. 기존 범위를 덮어쓰지 않고 합친다
          lo = 0; hi = 70; sw = a && a[2] > 0 ? a[2] : 0;
        }
        if (px - sw < mn[0]) mn[0] = px - sw; if (px + sw > mx[0]) mx[0] = px + sw;
        if (pz - sw < mn[2]) mn[2] = pz - sw; if (pz + sw > mx[2]) mx[2] = pz + sw;
        if (lo < mn[1]) mn[1] = lo; if (hi > mx[1]) mx[1] = hi;
        if (size > maxSize) maxSize = size;
        n++;
        return true;
      };
      L.clear = function () {
        n = 0; L.overflow = 0; maxSize = 0;
        mn = [1e30, 1e30, 1e30]; mx = [-1e30, -1e30, -1e30];
      };
      L.commit = function () {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        if (gpuCap < cap) { gl.bufferData(gl.ARRAY_BUFFER, cap * STRIDE, gl.DYNAMIC_DRAW); gpuCap = cap; }
        if (n > 0) gl.bufferSubData(gl.ARRAY_BUFFER, 0, data.subarray(0, n * FLOATS));
        L.count = n;
        if (n > 0) {
          var r = 0.5 * Math.sqrt(Math.pow(mx[0] - mn[0], 2) + Math.pow(mx[1] - mn[1], 2) + Math.pow(mx[2] - mn[2], 2));
          // bs[3] = 로컬 반지름(행렬 배율을 받는다), bs[4] = 월드 여유(글자 크기, 띄움, 조립 낙하 +30m 는 변환 뒤에 더해진다)
          bs = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2, r, maxSize * 1.1 + cfg.SURFACE_LIFT + (L.assemble ? 31 : 0)];
        } else bs = null;
        return L;
      };
      L.setMatrix = function (m) { mat.set(m); return L; };
      L._mat = mat; L._vao = vao;
      L._bounds = function () { return bs; };
      layers.push(L);
      return L;
    };

    // ---- 헐
    R.createHull = function (o) {
      o = o || {};
      var H = { name: o.name || 'hull', space: o.space === 'object' ? 'object' : 'world', assemble: !!o.assemble, visible: true, count: 0 };
      var arr = new Float32Array(9 * 128), n = 0;
      var buf = gl.createBuffer(), vao = gl.createVertexArray(), mat = m4.identity();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 12, 0);
      gl.bindVertexArray(null);
      var sink = {
        tri: function (ax, ay, az, bx, by, bz, cx, cy, cz) {
          if (n + 9 > arr.length) { var na = new Float32Array(arr.length * 2); na.set(arr); arr = na; }
          arr[n++] = ax; arr[n++] = ay; arr[n++] = az; arr[n++] = bx; arr[n++] = by; arr[n++] = bz; arr[n++] = cx; arr[n++] = cy; arr[n++] = cz;
        }
      };
      H.box = function (a, b) { SQ.geo.box(a, b, sink); return H; };
      H.quad = function (a, b, c, d) { SQ.geo.quad(a, b, c, d, sink); return H; };
      H.prism = function (poly, y0, y1) { SQ.geo.prism(poly, y0, y1, sink); return H; };
      H.poly = function (pts) { SQ.geo.poly(pts, sink); return H; };
      H.facadeWall = function (s0, s1, y0, y1, off) { SQ.geo.facadeWall(s0, s1, y0, y1, off || 0, sink); return H; };
      H.tris = function (f32) {
        for (var i = 0; i + 8 < f32.length; i += 9) sink.tri(f32[i], f32[i + 1], f32[i + 2], f32[i + 3], f32[i + 4], f32[i + 5], f32[i + 6], f32[i + 7], f32[i + 8]);
        return H;
      };
      H.commit = function () {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, arr.subarray(0, n), gl.STATIC_DRAW);
        H.count = n / 3;
        return H;
      };
      H.setMatrix = function (m) { mat.set(m); return H; };
      H._mat = mat; H._vao = vao;
      hulls.push(H);
      return H;
    };

    // ---- 프레임
    var planes = new Float32Array(24);
    function extractPlanes(m) {
      var r = [[m[0], m[4], m[8], m[12]], [m[1], m[5], m[9], m[13]], [m[2], m[6], m[10], m[14]], [m[3], m[7], m[11], m[15]]], k = 0, i, s, j, l;
      for (i = 0; i < 3; i++) for (s = -1; s <= 1; s += 2) {
        var q = [r[3][0] + s * r[i][0], r[3][1] + s * r[i][1], r[3][2] + s * r[i][2], r[3][3] + s * r[i][3]];
        l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]) || 1;
        for (j = 0; j < 4; j++) planes[k++] = q[j] / l;
      }
    }
    function layerVisible(L) {
      var bs = L._bounds();
      if (!bs) return false;
      var m = L._mat, c = m4.transformPoint(m, bs), sx = Math.hypot(m[0], m[1], m[2]), sy = Math.hypot(m[4], m[5], m[6]), sz = Math.hypot(m[8], m[9], m[10]);
      var rad = bs[3] * Math.max(sx, sy, sz) + (bs[4] || 0);
      for (var i = 0; i < 6; i++) {
        if (planes[i * 4] * c[0] + planes[i * 4 + 1] * c[1] + planes[i * 4 + 2] * c[2] + planes[i * 4 + 3] < -rad) return false;
      }
      return true;
    }

    function fullscreen(prog) { gl.useProgram(prog.p); gl.bindVertexArray(emptyVao); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    function bindTex(unit, tex) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); }

    R.render = function (a) {
      var st = a.state || {}, Tt = a.T || 0, tau = a.tau === undefined ? Tt : a.tau;
      var buildY = st.buildY === undefined ? 1e5 : st.buildY;
      var ledP = (st.ledPower === undefined ? 1 : st.ledPower) * (st.ledDim === undefined ? 1 : st.ledDim);
      var sweep = st.ledSweepY === undefined || !isFinite(st.ledSweepY) ? 1e6 : st.ledSweepY;
      var view = a.view, proj = a.proj, eye = a.eye;
      var vp = m4.multiply(proj, view);
      extractPlanes(vp);
      var W = R.width, Hh = R.height, i, L, H;
      var idle = st.scene === 'idle';   // 대기 화면: 헐 없음, 글자는 눈과 별(SNOW, TWINKLE)만
      // 블룸 해상도(scale)가 바뀌었으면 블룸 타깃만 다시 만든다
      var bsc = Math.max(0.1, Math.min(1, cfg.BLOOM.scale || 0.5));
      if (Math.max(1, Math.round(W * bsc)) !== T.bw || Math.max(1, Math.round(Hh * bsc)) !== T.bh) allocTargets();
      var bloomOn = !!(cfg.BLOOM.enabled && T.ok);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloomOn ? T.fbo : null);
      gl.viewport(0, 0, W, Hh);
      gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.depthMask(true); gl.colorMask(true, true, true, true);
      gl.clearBufferfv(gl.COLOR, 0, [bg[0], bg[1], bg[2], 1]);
      if (bloomOn) gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]);
      gl.clearBufferfv(gl.DEPTH, 0, [1]);

      // 1) 헐: 깊이만
      var hp = simpleProg('hull', HULL_VS, HULL_FS);
      gl.useProgram(hp.p);
      gl.colorMask(false, false, false, false);
      gl.depthFunc(gl.LESS);
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 2);
      gl.uniformMatrix4fv(hp.u.uVP, false, vp);
      gl.uniform1f(hp.u.uBuildY, buildY);
      var calls = 0;
      for (i = 0; i < hulls.length && !idle; i++) {
        H = hulls[i];
        if (!H.visible || !H.count) continue;
        gl.uniformMatrix4fv(hp.u.uModel, false, H._mat);
        gl.uniform1f(hp.u.uAssemble, H.assemble ? 1 : 0);
        gl.bindVertexArray(H._vao);
        gl.drawArrays(gl.TRIANGLES, 0, H.count);
        calls++;
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);

      // 2) 글자
      var gp = glyphProg(bloomOn), u = gp.u;
      gl.useProgram(gp.p);
      gl.colorMask(true, true, true, true);
      gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.BLEND);
      gl.uniformMatrix4fv(u.uVP, false, vp);
      gl.uniform3f(u.uEye, eye[0], eye[1], eye[2]);
      gl.uniform3f(u.uCamR, view[0], view[4], view[8]);
      gl.uniform3f(u.uCamU, view[1], view[5], view[9]);
      gl.uniform3f(u.uFogCol, fogCol[0], fogCol[1], fogCol[2]);
      gl.uniform1f(u.uT, Tt); gl.uniform1f(u.uTau, tau);
      gl.uniform1f(u.uIdle, idle ? 1 : 0);
      gl.uniform1f(u.uPxK, proj[5] * Hh * 0.5);   // 거리 1m 에서 1m 가 차지하는 픽셀 수
      gl.uniform1f(u.uLedP, ledP); gl.uniform1f(u.uLedSweep, sweep);
      gl.uniform1f(u.uLift, cfg.SURFACE_LIFT);
      gl.uniform4f(u.uAtlasInfo, atlas.cols, atlas.width, atlas.height, 0);
      gl.uniform4f(u.uCell, atlas.cellW, atlas.cellH, atlas.padX, atlas.padY);
      bindTex(0, atlas.tex); gl.uniform1i(u.uAtlas, 0);
      layers.sort(function (p, q) { return p.order - q.order || p._id - q._id; });
      var total = 0, sub = 0, ovf = 0, lastBlend = '';
      for (i = 0; i < layers.length; i++) {
        L = layers[i];
        total += L.count; ovf += L.overflow;
        if (!L.visible || !L.count || L.gain <= 0 || !layerVisible(L)) continue;
        if (L.blend !== lastBlend) {
          lastBlend = L.blend;
          if (L.blend === 'add') gl.blendFunc(gl.ONE, gl.ONE); else gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        }
        gl.uniformMatrix4fv(u.uModel, false, L._mat);
        gl.uniform1f(u.uBillboard, L.mode === 'billboard' ? 1 : 0);
        gl.uniform1f(u.uAssemble, L.assemble ? 1 : 0);
        gl.uniform1f(u.uLed, L.led ? 1 : 0);
        gl.uniform1f(u.uGain, L.gain);
        gl.uniform1f(u.uAdd, L.blend === 'add' ? 1 : 0);
        gl.uniform1f(u.uFogK, R.fogDensity * L.fog);
        gl.bindVertexArray(L._vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, L.count);
        sub += L.count; calls++;
      }
      gl.depthMask(true);
      gl.disable(gl.BLEND);

      // 3) 블룸
      if (bloomOn) {
        gl.disable(gl.DEPTH_TEST);
        var bp = simpleProg('blur', FS_VS, BLUR_FS), cp = simpleProg('comp', FS_VS, COMP_FS);
        gl.useProgram(bp.p);
        gl.viewport(0, 0, T.bw, T.bh);
        var src = T.glow, passes = Math.max(1, cfg.BLOOM.passes | 0), sp;
        gl.uniform1i(bp.u.uSrc, 0);
        for (i = 0; i < passes; i++) {
          sp = 1 + i;
          gl.bindFramebuffer(gl.FRAMEBUFFER, T.ppFbo[1]);
          bindTex(0, src);
          gl.uniform2f(bp.u.uStep, sp / T.bw, 0); gl.uniform1f(bp.u.uThr, i === 0 ? (cfg.BLOOM.threshold || 0) : 0);
          fullscreen(bp);
          gl.bindFramebuffer(gl.FRAMEBUFFER, T.ppFbo[0]);
          bindTex(0, T.pp[1]);
          gl.uniform2f(bp.u.uStep, 0, sp / T.bh); gl.uniform1f(bp.u.uThr, 0);
          fullscreen(bp);
          src = T.pp[0];
          calls += 2;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, W, Hh);
        gl.useProgram(cp.p);
        bindTex(0, T.color); bindTex(1, src);
        gl.uniform1i(cp.u.uScene, 0); gl.uniform1i(cp.u.uBloom, 1);
        gl.uniform1f(cp.u.uStrength, cfg.BLOOM.strength);
        fullscreen(cp);
        calls++;
        gl.enable(gl.DEPTH_TEST);
      }
      gl.bindVertexArray(null);
      R.stats.glyphsTotal = total; R.stats.glyphsSubmitted = sub; R.stats.overflow = ovf; R.stats.drawCalls = calls;
    };

    return R;
  };
})();
