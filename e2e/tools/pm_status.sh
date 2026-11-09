#!/usr/bin/env bash
# 組織で進めている機能の進み具合を1枚で出す（PM 用）。
#   e2e/tools/pm_status.sh            … 下の一覧の機能
#   e2e/tools/pm_status.sh M13-11 …  … 指定の機能
# 列: 機能・正本のケース数・テストのある数・エビデンスの結果（合格/不合格/未判定/スキップ）・判定済みの数・最後に流した時刻
# 最後に、いま流れている Playwright（機能とケース番号）を出す。
set -euo pipefail
cd "$(dirname "$0")/.."

FEATURES=("$@")
if [ ${#FEATURES[@]} -eq 0 ]; then
  FEATURES=(M13-11 M13-12 M13-13 M13-06 M14-05 M13-15 M16-02 M10-08 F09-01 F09-02 F09-03 F09-04 F09-05 F09-06 M15-05 M14-09 M15-11 F05-04 F06-16)
fi

python3 - "${FEATURES[@]}" <<'EOF'
import csv, glob, json, os, subprocess, sys
feats = sys.argv[1:]
cov = {}
out = subprocess.run(["node", "tools/coverage.mjs", *feats], capture_output=True, text=True).stdout
for l in out.splitlines():
    p = l.split("\t")
    if len(p) >= 3 and p[0] in feats:
        cov[p[0]] = (p[1], p[2])
print(f"{'機能':<8} {'ケース':>5} {'テスト':>5}  {'合格':>4} {'不合格':>5} {'未判定':>5} {'スキップ':>5}  {'判定済':>5}  最後に流した")
tot = [0] * 7
for f in feats:
    c, t = cov.get(f, ("-", "0"))
    res = {"合格": 0, "不合格": 0, "未判定": 0, "スキップ": 0}
    last = ""
    for p in glob.glob(f"evidence/{f}/IT-*/result.json"):
        try:
            j = json.load(open(p))
        except Exception:
            continue
        res[j.get("結果", "未判定")] = res.get(j.get("結果", "未判定"), 0) + 1
        last = max(last, j.get("実施日時", ""))
    judged = 0
    jt = f"review/judgements/{f}.tsv"
    if os.path.exists(jt):
        judged = max(0, sum(1 for _ in open(jt)) - 1)
    print(f"{f:<8} {c:>5} {t:>5}  {res['合格']:>4} {res['不合格']:>5} {res['未判定']:>5} {res['スキップ']:>5}  {judged:>5}  {last[5:16].replace('T',' ')}")
    for i, v in enumerate([int(c) if c.isdigit() else 0, int(t), res["合格"], res["不合格"], res["未判定"], res["スキップ"], judged]):
        tot[i] += v
print(f"{'合計':<8} {tot[0]:>5} {tot[1]:>5}  {tot[2]:>4} {tot[3]:>5} {tot[4]:>5} {tot[5]:>5}  {tot[6]:>5}")
EOF

echo
echo "いま流れているもの:"
ps -ax -o command= | grep -E "tools/pw_run.sh [A-Z]" | grep -v grep | sed -E 's#.*pw_run.sh ([^ ]+) [^ ]+ (.*)#  \1  ケース \2#' || echo "  なし"
