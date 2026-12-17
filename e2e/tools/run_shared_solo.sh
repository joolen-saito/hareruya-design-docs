#!/usr/bin/env bash
# 共有の設定・共有のデータを書き換えるケースを、開発環境で1件ずつ・1本だけで流す（手元だけ・栗野。依頼者 2026-11-11）。
#   tools/run_shared_solo.sh <一覧.tsv>      一覧は「機能ID<TAB>番号 番号 …」の行
# - E2E_ALLOW_SHARED=1 で lib/case.ts の solo・共有の設定の守りを外す。書き換えは lib/shared_restore.ts がケースの終わりに必ず戻す。
# - .runs/shared_restore/STOP があれば（戻せなかった記録）、始めない・途中でも止まる。
# - 触る人が少ない時間だけ流す: SOLO_FROM〜SOLO_TO（既定 21〜7時）。外れたら、その時刻まで待つ。
# 記録: .runs/shared_restore/run.log・journal.tsv
"$(dirname "$0")/check_store_create_ban.sh" >/dev/null || { "$(dirname "$0")/check_store_create_ban.sh"; exit 1; }  # 店舗の新規作成は禁止（依頼者 2026-11-15）
set -uo pipefail
trap 'rm -f "$(dirname "$0")/../.runs/shared_restore/PAUSE"' EXIT
cd "$(dirname "$0")/.."
list=${1:?一覧.tsv}
D=.runs/shared_restore; mkdir -p "$D"
FROM=${SOLO_FROM:-21}; TO=${SOLO_TO:-7}
inwin() { local h=$((10#$(date +%H))); if [ "$FROM" -le "$TO" ]; then [ $h -ge "$FROM" ] && [ $h -lt "$TO" ]; else [ $h -ge "$FROM" ] || [ $h -lt "$TO" ]; fi; }
for pass in $(seq 1 200); do retry=0
while IFS=$'\t' read -r fid nums; do
  [ -z "$fid" ] && continue; [[ "$fid" == \#* ]] && continue
  for n in $nums; do
    id="IT-$fid-$n"
    grep -q "^$id	" "$D/done.tsv" 2>/dev/null && continue
    while ! inwin; do rm -f "$D/PAUSE"; sleep 600; done
    # 本店の店舗基本設定・本店TOPの固定タグなど、ほかのケースの画面に写る共有の設定を書き換える機能は、並べる回を止めて1本だけで流す
    # （2026-11-13 同時に流したら、M10-05 の店名「保存済み店舗002」がほかのケースのエビデンスに写った）。それ以外は並べる回と同時に流す
    ex=${SOLO_EXCLUSIVE:-0}
    case " ${SOLO_EXCL_FEATURES:-F01-01 F02-02 F06-01 F06-18 F06-21 F08-05 M05-06 M05-09 M05-22 M07-01 M07-04 M08-02 M08-08 M10-01 M10-05 M10-07 M10-10 M10-16} " in *" $fid "*) ex=1 ;; esac
    # ほかの流しを止める機能は、触る人がいなくて流しも少ない深夜（既定 3〜6時）にまとめて流す。それ以外の時間は飛ばして、次の回で拾う（2026-11-13
    # 21時台に M10-07 がほかの流しの終わりを40分待ち、そのあいだ全体が止まった）
    if [ "$ex" = 1 ]; then h=$((10#$(date +%H))); if [ $h -lt ${SOLO_EXCL_FROM:-3} ] || [ $h -ge ${SOLO_EXCL_TO:-6} ]; then retry=1; continue; fi; fi
    [ "$ex" = 1 ] && echo $$ > "$D/PAUSE" || rm -f "$D/PAUSE"
    if [ "${SHARED_STOP_STRICT:-0}" = "1" ] && [ -s "$D/STOP" ]; then echo "[$(date '+%F %T')] STOP があるので止める: $(tail -1 "$D/STOP")" >> "$D/run.log"; exit 2; fi
    echo "[$(date '+%F %T')] $id 始め" >> "$D/run.log"
    # 15分たってもほかの回が空かなければ（ユニサーチの反映待ちの長いケースなど）諦めて PAUSE を外し、並べる回を20分流させてから取り直す（2026-11-12）
    out=$(E2E_ALLOW_SHARED=1 PW_SOLO_SHARED=$([ "$ex" = 1 ] && echo 0 || echo 1) PW_SLOTS=1 PW_BUDGET_SEC=${SOLO_WAIT_SEC:-900} tools/dev_env.sh tools/run_evidence.sh "$fid" "$n" 2>&1)
    rc=$?
    echo "$out" >> "$D/run.log"
    echo "$out" | grep -q '^BUSY:' && rc=75
    if [ "$rc" = 75 ] || [ "$rc" = 3 ]; then echo "[$(date '+%F %T')] $id 流せなかった（$rc: 75=ほかの回が空かない・3=環境が応答しない）。PAUSE を外して20分待ち、あとで流し直す" >> "$D/run.log"; retry=1; rm -f "$D/PAUSE"; sleep $([ "$rc" = 3 ] && echo 300 || echo 1200); continue; fi
    printf '%s\t%s\t%s\n' "$id" "$rc" "$(date '+%F %T')" >> "$D/done.tsv"
    echo "[$(date '+%F %T')] $id 終わり（$rc）" >> "$D/run.log"
  done
done < "$list"
[ "$retry" = 0 ] && break
sleep 300   # 深夜まで待つ機能があるとき、一覧を空回りしない
done
rm -f "$D/PAUSE"
echo "[$(date '+%F %T')] 一覧の終わり" >> "$D/run.log"
