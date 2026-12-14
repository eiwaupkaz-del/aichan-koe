#!/bin/bash
# 愛ちゃんの耳（aichan-ear.app）を組み立てる。使い方：bash build.sh <置くフォルダ>
# 組み立て直すと署名が変わり、音の許可をもう一度聞かれることがある（いつもは組み立てたものを写す）
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$1/aichan-ear.app"
[ -e "$OUT" ] && { echo "×：もうあります：$OUT"; exit 1; }
mkdir -p "$OUT/Contents/MacOS"
cp "$HERE/Info.plist" "$OUT/Contents/Info.plist"
swiftc -O -target arm64-apple-macosx14.4 -o "$OUT/Contents/MacOS/aichan-ear" "$HERE/ear.swift"
xattr -cr "$OUT"
codesign --force --sign - --identifier local.aichan-koe.ear "$OUT"
codesign --verify --strict "$OUT" && echo "○：$OUT"
