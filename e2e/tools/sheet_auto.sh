#!/usr/bin/env bash
# 項目表の写しとエビデンスの写しを新しく保つ（依頼者 2026-11-10。毎日18時ごろに依頼者が最新の項目表をダウンロードして差し替える運用）。
# Claude の使用量は使わない。
#   nohup tools/sheet_auto.sh [間隔の秒(既定300)] >> .runs/sheet_auto.log 2>&1 & disown
# 間隔ごとに:
#   1) tools/dev_auto_judge.py … 確定してよい合格（注記なし・正本と一致・画像あり）を review/dev_judged_ids.txt に足す
#   2) ~/Downloads の「結合試験項目表*.xlsx」（_E2E反映 を除く）のうち一番新しいものを元にする
#   3) 元が新しくなったとき（＝依頼者が最新をダウンロードしたとき）か、確定した件数が増えたときだけ作り直す:
#        tools/sheet_refresh.sh … ~/Downloads/結合試験項目表_E2E反映.xlsx
#        tools/drive_export.py  … ~/Downloads/E2Eエビデンス_<日付>/（<ID>_<n>.png・NG は <ID>_NG_<n>.png）
#      新しいダウンロードから作り直したときは、macOS の通知で知らせる（アップロードしてよい合図）。
set -uo pipefail
cd "$(dirname "$0")/.."
EVERY=${1:-300}
last_src="" ; last_n=""
while :; do
  python3 tools/dev_auto_judge.py > /dev/null
  sort -u review/dev_judged_ids.txt -o review/dev_judged_ids.txt 2>/dev/null
  python3 tools/rerun_hold.py > /dev/null 2>&1   # 流し直しが済んだケースを1件ずつ出す（2026-11-13）
  n="$(grep -c . review/dev_judged_ids.txt 2>/dev/null || echo 0)-$(cat review/rerun_hold_ids.txt review/evidence_hold_ids.txt 2>/dev/null | md5 -q)"
  src=$(ls -t "$HOME"/Downloads/結合試験項目表*.xlsx 2>/dev/null | grep -v '_E2E反映' | head -1)
  if [ -n "$src" ] && [ -n "$n" ]; then
    key_src="$src $(stat -f %m "$src")"
    if [ "$key_src" != "$last_src" ] || [ "$n" != "$last_n" ]; then
      tools/sheet_refresh.sh "$src" "$src" > .runs/sheet_refresh_last.log 2>&1; rr=$?
      grep -q "書き換える行が無い" .runs/sheet_refresh_last.log && rr=0   # 書く行が無いのは失敗ではない
      if [ "$rr" = 0 ]; then
        echo "[$(date '+%F %T')] 確定 ${n%%-*} 件で作り直した（元: $(basename "$src") $(stat -f '%Sm' "$src")）"
        if [ "$key_src" != "$last_src" ] && [ -n "$last_src" ]; then
          osascript -e "display notification \"確定 ${n%%-*} 件をダウンロードした項目表に書き込みました（$(basename "$src")）\" with title \"E2E 項目表\"" 2>/dev/null
        fi
        last_src="$src $(stat -f %m "$src")"; last_n=$n   # 書き込みで変わった更新時刻を覚える（自分の書き込みで作り直しを繰り返さない）
      else
        echo "[$(date '+%F %T')] 作り直しに失敗（.runs/sheet_refresh_last.log）"
      fi
    fi
  fi
  python3 tools/drive_export.py > .runs/drive_export_last.log 2>&1   # 赤枠の画像の書き出しは毎回（撮り直しが進むたびに増える）
  sleep "$EVERY"
done
