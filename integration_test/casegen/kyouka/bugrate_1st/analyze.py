#!/usr/bin/env python3
"""結合試験項目表の「対象機能一覧1週目FIX_20261214」のバグ率から、強化テストの境目を分析する。

使い方（このフォルダで）:
  python3 analyze.py <結合試験項目表.xlsx の写し> [--issues it_issues.json] [--fetch]

- 項目表は G ドライブから PowerShell の Copy-Item で写したものを渡す（WSL から G: は見えない）。
- バグ率は「テストケース1週目FIX_20261214」の実施結果から数え直す（集計判定の列の保存値は古い行がある）。
  式は項目表と同じ：合格＝「再テスト合格」を含む／先頭が合格・OK、不具合＝先頭が不合格・NG、範囲は 2〜12502 行。
- 不合格の行の課題は、備考の ECCUBE_HARERUYA-番号、無ければ課題の件名・本文にあるテストIDで結ぶ。
- 課題の不具合解析結果（customField_130403）で分ける。1行に複数の課題があれば 実装バグ＞設計バグ＞保留＞要望＞テスト設計バグ の順に1つ。
- --fetch で Backlog の結合テスト課題（種別 957566）を読み取りだけで取り直す。書き込みはしない。
出力: bugrate_by_function.tsv（対象の機能ごとの判定）と、標準出力の要約。
"""
import argparse
import collections
import csv
import json
import math
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
NS = "{http://schemas.openxmlformats.org/spreadsheetml/2006/main}"
RNS = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}"
SHEET_FUNCS = "対象機能一覧1週目FIX_20261214"
SHEET_CASES = "テストケース1週目FIX_20261214"
LAST_ROW = 12502  # 項目表の式の範囲（$A$2:$A$12502）と同じ
THRESHOLD = 0.25
SIGMA = 3.0
PRI = ["実装バグ", "設計バグ", "保留", "要望", "テスト設計バグ", "未設定"]


def read_sheet(z, name):
    wb = ET.fromstring(z.read("xl/workbook.xml"))
    rels = ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))
    rid = next(s.get(RNS + "id") for s in wb.iter(NS + "sheet") if s.get("name") == name)
    target = next(r.get("Target") for r in rels if r.get("Id") == rid)
    ss = [
        "".join(t.text or "" for t in si.iter(NS + "t"))
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall(NS + "si")
    ]
    rows = {}
    for _, el in ET.iterparse(z.open("xl/" + target.lstrip("/").removeprefix("xl/"))):
        if el.tag != NS + "row":
            continue
        r = int(el.get("r"))
        cells = {}
        for c in el.findall(NS + "c"):
            col = re.match(r"[A-Z]+", c.get("r")).group(0)
            v = c.find(NS + "v")
            val = v.text if v is not None else ""
            if c.get("t") == "s" and val != "":
                val = ss[int(val)]
            elif c.get("t") == "inlineStr":
                val = "".join(t.text or "" for t in c.iter(NS + "t"))
            cells[col] = val
        rows[r] = cells
        el.clear()
    return rows


def judge(k):
    t = k.strip()
    if "再テスト合格" in k or t[:2] == "合格" or t.upper()[:2] == "OK":
        return "合格"
    if t[:3] == "不合格" or t.upper()[:2] == "NG":
        return "不具合"
    return None


def fetch_issues(path):
    sys.path.insert(0, str(HERE.parents[3] / "design_impl_drift_report"))
    from lib_backlog import BacklogClient

    c = BacklogClient.from_environment(allow_write=False)
    pid = c.get_project("ECCUBE_HARERUYA")["id"]
    out, off = [], 0
    while True:
        r = c.get("/issues", {"projectId[]": [pid], "issueTypeId[]": [957566], "count": 100,
                              "offset": off, "order": "asc", "sort": "created"})
        out += r
        if len(r) < 100:
            break
        off += 100
    slim = [slim_issue(i) for i in out]
    path.write_text(json.dumps(slim, ensure_ascii=False, indent=0), encoding="utf-8")
    return slim


