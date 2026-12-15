#!/usr/bin/env python3
"""判断待ちだった単位の追加分（機能間のCRUDの2回目）の、項目表の末尾に足す行を作る。 build_sheet_rows_kp.py <写しの casegen>

2026-12-15。build_sheet_rows_kc.py を写して直した。今回のケースは、kc の表にあって今の一覧（../../all_test_cases_id_map.tsv）に無いもの。
写しの一覧（追加分はまだ機能の並びの中）から取り出し、各機能の今の一覧の最後の番号の続きであることを確かめる。並びは機能ID・テストIDの順。
出力: sheet_append_p.tsv（今回の行だけ・17列・見出しつき）。あわせて sheet_append.tsv・sheet_append_id_map.tsv の末尾へ足す
（build_all_test_cases.py は sheet_append_id_map.tsv の順に一覧の末尾へ置くので、項目表に書く順と同じになる。何度流しても同じ）。
"""
import csv, glob, pathlib, sys

G = pathlib.Path(__file__).resolve().parent
CG = G.parent.parent
csv.field_size_limit(10**9)
W = pathlib.Path(sys.argv[1])
HDR = ["テストID", "観点ID", "基本設計書", "検証方法", "テストデータ", "事前準備", "手順", "期待結果",
       "実施者", "実施日", "実施結果", "備考", "集計判定", "再実施者", "再実施日", "再実施結果", "備考"]
rd = lambda p: list(csv.DictReader(open(p, encoding="utf-8"), delimiter="\t"))
cur = {r["cases/のテストID"]: r["一覧のテストID"] for r in rd(CG / "all_test_cases_id_map.tsv")}
kcall = []
for p in sorted(glob.glob(str(G / "cases/*_kc_test_cases.tsv"))):
    kcall += [l.split("\t", 1)[0] for l in open(p, encoding="utf-8").read().split("\n")[1:] if l.strip()]
smap = rd(G / "sheet_append_id_map.tsv")
done = {r["cases/のテストID"] for r in smap}
mine = [t for t in kcall if t not in cur]
assert not (set(mine) & done) or set(mine) <= done, "一部だけ足し済み"
lst = rd(W / "all_test_cases.tsv")
idm = {r["一覧のテストID"]: r["cases/のテストID"] for r in rd(W / "all_test_cases_id_map.tsv")}
new = {c: l for l, c in idm.items()}
moved = [c for c in cur if new.get(c) != cur[c]]
assert not moved, f"既存のケースの一覧のテストIDがずれる: {moved[:5]}"
assert set(new) - set(cur) == set(mine), "今回のケース以外に一覧に増えるケースがある"
rows = [r for r in lst if idm[r["テストID"]] in set(mine)]
assert len(rows) == len(mine)
cnt = {}
for l in cur.values():
    cnt[l[3:9]] = max(cnt.get(l[3:9], 0), int(l[-3:]))
rows.sort(key=lambda r: r["テストID"])
seen = {}
for r in rows:
    f = r["テストID"][3:9]
    seen[f] = seen.get(f, 0) + 1
    assert int(r["テストID"][-3:]) == cnt.get(f, 0) + seen[f], r["テストID"]
    assert r["基本設計書"].startswith("【強化テスト】機能間のCRUD（種類"), r["テストID"]
out = [[r[h] for h in HDR[:8]] + [""] * 9 for r in rows]
ids = [[r["テストID"], idm[r["テストID"]]] for r in rows]


def w(p, hdr, rs, mode):
    with open(p, mode, encoding="utf-8", newline="") as f:
        x = csv.writer(f, delimiter="\t", lineterminator="\n")
        if hdr: x.writerow(hdr)
        x.writerows(rs)


w(G / "sheet_append_p.tsv", HDR, out, "w")
if set(mine) <= done:
    old = {r["cases/のテストID"]: r["項目表のテストID"] for r in smap}
    assert all(old[c] == l for l, c in ids), "足し済みの対応が今回と違う"
    print("sheet_append*.tsv は足し済み")
else:
    w(G / "sheet_append.tsv", None, out, "a")
    w(G / "sheet_append_id_map.tsv", None, ids, "a")
    print("sheet_append*.tsv の末尾へ足した")
print(f"{len(out)}行・{len(seen)}機能")
