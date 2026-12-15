#!/usr/bin/env bash
# final_dry_kp.sh <作業用の写しの置き場>  判断待ちだった単位の追加分を本物へ当てる前の最後の試し（2026-12-15。final_dry_kc.sh を写した）。
# 写しに合流（merge_kb → merge_kc）と除外の4段を流し、1回目の一覧（追加分はまだ機能の並びの中）から項目表へ書く行を作り（build_sheet_rows_kp.py →
# sheet_append_p.tsv、sheet_append*.tsv の末尾へ足す）、2回目の一覧（追加分を末尾へ）が今の一覧＋末尾の追加分になるかを確かめる。前提条件の検査も流す。写しは消す。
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
nice python3 "$CG/kyouka/crud/patch_build_all_kc.py" "$W"
nice python3 kyouka/bugrate_1st/merge_kb.py
nice python3 kyouka/crud/merge_kc.py
for s in exclude_open exclude_scope exclude_dup exclude_ut; do nice python3 $s.py | tail -1; done
nice python3 build_all_test_cases.py > "$1/build_all1.txt"
nice python3 "$CG/kyouka/crud/build_sheet_rows_kp.py" "$W"
cp "$CG/kyouka/crud/sheet_append_id_map.tsv" "$CG/kyouka/crud/sheet_append.tsv" kyouka/crud/
nice python3 build_all_test_cases.py > "$1/build_all2.txt"
cat "$1/build_all2.txt"
nice python3 - "$CG" "$W" <<'E'
import csv, sys, pathlib
csv.field_size_limit(10**9)
A, B = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
rd = lambda p: list(csv.reader(open(p, encoding="utf-8", newline=""), delimiter="\t"))
cur, new = rd(A / "all_test_cases.tsv"), rd(A / "kyouka/crud/sheet_append_p.tsv")[1:]
got = rd(B / "all_test_cases.tsv")
print("今", len(cur) - 1, "・写し", len(got) - 1, "・追加", len(new))
print("先頭のテストIDが同じ:", [r[0] for r in cur] == [r[0] for r in got[:len(cur)]])
print("先頭の A〜H が同じ行:", sum(a[:8] == b[:8] for a, b in zip(cur[1:], got[1:])), "/", len(cur) - 1)
tail = got[len(cur):]
print("末尾が項目表へ書く行と同じ:", len(tail) == len(new) and all(r[:8] == s[:8] and not any(r[8:]) for r, s in zip(tail, new)))
mc, mn = rd(A / "all_test_cases_id_map.tsv"), rd(B / "all_test_cases_id_map.tsv")
print("対応表の先頭が同じ:", mc == mn[:len(mc)], "・増えた行:", len(mn) - len(mc))
E
nice python3 precond/gate_precond.py --all > "$1/gate_all.txt" || true
tail -1 "$1/gate_all.txt"
for f in excluded_open_cases.tsv excluded_scope_cases.tsv excluded_dup_cases.tsv excluded_ut_cases.tsv excluded_hold_cases.tsv; do
  cmp -s "$CG/$f" "$f" && echo "$f 変わらない" || echo "$f 変わった"
done
cp all_test_cases.tsv all_test_cases_id_map.tsv "$1/"
rm -rf "$W"
