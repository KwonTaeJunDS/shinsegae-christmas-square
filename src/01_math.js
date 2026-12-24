/*
 * 01_math.js  --  수학 도우미 (순수 계산)
 *
 * 규약
 *  - 좌표계: 오른손, Y 위, 카메라는 -Z 를 본다. 깊이(NDC z) -1~1 (WebGL 기본).
 *  - 행렬: 길이 16 Float32Array, 열 우선. 요소 [col*4 + row]. 이동은 [12],[13],[14].
 *  - 점은 열벡터: p' = M * p. multiply(a, b) = a * b (b 가 먼저 적용된다).
 *  - 모든 m4 함수는 마지막 인자 out(선택)을 받아 거기에 쓴다. 없으면 새로 만든다.
 *  - 각도는 라디안(m4.rotateX/Y/Z). 양의 각도는 오른손 법칙(축 끝에서 볼 때 반시계).
 *  - v3 는 [x,y,z] 일반 배열 또는 Float32Array. 새 배열을 반환한다.
 *  - m4.perspective(fovyRad, aspect, near, far), m4.lookAt(eye, target, up) -> 뷰 행렬.
 *  - m4.fromBasis(right, up, fwd, pos): 열 = right, up, fwd, pos (로컬 x->right, y->up, z->fwd).
 *  - m4.translate, rotateX/Y/Z, scale 은 단독 변환 행렬을 만든다 (곱하려면 multiply).
 *  - m4.transformPoint(m, p) -> [x,y,z] (w 나눗셈 포함).
 *  - m4.invert(m, out) -> 역행렬, 특이행렬이면 null.
 *  - SQ.rng(seed) -> () => [0,1) 난수 (mulberry32, 같은 seed 면 같은 열).
 *  - SQ.hash01(n) -> 정수/실수 n 의 고정 해시 [0,1).  SQ.noise2(x,y) -> 값 노이즈 [0,1], 부드러움.
 *  - SQ.ease.*: 입력 0~1 로 clamp, 출력 0~1 (outBack 은 1 을 약간 넘는다).
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});

  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(a, b, x) {
    var t = clamp((x - a) / (b - a), 0, 1);
    return t * t * (3 - 2 * t);
  }
  SQ.clamp = clamp;
  SQ.lerp = lerp;
  SQ.smoothstep = smoothstep;

  SQ.v3 = {
    add: function (a, b) { return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; },
    sub: function (a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; },
    scale: function (a, s) { return [a[0] * s, a[1] * s, a[2] * s]; },
    dot: function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; },
    cross: function (a, b) {
      return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    },
    len: function (a) { return Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]); },
    norm: function (a) {
      var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]);
      return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 0];
    },
    lerp: function (a, b, t) {
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    }
  };

  function o(out) { return out || new Float32Array(16); }
  var m4 = {
    identity: function (out) {
      out = o(out);
      out.fill(0);
      out[0] = out[5] = out[10] = out[15] = 1;
      return out;
    },
    multiply: function (a, b, out) {
      var r = new Float32Array(16), i, j, k, s;
      for (i = 0; i < 4; i++) {
        for (j = 0; j < 4; j++) {
          s = 0;
          for (k = 0; k < 4; k++) s += a[k * 4 + i] * b[j * 4 + k];
          r[j * 4 + i] = s;
        }
      }
      out = o(out);
      out.set(r);
      return out;
    },
    perspective: function (fovy, aspect, near, far, out) {
      out = o(out);
      out.fill(0);
      var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      out[0] = f / aspect;
      out[5] = f;
      out[10] = (far + near) * nf;
      out[11] = -1;
      out[14] = 2 * far * near * nf;
      return out;
    },
    lookAt: function (eye, target, up, out) {
      var v3 = SQ.v3;
      var f = v3.norm(v3.sub(target, eye));            // 전방
      var s = v3.norm(v3.cross(f, up));                // 오른쪽
      var u = v3.cross(s, f);                          // 위
      out = o(out);
      out[0] = s[0]; out[1] = u[0]; out[2] = -f[0]; out[3] = 0;
      out[4] = s[1]; out[5] = u[1]; out[6] = -f[1]; out[7] = 0;
      out[8] = s[2]; out[9] = u[2]; out[10] = -f[2]; out[11] = 0;
      out[12] = -v3.dot(s, eye); out[13] = -v3.dot(u, eye); out[14] = v3.dot(f, eye); out[15] = 1;
      return out;
    },
    translate: function (x, y, z, out) {
      out = m4.identity(out);
      out[12] = x; out[13] = y; out[14] = z;
      return out;
    },
    scale: function (x, y, z, out) {
      out = m4.identity(out);
      out[0] = x; out[5] = y; out[10] = z;
      return out;
    },
    rotateX: function (a, out) {
      out = m4.identity(out);
      var c = Math.cos(a), s = Math.sin(a);
      out[5] = c; out[6] = s; out[9] = -s; out[10] = c;
      return out;
    },
    rotateY: function (a, out) {
      out = m4.identity(out);
      var c = Math.cos(a), s = Math.sin(a);
      out[0] = c; out[2] = -s; out[8] = s; out[10] = c;
      return out;
    },
    rotateZ: function (a, out) {
      out = m4.identity(out);
      var c = Math.cos(a), s = Math.sin(a);
      out[0] = c; out[1] = s; out[4] = -s; out[5] = c;
      return out;
    },
    fromBasis: function (right, up, fwd, pos, out) {
      out = o(out);
      out[0] = right[0]; out[1] = right[1]; out[2] = right[2]; out[3] = 0;
      out[4] = up[0]; out[5] = up[1]; out[6] = up[2]; out[7] = 0;
      out[8] = fwd[0]; out[9] = fwd[1]; out[10] = fwd[2]; out[11] = 0;
      out[12] = pos[0]; out[13] = pos[1]; out[14] = pos[2]; out[15] = 1;
      return out;
    },
    transformPoint: function (m, p) {
      var x = p[0], y = p[1], z = p[2];
      var w = m[3] * x + m[7] * y + m[11] * z + m[15];
      if (w === 0) w = 1;
      return [
        (m[0] * x + m[4] * y + m[8] * z + m[12]) / w,
        (m[1] * x + m[5] * y + m[9] * z + m[13]) / w,
        (m[2] * x + m[6] * y + m[10] * z + m[14]) / w
      ];
    },
    invert: function (m, out) {
      var a00 = m[0], a01 = m[1], a02 = m[2], a03 = m[3],
          a10 = m[4], a11 = m[5], a12 = m[6], a13 = m[7],
          a20 = m[8], a21 = m[9], a22 = m[10], a23 = m[11],
          a30 = m[12], a31 = m[13], a32 = m[14], a33 = m[15];
      var b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10,
          b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12,
          b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30,
          b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
      var det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
      if (!det) return null;
      det = 1 / det;
      var r = new Float32Array(16);
      r[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
      r[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
      r[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
      r[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
      r[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
      r[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
      r[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
      r[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
      r[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
      r[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
      r[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
      r[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
      r[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
      r[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
      r[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
      r[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
      out = o(out);
      out.set(r);
      return out;
    }
  };
  SQ.m4 = m4;

  SQ.ease = {
    inOutCubic: function (t) {
      t = clamp(t, 0, 1);
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    },
    outCubic: function (t) { t = clamp(t, 0, 1); return 1 - Math.pow(1 - t, 3); },
    inCubic: function (t) { t = clamp(t, 0, 1); return t * t * t; },
    outBack: function (t) {
      t = clamp(t, 0, 1);
      var c1 = 1.70158, c3 = c1 + 1, u = t - 1;
      return 1 + c3 * u * u * u + c1 * u * u;
    },
    smooth: function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
  };

  SQ.rng = function (seed) {
    var a = (seed | 0) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  function ihash(n) {
    n = n | 0;
    n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
    n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
    n ^= n >>> 16;
    return n >>> 0;
  }
  SQ.hash01 = function (n) {
    // 실수도 받도록 정수부와 소수부를 섞는다
    var i = Math.floor(n), f = n - i;
    var h = ihash(i);
    if (f !== 0) h = ihash(h ^ ((f * 4294967296) | 0));
    return h / 4294967296;
  };
  SQ.noise2 = function (x, y) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    function h(a, b) { return ihash(Math.imul(a, 374761393) + Math.imul(b, 668265263)) / 4294967296; }
    var a = h(xi, yi), b = h(xi + 1, yi), c = h(xi, yi + 1), d = h(xi + 1, yi + 1);
    return lerp(lerp(a, b, u), lerp(c, d, u), v);
  };
})();
