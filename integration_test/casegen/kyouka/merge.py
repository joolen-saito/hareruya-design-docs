#!/usr/bin/env python3
"""強化テストのケース（kyouka/<機能ID>_cases.tsv）とシード（kyouka/<機能ID>_seeds.tsv）を cases/ へ合流する。 merge.py

2026-12-14 依頼者「ECCUBE_HARERUYA-4721 … 結合テスト項目書に強化テストの位置づけでケースを追加して」「ファイルの末尾に強化テストであることが
わかるように追加して」。cases/ のテストIDは機能のケースの続き番号にする（一覧のテストIDは build_all_test_cases.py が振り直す）。
一覧（all_test_cases.tsv）では、ここに載せたケースを機能の並びから抜いて末尾に置く（build_all_test_cases.py が kyouka/*_cases.tsv を読む）。

何度流しても同じ（同じテストID・シードIDが cases/ にあれば中身を置き換え、無ければ末尾に足す）。あわせて次の表にも載せる。
- precond/added_cases.tsv（テストID／追加日／由来）: gate_precond の G6 が基線との差として数える
- precond/readonly_cases/<機能ID>.tsv（テストID／理由）: ケース専用シードを使わない読み取りだけのケース（G4）
"""
import pathlib

D = pathlib.Path(__file__).resolve().parent
CG = D.parent
DATE = "2026-12-14"
ORIGIN = "強化テスト（ECCUBE_HARERUYA-4721 No.{}）"


def rows(p):
    ls = [l.rstrip("\n").split("\t") for l in open(p, encoding="utf-8")]
    return ls[0], [x for x in ls[1:] if x and x != [""]]


def upsert(path, new, key=0):
    """path の表へ new の行を置き換えまたは末尾に追加する。変えた行の数を返す"""
    h, old = rows(path)
    assert all(len(r) == len(h) for r in new), path
    pos = {r[key]: i for i, r in enumerate(old)}
    n = 0
    for r in new:
        if r[key] in pos:
            if old[pos[r[key]]] != r:
                old[pos[r[key]]] = r
                n += 1
        else:
            pos[r[key]] = len(old)
            old.append(r)
            n += 1
    path.write_text("\n".join("\t".join(r) for r in [h] + old) + "\n", encoding="utf-8")
    return n


def main():
    for src in sorted(D.glob("*_cases.tsv")):
        fid = src.name.split("_")[0]
        ch, C = rows(src)
        sh, S = rows(D / f"{fid}_seeds.tsv")
        _, R = rows(D / f"{fid}_readonly.tsv")
        assert ch == rows(CG / f"cases/{fid}_test_cases.tsv")[0], f"ケースの列が cases/ と違う: {src}"
        assert sh == rows(CG / f"cases/{fid}_seed_data.tsv")[0], f"シードの列が cases/ と違う: {fid}"
        nc = upsert(CG / f"cases/{fid}_test_cases.tsv", C)
        ns = upsert(CG / f"cases/{fid}_seed_data.tsv", S)
        item = {r[0]: r[10].split("｜")[0].rsplit("No.", 1)[1] for r in C}
        na = upsert(CG / "precond/added_cases.tsv", [[t, DATE, ORIGIN.format(item[t])] for t in item])
        nr = upsert(CG / f"precond/readonly_cases/{fid}.tsv", R)
        print(f"{fid}: ケース {len(C)} 件（変更 {nc}）・シード {len(S)} 件（変更 {ns}）・added_cases 変更 {na}・readonly 変更 {nr}")


if __name__ == "__main__":
    main()