def slim_issue(i):
    """課題から使う所だけ残す（番号・状態・解析結果・件名と本文にあるテストID）。"""
    text = (i.get("summary") or "") + "\n" + (i.get("description") or "")
    return {"no": i["issueKey"].split("-")[1], "status": i["status"]["name"], "analysis": analysis_result(i),
            "test_ids": sorted(set(re.findall(r"IT-[A-Z]\d{2}-\d{2}-\d{3}", text)))}


def analysis_result(issue):
    for f in issue["customFields"]:
        if f["id"] == 130403:
            x = f.get("value")
            if isinstance(x, dict):
                return x["name"]
    return "未設定"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx")
    ap.add_argument("--issues", default=str(HERE / "it_issues_slim.json"))
    ap.add_argument("--fetch", action="store_true")
    a = ap.parse_args()

    ipath = Path(a.issues)
    issues = fetch_issues(ipath) if a.fetch else json.loads(ipath.read_text(encoding="utf-8"))
    issues = [slim_issue(i) if "issueKey" in i else i for i in issues]
    ana = {i["no"]: i["analysis"] for i in issues}
    by_test = collections.defaultdict(set)
    for i in issues:
        for t in i["test_ids"]:
            by_test[t].add(i["no"])

    with zipfile.ZipFile(a.xlsx) as z:
        funcs = read_sheet(z, SHEET_FUNCS)
        cases = read_sheet(z, SHEET_CASES)

    st = collections.defaultdict(collections.Counter)
    impl_keys = collections.defaultdict(set)
    for r in range(2, LAST_ROW + 1):
        row = cases.get(r, {})
        m = re.match(r"IT-([A-Z]\d{2}-\d{2})-", row.get("A", ""))
        j = judge(row.get("K", ""))
        if not m or not j:
            continue
        fid = m.group(1)
        if j == "合格":
            st[fid]["pass"] += 1
            continue
        st[fid]["fail"] += 1
        keys = set(re.findall(r"ECCUBE_HARERUYA-(\d+)", row.get("L", ""))) or by_test.get(row["A"], set())
        keys = {k for k in keys if k in ana}
        if not keys:
            st[fid]["未起票"] += 1
            continue
        cls = next(p for p in PRI if any(ana[k] == p for k in keys))
        st[fid][cls] += 1
        impl_keys[fid] |= {k for k in keys if ana[k] == "実装バグ"}

    recs = []
    for r in sorted(funcs):
        row = funcs[r]
        if r == 1 or not row.get("A") or row.get("F") != "対象":
            continue
        s = st[row["A"]]
        n = s["pass"] + s["fail"]
        recs.append(dict(fid=row["A"], name=row.get("B", ""), kubun=row.get("C", ""), bunrui=row.get("D", ""),
                         cust=row.get("E", ""), n=n, fail=s["fail"], impl=s["実装バグ"],
                         impl_issues=len(impl_keys[row["A"]]), design=s["設計バグ"], hold=s["保留"],
                         testdesign=s["テスト設計バグ"], unlinked=s["未起票"],
                         saved_pass=row.get("H", ""), saved_fail=row.get("I", "")))
    done = [x for x in recs if x["n"] > 0]
    N = sum(x["n"] for x in done)
    p = sum(x["fail"] for x in done) / N
    pi = sum(x["impl"] for x in done) / N
    for x in recs:
        n = x["n"]
        x["rate"] = x["fail"] / n if n else None
        x["impl_rate"] = x["impl"] / n if n else None
        x["z"] = (x["rate"] - p) / math.sqrt(p * (1 - p) / n) if n else None
        x["z_impl"] = (x["impl_rate"] - pi) / math.sqrt(pi * (1 - pi) / n) if n else None
        if not n:
            x["verdict"], x["why"] = "消化0", "合格・不具合が0件で率が出ない"
        elif x["rate"] < THRESHOLD:
            x["verdict"], x["why"] = "対象外", "バグ率25%未満"
        elif x["z_impl"] > SIGMA:
            why = f"実装バグの不合格{x['impl']}件（課題{x['impl_issues']}件）が全体の率より明らかに多い"
            if x["impl_issues"] == 1:
                why += "・1つの課題で落ちており、修正後の再実施で初めて確かめられる部分がある"
            x["verdict"], x["why"] = "強化テスト", why
        else:
            why = []
            if x["z"] > SIGMA:
                why.append("不合格の率は全体より明らかに高いが実装バグの集中ではない")
            elif n < 10:
                why.append(f"消化{n}件で少なく偶然の範囲")
            else:
                why.append("偶然の範囲（全体の率との差が3σ以内）")
            if x["unlinked"]:
                why.append(f"課題に結べない不合格{x['unlinked']}件（解析結果が分からない）")
            other = x["testdesign"] + x["design"] + x["hold"]
            if other:
                why.append(f"実装バグ以外{other}件（テスト設計バグ{x['testdesign']}・設計バグ{x['design']}・保留{x['hold']}）")
            x["verdict"] = "内訳を見て決める" if x["z"] > SIGMA else "様子見"
            x["why"] = "・".join(why)

    out = HERE / "bugrate_by_function.tsv"
    cols = ["機能ID", "機能名", "区分", "分類", "カスタマイズ区分", "判定", "理由", "消化件数", "不具合件数", "バグ率",
            "実装バグの不合格", "実装バグ率", "実装バグの課題数", "テスト設計バグの不合格", "設計バグの不合格", "保留の不合格",
            "課題に結べない不合格", "ずれ（全体）", "ずれ（実装バグ）", "シート保存値の合格", "シート保存値の不具合"]
    order = {"強化テスト": 0, "内訳を見て決める": 1, "様子見": 2, "対象外": 3, "消化0": 4}
    f2 = lambda v: "" if v is None else f"{v:.3f}"
    with out.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, delimiter="\t", lineterminator="\n")
        w.writerow(cols)
        for x in sorted(recs, key=lambda x: (order[x["verdict"]], -(x["rate"] or 0), x["fid"])):
            w.writerow([x["fid"], x["name"], x["kubun"], x["bunrui"], x["cust"], x["verdict"], x["why"], x["n"], x["fail"],
                        f2(x["rate"]), x["impl"], f2(x["impl_rate"]), x["impl_issues"], x["testdesign"], x["design"],
                        x["hold"], x["unlinked"], f2(x["z"]), f2(x["z_impl"]), x["saved_pass"], x["saved_fail"]])

    rates = sorted(x["rate"] for x in done)
    q = lambda v: rates[round(v * (len(rates) - 1))]
    F = sum(x["fail"] for x in done)
    print(f"対象 {len(recs)} 機能（消化あり {len(done)}・消化0 {len(recs) - len(done)}）消化 {N} 件・不具合 {F} 件")
    print(f"全体のバグ率 {p:.1%}・実装バグだけの率 {pi:.1%}")
    print(f"機能ごとのバグ率 中央 {q(.5):.1%}・上位4分の1の境目 {q(.75):.1%}・上位1割の境目 {q(.9):.1%}")
    tot = collections.Counter()
    for x in done:
        for k in ["impl", "testdesign", "design", "hold", "unlinked"]:
            tot[k] += x[k]
    print("不合格の内訳 実装バグ {impl}・テスト設計バグ {testdesign}・設計バグ {design}・保留 {hold}・課題に結べない {unlinked}".format(**tot))
    ab = [x for x in done if x["z"] > SIGMA or x["z_impl"] > SIGMA]
    print(f"全体より明らかに高い（{SIGMA:g}σ超）機能 {len(ab)}・そのうち最も低いバグ率 {min(x['rate'] for x in ab):.1%}")
    print("境目\t機能数\t不具合の割合\t3σ超の漏れ")
    for th in [0.15, 0.20, 0.25, 0.30, 0.35, 0.40, 0.50]:
        sel = [x for x in done if x["rate"] >= th]
        miss = sum(1 for x in ab if x["rate"] < th)
        print(f"{th:.0%}以上\t{len(sel)}\t{sum(x['fail'] for x in sel) / F:.0%}\t{miss}")
    print(collections.Counter(x["verdict"] for x in recs))
    stale = [x["fid"] for x in recs if x["saved_pass"] != "" and (int(float(x["saved_pass"])) != x["n"] - x["fail"] or int(float(x["saved_fail"])) != x["fail"])]
    print(f"シートの保存値が数え直しと違う機能 {len(stale)}: {' '.join(stale)}")
    print(f"→ {out}")


if __name__ == "__main__":
    main()
