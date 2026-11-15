#!/usr/bin/env bash
# 開発環境の E2E を24時間流しっぱなしにする見張り役（依頼者 2026-11-10）。Claude の使用量は使わない。
#   nohup tools/dev_supervisor.sh >> .runs/dev_supervisor.log 2>&1 & disown
#   止める: touch .runs/dev_supervisor.stop（今の回が終わったら止まる）／すぐ止める: pkill -f dev_supervisor.sh
#
# 30秒ごとに:
#   - DB へのトンネル（tools/dev_ssm_tunnel.sh）が切れていれば張り直す
#   - 開発環境の列（tools/run_dev_queue.sh）が動いていなければ、次の回を始める:
#       1) あとで1本だけで流すケース（.runs/dev_queue/deferred.tsv）があれば、それを1本ずつ流す（tools/run_deferred.sh）
#       2) 無ければ、列に出てきた機能を全部「--failed」（合格でないケース・まだのケース）でもう一周流す
#     新しく取り込んだ機能・ケースは、PM が .runs/dev_queue/queue.tsv（動いている回）か
#     .runs/dev_queue/next_round.tsv（次の回の先頭）に足す。
# 資格情報は tools/dev_env.sh が ~/.config/hareruya-e2e/dev.env（無ければ Keeper）から読む。
set -uo pipefail
cd "$(dirname "$0")/.."
D=.runs/dev_queue
mkdir -p "$D"
log() { echo "[$(date '+%F %T')] $*"; }

round() {
  # 1本だけで流すケースが多すぎるときは（150件超）、1本ずつだと半日以上かかるので控えに回し、並べた回の --failed で流し直す
  if [ "$(grep -c . "$D/deferred.tsv" 2>/dev/null || echo 0)" -gt 150 ]; then
    mv "$D/deferred.tsv" "$D/deferred_backup_$(date +%m%d%H%M).tsv"; log "1本だけのケースが多いので控えに回した"
  fi
  if [ -s "$D/deferred.tsv" ]; then
    log "あとで1本だけで流すケース $(grep -c . "$D/deferred.tsv") 件を流す"
    tools/dev_env.sh tools/run_deferred.sh "$PWD/$D/deferred.tsv" >> "$D/deferred_run.log" 2>&1
    log "1本だけの回が終わった（終了コード $?）"
    return
  fi
  local q="$D/round_$(date +%Y%m%d_%H%M).tsv"
  { [ -f "$D/next_round.tsv" ] && cat "$D/next_round.tsv"
    cut -f1 "$D/queue.tsv" 2>/dev/null | awk 'NF && !seen[$1]++ {print $1 "\t--failed"}'
  } > "$q"
  : > "$D/next_round.tsv"
  log "次の回を始める: $(grep -c . "$q") 行（$q）"
  [ -f "$D/done.tsv" ] && mv "$D/done.tsv" "$D/done_$(date +%Y%m%d_%H%M).tsv"
  h=$(date +%H); lanes=3; { [ "$h" -ge 20 ] || [ "$h" -lt 7 ]; } && lanes=5   # 依頼者 2026-11-12: 夜は5本まで（昼は3本）
  tools/run_dev_queue.sh "$q" "$lanes" >> "$D/rounds.log" 2>&1
  log "回が終わった（終了コード $?）"
}

log "見張り役を始めた"
while :; do
  [ -f .runs/dev_supervisor.stop ] && { rm -f .runs/dev_supervisor.stop; log "止める印があったので止める"; exit 0; }
  if ! pg_isready -q -h 127.0.0.1 -p "${E2E_DEV_DB_PORT:-15434}"; then
    log "トンネルが切れていた。張り直す"; tools/dev_ssm_tunnel.sh start
  fi
  if ! pgrep -f "run_dev_queue.sh|run_deferred.sh" >/dev/null; then
    round &
    sleep 60
  fi
  sleep 30
done
