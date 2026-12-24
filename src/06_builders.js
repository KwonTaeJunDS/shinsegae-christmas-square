/*
 * 06_builders.js  --  헐 기하 생성기(SQ.geo), 글자 채우기(SQ.fill), 글줄(SQ.text)
 * 사용법과 옵션은 docs/API.md.
 */
(function () {
  'use strict';
  var SQ = (window.SQ = window.SQ || {});
  var v3 = SQ.v3, G = SQ.cfg.G;

  // ---------------------------------------------------------------- 헐 기하 (sink.tri 에 삼각형을 흘려 넣는다)
  function quad(a, b, c, d, s) {
    s.tri(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    s.tri(a[0], a[1], a[2], c[0], c[1], c[2], d[0], d[1], d[2]);
  }
  function inTri(p, a, b, c) {
    var d1 = (p[0] - b[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (p[1] - b[1]);
    var d2 = (p[0] - c[0]) * (b[1] - c[1]) - (b[0] - c[0]) * (p[1] - c[1]);
    var d3 = (p[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (p[1] - a[1]);
    var neg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9, pos = d1 > 1e-9 || d2 > 1e-9 || d3 > 1e-9;
    return !(neg && pos);
  }
  // 귀 자르기. pts: [[x,y],...] 임의 방향의 단순 다각형. 반환: 인덱스 3개씩
  function triangulate(pts) {
    var n = pts.length, idx = [], out = [], i, area = 0, j;
    if (n < 3) return out;
    for (i = 0; i < n; i++) { idx.push(i); j = (i + 1) % n; area += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1]; }
    if (area < 0) idx.reverse();
    var guard = 0;
    while (idx.length > 3 && guard++ < 100000) {
      var m = idx.length, found = false;
      for (i = 0; i < m && !found; i++) {
        var i0 = idx[(i + m - 1) % m], i1 = idx[i], i2 = idx[(i + 1) % m];
        var a = pts[i0], b = pts[i1], c = pts[i2];
        if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 1e-12) continue;
        var ok = true, k;
        for (j = 0; j < m; j++) {
          k = idx[j];
          if (k === i0 || k === i1 || k === i2) continue;
          if (inTri(pts[k], a, b, c)) { ok = false; break; }
        }
        if (!ok) continue;
        out.push(i0, i1, i2); idx.splice(i, 1); found = true;
      }
      if (!found) { out.push(idx[0], idx[1], idx[2]); idx.splice(1, 1); }
    }
    if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
    return out;
  }

  var geo = (SQ.geo = {
    triangulate: triangulate,
    quad: quad,
    box: function (mn, mx, s) {
      var x0 = mn[0], y0 = mn[1], z0 = mn[2], x1 = mx[0], y1 = mx[1], z1 = mx[2];
      quad([x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], s);
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], s);
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], s);
      quad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], s);
      quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], s);
      quad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], s);
    },
    prism: function (poly, y0, y1, s) {
      var n = poly.length, i, a, b;
      for (i = 0; i < n; i++) {
        a = poly[i]; b = poly[(i + 1) % n];
        quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], s);
      }
      var t = triangulate(poly), k, p, q, r;
      for (k = 0; k < t.length; k += 3) {
        p = poly[t[k]]; q = poly[t[k + 1]]; r = poly[t[k + 2]];
        s.tri(p[0], y1, p[1], q[0], y1, q[1], r[0], y1, r[1]);
        s.tri(p[0], y0, p[1], q[0], y0, q[1], r[0], y0, r[1]);
      }
    },
    poly: function (pts, s) {
      var n = pts.length, nx = 0, ny = 0, nz = 0, i, j, a, b;
      for (i = 0; i < n; i++) { // Newell 법선
        a = pts[i]; b = pts[(i + 1) % n];
        nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
      }
      var ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), p2 = [];
      for (i = 0; i < n; i++) {
        a = pts[i];
        p2.push(ay >= ax && ay >= az ? [a[0], a[2]] : (ax >= az ? [a[1], a[2]] : [a[0], a[1]]));
      }
      var t = triangulate(p2), k;
      for (k = 0; k < t.length; k += 3) {
        a = pts[t[k]]; b = pts[t[k + 1]]; j = pts[t[k + 2]];
        s.tri(a[0], a[1], a[2], b[0], b[1], b[2], j[0], j[1], j[2]);
      }
    },
    facadeWall: function (s0, s1, y0, y1, off, s) {
      var ss = SQ.gl.sSplit(s0, s1, 0.5), i, p, q;
      p = SQ.facade.offset(ss[0], off);
      for (i = 1; i < ss.length; i++) {
        q = SQ.facade.offset(ss[i], off);
        quad([p.x, y0, p.z], [q.x, y0, q.z], [q.x, y1, q.z], [p.x, y1, p.z], s);
        p = q;
      }
    }
  });

  // ---------------------------------------------------------------- 채우기
  // 한 칸의 결과(pick 반환값 또는 기본값)를 합쳐 L.add 로 보낸다.
  var scratch = { p: [0, 0, 0], n: null, up: null, ch: '#', size: 0.85, color: null, glow: 0, kind: 0, a: null, arrive: undefined };
  function emit(L, o, spec, x, y, z, n, up, rnd, size) {
    var g = scratch, prio;
    g.p[0] = x; g.p[1] = y; g.p[2] = z;
    g.n = spec.n || n; g.up = spec.up || up;
    g.ch = spec.ch !== undefined ? spec.ch : (o.ch !== undefined ? o.ch : '#');
    g.size = spec.size !== undefined ? spec.size : size;
    g.color = spec.color || o.color || null;
    g.glow = spec.glow !== undefined ? spec.glow : (o.glow || 0);
    g.kind = spec.kind !== undefined ? spec.kind : (o.kind || 0);
    g.a = spec.a || o.a || null;
    g.arrive = spec.arrive !== undefined ? spec.arrive : o.arrive;
    if (g.arrive === undefined && L.assemble) {
      prio = spec.prio !== undefined ? spec.prio : o.prio;
      g.arrive = SQ.assemble.arrive(y, 0, !!prio, rnd);
    }
    return L.add(g);
  }
  function resolve(r, spec) {  // pick 반환값 -> spec 객체 (null 이면 건너뜀)
    if (!r) return null;
    if (typeof r === 'string') { spec.ch = r; return spec; }
    return r;
  }
  var EMPTY = {};
  var info = { i: 0, j: 0, x: 0, y: 0, z: 0, s: 0, fu: 0, fv: 0, rnd: 0 };

  SQ.fill = {
    /**
     * 직사각형 격자 채우기. 글자 중심은 origin + u*(i+0.5)*du + v*(j+0.5)*dv.
     * o: origin, uAxis, vAxis (정규화 안 해도 됨), uLen, vLen, cell(글자 높이), du, dv, jitter(0~1), seed, n(덮어쓰기),
     *    pick(info) -> null | 'c' | {ch,color,glow,kind,a,size,arrive,prio,n,up}, 그리고 기본값 ch,color,glow,kind,a,prio,arrive
     */
    grid: function (L, o) {
      var u = v3.norm(o.uAxis), v = v3.norm(o.vAxis), size = o.cell || o.size || G.building;
      var du = o.du || size * 0.62, dv = o.dv || size;
      var nu = Math.max(0, Math.floor(o.uLen / du + 1e-6)), nv = Math.max(0, Math.floor(o.vLen / dv + 1e-6));
      var n = o.n || v3.norm(v3.cross(u, v)), rng = SQ.rng(o.seed === undefined ? 1 : o.seed), jit = o.jitter || 0;
      var i, j, a, b, x, y, z, r, spec, added = 0, ju, jv;
      for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
        a = (i + 0.5) * du; b = (j + 0.5) * dv;
        r = rng();
        if (jit) { ju = (rng() - 0.5) * jit * du; jv = (rng() - 0.5) * jit * dv; a += ju; b += jv; }
        x = o.origin[0] + u[0] * a + v[0] * b; y = o.origin[1] + u[1] * a + v[1] * b; z = o.origin[2] + u[2] * a + v[2] * b;
        if (o.pick) {
          info.i = i; info.j = j; info.x = x; info.y = y; info.z = z; info.fu = (i + 0.5) / nu; info.fv = (j + 0.5) / nv; info.rnd = r;
          spec = resolve(o.pick(info), {});
          if (!spec) continue;
        } else spec = EMPTY;
        if (emit(L, o, spec, x, y, z, n, v, r, size)) added++;
      }
      return added;
    },
    /**
     * 파사드 곡선을 따라 채우기. s0~s1 구간, y0~y1 높이, offset = 바깥으로 민 거리. 나머지는 grid 와 같다.
     * pick 의 info 에 s, nx/nz 대신 x,y,z,s,i,j,fu,fv,rnd.
     */
    facade: function (L, o) {
      var size = o.cell || o.size || G.building, du = o.du || size * 0.62, dv = o.dv || size;
      var nu = Math.max(0, Math.floor((o.s1 - o.s0) / du + 1e-6)), nv = Math.max(0, Math.floor((o.y1 - o.y0) / dv + 1e-6));
      var rng = SQ.rng(o.seed === undefined ? 1 : o.seed), jit = o.jitter || 0, off = o.offset || 0;
      var up = [0, 1, 0], nn = [0, 0, 0];
      var i, j, s, y, p, r, spec, added = 0;
      for (i = 0; i < nu; i++) {
        s = o.s0 + (i + 0.5) * du;
        p = SQ.facade.point(s);
        nn[0] = p.nx; nn[2] = p.nz;
        for (j = 0; j < nv; j++) {
          r = rng();
          y = o.y0 + (j + 0.5) * dv;
          if (jit) y += (rng() - 0.5) * jit * dv;
          if (o.pick) {
            info.i = i; info.j = j; info.s = s; info.y = y; info.x = p.x + p.nx * off; info.z = p.z + p.nz * off;
            info.fu = (i + 0.5) / nu; info.fv = (j + 0.5) / nv; info.rnd = r;
            spec = resolve(o.pick(info), {});
            if (!spec) continue;
          } else spec = EMPTY;
          if (emit(L, o, spec, p.x + p.nx * off, y, p.z + p.nz * off, nn, up, r, size)) added++;
        }
      }
      return added;
    }
  };

  /**
   * 글줄. origin = 첫 글자 왼쪽 변의 세로 중앙(align 'center' 면 줄 중앙, 'right' 면 줄 오른쪽 끝).
   * o: origin, right, up, size, spacing(글자 간격 배율, 기본 1), color, glow, kind, a, arrive, prio, align, n
   * 반환: { count, width }
   */
  SQ.text = {
    line: function (L, str, o) {
      var right = v3.norm(o.right || [1, 0, 0]), up = v3.norm(o.up || [0, 1, 0]);
      var size = o.size || G.mid, pitch = size * G.aspect * (o.spacing || 1);
      var n = o.n || v3.norm(v3.cross(right, up));
      var len = str.length, width = len * pitch, start = 0, i, c, x, y, z, cnt = 0, r = SQ.rng(7);
      if (o.align === 'center') start = -width / 2; else if (o.align === 'right') start = -width;
      for (i = 0; i < len; i++) {
        c = str.charAt(i);
        if (c === ' ') continue;
        x = o.origin[0] + right[0] * (start + (i + 0.5) * pitch);
        y = o.origin[1] + right[1] * (start + (i + 0.5) * pitch);
        z = o.origin[2] + right[2] * (start + (i + 0.5) * pitch);
        if (emit(L, o, { ch: c }, x, y, z, n, up, r(), size)) cnt++;
      }
      return { count: cnt, width: width };
    }
  };

  // ---------------------------------------------------------------- ASCII 도우미
  SQ.ascii = {
    RAMP: ' .:-=+*#%@',
    ramp: function (v) {
      var n = SQ.ascii.RAMP.length, k = Math.floor((v > 0 ? (v < 1 ? v : 1) : 0) * n);
      return SQ.ascii.RAMP.charAt(k >= n ? n - 1 : k);
    },
    from: function (set, rnd) {
      var k = Math.floor((rnd > 0 ? (rnd < 1 ? rnd : 1) : 0) * set.length);
      return set.charAt(k >= set.length ? set.length - 1 : k);
    }
  };

  // ---------------------------------------------------------------- 도트 글꼴 (손으로 다듬은 비트맵, '/' 가 행 구분)
  var FONT_SRC = {
    '5x7': {
      w: 5, h: 7,
      g: {
        A: '.###./#...#/#...#/#####/#...#/#...#/#...#', B: '####./#...#/#...#/####./#...#/#...#/####.',
        C: '.###./#...#/#..../#..../#..../#...#/.###.', D: '####./#...#/#...#/#...#/#...#/#...#/####.',
        E: '#####/#..../#..../####./#..../#..../#####', F: '#####/#..../#..../####./#..../#..../#....',
        G: '.###./#...#/#..../#.###/#...#/#...#/.###.', H: '#...#/#...#/#...#/#####/#...#/#...#/#...#',
        I: '.###./..#../..#../..#../..#../..#../.###.', J: '..###/...#./...#./...#./...#./#..#./.##..',
        K: '#...#/#..#./#.#../##.../#.#../#..#./#...#', L: '#..../#..../#..../#..../#..../#..../#####',
        M: '#...#/##.##/#.#.#/#.#.#/#...#/#...#/#...#', N: '#...#/##..#/##..#/#.#.#/#..##/#..##/#...#',
        O: '.###./#...#/#...#/#...#/#...#/#...#/.###.', P: '####./#...#/#...#/####./#..../#..../#....',
        Q: '.###./#...#/#...#/#...#/#.#.#/#..#./.##.#', R: '####./#...#/#...#/####./#.#../#..#./#...#',
        S: '.####/#..../#..../.###./....#/....#/####.', T: '#####/..#../..#../..#../..#../..#../..#..',
        U: '#...#/#...#/#...#/#...#/#...#/#...#/.###.', V: '#...#/#...#/#...#/#...#/#...#/.#.#./..#..',
        W: '#...#/#...#/#...#/#.#.#/#.#.#/##.##/#...#', X: '#...#/#...#/.#.#./..#../.#.#./#...#/#...#',
        Y: '#...#/#...#/.#.#./..#../..#../..#../..#..', Z: '#####/....#/...#./..#../.#.../#..../#####',
        '0': '.###./#...#/#..##/#.#.#/##..#/#...#/.###.', '1': '..#../.##../..#../..#../..#../..#../.###.',
        '2': '.###./#...#/....#/...#./..#../.#.../#####', '3': '####./....#/....#/.###./....#/....#/####.',
        '4': '...#./..##./.#.#./#..#./#####/...#./...#.', '5': '#####/#..../####./....#/....#/#...#/.###.',
        '6': '.###./#..../#..../####./#...#/#...#/.###.', '7': '#####/....#/...#./..#../.#.../.#.../.#...',
        '8': '.###./#...#/#...#/.###./#...#/#...#/.###.', '9': '.###./#...#/#...#/.####/....#/....#/.###.',
        "'": '..#../..#../.#.../...../...../...../.....', '-': '...../...../...../#####/...../...../.....',
        '.': '...../...../...../...../...../...../..#..', '!': '..#../..#../..#../..#../..#../...../..#..',
        '&': '.##../#..#./#.#../.#.../#.#.#/#..#./.##.#', ' ': '...../...../...../...../...../...../.....'
      }
    },
    '5x5': {
      w: 5, h: 5,
      g: {
        A: '.###./#...#/#####/#...#/#...#', B: '####./#...#/####./#...#/####.', C: '.####/#..../#..../#..../.####',
        D: '####./#...#/#...#/#...#/####.', E: '#####/#..../###../#..../#####', F: '#####/#..../###../#..../#....',
        G: '.####/#..../#..##/#...#/.###.', H: '#...#/#...#/#####/#...#/#...#', I: '#####/..#../..#../..#../#####',
        J: '..###/...#./...#./#..#./.##..', K: '#..#./#.#../##.../#.#../#..#.', L: '#..../#..../#..../#..../#####',
        M: '#...#/##.##/#.#.#/#...#/#...#', N: '#...#/##..#/#.#.#/#..##/#...#', O: '.###./#...#/#...#/#...#/.###.',
        P: '####./#...#/####./#..../#....', Q: '.###./#...#/#.#.#/#..#./.##.#', R: '####./#...#/####./#.#../#..##',
        S: '.####/#..../.###./....#/####.', T: '#####/..#../..#../..#../..#..', U: '#...#/#...#/#...#/#...#/.###.',
        V: '#...#/#...#/#...#/.#.#./..#..', W: '#...#/#...#/#.#.#/##.##/#...#', X: '#...#/.#.#./..#../.#.#./#...#',
        Y: '#...#/.#.#./..#../..#../..#..', Z: '#####/...#./..#../.#.../#####',
        '0': '.###./#..##/#.#.#/##..#/.###.', '1': '.##../..#../..#../..#../.###.', '2': '.###./#...#/..##./.#.../#####',
        '3': '####./....#/.###./....#/####.', '4': '#..#./#..#./#####/...#./...#.', '5': '#####/#..../####./....#/####.',
        '6': '.###./#..../####./#...#/.###.', '7': '#####/....#/...#./..#../..#..', '8': '.###./#...#/.###./#...#/.###.',
        '9': '.###./#...#/.####/....#/.###.',
        "'": '..#../..#../.#.../...../.....', '-': '...../...../#####/...../.....', '.': '...../...../...../...../..#..',
        '!': '..#../..#../..#../...../..#..', '&': '.##../#..#./.##.#/#..#./.##.#', ' ': '...../...../...../...../.....'
      }
    },
    '3x5': {
      w: 3, h: 5,
      g: {
        A: '.#./#.#/###/#.#/#.#', B: '##./#.#/##./#.#/##.', C: '.##/#../#../#../.##', D: '##./#.#/#.#/#.#/##.',
        E: '###/#../##./#../###', F: '###/#../##./#../#..', G: '.##/#../#.#/#.#/.##', H: '#.#/#.#/###/#.#/#.#',
        I: '###/.#./.#./.#./###', J: '..#/..#/..#/#.#/.#.', K: '#.#/#.#/##./#.#/#.#', L: '#../#../#../#../###',
        M: '#.#/###/###/#.#/#.#', N: '##./#.#/#.#/#.#/#.#', O: '.#./#.#/#.#/#.#/.#.', P: '##./#.#/##./#../#..',
        Q: '###/#.#/#.#/###/..#', R: '##./#.#/##./#.#/#.#', S: '.##/#../.#./..#/##.', T: '###/.#./.#./.#./.#.',
        U: '#.#/#.#/#.#/#.#/###', V: '#.#/#.#/#.#/#.#/.#.', W: '#.#/#.#/###/###/#.#', X: '#.#/#.#/.#./#.#/#.#',
        Y: '#.#/#.#/.#./.#./.#.', Z: '###/..#/.#./#../###',
        '0': '###/#.#/#.#/#.#/###', '1': '.#./##./.#./.#./###', '2': '##./..#/.#./#../###', '3': '##./..#/.#./..#/##.',
        '4': '#.#/#.#/###/..#/..#', '5': '###/#../##./..#/##.', '6': '.##/#../###/#.#/###', '7': '###/..#/.#./.#./.#.',
        '8': '###/#.#/###/#.#/###', '9': '###/#.#/###/..#/##.',
        "'": '.#./.#./#../.../...', '-': '.../.../###/.../...', '.': '.../.../.../.../.#.', '!': '.#./.#./.#./.../.#.',
        '&': '.#./#.#/.##/#.#/.##', ' ': '.../.../.../.../...'
      }
    }
  };
  var FONTS = {};
  (function () {
    var name, f, k, rows, r;
    for (name in FONT_SRC) {
      f = { w: FONT_SRC[name].w, h: FONT_SRC[name].h, g: {} };
      for (k in FONT_SRC[name].g) {
        rows = FONT_SRC[name].g[k].split('/');
        if (rows.length !== f.h) throw new Error('font ' + name + ' ' + k + ': 행 수');
        for (r = 0; r < rows.length; r++) if (rows[r].length !== f.w) throw new Error('font ' + name + ' ' + k + ': 열 수');
        f.g[k] = rows;
      }
      FONTS[name] = f;
    }
  })();

  function blockLayout(str, o) {
    var f = FONTS[o.font || '5x7'] || FONTS['5x7'], gap = o.gap === undefined ? 1 : o.gap;
    var cell = o.cell || 0.85, cellW = o.cellW || cell * G.aspect, len = str.length;
    var cols = len > 0 ? len * (f.w + gap) - gap : 0;
    return { f: f, gap: gap, cell: cell, cellW: cellW, cols: cols, rows: f.h, width: cols * cellW, height: f.h * cell };
  }

  var binfo = { ch: '', col: 0, row: 0, i: 0, rnd: 0 };
  var bscratch = {};
  // 도트 글꼴 간판. 점 하나가 작은 글자 하나. 자세한 뜻은 docs/API.md.
  // place(u, v) 를 주면 origin/right/up/align 은 쓰지 않는다. u, v 는 글줄 왼쪽 아래를 원점으로 한 칸 중심(m)이고 정렬은 호출자가 한다.
  SQ.text.block = function (L, str, o) {
    str = String(str).toUpperCase();
    var T = blockLayout(str, o), f = T.f, i, r, c, rows, ch, spec, cnt = 0, idx = 0, col, a, u, v, pl, x, y, z;
    var right = v3.norm(o.right || [1, 0, 0]), up = v3.norm(o.up || [0, 1, 0]);
    var nrm = o.n || v3.norm(v3.cross(right, up)), rng = SQ.rng(o.seed === undefined ? 7 : o.seed);
    var start = 0, fill = o.fill === undefined ? 'self' : o.fill;
    if (o.align === 'center') start = -T.width / 2; else if (o.align === 'right') start = -T.width;
    for (i = 0; i < str.length; i++) {
      rows = f.g[str.charAt(i)];
      if (!rows) continue;
      for (r = 0; r < f.h; r++) for (c = 0; c < f.w; c++) {
        if (rows[r].charAt(c) !== '#') continue;
        col = i * (f.w + T.gap) + c; ch = str.charAt(i);
        a = rng();
        if (fill === 'self') { bscratch.ch = ch; spec = bscratch; }
        else if (typeof fill === 'string') { bscratch.ch = SQ.ascii.from(fill, a); spec = bscratch; }
        else {
          binfo.ch = ch; binfo.col = col; binfo.row = r; binfo.i = idx; binfo.rnd = a;
          spec = resolve(fill(binfo), bscratch);
          if (!spec) continue;
          // 호출자가 돌려준 객체는 고치지 않는다 (공유 객체면 앞 글자가 남는다). ch 가 없으면 복사본에 넣는다
          if (spec.ch === undefined) { var tmp = {}, kk; for (kk in spec) tmp[kk] = spec[kk]; tmp.ch = ch; spec = tmp; }
        }
        idx++;
        u = start + (col + 0.5) * T.cellW;
        if (o.place) {
          v = (f.h - r - 0.5) * T.cell;
          pl = o.place(u - start, v);
          if (!pl) continue;
          if (emit(L, o, spec, pl.p[0], pl.p[1], pl.p[2], pl.n, pl.up || up, a, T.cell)) cnt++;
        } else {
          v = (f.h * 0.5 - r - 0.5) * T.cell;
          x = o.origin[0] + right[0] * u + up[0] * v; y = o.origin[1] + right[1] * u + up[1] * v; z = o.origin[2] + right[2] * u + up[2] * v;
          if (emit(L, o, spec, x, y, z, nrm, up, a, T.cell)) cnt++;
        }
      }
    }
    return { count: cnt, width: T.width, height: T.height, cols: T.cols, rows: T.rows };
  };
  SQ.text.blockSize = function (str, o) {
    var T = blockLayout(String(str).toUpperCase(), o || {});
    return { width: T.width, height: T.height, cols: T.cols, rows: T.rows };
  };
})();
