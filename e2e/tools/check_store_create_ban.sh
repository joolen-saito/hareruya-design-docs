#!/usr/bin/env bash
# 店舗の新規作成は禁止（依頼者 2026-11-15）。店舗登録画面の URL を lib/store_create_ban.ts 以外で書いたコードがあれば止める。
cd "$(dirname "$0")/.." || exit 2
hits=$(grep -rnE 'mall/tenant/(create|new)' --include='*.ts' pages seeds spec lib db 2>/dev/null | grep -v '^lib/store_create_ban.ts:' | grep -v '^\S*:[0-9]*: \* ' )
if [ -n "$hits" ]; then echo "店舗の新規作成は禁止: 店舗登録画面の URL を書いたコードがある"; echo "$hits"; exit 1; fi
echo "店舗作成の禁止: OK"
