#!/usr/bin/env python3
"""項目表「テストケース」の末尾に足す強化テスト（機能間のCRUD）の行を作る。 build_sheet_rows_kc.py <写しの casegen>

../bugrate_1st/build_sheet_rows_kb.py を 2026-12-15 に写して直したもの（依頼者 12/15「２は良い」で合流と項目表への記入を了承）。
final_dry_kc.sh が写しで作った一覧（all_test_cases.tsv・all_test_cases_id_map.tsv。バグ率の107件と機能間のCRUDの384件を合流済み・
CRUD はまだ末尾へ動かしていない）から、cases/*_kc_test_cases.tsv のケースの行だけを取り出し、項目表の17列（A〜Q）の形にする。
A〜H は一覧の8列（セル内の改行もそのまま）、I〜Q は空（強化テスト 4721・消化0件・バグ率の行と同じく A〜H だけ書く）。
今回のケースは各機能の cases/ の最後（バグ率のケースの後ろ）に足すので、既存のケースとバグ率のケースの番号は変わらず、
今回のケースはその機能の最後の番号の続きになる。これを今の一覧（../../all_test_cases.tsv）とバグ率の対応表で確かめる。
並びは機能ID・テストIDの順（バグ率と同じ）。
出力: sheet_append.tsv（17列・見出しつき）、sheet_append_id_map.tsv（項目表のテストID・cases/ のテストID）。
"""
import csv, glob, pathlib, sys

G = pathlib.Path(__file__).resolve().parent
CG = G.parent.parent
csv.field_size_limit(10**9)
W = pathlib.Path(sys.argv[1])
HDR = ["テストID", "観点ID", "基本設計書", "検証方法", "テストデータ", "事前準備", "手順", "期待結果",
       "実施者", "実施日", "実施結果", "備考", "集計判定", "再実施者", "再実施日", "再実施結果", "備考"]

mine = []
for p in sorted(glob.glob(str(G / "cases/*_kc_test_cases.tsv"))):
    mine += [l.split("\t", 1)[0] for l in open(p, encoding="utf-8").read().split("\n")[1:] if l.strip()]
assert len(mine) == len(set(mine))
kb = {r["cases/のテストID"]: r["項目表のテストID"]
      for r in csv.DictReader(open(G.parent / "bugrate_1st/sheet_append_id_map.tsv", encoding="utf-8"), delimiter="\t")}
lst = list(csv.DictReader(open(W / "all_test_cases.tsv", encoding="utf-8"), delimiter="\t"))
idm = {r["一覧のテストID"]: r["cases/のテストID"] for r in csv.DictReader(open(W / "all_test_cases_id_map.tsv", encoding="utf-8"), delimiter="\t")}
rows = [r for r in lst if idm[r["テストID"]] in set(mine)]
assert len(rows) == len(mine), (len(rows), len(mine))

# 既存のケースの一覧のテストIDが今の一覧と変わらず、バグ率のケースは項目表に書いたテストIDのまま
cur = {r["cases/のテストID"]: r["一覧のテストID"] for r in csv.DictReader(open(CG / "all_test_cases_id_map.tsv", encoding="utf-8"), delimiter="\t")}
new = {c: l for l, c in idm.items()}
moved = [c for c in cur if new.get(c) != cur[c]]
assert not moved, f"既存のケースの一覧のテストIDがずれる: {moved[:5]}"
off = [c for c in kb if new.get(c) != kb[c]]
assert not off, f"バグ率のケースの一覧のテストIDが項目表と違う: {off[:5]}"
assert set(new) - set(cur) == set(mine) | set(kb), "今回とバグ率のケース以外に一覧に増えるケースがある"
# 今回のケースは、その機能の今の一覧とバグ率の件数の続き
cnt = {}
for l in list(cur.values()) + list(kb.values()):
    cnt[l[3:9]] = max(cnt.get(l[3:9], 0), int(l[-3:]))
rows.sort(key=lambda r: r["テストID"])
seen = {}
for r in rows:
    f = r["テストID"][3:9]
    seen[f] = seen.get(f, 0) + 1
    assert int(r["テストID"][-3:]) == cnt.get(f, 0) + seen[f], r["テストID"]
    assert r["基本設計書"].startswith("【強化テスト】機能間のCRUD（種類"), r["テストID"]
out = [[r[h] for h in HDR[:8]] + [""] * 9 for r in rows]
with open(G / "sheet_append.tsv", "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f, delimiter="\t", lineterminator="\n")
    w.writerow(HDR); w.writerows(out)
with open(G / "sheet_append_id_map.tsv", "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f, delimiter="\t", lineterminator="\n")
    w.writerow(["項目表のテストID", "cases/のテストID"])
    w.writerows([[r["テストID"], idm[r["テストID"]]] for r in rows])
print(f"{len(out)}行・{len(seen)}機能")
