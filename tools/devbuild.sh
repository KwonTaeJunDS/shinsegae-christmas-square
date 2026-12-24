#!/usr/bin/env bash
# 병렬 개발용 개인 빌드.
# 사용: bash tools/devbuild.sh <이름>   ->   tools/_dev_<이름>/out.html
# src 를 통째로 복사한 뒤, 구문 검사에 실패한 파일(다른 개발자가 작업 중인 파일)은 빼고 빌드한다.
set -u
cd "$(dirname "$0")/.."
N="${1:?이름이 필요합니다}"
D="tools/_dev_$N"
mkdir -p "$D/src"
rm -f "$D"/src/*
cp src/*.js src/*.css src/index.template.html "$D/src/" 2>/dev/null
for f in "$D"/src/*.js; do
  node --check "$f" 2>/dev/null || { echo "제외(구문 오류): $(basename "$f")"; rm -f "$f"; }
done
node tools/build.mjs --src "$D/src" --out "$D/out.html" | tail -2
