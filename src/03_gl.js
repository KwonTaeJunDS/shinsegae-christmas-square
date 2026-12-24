/*
 * 03_gl.js  --  WebGL2 도우미 (셰이더 컴파일, 유니폼 조회, s 분할)
 *
 *  SQ.gl.program(gl, vsSrc, fsSrc, label, defines) -> WebGLProgram   '#version' 줄은 붙여 준다. 실패하면 Error.
 *  SQ.gl.uniforms(gl, prog) -> { name: location }
 *  SQ.gl.sSplit(s0, s1, step) -> [s0, ..., s1]   같은 간격으로 나눈 s 목록 (곡면 헐과 글자가 같이 쓴다)
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var GL = (SQ.gl = SQ.gl || {});

  function compile(gl, type, src, label) {
    var s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      var log = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      throw new Error('셰이더 컴파일 실패 [' + label + ']: ' + log);
    }
    return s;
  }

  GL.program = function (gl, vsSrc, fsSrc, label, defines) {
    var head = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n' + (defines || '');
    var vs = compile(gl, gl.VERTEX_SHADER, head + vsSrc, label + '.vs');
    var fs = compile(gl, gl.FRAGMENT_SHADER, head + fsSrc, label + '.fs');
    var p = gl.createProgram();
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('프로그램 링크 실패 [' + label + ']: ' + gl.getProgramInfoLog(p));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return p;
  };

  GL.uniforms = function (gl, prog) {
    var out = {}, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS), i, info;
    for (i = 0; i < n; i++) {
      info = gl.getActiveUniform(prog, i);
      out[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(prog, info.name);
    }
    return out;
  };

  GL.sSplit = function (s0, s1, step) {
    step = step || 0.5;
    var len = s1 - s0, n = Math.max(1, Math.ceil(len / step - 1e-9)), out = [], i;
    for (i = 0; i <= n; i++) out.push(s0 + len * i / n);
    return out;
  };
})();
