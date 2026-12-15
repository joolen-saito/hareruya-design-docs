#!/usr/bin/env bash
# final_dry_kc.sh <作業用の写しの置き場>  本物へ当てる前の最後の試し（2026-12-15。依頼者「２は良い」で合流を了承）。
# 写しに、バグ率の107件と機能間のCRUDの384件を合流し、除外の4段を流し、一覧を作る道具に末尾の並べ方を足して（patch_build_all_kc.py）、
# 1回目の一覧（CRUD はまだ機能の並びの中）から項目表へ書く行を作り（build_sheet_rows_kc.py → この置き場の sheet_append*.tsv）、
# 2回目の一覧（CRUD を末尾へ）が今の一覧＋末尾491件になるかを確かめる（check_tail_kc.py）。前提条件の検査も流す。本物の cases/ には触れない。流し終えたら写しは消す。
set -eu
trap 'echo "止まった行: $LINENO" >&2' ERR
CG=$(cd "$(dirname "$0")/../.." && pwd)
W=$1/casegen
mkdir -p "$W"
nice rsync -a --delete --exclude coverage_audit/ --exclude datapattern/units/ --exclude datapattern/audit/ --exclude datapattern/verify/ \
  --exclude datapattern/review/ --exclude gapfill/review/ --exclude combination/units/ --exclude combination/review/ \
  --exclude combination/factors/ --exclude dedup/inputs/ --exclude dedup/judg/ --exclude dedup/prompts/ --exclude ut_layer/inputs/ --exclude ut_layer/judg/ --exclude ut_layer/prompts/ \
  --exclude precond/gen/ --exclude precond/review/ --exclude '*/review/*_out.txt' "$CG/" "$W/"
cd "$W"
rm -f kyouka/crud/sheet_append_id_map.tsv
nice python3 "$CG/kyouka/crud/patch_build_all_kc.py" "$W"
nice python3 kyouka/bugrate_1st/merge_kb.py
nice python3 kyouka/crud/merge_kc.py
for s in exclude_open exclude_scope exclude_dup exclude_ut; do nice python3 $s.py | tail -2; done
nice python3 build_all_test_cases.py > "$1/build_all1.txt"
nice python3 "$CG/kyouka/crud/build_sheet_rows_kc.py" "$W"
cp "$CG/kyouka/crud/sheet_append_id_map.tsv" kyouka/crud/
nice python3 build_all_test_cases.py > "$1/build_all2.txt"
cat "$1/build_all2.txt"
nice python3 "$CG/kyouka/crud/check_tail_kc.py" "$CG" "$W" || echo "check_tail_kc: 不一致あり"
nice python3 precond/gate_precond.py --all > "$1/gate_all.txt" || true
tail -3 "$1/gate_all.txt"
for f in excluded_open_cases.tsv excluded_scope_cases.tsv excluded_dup_cases.tsv excluded_ut_cases.tsv excluded_hold_cases.tsv; do
  cmp -s "$CG/$f" "$f" && echo "$f 変わらない" || echo "$f 変わった"
done
cp all_test_cases.tsv all_test_cases_id_map.tsv "$1/"
rm -rf "$W"
