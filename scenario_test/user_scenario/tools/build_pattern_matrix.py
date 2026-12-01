"""業務パターン×シナリオの〇（シナリオ単位）を確かめる。〇表の列の並べ方も持つ（build_test_pattern_matrix.py が使う）。

行＝シナリオ、列＝業務パターン（数量・金額・決済・キャンセル・返品などの業務条件の値）。
そのシナリオがその値を通すなら〇、通さないなら空欄。〇が1つも無い列が抜け。
2026-11-30 依頼者「違いがなければ片方削除して」：パターン×シナリオ.xlsx は出さない。パターン×テスト.xlsx の〇をシナリオごとに
まとめると、11シートとも列・シナリオ・〇が同じだった。シナリオ単位の〇（cond_map・pattern_map）はゲートとして残す。

入力（網羅マトリクス/<業務>/）
  factors.tsv      業務条件の値（既存）
  cond_map.tsv     値ごとに通るシナリオ（既存。抜けの判定用に1本ずつ）。〇にも数える
  pattern_cols.tsv 列の並べ方：条件ID・分類（数量・金額・決済…）。ここに無い条件は「その他」
  pattern_map.tsv  値ID・シナリオID・引用・備考。cond_map に無い〇を全部足す
引用は、そのシナリオ自身の本文（scenario_list の自分の行・L4・matrix_<ID>/）にある文をそのまま写す。
ゲートは build_coverage_matrix.py と同じ。

使い方
  python3 tools/build_pattern_matrix.py dump <シナリオID>     そのシナリオ自身の本文を出す（引用を探す用）
  python3 tools/build_pattern_matrix.py check [業務 ...]
"""
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_coverage_matrix import BIZ, OUT, US, check_quote, read, scenario_index  # noqa: E402

# 分類の並び（pattern_cols.tsv の分類はこの中から。無いものは最後）
ORDER = ["数量", "金額", "決済", "配送", "注文者・会員", "ポイント", "商品", "在庫・欠品", "キャンセル", "返品",
         "入金", "業務フローパターン", "業務フローの分岐", "エラー・例外", "画面の操作", "法令の表示", "その他"]


def titles():
    out = {}
    lists = list(US.glob("*/scenario_list.md")) + list(US.glob("通しシナリオ/*/scenario_list.md"))
    for f in lists:
        for m in re.finditer(r"^\| (U[A-Z]{2}-\d+) \| ([^|]+)\|", f.read_text(encoding="utf-8"), flags=re.M):
            out.setdefault(m.group(1), m.group(2).strip())
    return out


def own_ids(biz):
    f = US / biz / "scenario_list.md"
    return list(dict.fromkeys(re.findall(r"^\| (U[A-Z]{2}-\d+) \|", f.read_text(encoding="utf-8"), flags=re.M)))


ROW = re.compile(r"^\| (U[A-Z]{2}-\d+) \|")


def strict_index(idx):
    """〇の表では、ほかのシナリオの行（先頭の列が別のID）にある文を、そのシナリオの根拠にしない。"""
    out = {}
    for sid, (folder, text) in idx.items():
        lines = [l for l in text.splitlines() if not (ROW.match(l) and ROW.match(l).group(1) != sid)]
        out[sid] = (folder, "\n".join(lines))
    return out


def load(biz, idx):
    d = OUT / biz
    facs = read(d / "factors.tsv")
    fac = {r["値ID"]: r for r in facs}
    errors = []
    marks = defaultdict(set)  # 値ID → {シナリオID}
    for name in ("cond_map.tsv", "pattern_map.tsv"):
        for r in read(d / name):
            vid = r["値ID"].strip()
            if vid not in fac:
                errors.append(f"{biz}/{name}: factors に無い値ID {vid}")
                continue
            if fac[vid]["扱い"] != "対象":
                errors.append(f"{biz}/{name}: 扱いが「{fac[vid]['扱い']}」の値に〇がある {vid}")
            errors += check_quote(biz, name, r, idx)
            marks[vid].add(r["シナリオID"].strip())
    if not errors:  # テスト単位の〇表の〇も、そのシナリオの〇に数える
        from build_coverage_matrix import test_level_marks
        for vid, sids in test_level_marks(biz).items():
            if vid in fac and fac[vid]["扱い"] == "対象":
                marks[vid] |= sids
    cls = {r["条件ID"].strip(): r["分類"].strip() for r in read(d / "pattern_cols.tsv")}
    for k, v in cls.items():
        if v not in ORDER:
            errors.append(f"{biz}/pattern_cols: 分類「{v}」は ORDER に無い（{k}）")
    return facs, marks, cls, errors


def cid(f):
    return f.get("条件ID") or f["値ID"].rsplit("-", 1)[0]


# Excel に出さない条件（2026-11-25 依頼者「人が見るうえでノイズになる列と行は削除してほしい」）
#   P（業務フローパターン）：業務フローのパターン名の列。〇は本文にパターン名がある所だけで、
#   「〇が無い＝分岐を通っていない」と読まれる。パターンと分岐の通り方は 業務フローとの照合/業務パターンとシナリオの対応表.xlsx が受け持つ。
#   pattern_map.tsv・cond_map.tsv の〇は消さない（ゲートと 網羅マトリクス.xlsx はそのまま数える）
HIDE_IN_XLSX = {"P"}


def shown_cols(facs, cls):
    """Excel に出す列：対象の値だけ（2026-11-20 依頼者「不要な行列は削除」）、HIDE_IN_XLSX の条件を除く"""
    return [f for f in columns(facs, cls) if f["扱い"] == "対象" and cid(f) not in HIDE_IN_XLSX]


def columns(facs, cls):
    first = {}
    for i, f in enumerate(facs):
        first.setdefault(cid(f), i)
    rank = {c: i for i, c in enumerate(ORDER)}
    return sorted(facs, key=lambda f: (rank.get(cls.get(cid(f), "その他"), len(ORDER)), first[cid(f)],
                                       facs.index(f)))


def cmd_check(bizs):
    idx = strict_index(scenario_index())
    errors = []
    for biz in bizs:
        errors += load(biz, idx)[3]
    print("\n".join(errors) if errors else "OK")
    return errors


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else "check"
    if cmd == "dump":
        idx = strict_index(scenario_index())
        sid = sys.argv[2]
        print(f"# {sid}（{idx[sid][0]}）\n{idx[sid][1]}")
    elif cmd == "check":
        sys.exit(1 if cmd_check(sys.argv[2:] or list(BIZ)) else 0)
    elif cmd == "xlsx":
        sys.exit("パターン×シナリオ.xlsx は 2026-11-30 に出すのをやめた（パターン×テスト.xlsx の〇をシナリオごとにまとめたものと同じ）。"
                 "〇表は、提出用の「条件×テスト」のシート（tools/build_customer_report.py xlsx）で見る")


if __name__ == "__main__":
    main()
