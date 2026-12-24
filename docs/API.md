# 렌더러 API (W0c: 03_gl, 04_atlas, 05_renderer, 06_builders)

단위 m, Y 위, 오른손. 색은 모두 0~1 rgb 배열(sRGB 값 그대로, 선형 변환 없음, `SQ.cfg.PAL.rgb`). 행렬은 열 우선 Float32Array.

## 렌더러
```js
const R = SQ.createRenderer(canvas);   // 글꼴 SQMono 가 로드된 뒤에 부른다. 안에서 아틀라스를 만든다. WebGL2 없으면 throw
const size = R.resize(cssW, cssH, dpr); // -> {width, height} 실제 버퍼 크기. 렌더 타깃을 다시 만든다. 투영 비율은 이 값으로
R.render({ view, proj, eye, T, tau, state });
R.stats   // { glyphsTotal(모든 층 커밋 수), glyphsSubmitted(실제 그린 수), overflow(동적 층 초과분 합), drawCalls }
R.fogDensity  // 기본 1/320. 층별 배율은 층 옵션 fog
```
- `state` 필드 기본값: `buildY` 매우 큼, `ledPower` 1, `ledDim` 1, `ledSweepY` 무한대. 모듈은 `ctx.state` 를 그대로 넘긴다.
- `state.scene === 'idle'`(대기 화면)이면 헐을 그리지 않고 글자는 `SNOW`, `TWINKLE` 종류만 보인다. 해시 `#t=0` 은 `idle` 이 아니라 첫 쇼 프레임이다.
- `dpr` 는 `SQ.cfg.DPR_MAX`, 총 픽셀은 `MAX_PIXELS` 로 제한된다. 컨텍스트: antialias 끔, alpha 끔.
- 블룸은 `SQ.cfg.BLOOM.enabled` 를 매 프레임 읽는다(`strength, threshold, passes` 도). `scale`(블룸 해상도 비율, 0.25 면 ¼ 해상도)은 매 프레임 확인하고 바뀌면 블룸 타깃을 다시 만든다. `passes` 는 가로+세로 쌍의 수(1~2 도 된다). FBO 가 불완전하면 자동으로 꺼진다.
- 글자는 투영 높이가 1.5px 아래로 내려가면 서서히 투명해진다(0.5px 에서 0). `SNOW` 는 카메라 거리 14m 에서 불투명, 5m 에서 투명하다.
- 화면 효과: 거리 안개(멀수록 어둡고 푸르게, 색 `PAL.fog`), 가산 층은 거리에 따라 약하게 감쇠.

## 글자 층 `R.createLayer(opts)`
| 옵션 | 기본 | 뜻 |
|---|---|---|
| `name`, `order` | 'layer', 0 | 그리는 순서(작은 것이 먼저). `SQ.cfg.ORDER` 참고 |
| `mode` | 'surface' | `surface`: 법선·up 으로 놓인 쿼드, 뒷면 버림, 극각 `|n·v|` 가 작으면 흐려짐. `billboard`: 카메라를 봄 |
| `blend` | 'alpha' | `alpha`(프리멀티플라이드), `add`(불빛·반짝임) |
| `space` | 'world' | `object` 면 `setMatrix(m4)` 로 이동. world 도 행렬이 먹히지만 쓰지 않는다 |
| `dynamic`, `capacity` | false, 1024 | 동적 층은 용량 고정(초과분은 버리고 `overflow` 로 셈). 정적 층은 commit 전까지 자동 확장 |
| `assemble` | false | 조립 연출(아래) |
| `led` | false | 밝기 × `ledPower × ledDim`(최종 출력에 한 번만 곱함, 발광 포함), `ledSweepY` 보다 높은 글자는 어둡다. 꺼진 글자는 투명. 훑는 선 앞의 섬광은 배율에 더해지는 별도 분 |
| `fog` | 1 | 안개 배율. 하늘 층은 0.3 이하 권장 |

