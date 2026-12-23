#!/usr/bin/env python3
"""事前準備とシードのグッズのカテゴリの書き方を番号2へ直す（依頼者決定 2026-12-23。規則は catmap.py）。 apply.py

  python3 goods_category/apply.py           # 当てずに件数と残りを出す
  python3 goods_category/apply.py --apply   # 当てる
- 当てる先: ../cases/ のケース表（事前準備）とシード表（論理名・状態・属性・用途・投入方法）、外したケースの表の「元_事前準備」とシードの表。
- 手順・期待結果は書き換えない。何度流しても同じ。apply_rulings.py の最後（shared_env/apply.py の後）からも呼ぶ。
"""
import collections, pathlib, sys

D = pathlib.Path(__file__).resolve().parent
CG = D.parent
sys.path.insert(0, str(D))
from catmap import G, left, SKIP_FUNCS, SKIP_ROWS  # noqa: E402

CASE_COLS = {"事前準備", "元_事前準備"}
SEED_COLS = {"論理名", "状態・属性", "用途", "投入方法"}
TARGETS = [
    ("cases/*_test_cases.tsv", CASE_COLS),
    ("cases/*_seed_data.tsv", SEED_COLS),
    ("excluded_open_cases.tsv", CASE_COLS), ("excluded_open_seeds.tsv", SEED_COLS),
    ("excluded_hold_cases.tsv", CASE_COLS), ("excluded_hold_seeds.tsv", SEED_COLS),
    ("excluded_scope_cases.tsv", CASE_COLS), ("excluded_scope_seeds.tsv", SEED_COLS),
    ("excluded_dup_cases.tsv", CASE_COLS), ("excluded_dup_seeds.tsv", SEED_COLS),
    ("excluded_ut_cases.tsv", CASE_COLS), ("excluded_ut_seeds.tsv", SEED_COLS),
]


def rows(p):
    ls = [l.rstrip("\n").split("\t") for l in open(p, encoding="utf-8")]
    return ls[0], [x for x in ls[1:] if x and x != [""]]


def write(p, h, rs):
    p.write_text("".join("\t".join(r) + "\n" for r in [h] + rs), encoding="utf-8")


def func_of(rid):
    # IT-M03-27-006 / S-M03-27-MASTER → M03-27
    parts = rid.split("-")
    return f"{parts[1]}-{parts[2]}" if len(parts) >= 3 else ""


def main(apply=True):
    cnt, rest, changed = collections.Counter(), collections.Counter(), []
    for pat, cols in TARGETS:
        for p in sorted(CG.glob(pat)):
            h, rs = rows(p)
            idx = [i for i, c in enumerate(h) if c in cols]
            n = 0
            for r in rs:
                rid = r[0]
                if func_of(rid) in SKIP_FUNCS or rid in SKIP_ROWS:
                    continue
                for i in idx:
                    if i < len(r):
                        new = G(r[i])
                        if new != r[i]:
                            changed.append((p.name, rid, h[i]))
                            r[i] = new
                            n += 1
                        for w in left(r[i]):
                            rest[(func_of(rid), w)] += 1
            if n:
                cnt[p.name] += n
                if apply:
                    write(p, h, rs)
    print(("当てた" if apply else "当てる予定"), sum(cnt.values()), "セル", len(cnt), "ファイル")
    if rest:
        print("当てずに残った語（除外したものを除く）:")
        for (f, w), v in sorted(rest.items()):
            print(f"  {f}\t{w}\t{v}")
    out = D / "changed_cells.tsv"
    if apply:
        with open(out, "a", encoding="utf-8") as fh:
            for c in changed:
                fh.write("\t".join(c) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main(apply="--apply" in sys.argv))
