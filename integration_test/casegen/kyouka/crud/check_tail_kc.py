#!/usr/bin/env python3
"""写しで作り直した一覧が「今の一覧のまま、末尾にバグ率の107件と機能間のCRUDの384件が増えるだけ」かを確かめる。 check_tail_kc.py <今の casegen> <写しの casegen>

2026-12-15。今の一覧の行（手書きの4列を含む全列）が写しの先頭とすべて同じこと、続く行が項目表へ書いた行（バグ率の sheet_append.tsv・
この置き場の sheet_append.tsv）の A〜H と同じこと、対応表も先頭が同じことを見る。違えば機能・列ごとに出して止まる。
"""
import csv, pathlib, sys

csv.field_size_limit(10**9)
A, B = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
G = pathlib.Path(__file__).resolve().parent


def rd(p):
    return list(csv.reader(open(p, encoding="utf-8", newline=""), delimiter="\t"))


cur, new = rd(A / "all_test_cases.tsv"), rd(B / "all_test_cases.tsv")
kb, kc = rd(G.parent / "bugrate_1st/sheet_append.tsv")[1:], rd(G / "sheet_append.tsv")[1:]
print(f"今 {len(cur) - 1} 件・写し {len(new) - 1} 件・バグ率 {len(kb)}・CRUD {len(kc)}")
ng = 0
assert cur[0] == new[0], "見出しが違う"
for i, (a, b) in enumerate(zip(cur[1:], new[1:]), 1):
    if a != b:
        ng += 1
        if ng <= 20:
            print("違う行", i, a[0], b[0], [(cur[0][j], a[j][:40], b[j][:40]) for j in range(len(a)) if a[j] != b[j]])
print("今の一覧の部分で違う行:", ng)
tail = new[len(cur):]
assert len(tail) == len(kb) + len(kc), (len(tail), len(kb), len(kc))
bad = [(i, r[0], s[0]) for i, (r, s) in enumerate(zip(tail, kb + kc)) if r[:8] != s[:8] or any(r[8:])]
print("末尾で項目表へ書く行と違う行:", len(bad), bad[:5])
mc, mn = rd(A / "all_test_cases_id_map.tsv"), rd(B / "all_test_cases_id_map.tsv")
print("対応表の先頭で違う行:", sum(a != b for a, b in zip(mc, mn)), "・増えた行:", len(mn) - len(mc))
sys.exit(1 if ng or bad or len(mn) - len(mc) != len(kb) + len(kc) else 0)