```js
L.add({ p, n, up, ch, size, color, glow, kind, a, arrive })  // -> true / false(동적 층 초과)
L.commit();  L.clear();  L.setMatrix(m4);  L.visible = true;  L.gain = 1;  L.count
```
- `p`: **글자 중심**. `n`: 앞면 법선(surface, 기본 +Z). `up`: 글자 위쪽(기본: 법선과 Y 로 계산, 바닥을 보는 글자는 −Z). 글자는 `cross(up, n)` 방향으로 읽힌다(바깥에서 볼 때 왼쪽→오른쪽).
- `ch`: 문자 하나. ASCII 32~126 과 `·`(U+00B7) 만 있고 나머지는 `?`. `size`: 글자 높이(m, 기본 0.85), 폭은 0.6배. 글자는 상자 높이의 약 73% 가 대문자 높이.
- `color`: `[r,g,b]` 또는 `[r,g,b,알파]`. `glow`: 블룸 세기 배율(0 이면 번지지 않음). `gain`: 층 전체 알파 배율.
- `commit()` 전에는 보이지 않는다. 동적 층은 `clear → add → commit` 을 같은 프레임 `render` 전에 끝낸다. 안 부르면 이전 내용 유지.
- 층 단위로 절두체 밖이면 그리지 않는다(경계구는 commit 때 계산, 물체 행렬 반영). `glyphsSubmitted` 가 `glyphsTotal` 보다 작을 수 있다.

### 종류 `SQ.K` 와 매개변수 `a = [a0,a1,a2,a3]`
| 종류 | a0 | a1 | a2 | 시계 |
|---|---|---|---|---|
| `STATIC` | - | - | - | - |
| `WINDOW` | 켜지는 T | 반짝임 위상 | 꺼진 밝기(0~1) | T(켜짐), tau(미세 반짝) |
| `SNOW` | 시드(0~1) | 낙하 속도(m/s) | 흔들림 폭(m) | tau. `y = mod(p.y − a1·tau, 70)` 으로 0~70 되감김, 위아래 가장자리 페이드. p.y 는 시작 높이 |
| `TWINKLE` | 위상(0~1) | 속도(Hz) | - | tau. 밝기 0.25~1 |
| `REVEAL` | 나타나는 T | 섬광 길이(s) | 광택 위상 | T. a0 전에는 안 보임, 직후 흰 섬광 |

### 조립 `assemble`
- 글자별 `arrive`(도착 T) 가 있으면: 도착 0.9초 전부터 집 위치 +30m 에서 흰색으로 흔들리며 낙하, 도착 후 0.2초 번쩍, 이후 제 색. 그 전에는 안 보임. `arrive` 를 안 주면 즉시 보인다.
- `SQ.fill.*` 와 `SQ.text.line` 은 층이 `assemble` 이면 `SQ.assemble.arrive(y, 0, prio, rnd)` 로 `arrive` 를 자동 계산한다(`prio` 옵션/선택값 사용).
- 도착은 T 기준이라 되감겨도 맞다. 낙하의 흔들림은 tau.

## 헐 `R.createHull({ name, space, assemble })`
색을 쓰지 않고 깊이만 쓴다(양면, 면 방향 무관). 글자 쿼드가 뒤로 숨는 것을 만든다. 글자 면과 같은 면에 놓으면 된다(글자가 0.06 앞으로 뜨고 헐에 폴리곤 오프셋이 있다).
```js
Hh.box(min, max);  Hh.quad(a,b,c,d);  Hh.prism(polyXZ, y0, y1);  // 단순 다각형(오목 가능), 옆면+위아래 덮개
Hh.poly(points3d);  // 평면 다각형(귀 자르기)
Hh.facadeWall(s0, s1, y0, y1, offset);  // 파사드 곡선을 따라 0.5m 분할, offset 은 바깥 +
Hh.tris(f32);  Hh.commit();  Hh.setMatrix(m4);  Hh.visible = true;
```
- `assemble: true` 면 **조각 단위로** 월드 y > `state.buildY` 인 부분을 버린다. 헐은 여러 번 추가한 뒤 `commit()` 한다.
- 개구부는 "헐을 안 만드는 것"이다. 1층 띠와 상부 띠 헐만 만들고 그 사이를 비워 둔다.

## 도우미 (06_builders)
```js
SQ.fill.grid(L, { origin, uAxis, vAxis, uLen, vLen, cell, du, dv, jitter, seed, n, pick, ch, color, glow, kind, a, prio, arrive })
SQ.fill.facade(L, { s0, s1, y0, y1, offset, cell, du, dv, jitter, seed, pick, ...같은 기본값 })
SQ.text.line(L, 'STR', { origin, right, up, size, spacing, align:'left'|'center'|'right', n, color, glow, kind, a, prio, arrive }) // -> {count, width}
```
- `cell` = 글자 높이. 칸 간격은 가로 `du = cell×0.62`, 세로 `dv = cell`(옵션으로 덮어씀). 글자 중심은 `origin + u·(i+0.5)du + v·(j+0.5)dv`. 법선은 `cross(uAxis, vAxis)`(grid), 파사드 바깥 법선(facade). grid 의 `up` 은 `vAxis`.
- `pick(info)`: `info = {i, j, x, y, z, fu, fv, rnd}`(facade 는 `s` 도). 반환 `null`(건너뜀), 문자 하나, 또는 `{ch,color,glow,kind,a,size,arrive,prio,n,up}`. info 객체는 재사용되니 보관하지 말 것.
- `text.line` 의 `origin` 은 첫 글자 왼쪽 변의 세로 중앙(align 이 center/right 면 줄 중앙/오른쪽 끝). 공백은 건너뜀.
- `SQ.geo.{box, quad, prism, poly, facadeWall, triangulate}`(sink 에 삼각형을 흘림), `SQ.gl.sSplit(s0,s1,step)`, `SQ.atlas.index(ch)`.

