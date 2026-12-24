# 글자로 지은 3D 신세계스퀘어

아스키 글자만으로 그린 크리스마스 미디어 파사드입니다. 라이브러리 없이 WebGL2로 만들었고, 산출물은 `index.html` 파일 하나입니다. 개인 작업이며 신세계와는 관계가 없습니다.

![Merry Christmas](shots/m4_t245.png)
![기차 장면](shots/m4_t155.png)

## 실행

`index.html`을 Chrome에서 열고 `Space`를 누릅니다.

Windows에서는 쇼 창을 따로 띄워 자동 재생할 수 있습니다(Node 22 이상, Chrome 또는 Edge).

```powershell
npm start
```

## 조작

| 입력 | 동작 |
|---|---|
| `Space` | 시작, 일시정지 |
| `R` | 다시 재생 |
| `H` | 코드 패널과 수치 표시 전환 |
| 마우스 끌기 | 시점 이동 |
| 휠 | 확대 |

## 빌드

`src/`를 고친 뒤 다시 만듭니다.

```powershell
npm run build
```

설계 문서는 [PRD.md](PRD.md), 구현 기록은 [PLAN.md](PLAN.md)에 있습니다.

## 글꼴

JetBrains Mono와 Great Vibes를 SIL Open Font License 1.1에 따라 포함했습니다. 라이선스 원문은 `assets/fonts/`에 있습니다.
