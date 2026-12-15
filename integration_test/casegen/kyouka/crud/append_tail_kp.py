#!/usr/bin/env python3
"""一覧（all_test_cases.tsv）と対応表（all_test_cases_id_map.tsv）の末尾へ、判断待ちだった単位の追加分（sheet_append_p.tsv の行）を足す。 append_tail_kp.py <final_dry_kp.sh の置き場>

2026-12-15 に append_tail_kc.py を写した。以下は写し元の説明。

2026-12-15。一覧を本物の場所で作り直すと、E2E の結果の表（playwright_cases.tsv）とのずれで既存の 1,470 行の手書きの列・検証方法が
変わる（今回の合流と関係しない）。そこで作り直さず、final_dry_kc.sh が写しで作った一覧の末尾491件だけを、今の一覧の後ろへ足す。
足す前に、写しの一覧の先頭のテストIDが今の一覧と同じこと・対応表の先頭が同じこと・末尾が項目表へ書く行（A〜H）と同じことを確かめる。
すでに足してあれば何もしない（何度流しても同じ）。書き方は build_all_test_cases.py と同じ（タブ区切り・改行を含むセルは "" で囲む）。
"""
import csv, io, pathlib, sys

csv.field_size_limit(10**9)
G = pathlib.Path(__file__).resolve().parent
CG = G.parents[1]
S = pathlib.Path(sys.argv[1])


def rd(p):
    return list(csv.reader(open(p, encoding="utf-8", newline=""), delimiter="\t"))


kb, kc = [], rd(G / "sheet_append_p.tsv")[1:]
n = len(kb) + len(kc)
for name in ("all_test_cases.tsv", "all_test_cases_id_map.tsv"):
    cur, new = rd(CG / name), rd(S / name)
    assert cur[0] == new[0], name
    if len(cur) == len(new) and [r[0] for r in cur] == [r[0] for r in new]:
        print(name, "足し済み")
        continue
    assert len(new) - len(cur) == n, (name, len(cur), len(new), n)
    assert [r[0] for r in cur] == [r[0] for r in new[:len(cur)]], f"{name} の先頭のテストIDが違う"
    if name == "all_test_cases_id_map.tsv":
        assert cur == new[:len(cur)], "対応表の先頭が違う"
    tail = new[len(cur):]
    if name == "all_test_cases.tsv":
        assert all(r[:8] == s[:8] and not any(r[8:]) for r, s in zip(tail, kb + kc)), "末尾が項目表へ書く行と違う"
    b = io.StringIO()
    csv.writer(b, delimiter="\t", lineterminator="\n").writerows(tail)
    txt = (CG / name).read_text(encoding="utf-8")
    assert txt.endswith("\n")
    (CG / name).write_text(txt + b.getvalue(), encoding="utf-8")
    assert rd(CG / name) == cur + tail, f"{name} を読み直すと合わない"
    print(name, f"{len(cur) - 1} 件 → {len(cur) - 1 + len(tail)} 件")
