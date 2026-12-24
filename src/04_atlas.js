/*
 * 04_atlas.js  --  글자 아틀라스 (ASCII 32~126 + '·')
 *
 *  SQ.atlas.index(ch) -> 아틀라스 칸 번호 (문자열 첫 글자 또는 문자 코드. 없는 글자는 '?')
 *  SQ.createAtlas(gl) -> { tex, cols, rows, width, height, cellW, cellH, padX, padY }
 *    칸 64x96, 여백 8, 안쪽 글자 상자 48x80 (폭:높이 = 0.6:1). 글꼴 크기 80px 로 그려 em 상자 = 글자 상자.
 *    밉맵 사용. 알파 채널만 쓴다. 호출 전에 SQMono 가 로드돼 있어야 한다 (안 됐으면 monospace 로 대체되고 경고).
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var CELL_W = 64, CELL_H = 96, PAD = 8, COLS = 16, N = 96;
  var ROWS = Math.ceil(N / COLS);

  function index(ch) {
    var c = typeof ch === 'number' ? ch : (ch && ch.length ? ch.charCodeAt(0) : 32);
    if (c >= 32 && c <= 126) return c - 32;
    if (c === 0xB7) return 95;
    return 31; // '?'
  }

  SQ.atlas = { index: index, CELL_W: CELL_W, CELL_H: CELL_H, PAD: PAD, COLS: COLS, ROWS: ROWS };

  SQ.createAtlas = function (gl) {
    var fam = (SQ.cfg && SQ.cfg.FONTS && SQ.cfg.FONTS.mono) || 'SQMono';
    var cv = document.createElement('canvas');
    cv.width = COLS * CELL_W;
    cv.height = ROWS * CELL_H;
    var g = cv.getContext('2d');
    try {
      if (document.fonts && !document.fonts.check('80px ' + fam)) console.warn('[atlas] 글꼴 ' + fam + ' 미로드: 대체 글꼴로 그림');
    } catch (e) { /* 무시 */ }
    g.clearRect(0, 0, cv.width, cv.height);
    g.font = '80px ' + fam + ', monospace';
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    g.lineWidth = 4;           // 획을 굵게 (먼 거리에서 밉맵으로 줄어도 읽히도록)
    g.lineJoin = 'round';
    var inner = CELL_H - 2 * PAD, i, ch, cx, by;
    for (i = 0; i < N; i++) {
      ch = i < 95 ? String.fromCharCode(32 + i) : '\u00B7';
      if (ch === ' ') continue;
      cx = (i % COLS) * CELL_W + CELL_W / 2;
      by = Math.floor(i / COLS) * CELL_H + PAD + inner * 0.78;
      g.strokeText(ch, cx, by);
      g.fillText(ch, cx, by);
    }
    var tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    var an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(4, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
    return { tex: tex, cols: COLS, rows: ROWS, width: cv.width, height: cv.height, cellW: CELL_W, cellH: CELL_H, padX: PAD, padY: PAD, canvas: cv };
  };
})();
