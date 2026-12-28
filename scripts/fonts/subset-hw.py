#!/usr/bin/env python3
"""손글씨 글꼴 서브셋 만들기 (#103, 키트 2절 R8 — 쓰는 글자만 잘라 직접 호스팅).

사용: python3 scripts/fonts/subset-hw.py <NanumPenScript-Regular.ttf 경로>
원본: https://github.com/google/fonts/raw/main/ofl/nanumpenscript/NanumPenScript-Regular.ttf
      sha256 6f0d1ab29c7894010dc88831fb7a0a51edb79136e450344183de5b1a8b52bd43 (2026-12-28 받음)
필요: pip install fonttools brotli

OFL 3조: 수정본(서브셋)은 예약 글꼴 이름(Nanum…)을 쓸 수 없다 → 글꼴 안 이름을 "MIRU Hand"로 바꾼다.
만드는 것: apps/client/app/fonts/miru-hand-subset.woff2(Next가 _next/static/media로 내보내 캐시됨),
         apps/client/fonts/hw-glyphs.txt(1줄: woff2 sha256, 2줄: 실제로 든 글자 — 시험이 둘 다 본다)
"""
import hashlib
import sys
from pathlib import Path

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[2]
CLIENT = ROOT / "apps/client"
SHA256 = "6f0d1ab29c7894010dc88831fb7a0a51edb79136e450344183de5b1a8b52bd43"
FAMILY = "MIRU Hand"

src = Path(sys.argv[1])
if hashlib.sha256(src.read_bytes()).hexdigest() != SHA256:
    sys.exit("원본 글꼴 해시가 다르다 — 위 주소의 파일인지 확인한다")

lines = (CLIENT / "fonts/hw-text.txt").read_text(encoding="utf-8").splitlines()
text = "".join(l for l in lines if not l.startswith("#"))
chars = sorted({c for c in text if not c.isspace()} | {" "})

font = TTFont(src)
opts = subset.Options()
opts.flavor = "woff2"
opts.layout_features = ["*"]
opts.name_IDs = ["*"]
opts.drop_tables += ["DSIG"]
sub = subset.Subsetter(opts)
sub.populate(text="".join(chars))
sub.subset(font)

# 이름 표: 예약 이름을 지우고 MIRU Hand로 (OFL 3조). 저작권·라이선스 줄(0·13·14)은 그대로 둔다.
name = font["name"]
for rec in list(name.names):
    if rec.nameID in (1, 3, 4, 6, 16, 17, 21, 22):
        name.removeNames(nameID=rec.nameID)
for nid, value in {1: FAMILY, 2: "Regular", 3: f"{FAMILY} Regular subset", 4: f"{FAMILY} Regular", 6: "MIRUHand-Regular"}.items():
    name.setName(value, nid, 3, 1, 0x409)
    name.setName(value, nid, 1, 0, 0)

out = CLIENT / "app/fonts/miru-hand-subset.woff2"
out.parent.mkdir(parents=True, exist_ok=True)
font.flavor = "woff2"
font.save(out)

covered = "".join(sorted(chr(c) for c in font.getBestCmap()))
digest = hashlib.sha256(out.read_bytes()).hexdigest()
(CLIENT / "fonts/hw-glyphs.txt").write_text(f"sha256:{digest}\n{covered.strip()}\n", encoding="utf-8")
missing = [c for c in chars if c.strip() and c not in covered]
print(f"{out.relative_to(ROOT)} {out.stat().st_size} bytes, 글자 {len(covered)}개")
if missing:
    sys.exit(f"원본 글꼴에 없는 글자: {''.join(missing)} → 키트 글꼴로 보인다. hw-text.txt를 고친다")
