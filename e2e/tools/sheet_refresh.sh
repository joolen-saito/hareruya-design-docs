#!/usr/bin/env bash
# 手でダウンロードした結合試験項目表に、開発環境で判定し終えたケースの D・I・J・K を書き込んだ写しを作る（依頼者の流れ 2026-11-10）。
#   tools/sheet_refresh.sh            … ~/Downloads/結合試験項目表.xlsx → ~/Downloads/結合試験項目表_E2E反映.xlsx
# 1) sheet_update.py: 判定の一覧（integration_test/casegen/all_test_cases.tsv）とシートを突き合わせ、
#    review/dev_judged_ids.txt（開発環境で判定し終えたテストID）の行だけを「直接更新用.tsv」にする。人の記入の行は書かない。
# 2) sheet_patch.py: シートの XML の該当セルだけを書き換える（フィルタ表示などは消さない）。
# 書いたあとは、Drive の元のファイルを「バージョンを管理」→「新しいバージョンをアップロード」で差し替える（人が記入していない時間に）。
set -euo pipefail
cd "$(dirname "$0")/.."
PY=/opt/homebrew/bin/python3.14
SRC=${1:-$HOME/Downloads/結合試験項目表.xlsx}
DST=${2:-$HOME/Downloads/結合試験項目表_E2E反映.xlsx}
# 項目表に書くのは合格・不合格だけ（依頼者 2026-11-10）。判定が「実施不可」のケースは書かない（スキップ）
IDS=.runs/sheet_ids_to_write.txt
export E2E_SHEET_WRITER="${E2E_SHEET_WRITER:-栗野}"   # 依頼者 2026-11-13: 実施者は栗野
python3 tools/rerun_hold.py 2>/dev/null || true   # 流し直し待ちのケースを書かない（2026-11-12）
mkdir -p .runs
python3 - <<'PY' > "$IDS"
import csv
skip = {r["一覧のテストID"] for r in csv.DictReader(open("review/dev_judgements.tsv"), delimiter="\t") if r["結果"] not in ("合格", "不合格")}
# 書くのは栗野さんの受け持ちの機能だけ（review/WORK_SPLIT.tsv。依頼者 2026-11-12「自分の担当分だけでおk」）
mine = {r["機能ID"] for r in csv.DictReader(open("review/WORK_SPLIT.tsv"), delimiter="\t") if r["受け持ち"] == "栗野さん"}
# 項目表に齋藤さんが記入済みのケースは書かない・写さない（review/saito_overlap_ids.txt。依頼者 2026-11-12）
import os
saito = {l.strip() for l in open("review/saito_overlap_ids.txt") if l.startswith("IT-")} if os.path.exists("review/saito_overlap_ids.txt") else set()
hold = set().union(*[{l.strip() for l in open(f) if l.startswith("IT-")} for f in ("review/evidence_hold_ids.txt", "review/rerun_hold_ids.txt") if os.path.exists(f)])  # エビデンスの見直しで保留（2026-11-12）
# 依頼者 2026-11-13「合否出す時にそれが本当に正しいかの正確さがほしい」: 独立した検証を通ったものだけ書く（review/verified_ids.txt）
verified = {l.strip() for l in open("review/verified_ids.txt") if l.startswith("IT-")} if os.path.exists("review/verified_ids.txt") else None
# 2026-11-14: 確かめたのは「その実施」のエビデンス。流し直して実施日時が変わったら、確かめ直すまで書かない（review/verified_runs.tsv）
import json
_m = {r["一覧のテストID"]: r["cases/のテストID"] for r in csv.DictReader(open("../integration_test/casegen/all_test_cases_id_map.tsv"), delimiter="\t")}
_runs = {r["一覧のテストID"]: r["確かめた実施日時"] for r in csv.DictReader(open("review/verified_runs.tsv"), delimiter="\t")} if os.path.exists("review/verified_runs.tsv") else None
def _same_run(t):
    if _runs is None: return True
    if t not in _runs: return False
    e = _m.get(t, t); p = f"evidence_dev/{'-'.join(e.split('-')[1:3])}/{e}/result.json"
    try: return (json.load(open(p)).get("実施日時") or "") == _runs[t]
    except Exception: return False
for l in open("review/dev_judged_ids.txt"):
    t = l.strip()
    if verified is not None and t not in verified: continue
    if not _same_run(t): continue
    if t and t not in skip and t not in saito and t not in hold and "-".join(t.split("-")[1:3]) in mine:
        print(t)
PY
[ -s "$IDS" ] || { echo "開発環境で判定し終えたケースがまだ無い"; exit 0; }
out=$($PY tools/sheet_update.py "$SRC" --no-xlsx --only "$IDS" --dev-evidence evidence_dev 2>/dev/null | sed -n 's/^出力: //p')
$PY tools/sheet_update.py "$SRC" --no-xlsx --only "$IDS" --dev-evidence evidence_dev --out "$out" 2>/dev/null | grep '^書き込む行'
# 依頼者 2026-11-12: ダウンロードした項目表そのものを更新する（DST が SRC と同じとき）。書く前の元のファイルは .runs/sheet_backup/ に控える
if [ "$(cd "$(dirname "$DST")" && pwd)/$(basename "$DST")" = "$(cd "$(dirname "$SRC")" && pwd)/$(basename "$SRC")" ]; then
  mkdir -p .runs/sheet_backup
  tmp="$out/更新後.xlsx"
  $PY tools/sheet_patch.py "$SRC" "$out/直接更新用.tsv" "$tmp"
  cp -p "$SRC" ".runs/sheet_backup/$(basename "$SRC" .xlsx)_$(date +%Y%m%d_%H%M%S).xlsx"
  mv "$tmp" "$DST"
else
  $PY tools/sheet_patch.py "$SRC" "$out/直接更新用.tsv" "$DST"
fi
echo "人の記入があって書かなかった行: $out/人の記入あり.tsv"
