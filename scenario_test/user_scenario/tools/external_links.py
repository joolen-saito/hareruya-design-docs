"""外部連携の洗い出し（各業務の scenario_list.md の網羅の表）を読み、提出用の「外部連携の対応表」の行を作る（2026-12-01 依頼者「外部連携もシナリオの中に盛り込んで」）。

元：外部連携（連携の網羅）・スマレジ連携（スマレジ連携の網羅）・MTGバイヤー（連携の網羅）・分析・集計（設計書の網羅のうち 0310）。
お客様向けの行は `提出用/外部連携.tsv`。1行＝連携の内容1つ。
  連携先／連携の内容／判定（テストする・対象外・載せない）／元の行（網羅の表の行の文。「 ∥ 」区切り）／設計書（元の行から読めないときの指定。空なら元の行から読む）／理由
- 通すシナリオ＝元の行の「シナリオ」の列のIDを合わせたもの（手では書かない）
- 元にしない (tobe) などのシート（tobe_sheets.py）の業務フローは、元の設計書に出さない
止まる条件：網羅の表の行がどの行にも出ない・2回出る／元の行の文が網羅の表に無い／「テストする」の行のシナリオが0／元の行が全部対象外なのに「テストする」、または対象外でない行が「対象外」の行にある／対象外・載せないに理由が無い
"""
import csv
import re
from pathlib import Path

US = Path(__file__).resolve().parents[1]
TSV = US / "提出用" / "外部連携.tsv"
SRC = [("外部連携", r"^## 連携の網羅", None), ("スマレジ連携", r"^## スマレジ連携の網羅", None), ("MTGバイヤー", r"^## 連携の網羅", None),
       ("分析・集計", r"^## 設計書の網羅", "0310")]
HEADERS = ("連携先", "処理（設計書のシート・機能No）", "出どころ", "設計書")
SID = re.compile(r"U[A-Z]{2}-\d{2}")
SKIP_FLOWS = {"07", "09", "13", "17"}  # 元にしないシート（tobe_sheets.py。店頭買取 (tobe)・商品登録・編集・在庫管理 (tobe)・通販受注管理 (tobe)）


def source_rows():
    """[(文, シナリオの列, 設計書などの番号が載る文)]"""
    out = []
    for folder, start, only in SRC:
        text = (US / folder / "scenario_list.md").read_text(encoding="utf-8")
        body = re.search(start + r".*?(?=^## |\Z)", text, re.M | re.S).group(0)
        head, prev = None, ""
        for line in body.split("\n"):
            if not line.startswith("|") or re.match(r"\|[\s\-:|]+\|$", line):
                continue
            c = [x.strip() for x in line.strip().strip("|").split("|")]
            if c[0] in HEADERS:
                head = c
                continue
            d = dict(zip(head, c))
            if only and not c[0].startswith(only):
                continue
            scen = d.get("シナリオ", d.get("通すシナリオ", ""))
            if folder == "スマレジ連携":
                key = f"{c[0]}：{c[1]}"
                src = prev if c[0].startswith("同 ") else c[0]
                if not c[0].startswith("同 "):
                    prev = c[0]
            elif folder == "分析・集計":
                key, src = f"{c[0]} {c[1]}", c[0]
            else:
                key = d["処理（設計書のシート・機能No）"]
                src = key + " " + next((v for k, v in d.items() if k.startswith("正本")), "")
            out.append((key, scen, src, folder))
    return out


def rows(titles, docs, flow_name):
    """（お客様向けの行, 止まる理由）。行＝[連携先, 連携の内容, 元の設計書, 判定, 通すシナリオ, 対象外の理由]"""
    errors, src, seen = [], {}, {}
    for key, scen, body, _ in source_rows():
        if key in src:
            errors.append(f"網羅の表に同じ文の行が2つある：{key[:60]}")
        src[key] = (scen, body)
    out = []
    with open(TSV, encoding="utf-8") as fh:
        recs = list(csv.DictReader(fh, delimiter="\t"))
    for r in recs:
        keys = [k for k in r["元の行"].split(" ∥ ") if k]
        for k in keys:
            if k not in src:
                errors.append(f"外部連携.tsv「{r['連携の内容'][:30]}」の元の行が網羅の表に無い：{k[:60]}")
            elif k in seen:
                errors.append(f"網羅の表の行が2回使われている：{k[:60]}")
            seen[k] = r
        ids, files = [], []
        for k in keys:
            scen, body = src.get(k, ("", ""))
            for s in SID.findall(scen):
                if s not in ids:
                    ids.append(s)
            for d in re.findall(r"(?<!\d)(0[2-6]\d{2})(?!\d)", body):
                if d in docs and docs[d] not in files:
                    files.append(docs[d])
            for f in re.findall(r"(?<![A-Z0-9])(O01-0\d)", body):
                if f"機能設計書 {f}" not in files and f != "O01-01":
                    files.append(f"機能設計書 {f}")
            m = re.match(r"(?:業務フロー)?(0[5-9]|1[0-8])[ 　]", body)
            for n in ([m.group(1)] if m else []) + re.findall(r"業務フロー(0[5-9]|1[0-8])", body):
                if n in SKIP_FLOWS:
                    continue
                try:
                    v = f"業務フロー「{flow_name(n)}」"
                except StopIteration:
                    continue
                if v not in files:
                    files.append(v)
        off = [k for k in keys if k in src and not SID.findall(src[k][0])]
        if r["判定"] == "テストする":
            if not ids:
                errors.append(f"外部連携.tsv「{r['連携の内容'][:30]}」に通すシナリオが無い")
            for s in ids:
                if s not in titles:
                    errors.append(f"外部連携.tsv「{r['連携の内容'][:30]}」のシナリオ {s} がシナリオ一覧に無い")
        else:
            if not r["理由"].strip():
                errors.append(f"外部連携.tsv「{r['連携の内容'][:30]}」（{r['判定']}）に理由が無い")
            if r["判定"] == "対象外" and len(off) != len(keys):
                errors.append(f"外部連携.tsv「{r['連携の内容'][:30]}」は対象外だが、シナリオのある行がある")
        if r["判定"] == "載せない":
            continue
        out.append([r["連携先"], r["連携の内容"], r["設計書"] or "\n".join(files), r["判定"],
                    "\n".join(f"{s} {titles.get(s, '')}" for s in ids) if r["判定"] == "テストする" else None,
                    r["理由"] if r["判定"] == "対象外" else None])
    for k in src:
        if k not in seen:
            errors.append(f"網羅の表の行が外部連携.tsv のどの行にも無い：{k[:70]}")
    return out, errors
