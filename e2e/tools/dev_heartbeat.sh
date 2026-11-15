#!/usr/bin/env bash
# 開発環境の列の進みを30分ごとに .runs/dev_progress.log へ1行書く（止まって見えるかどうかをすぐ確かめるため）。
#   nohup tools/dev_heartbeat.sh >> .runs/dev_progress.log 2>&1 & disown
# 書くもの: 直近1時間に流れたケース数・1件の所要秒の中央値・動いている playwright の数・フロントのトップの応答秒。
# 直近1時間が0件で playwright も0本なら「止まっている」と書き、macOS の通知を出す。
set -uo pipefail
cd "$(dirname "$0")/.."
while :; do
  read -r n med <<<"$(python3 - <<'EOF'
import csv,glob,statistics,datetime
since=(datetime.datetime.now()-datetime.timedelta(hours=1)).strftime('%Y-%m-%dT%H:%M')
t=[]
for f in glob.glob('evidence_dev/*/results.tsv'):
    for r in csv.DictReader(open(f,encoding='utf-8'),delimiter='\t'):
        if r.get('実施日時','')>=since:
            try: t.append(float(r['所要秒']))
            except: pass
print(len(t), round(statistics.median(t)) if t else 0)
EOF
)"
  pw=$(pgrep -f "playwright test" | wc -l | tr -d ' ')
  top=$(curl -sk -o /dev/null -m 60 -w "%{time_total}" https://replace-dev.hareruyamtg.com:8443/ja/ 2>/dev/null || echo "-")
  state="動いている"
  if [ "$n" = 0 ] && [ "$pw" = 0 ]; then
    state="止まっている"
    osascript -e 'display notification "直近1時間に流れたケースが0件です" with title "E2E 開発環境"' 2>/dev/null
  fi
  echo "[$(date '+%F %T')] $state 直近1時間 ${n}件・1件の中央値 ${med}秒・playwright ${pw}本・フロントのトップ ${top}秒"
  sleep 1800
done
