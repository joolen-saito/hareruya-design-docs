#!/usr/bin/env bash
# 開発環境（E2E_ENV=dev）で E2E を流すための入口。資格情報は Keeper から読み、このプロセスの環境変数にだけ置く。
#
#   tools/dev_env.sh tools/run_evidence.sh M13-01
#   tools/dev_env.sh npx playwright test spec/m13/m13-01.spec.ts
#
# - 管理者のログインID・パスワードは Keeper Commander（~/.local/bin/keeper。persistent-login を有効にした端末）から読む。
#   ファイル・ログ・画面には出さない。記録の UID だけをここに書く（UID は秘密ではない）。
# - 接続先は WireGuard 経由。ログイン画面が200を返さなければ流さずに止める（VPN が切れている など）。
# - エビデンスは手元の環境の結果（evidence/）と混ぜないよう、evidence_dev/ に書く（E2E_EVIDENCE_DIR）。
# - 共有の環境で流すことへの同意（E2E_CONFIRM_SHARED_ENV=1）はここで立てる。流してよいかは依頼者が決める（RULES.md）。
set -euo pipefail
cd "$(dirname "$0")/.."

KEEPER=${KEEPER_BIN:-$HOME/.local/bin/keeper}
ADMIN_UID=${E2E_DEV_ADMIN_UID:-iaU_hA2WuFG4jZaT4aBJEw}   # Keeper「管理画面ログイン」（開発環境の管理者）

[ $# -gt 0 ] || { echo "使い方: tools/dev_env.sh <コマンド…>" >&2; exit 2; }
[ -x "$KEEPER" ] || { echo "Keeper Commander が無い（$KEEPER）。pipx install keepercommander" >&2; exit 2; }

export E2E_ENV=dev
export E2E_CONFIRM_SHARED_ENV=1
export E2E_EVIDENCE_DIR=${E2E_EVIDENCE_DIR:-$PWD/evidence_dev}
# フロントと管理画面は別のホスト（run_evidence.sh の応答の確かめもこの値を使う）
export E2E_BASE_URL=${E2E_BASE_URL:-https://replace-dev.hareruyamtg.com:8443}
export E2E_ADMIN_BASE_URL=${E2E_ADMIN_BASE_URL:-https://replace-dev.admin.hareruyamtg.com:8443}
# 開発環境のメールの受け口（mailcatcher。依頼者 2026-11-11）。本登録のメールなどを読むだけ
export E2E_MAIL_URL=${E2E_MAIL_URL:-http://52.194.113.163:1080}

# 一時的な 502 などがあるので、5分まで待ってから止める
for u in "$E2E_ADMIN_BASE_URL/admin/login" "$E2E_BASE_URL/ja/mypage/login"; do   # トップ（/ja/）だけ重くて落ちることがある（2026-11-12 04:37〜）。軽い画面で生きているかを見る
  for i in $(seq 1 10); do
    code=$(curl -ks -o /dev/null -m 20 -w '%{http_code}' "$u" || true)
    [ "$code" = "200" ] && break
    [ "$i" = 10 ] && { echo "開発環境（$u）が200を返さない（$code）。WireGuard がつながっているか確かめる" >&2; exit 3; }
    sleep 30
  done
done

# 資格情報のファイル（リポジトリの外。依頼者が自分で書く。Keeper のログインが17時間で切れるため）があれば、まずそこから読む。
#   ~/.config/hareruya-e2e/dev.env（権限 600）。決まった4つの名前の「名前=値」だけを読む（シェルとして実行しない）。
#   E2E_SETUP_ADMIN_USER / E2E_SETUP_ADMIN_PASS / E2E_DEV_DB_USER / E2E_DEV_DB_PASS
#   値はこのプロセスの環境変数にだけ置き、画面・ログ・ファイルへは出さない。無い値は Keeper から読む。
CRED_FILE=${E2E_DEV_CRED_FILE:-$HOME/.config/hareruya-e2e/dev.env}
if [ -f "$CRED_FILE" ]; then
  perm=$(stat -f '%Lp' "$CRED_FILE" 2>/dev/null || stat -c '%a' "$CRED_FILE")
  case "$perm" in 600|400) ;; *) echo "資格情報のファイルの権限が $perm。chmod 600 $CRED_FILE にしてから流す" >&2; exit 2;; esac
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in ''|'#'*) continue;; esac
    k=${line%%=*}; v=${line#*=}
    v=${v%$'\r'}; v=${v#\"}; v=${v%\"}; v=${v#\'}; v=${v%\'}
    case "$k" in
      E2E_SETUP_ADMIN_USER|E2E_SETUP_ADMIN_PASS|E2E_DEV_DB_USER|E2E_DEV_DB_PASS)
        if [ -n "$v" ] && [ -z "${!k:-}" ]; then printf -v "$k" '%s' "$v"; fi ;;
    esac
  done < "$CRED_FILE"
  unset line k v
fi

# Keeper の記録からログインIDとパスワードを読む（値は標準出力に出さない）
# 呼び出し元（run_dev_queue.sh を dev_env.sh で包んだとき）が読み済みなら Keeper を呼ばない（Keeper を何度も並べて呼ばない）
if [ -z "${E2E_SETUP_ADMIN_USER:-}" ] || [ -z "${E2E_SETUP_ADMIN_PASS:-}" ]; then
creds=$("$KEEPER" get "$ADMIN_UID" --format=json 2>/dev/null) || true
case "$creds" in "{"*) ;; *)
  echo "Keeper から記録を読めない（ログインが切れている）。~/.local/bin/keeper shell でログインし直す（this-device persistent-login on）" >&2; exit 2;; esac
