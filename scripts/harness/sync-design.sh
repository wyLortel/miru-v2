#!/bin/sh
# 설계 원본(로컬 .design → ~/Desktop/MIRU_설계)의 디자인 재료를 docs/design/ 으로 다시 복사한다.
# 왜: 공개 저장소에는 설계 폴더 전체를 올리지 않지만(D-070-3), 화면을 만들 정답 그림은 어디서든 보여야 한다(D-070-4).
# 빼는 것: 옛판(_옛판_D049), 중복 PDF, 캡처 작업 스크립트. 복사 뒤 harness:check(비밀값)로 확인한다.
set -eu
ROOT=$(git rev-parse --show-toplevel)
S="$ROOT/.design/01_외부설계"
D="$ROOT/docs/design"
[ -d "$S/디자인" ] || { echo ".design 링크가 없어요: ln -s ~/Desktop/MIRU_설계 .design"; exit 1; }

rsync -a --exclude .DS_Store "$S/디자인/tokens.css" "$S/디자인/kit.html" "$D/"
cp "$S/디자인/D-068_디자인_변경_메모.md" "$D/D-068_design_change_memo.md"
cp "$S/디자인/화면_고칠목록_2회차.md" "$D/screen_fix_list_round2.md"
rsync -a --delete --exclude .DS_Store "$S/디자인/app/" "$D/app/"
rsync -a --delete --exclude .DS_Store --exclude _review_sc15 --exclude '*.mjs' --exclude 'jobs*.json' "$S/디자인/captures/" "$D/captures/"
rsync -a --delete --exclude .DS_Store "$S/디자인/원본_프로토타입_쪽/" "$D/prototype-pages/"
rsync -a --delete --exclude .DS_Store "$S/prototypes/" "$D/roadmap-prototypes/"

node "$ROOT/scripts/harness/check.mjs" secrets
echo "디자인 재료를 다시 복사했어요. docs/design/README.md의 캡처 표가 맞는지 확인하세요(captures/list.json 기준)."
