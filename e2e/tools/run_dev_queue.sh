#!/usr/bin/env bash
# 開発環境（E2E_ENV=dev）で、機能ごとのケースの列を3レーンに分けて流す。
#   tools/run_dev_queue.sh <列のファイル> [レーンの数(既定3)]
#
# 列のファイル: 1行1機能、「機能ID<TAB>番号 番号 …」（番号を省くとその機能のテストのあるケース全部）。上から順に流す。
# - 1機能ずつ tools/dev_env.sh tools/run_evidence.sh <機能ID> <番号…> を呼ぶ（資格情報は Keeper、エビデンスは evidence_dev/）。
# - レーンは列を上から順に取り合う（早く終わったレーンが次の機能を取る）。同じ環境へは3本まで（PW_SLOTS）。
# - 共有の環境では、データを消すシード・共有の設定を書き換えるシード・solo_cases.tsv のケースは基盤がスキップする（lib/case.ts）。
# - 記録: .runs/dev_queue/<レーン>.log、機能ごとの終了コードは .runs/dev_queue/done.tsv
# - 開発環境が応答しなくなったら（run_evidence.sh の終了コード3）、そのレーンは止まる。WireGuard を確かめて流し直す（--todo で続きから）。
set -uo pipefail
cd "$(dirname "$0")/.."

# 資格情報は最初に1回だけ Keeper から読む（自分を dev_env.sh で包み直す）。各レーンはそれを引き継ぎ、Keeper を呼ばない
if [ -z "${E2E_SETUP_ADMIN_PASS:-}" ]; then exec tools/dev_env.sh "$0" "$@"; fi

QUEUE=${1:?列のファイルを与える}
LANES=${2:-3}
DIR=.runs/dev_queue
mkdir -p "$DIR"
cp "$QUEUE" "$DIR/queue.tsv"
: > "$DIR/next"
touch "$DIR/done.tsv"

take() { # 列の次の1行を取る（レーンどうしで取り合うので排他）
  python3 - "$DIR" <<'EOF'
import fcntl, sys, os
d = sys.argv[1]
with open(os.path.join(d, "next"), "r+") as f:
    fcntl.flock(f, fcntl.LOCK_EX)
    n = int(f.read() or 0)
    lines = [l for l in open(os.path.join(d, "queue.tsv")).read().splitlines() if l.strip()]
    if n < len(lines):
        print(lines[n])
    f.seek(0); f.truncate(); f.write(str(n + 1))
EOF
}

lane() {
  local k=$1 line fid nums rc
  while line=$(take) && [ -n "$line" ]; do
    fid=${line%%$'\t'*}
    nums=""
    [[ "$line" == *$'\t'* ]] && nums=${line#*$'\t'}
    echo "[$(date '+%F %T')] $fid 始め（${nums:-全件}）" >> "$DIR/lane$k.log"
    # shellcheck disable=SC2086
    PW_SLOTS=$LANES tools/dev_env.sh tools/run_evidence.sh "$fid" $nums --todo >> "$DIR/lane$k.log" 2>&1
    rc=$?
    printf '%s\t%s\t%s\tlane%s\n' "$(date '+%F %T')" "$fid" "$rc" "$k" >> "$DIR/done.tsv"
    echo "[$(date '+%F %T')] $fid 終わり（終了コード $rc）" >> "$DIR/lane$k.log"
    if [ "$rc" = 2 ]; then echo "[$(date '+%F %T')] 資格情報を読めない。このレーンを止める" >> "$DIR/lane$k.log"; return 2; fi
    if [ "$rc" = 3 ]; then echo "[$(date '+%F %T')] 開発環境が応答しない。10分待って次へ進む（この機能は次の回の --failed で流し直す）" >> "$DIR/lane$k.log"; sleep 600; fi
  done
}

for k in $(seq 1 "$LANES"); do lane "$k" & sleep 5; done
wait
echo "列を流し終えた（$(wc -l < "$DIR/done.tsv") 機能）。終了コードは $DIR/done.tsv"