E2E_SETUP_ADMIN_USER=$(printf '%s' "$creds" | python3 -c 'import json,sys;j=json.load(sys.stdin);print(next(f["value"][0] for f in j["fields"] if f.get("type")=="login" and f.get("value")))')
E2E_SETUP_ADMIN_PASS=$(printf '%s' "$creds" | python3 -c 'import json,sys;j=json.load(sys.stdin);print(next(f["value"][0] for f in j["fields"] if f.get("type")=="password" and f.get("value")))')
unset creds
fi
[ -n "$E2E_SETUP_ADMIN_USER" ] && [ -n "$E2E_SETUP_ADMIN_PASS" ] || { echo "Keeper の記録にログインID・パスワードが無い" >&2; exit 2; }
export E2E_SETUP_ADMIN_USER E2E_SETUP_ADMIN_PASS

# DB確認（参照だけ）: SSM のトンネル（手元 127.0.0.1:${E2E_DEV_DB_PORT} → 開発環境の Aurora の読み取り用エンドポイント）が
# 開いていれば、Keeper「晴れる屋_開発環境DB」の資格情報で E2E_DB_URL を組み立てる。開いていなければ DB確認なし（ケースはスキップ）。
# トンネルの張り方: README「開発環境のDB」。読み取り用のエンドポイントにつなぐので、書き込みは DB の側で拒まれる。
DB_UID=${E2E_DEV_DB_UID:-hpiKHII9KNFQ4VViq3a4PA}   # Keeper「晴れる屋_開発環境DB」
E2E_DEV_DB_PORT=${E2E_DEV_DB_PORT:-15434}
E2E_DEV_DB_NAME=${E2E_DEV_DB_NAME:-eccube_db_2}
if [ -z "${E2E_DB_URL:-}" ] && [ "${E2E_DEV_DB:-1}" = "1" ]; then
  if pg_isready -q -h 127.0.0.1 -p "$E2E_DEV_DB_PORT" 2>/dev/null; then
    if [ -n "${E2E_DEV_DB_USER:-}" ] && [ -n "${E2E_DEV_DB_PASS:-}" ]; then
      # 資格情報のファイルから読んだ値で組み立てる（Keeper の記録と同じ形の JSON にして下の組み立てに渡す）
      dbc=$(E2E_DEV_DB_USER=$E2E_DEV_DB_USER E2E_DEV_DB_PASS=$E2E_DEV_DB_PASS python3 -c 'import json,os;print(json.dumps({"fields":[{"type":"login","value":[os.environ["E2E_DEV_DB_USER"]]},{"type":"password","value":[os.environ["E2E_DEV_DB_PASS"]]}]}))')
    else
      dbc=$("$KEEPER" get "$DB_UID" --format=json 2>/dev/null) || true
    fi
    unset E2E_DEV_DB_USER E2E_DEV_DB_PASS
    case "$dbc" in "{"*) ;; *) echo "Keeper から DB の記録を読めない（ログインが切れている）" >&2; exit 2;; esac
    E2E_DB_URL=$(printf '%s' "$dbc" | E2E_DEV_DB_PORT=$E2E_DEV_DB_PORT E2E_DEV_DB_NAME=$E2E_DEV_DB_NAME python3 -c '
import json, os, sys, urllib.parse as u
j = json.load(sys.stdin)
v = lambda t: next(f["value"][0] for f in j["fields"] if f.get("type") == t and f.get("value"))
print("postgresql://%s:%s@127.0.0.1:%s/%s?sslmode=require&options=%s" % (
    u.quote(v("login"), safe=""), u.quote(v("password"), safe=""), os.environ["E2E_DEV_DB_PORT"], os.environ["E2E_DEV_DB_NAME"],
    u.quote("-c default_transaction_read_only=on", safe="")))')
    unset dbc
    export E2E_DB_URL
    export E2E_DB_WRITE=1   # 印つきのテストデータだけに書く（lib/db_write.ts。依頼者の承認 2026-11-10）
    echo "DB確認: 開発環境の DB（$E2E_DEV_DB_NAME・読み取り用エンドポイント・トンネル 127.0.0.1:$E2E_DEV_DB_PORT）" >&2
  else
    echo "DB確認: トンネル（127.0.0.1:$E2E_DEV_DB_PORT）が開いていない。「ブラウザ+DB確認」のケースはスキップになる" >&2
  fi
fi

mkdir -p "$E2E_EVIDENCE_DIR"
echo "開発環境（フロント $E2E_BASE_URL・管理画面 $E2E_ADMIN_BASE_URL）で流す。エビデンスは $E2E_EVIDENCE_DIR" >&2
exec "$@"