## 주의점
- `createRenderer` 는 `SQMono` 로드 뒤에. 아니면 monospace 로 그려져 모양이 달라진다(콘솔 경고).
- 표면 글자는 앞면(`n·v>0`)만 보인다. 면의 바깥 법선을 정확히 줄 것. 실내 벽 글자는 안쪽 법선.
- 알파 층 순서가 시점에 따라 어긋날 수 있다(층 단위 정렬, 글자 단위 아님). 헐로 가림을 해결할 것.
- 눈(SNOW) 층은 위치가 시간으로 움직이므로 로컬 경계에 y 0~70 과 x/z 흔들림(a2)을 합친다(다른 글자의 범위를 덮어쓰지 않는다). 경계구는 로컬에서 만든 뒤 행렬을 적용하고, 글자 크기, 띄움, 조립 낙하 여유(+31m)는 변환 뒤 월드에서 더한다.
- 동적 층은 용량을 넉넉히. 정적 층 용량 부족은 자동 확장되지만 commit 마다 GPU 버퍼를 다시 올린다.
- API 사용 예는 `src/_50_demo.js`(빌드에서 제외되는 판정 컷 모듈). 해시 `stress=1` 이면 3만 글자 층을 추가한다.
- 검증 도구: `bash tools/devbuild.sh <이름>` 으로 `tools/_dev_<이름>/out.html` 을 만들고 `node tools/shot.mjs --file <그 파일> --shots "t=9&yaw=70=>shots/a.png"`. 해시 `t,yaw,pitch,dist,tau,hud,mods`.

## ASCII 도우미 (06_builders, X1)
```js
SQ.ascii.RAMP  // ' .:-=+*#%@' 어두움→밝음.  SQ.ascii.ramp(v 0..1) -> 글자(공백이면 호출자가 건너뜀).  SQ.ascii.from(set, rnd 0..1) -> set 중 한 글자
SQ.text.block(L, 'SHINSEGAE', { font:'5x7'|'5x5'|'3x5', cell, cellW, gap, origin, right, up, n, align, fill, place, color, glow, kind, a, arrive, prio, seed }) // -> {count,width,height,cols,rows}
SQ.text.blockSize('STR', { font, cell, cellW, gap }) // -> {width,height,cols,rows}  (놓지 않고 크기만)
```
- 도트 글꼴 간판: 점 하나가 `cell`(칸 높이 m) 크기의 작은 글자. 칸 너비 `cellW` 기본 `cell×0.6`, 글자 사이 빈 열 `gap` 기본 1. 칸 수: 5x7=글자당 5×7, 5x5=5×5, 3x5=3×5(+gap열). 총 열 = 글자수×(폭+gap)−gap. `origin` 은 글줄 왼쪽 변의 세로 중앙(align center/right 면 줄 중앙/오른쪽 끝).
- 문자: A~Z(소문자는 대문자로), 0~9, 공백, `' - . ! &`. 그 밖은 건너뜀. 공백도 한 글자 폭을 차지한다.
- `fill`: `'self'`(기본, 그 글자 자신) | 문자열(그중 무작위) | `function({ch,col,row,i,rnd})` -> 문자 / `{ch,color,glow,...}` / `null`(건너뜀). info 는 재사용된다.
- `place(u, v)`(u: 글줄 왼쪽 끝에서 오른쪽 m, v: 글줄 아래에서 위 m) -> `{p:[x,y,z], n:[x,y,z], up?}` 를 주면 `origin/right/up` 대신 쓴다. 곡면 간판: `var p=SQ.facade.point(s0+u); return {p:[p.x+p.nx*off, y0+v, p.z+p.nz*off], n:[p.nx,0,p.nz]}`.
