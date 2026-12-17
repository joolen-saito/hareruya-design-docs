#!/usr/bin/env bash
# 開発環境の DB（replace-stg-aurora の eccube_db_2）へ、SSM のポートフォワードでトンネルを張る・止める・確かめる。
#
#   tools/dev_ssm_tunnel.sh          … 張る（張ってあれば何もしない）。裏で動き続ける
#   tools/dev_ssm_tunnel.sh status   … 張れているか
#   tools/dev_ssm_tunnel.sh stop     … 止める
#
# - 経路: 手元 127.0.0.1:15434 → SSM（replace-dev-batch i-0863b063da3cdf0ae）→ replace-stg-aurora の読み取り用エンドポイント:5432
#   （15433 は手元の Docker が使う）。AWS のプロファイルは default（晴れる屋のアカウント。本番の DB もあるので、ここ以外へ向けない）。
# - 資格情報は張るときには要らない。E2E は tools/dev_env.sh が Keeper「晴れる屋_開発環境DB」から読んでつなぐ。
# - 手で照会するとき: tools/dev_env.sh bash -c 'psql "$E2E_DB_URL"'（読み取り専用の接続になる）
set -uo pipefail
cd "$(dirname "$0")/.."

PROFILE=${AWS_PROFILE_DEV_DB:-default}
TARGET=i-0863b063da3cdf0ae
HOST=replace-stg-aurora.cluster-ro-c8lxi5hc15le.ap-northeast-1.rds.amazonaws.com
PORT=${E2E_DEV_DB_PORT:-15434}
LOG=.runs/ssm_tunnel.log
mkdir -p .runs

up() { pg_isready -q -h 127.0.0.1 -p "$PORT" 2>/dev/null; }

case "${1:-start}" in
  status)
    if up; then echo "張れている（127.0.0.1:$PORT）"; else echo "張れていない"; exit 1; fi ;;
  stop)
    pkill -f "AWS-StartPortForwardingSessionToRemoteHost.*$PORT" && echo "止めた" || echo "動いていない" ;;
  start)
    if up; then echo "もう張れている（127.0.0.1:$PORT）"; exit 0; fi
    nohup aws ssm start-session --profile "$PROFILE" --region ap-northeast-1 --target "$TARGET" \
      --document-name AWS-StartPortForwardingSessionToRemoteHost \
      --parameters "{\"host\":[\"$HOST\"],\"portNumber\":[\"5432\"],\"localPortNumber\":[\"$PORT\"]}" > "$LOG" 2>&1 &
    for _ in $(seq 1 20); do sleep 1; if up; then echo "張った（127.0.0.1:$PORT）"; exit 0; fi; done
    echo "張れなかった。$LOG を見る（AWS のログインが切れていれば aws の資格情報を確かめる）" >&2; tail -5 "$LOG" >&2; exit 1 ;;
  *) echo "使い方: tools/dev_ssm_tunnel.sh [start|status|stop]" >&2; exit 2 ;;
esac
