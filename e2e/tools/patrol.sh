#!/usr/bin/env bash
# 見回り（PM の毎ターンの健康診断をスクリプトにしたもの。2026-11-24）。AI を使わず、状態をファイルに残し、異常なら通知する。
#   tools/patrol.sh            … 1回だけ診断して表示（異常があれば終了コード1）
#   tools/patrol.sh --loop [分] … 指定の分（既定15）ごとに診断。異常が出た回だけ macOS の通知＋ .runs/patrol_alerts.log へ
#   nohup tools/patrol.sh --loop 15 >> .runs/patrol.log 2>&1 & disown
# 見るもの: レーンの生死／流し(run_evidence)・playwright の本数と最長の経過時間／管理画面・フロントの応答／
#   run.log の最後の動き／直近1時間の件数（結果別）と環境の未判定の割合／止め置き・一覧の残り／STOP の印／ディスク
# 診断の結果は .runs/patrol_state.json にも書く（会話が切れても次の担当が読める）。
set -uo pipefail
cd "$(dirname "$0")/.."
D=.runs/browser_only
ADMIN=${E2E_ADMIN_BASE_URL:-https://replace-dev.admin.hareruyamtg.com:8443}
FRONT=${E2E_BASE_URL:-https://replace-dev.hareruyamtg.com:8443}

once() {
python3 - "$D" "$ADMIN" "$FRONT" <<'PY'
import csv, glob, json, os, re, subprocess, sys, time, datetime, shutil
D, ADMIN, FRONT = sys.argv[1:4]
now = datetime.datetime.now()
alerts, lines = [], []
def sh(c): return subprocess.run(c, shell=True, capture_output=True, text=True).stdout
def http(u):
    return sh(f"curl -ks -o /dev/null -m 20 -w '%{{http_code}} %{{time_total}}' '{u}'").split()

# 1. プロセス
ps = sh("ps -axo etime=,command=")
lanes = [l for l in ps.splitlines() if re.search(r"browser_only/lanes\d?\.sh", l) and "grep" not in l]
runs = [l for l in ps.splitlines() if "tools/run_evidence.sh" in l and "grep" not in l]
pws = [l for l in ps.splitlines() if re.search(r"\bplaywright test\b", l) and "npm exec" not in l and "grep" not in l]
def secs(e):
    d = 0
    if "-" in e: d, e = e.split("-"); d = int(d)
    p = [int(x) for x in e.split(":")]
    while len(p) < 3: p.insert(0, 0)
    return d * 86400 + p[0] * 3600 + p[1] * 60 + p[2]
longest = max([secs(l.split()[0]) for l in pws if "-index.spec" not in l] or [0])  # 索引待ちの specは上限が長い（30分〜3時間）
longest_idx = max([secs(l.split()[0]) for l in pws if "-index.spec" in l] or [0])
stop = os.path.exists(".runs/STOP") or os.path.exists(f"{D}/STOP")
remaining = 0
try:
    taken = set(open(f"{D}/taken.tsv").read().splitlines()); done = set(open(f"{D}/done.tsv").read().splitlines())
    remaining = sum(1 for l in open(f"{D}/list.tsv").read().splitlines() if l.strip() and not l.startswith("#") and l not in taken and l not in done)
except Exception: pass
held = 0
try: held = sum(1 for _ in open(f"{D}/held_loop.tsv"))
except Exception: pass
hung = [l for l in runs if secs(l.split()[0]) > 40*60 and not pws]
if hung: alerts.append(f"流し(run_evidence)が40分を超えているのに playwright が動いていない（待ちで固まっている疑い）: {hung[0].split(None,1)[1][-90:]}")
lines.append(f"レーン {len(lanes)}本／流し(run_evidence) {len(runs)}本／playwright {len(pws)}本（最長 {longest//60}分）／一覧の残り {remaining}行／止め置き {held}行" + ("／STOPあり" if stop else ""))
if not stop and remaining > 0 and not lanes: alerts.append("レーンが1本も動いていない（一覧に残りがある）")
if longest_idx > 120 * 60: alerts.append(f"索引待ちの playwright が {longest_idx//60}分 終わらない（上限の3時間に近い。止めてよい）")
if longest > 35 * 60: alerts.append(f"playwright が {longest//60}分 終わらない（10分／遅い機能30分のタイムアウトを超えている）")

# 2. 応答
a = http(f"{ADMIN}/admin/login"); f = http(f"{FRONT}/ja/mypage/login")
lines.append(f"管理画面 {' '.join(a)}／フロント {' '.join(f)}")
for name, r in (("管理画面", a), ("フロント", f)):
    if not r or r[0] != "200": alerts.append(f"{name}が200を返さない（{r[0] if r else 'なし'}）")
    elif float(r[1]) > 15: lines.append(f"  {name}の応答が遅い（{r[1]}秒）")
tun = sh("nc -z -w2 localhost 15434 && echo open || echo closed").strip()
lines.append(f"DBトンネル(15434) {tun}（DB不要のレーンだけなら閉じていてよい）")

# 3. 動き
try:
    mt = os.path.getmtime(f"{D}/run.log"); age = (time.time() - mt) / 60
    last = open(f"{D}/run.log").read().splitlines()[-1]
    lines.append(f"run.log の最後の動き {age:.0f}分前: {last[:90]}")
    if lanes and age > 30 and not stop: alerts.append(f"レーンは動いているが {age:.0f}分 何も進んでいない")
except Exception: pass

# 4. 直近1時間の件数
since = (now - datetime.timedelta(hours=1)).strftime("%Y-%m-%dT%H:%M")
cnt = {}; envbad = 0; tot = 0
pat = re.compile(r"ECONNREFUSED|15434|504|502|Gateway|Connection refused|net::ERR|200を返さない|応答しない|Timeout 60000ms exceeded")
for p in glob.glob("evidence_dev/*/IT-*/result.json"):
    try:
        if os.path.getmtime(p) < time.time() - 3700: continue
        j = json.load(open(p))
    except Exception: continue
    if (j.get("実施日時") or "") < since: continue
    r = j.get("結果") or "?"; cnt[r] = cnt.get(r, 0) + 1; tot += 1
    if r == "未判定" and pat.search(str(j.get("エラー") or "")): envbad += 1
lines.append(f"直近1時間 {tot}件 " + " ".join(f"{k}{v}" for k, v in sorted(cnt.items())) + f"／環境らしい未判定 {envbad}")
if tot == 0 and runs: lines.append("  （流しはあるが直近1時間の結果が0件。長い行を流している可能性）")
if tot >= 8 and envbad * 100 // tot > 40: alerts.append(f"直近1時間の{envbad*100//tot}%が環境らしい未判定（開発環境が不調かもしれない）")

# 5. ディスク
free = shutil.disk_usage(".").free / 2**30
lines.append(f"ディスクの空き {free:.0f}GB")
if free < 10: alerts.append(f"ディスクの空きが {free:.0f}GB しかない")

print(f"[{now:%F %T}] 見回り: " + ("異常あり" if alerts else "異常なし"))
for l in lines: print("  " + l)
for a_ in alerts: print("  ⚠ " + a_)
json.dump({"時刻": now.isoformat(timespec="seconds"), "異常": alerts, "状態": lines}, open(".runs/patrol_state.json", "w"), ensure_ascii=False, indent=1)
sys.exit(1 if alerts else 0)
PY
}

if [ "${1:-}" = "--loop" ]; then
  m=${2:-15}; prev=""; since_notify=0
  while :; do
    nc -z -w2 localhost 15434 || tools/dev_ssm_tunnel.sh start >> .runs/patrol.log 2>&1  # DB のトンネルが落ちていたら張り直す（2026-11-26 朝、閉じたまま DB のケースが未判定になった）
    out=$(once); rc=$?; echo "$out"
    if [ $rc -ne 0 ]; then
      msg=$(echo "$out" | grep '⚠' | head -3 | tr '\n' ' ')
      since_notify=$((since_notify + m))
      if [ "$msg" != "$prev" ] || [ $since_notify -ge 60 ]; then   # 同じ異常は1時間おきに再通知する（11/24 レーンが2時間止まっても気づけなかった）
        since_notify=0
        echo "[$(date '+%F %T')] $msg" >> .runs/patrol_alerts.log
        osascript -e "display notification \"${msg//\"/}\" with title \"E2E 見回り: 異常\"" 2>/dev/null
      fi
      prev=$msg
    else prev=""; fi
    sleep $((m * 60))
  done
else
  once
fi
