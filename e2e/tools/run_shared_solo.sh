#!/usr/bin/env bash
# 共有の設定・共有のデータを書き換えるケースを、開発環境で1件ずつ・1本だけで流す（手元だけ・栗野。依頼者 2026-11-11）。
#   tools/run_shared_solo.sh <一覧.tsv>      一覧は「機能ID<TAB>番号 番号 …」の行
# - E2E_ALLOW_SHARED=1 で lib/case.ts の solo・共有の設定の守りを外す。書き換えは lib/shared_restore.ts がケースの終わりに必ず戻す。
# - .runs/shared_restore/STOP があれば（戻せなかった記録）、始めない・途中でも止まる。
# - 触る人が少ない時間だけ流す: SOLO_FROM〜SOLO_TO（既定 21〜7時）。外れたら、その時刻まで待つ。
# 記録: .runs/shared_restore/run.log・journal.tsv
set -uo pipefail
trap 'rm -f "$(dirname "$0")/../.runs/shared_restore/PAUSE"' EXIT
cd "$(dirname "$0")/.."
list=${1:?一覧.tsv}
D=.runs/shared_restore; mkdir -p "$D"
FROM=${SOLO_FROM:-21}; TO=${SOLO_TO:-7}
inwin() { local h=$((10#$(date +%H))); if [ "$FROM" -le "$TO" ]; then [ $h -ge "$FROM" ] && [ $h -lt "$TO" ]; else [ $h -ge "$FROM" ] || [ $h -lt "$TO" ]; fi; }
for pass in 1 2 3; do retry=0
while IFS=$'\t' read -r fid nums; do
  [ -z "$fid" ] && continue; [[ "$fid" == \#* ]] && continue
  for n in $nums; do
    id="IT-$fid-$n"
    grep -q "^$id	" "$D/done.tsv" 2>/dev/null && continue
    while ! inwin; do rm -f "$D/PAUSE"; sleep 600; done
    echo $$ > "$D/PAUSE"   # 並べる回（tools/pw_run.sh）を止める。一覧の終わり・時間の外で消す
    if [ -s "$D/STOP" ]; then echo "[$(date '+%F %T')] STOP があるので止める: $(tail -1 "$D/STOP")" >> "$D/run.log"; exit 2; fi
    echo "[$(date '+%F %T')] $id 始め" >> "$D/run.log"
    out=$(E2E_ALLOW_SHARED=1 PW_SLOTS=1 tools/dev_env.sh tools/run_evidence.sh "$fid" "$n" 2>&1)
    rc=$?
    echo "$out" >> "$D/run.log"
    echo "$out" | grep -q '^BUSY:' && rc=75
    if [ "$rc" = 75 ] || [ "$rc" = 3 ]; then echo "[$(date '+%F %T')] $id 流せなかった（$rc: 75=ロック・3=環境が応答しない）。あとで流し直す" >> "$D/run.log"; retry=1; [ "$rc" = 3 ] && sleep 300; continue; fi
    printf '%s\t%s\t%s\n' "$id" "$rc" "$(date '+%F %T')" >> "$D/done.tsv"
    echo "[$(date '+%F %T')] $id 終わり（$rc）" >> "$D/run.log"
  done
done < "$list"
[ "$retry" = 0 ] && break
done
rm -f "$D/PAUSE"
echo "[$(date '+%F %T')] 一覧の終わり" >> "$D/run.log"
