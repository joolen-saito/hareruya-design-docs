#!/usr/bin/env python3
"""合流（merge_kb.py・merge_kc.py）で書き直した cases/ のファイルの既存の行を、直前のコミットの書き方のまま戻す。 keep_raw_kc.py [<コミット>]

2026-12-15。合流の道具はファイルを csv で書き直すので、セルの中に「"」を含む既存の行が「"」で囲み直される（読めば同じ値）。
既存の行には触れない約束なので、読んだ値が「コミットの行＋末尾に足した行」になっていることを確かめ、コミットの文字のまま＋足した行に置き換える。
"""
import csv, io, subprocess, sys, pathlib

csv.field_size_limit(10**9)
CG = pathlib.Path(__file__).resolve().parents[2]
REV = sys.argv[1] if len(sys.argv) > 1 else "HEAD"
fs = subprocess.run(["git", "diff", "--name-only", REV, "--", "cases/"], cwd=CG, capture_output=True, text=True, check=True).stdout.split()
fixed = same = 0
for f in fs:
    p = CG.parents[1] / f
    old = subprocess.run(["git", "show", f"{REV}:{f}"], cwd=CG, capture_output=True, text=True).stdout
    new = p.read_text(encoding="utf-8")
    o = [r for r in csv.reader(io.StringIO(old), delimiter="\t") if r]
    n = [r for r in csv.reader(io.StringIO(new), delimiter="\t") if r]
    assert o, f"コミットに無いファイル: {f}"
    assert n[:len(o)] == o, f"既存の行の値が変わっている: {f}"
    add = n[len(o):]
    b = io.StringIO()
    csv.writer(b, delimiter="\t", lineterminator="\n").writerows(add)
    txt = (old if old.endswith("\n") else old + "\n") + b.getvalue()
    assert [r for r in csv.reader(io.StringIO(txt), delimiter="\t") if r] == n, f
    if txt != new:
        p.write_text(txt, encoding="utf-8")
        fixed += 1
    else:
        same += 1
print(f"{len(fs)} ファイル（書き方を戻した {fixed}・そのまま {same}）")
