"""(tobe) つきの業務フローのシートの組で、どちらのシートを元にするか（人が読む Excel に出す範囲）。

2026-11-26 依頼者「（tobe）があるシートを優先して、(tobe)シートがなければ、ついていないシートを元にシナリオを書く」。
2026-11-30 依頼者「（tobe）が書かれているシートはtobeがついていないシートのいずれかのみにしてください。どちらでシナリオテストを作成すべきか
調査して」→ 調査（提出用/review/元にするシートの調査_2026-11-30.md）のおすすめ「おすすめどおりで直して」：
  店頭買取・在庫管理・通販受注管理は (tobe) の無い方、商品登録・編集は (tobe) を元にする（3行目の注記と中身）。
  元にしないシートの要素は1つも出さない（11/26 の「元にしないシートからは、元にしたシートに無いパターンだけ出す」はやめた）。
  商品登録・編集の 4-6 部門更新（2026-11-05 依頼者の決定で試験する）は、(tobe) の図の asis の区間の 4-6 として出す。

使う道具：build_step_table.py（紐づけの2ファイル）・build_flow_proof.py（証明用の対応表）・build_route_table.py（業務パターンと
シナリオの対応表）・build_customer_report.py（提出用）。照合（verify_flow_coverage.py）と各道具の確かめは両方のシートを全部見る。
ここで決めるのは Excel に出す範囲だけ。
"""
import bisect
import csv
from collections import defaultdict
from pathlib import Path

DEST = Path(__file__).resolve().parents[1] / "業務フローとの照合"

ALL = "（シートごと）"
OTHER = {  # 元にしないシートの番号: (元にするシートの番号, 出さないパターン（ALL＝シートごと出さない）, それでも出す工程 {R: 理由})
    # 2026-11-30 依頼者「（tobe）が書かれているシートはtobeがついていないシートのいずれかのみにしてください」「おすすめどおりで直して」：
    # 組のどちらか一方だけを元にし、元にしないシートの要素は1つも出さない（提出用/review/元にするシートの調査_2026-11-30.md）
    "07": ("06", ALL, {}),
    "09": ("10", ALL, {}),
    "13": ("12", ALL, {}),
    "17": ("16", ALL, {}),
}
BASE_NOTE = {  # 元にするシート → 元にした理由（シートの3行目の注記と中身）
    "06": "店頭買取の3行目の注記「※tobeではなくこちらを新フローとして記載しています。」",
    "10": "商品登録・編集の3行目の注記「※商品登録・編集 (tobe)シートに4.6.7の業務について在庫に関するtobeを記載」。(tobe) は商品登録・編集の全パターンを含み、9 スタン落ちが増える",
    "12": "在庫管理の3行目の注記「※asis→tobeの形式ではなく、新規に業務フローを起こしている（このファイルを新業務に修正）。」",
    "16": "通販受注管理の3行目の注記「※すでにあるtobeで問題ないので変更なし」。通販受注管理（tobe）はパターンが2つ（13 在庫移動準備業務・4 発送業務）だけ",
}
REST = {"07": "出さない（店頭買取 (tobe) にだけあるパターンは無い）",
        "09": "出さない（4-6 部門更新は、商品登録・編集 (tobe) の図の asis の区間の 4-6 として試験する。2026-11-05 依頼者の決定）",
        "13": "出さない（在庫管理 (tobe) にだけある 14 別部署からの発送依頼処理は載せない。UZK-06 の別部署の行は手順書に残る）",
        "17": "出さない（13 在庫移動準備業務は載せない。UTS-13 は手順書に残る。4 発送業務は通販受注管理の 4 で通す）"}


def _tsv(name):
    with open(DEST / name, encoding="utf-8") as f:
        return list(csv.DictReader(f, delimiter="\t"))


def pattern_of(st):
    """工程の行 → パターンの＃（＃の先頭。「（番号なし）」の工程は前の工程のパターン）"""
    cur, out = "", {}
    for x in sorted(st):
        n = st[x]["#"]
        if n and n != "（番号なし）":
            cur = n.split("-")[0]
        out[x] = cur
    return out


def kept_rows(no, st, errors=None):
    """そのシートで出す工程の行（03_工程.tsv の R）。元にしないシート（OTHER）は、元にするシートに無いパターンの工程と、
    決定で出す工程（とその見出し）だけ"""
    if no not in OTHER:
        return set(st)
    base, drop, exc = OTHER[no]
    if drop == ALL:
        return set()
    if errors is not None:
        plist = defaultdict(set)
        for r in _tsv("02_パターン.tsv"):
            plist[r["業務フロー"][:2]].add(r["番号"])
        for n in sorted(drop - plist[no]) + sorted(drop - plist[base]):
            errors.append(f"業務フロー {no}：出さないパターン ＃{n} が {no} か {base} のパターンの一覧に無い")
        for x in exc:
            if x not in st or st[x]["扱い"] == "見出し":
                errors.append(f"業務フロー {no} R{x}：決定で出す工程が 03_工程.tsv に無い")
    pat = pattern_of(st)
    exc_pat = {pat[x] for x in exc if x in pat}
    return {x for x in st if pat[x] not in drop or x in exc or (pat[x] in exc_pat and st[x]["扱い"] == "見出し")}


_cache = {}


def _steps():
    if "steps" not in _cache:
        steps = defaultdict(dict)
        for r in _tsv("03_工程.tsv"):
            steps[r["業務フロー"][:2]][int(r["R"][1:])] = r
        _cache["steps"] = steps
        _cache["kept"] = {no: kept_rows(no, st) for no, st in steps.items()}
        _cache["keys"] = {no: sorted(st) for no, st in steps.items()}
    return _cache


def reset():
    """03_工程.tsv を書き直したあと（照合を流し直したあと）に呼ぶ"""
    _cache.clear()


def keep_pattern(no, num):
    """パターンの行（＃）を出すか。決定で出す工程があっても、パターンの行は元にするシートの方に出す"""
    return no not in OTHER or (OTHER[no][1] != ALL and num not in OTHER[no][1])


def keep_row(no, r):
    """Excel の行（工程・判断の図形・条件の文の R）を出すか。その行を含む工程（＃の行）で決める"""
    if no not in OTHER:
        return True
    c = _steps()
    keys = c["keys"].get(no, [])
    i = bisect.bisect_right(keys, r)
    return bool(i) and keys[i - 1] in c["kept"][no]


def lines():
    """見方に書く文（(tobe) の組ごとの扱い）"""
    import flow_from_xlsx as fx
    out = []
    for o, (b, _, _) in OTHER.items():
        out.append(f"　・{fx.md_source(b)[1]}を元にする（{BASE_NOTE[b]}）。{fx.md_source(o)[1]}：{REST[o]}")
    return out
