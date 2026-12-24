#!/usr/bin/env bash
# M4 확인용: 개인 빌드를 만들고 기본 시점(거리 110) 캡처를 찍어 통계를 한 줄씩 보여 준다.
# 사용: bash tools/m4check.sh <이름> ["2.2 4.5 9 15.5 22.8 24.5"] [추가 해시, 예: "&yaw=30"]
# 결과: shots/<이름>_t<시각>.png (2200x1330). 이름이 main 이면 루트 index.html 을 쓴다(빌드하지 않음).
set -u
cd "$(dirname "$0")/.."
N="${1:?이름이 필요합니다}"; TIMES="${2:-9 24.5}"; EXTRA="${3:-}"
if [ "$N" = "main" ]; then HTML="index.html"; else bash tools/devbuild.sh "$N" || exit 1; HTML="tools/_dev_$N/out.html"; fi
SHOTS=""
for t in $TIMES; do tag="${t//./}"; SHOTS="$SHOTS;t=$t&hud=0$EXTRA=>shots/${N}_t${tag}.png"; done
node tools/shot.mjs --file "$HTML" --size 2200x1330 --wait 500 --shots "${SHOTS#;}" 2>&1 | node -e '
let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s.match(/\{"[^\n]*\}\s*$/m)[0]);
console.log("errors",JSON.stringify(j.errors));
j.shots.forEach(x=>{const st=x.stats||{};console.log(x.png,"| glyphs",st.glyphsTotal,"drawn",st.glyphsSubmitted,"| overflow",st.overflow,"| err",st.errors,JSON.stringify(st.errorLog||[]).slice(0,200),"| fps",st.fps);});
}catch(e){console.log(s.slice(-1500));}})'
