#!/usr/bin/env python3
"""根拠の確かめのあとの直しを codex に確かめてもらう依頼文と、直しの前後の差を作る。 mk_review_c1.py <直す前の cases/ の控え>
→ review/<機能ID>_C1_diff.txt（ケース・シード・項目・仕分けの、変わった行の前後）・review/C1_all_prompt.md"""
import glob, pathlib, sys
G = pathlib.Path(__file__).resolve().parent
B = pathlib.Path(sys.argv[1])
INFO = {"A05-04": ("カスタマイズ", "pf-eccube3", "0505"), "A06-03": ("カスタマイズ", "pf-api", "0506"),
        "A07-05": ("現行踏襲", "pf-api", "0507"), "A15-09": ("現行踏襲", "deck-api", "なし（0515）"),
        "A15-10": ("現行踏襲", "deck-api", "なし（0515）"), "A15-12": ("現行踏襲", "deck-api", "なし（0515）"),
        "B06-01": ("新規実装", "なし", "0406"), "M03-27": ("カスタマイズ", "pf-eccube3", "0204"),
        "M04-05": ("現行踏襲", "pf-eccube3", "0202"), "M04-13": ("新規実装", "なし", "0202"),
        "M04-17": ("カスタマイズ", "pf-eccube3", "0202"), "M11-01": ("カスタマイズ", "pf-eccube3", "0201"),
        "M13-08": ("カスタマイズ", "pf-eccube3", "0214")}
rows = []
for f in sorted(INFO):
    out = []
    for kind in ("test_cases", "seed_data", "items", "dispositions"):
        name = f"{f}_kb_{kind}.tsv"
        def load(p):
            ls = [l for l in p.read_text(encoding="utf-8").split("\n")[1:] if l.strip()]
            return {l.split("\t", 1)[0]: l for l in ls}
        a, b = load(B / name), load(G / "cases" / name)
        for k in sorted(set(a) | set(b)):
            if a.get(k) != b.get(k):
                out.append(f"## {name} {k}\n- 前: {a.get(k, '（無し）')}\n- 後: {b.get(k, '（無し・外した）')}\n")
    (G / f"review/{f}_C1_diff.txt").write_text("\n".join(out), encoding="utf-8")
    k, r, x = INFO[f]
    rows.append(f"| {f} | {k} | {r} | {x} |")
    print(f, len(out), "行の差")
s = (G / "REVIEW_C1_PROMPT.md").read_text(encoding="utf-8").replace("{NAME}", "13機能").replace("{TARGETS}", "\n".join(rows))
(G / "review/C1_all_prompt.md").write_text(s, encoding="utf-8")
