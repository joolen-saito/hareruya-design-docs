#!/usr/bin/env python3
"""バグ率で選んだ38機能（targets.tsv）ごとに、強化テストの著者が読む材料を units/<機能ID>/ に作る。 build_units.py <項目表の写し.xlsx> <課題の全文.json>

2026-12-14 依頼者「38機能の強化テストのケースを作って」。38機能は analyze.py の判定「強化テスト」（バグ率25%以上で、実装バグの不合格が全体の率より明らかに多い）。
<課題の全文.json> は Backlog の結合テスト課題（種別 957566）を /issues で読んだもの（読み取りだけ。analyze.py の fetch_issues と同じ問い合わせで、slim にしないもの）。

units/<機能ID>/design.txt     設計書の写し（../../zero_gap/build_units.py と同じ作り。行頭 L0001 が行番号、「##### 書番 シートID シート名」がシートの境目）
units/<機能ID>/bugs.md        この機能の不合格に結んだ「実装バグ」の課題（件名・状態・本文の全文・結んだ不合格のテストID）
units/<機能ID>/failed.tsv     この機能の不合格の行すべて（項目表のテストID・cases/ のテストID・解析結果・課題・備考）
units/<機能ID>/excluded.tsv   この機能のケースのうちテストから外したもの（保留・未確定・範囲外・重複・単体テストレベル）
units/<機能ID>/processes.tsv  ee の処理単位（FP の割り当て）
targets.tsv                    機能ID・機能名・区分・カスタマイズ区分・消化件数・不具合件数・実装バグの不合格・実装バグの課題・開始番号
不合格の判定・課題の結び方・解析結果の優先は analyze.py と同じ。
"""
import collections, csv, glob, html, json, pathlib, re, sys, zipfile

P = pathlib.Path(__file__).resolve().parent
CG = P.parents[1]
ROOT = CG.parents[1]
sys.path.insert(0, str(P))
import analyze  # noqa: E402

csv.field_size_limit(10**9)
FPW = ROOT.parent / "hareruya-design-docs-archive/2026-11-06/fp_scale/per_function/work"


def rd(p):
    return list(csv.DictReader(open(p, encoding="utf-8"), delimiter="\t"))


# ---- 設計書の写し（../../zero_gap/build_units.py の写し。そちらは import すると main() が走るので関数を写した）
def _norm(s):
    return re.sub(r"[\s|｜*`#>\-]", "", s)


def embedded(md, have):
    text = open(md, encoding="utf-8").read().split("\n")
    title = text[0].lstrip("# ").strip()
    h = _norm(have)
    if title and _norm(title) in h:
        return True
    ls = [_norm(l) for l in text if len(_norm(l)) >= 25 and not l.startswith("#")]
    if not ls:
        return True
    return sum(1 for l in ls if l[:25] in h) / len(ls) >= 0.3


def to_text(sec):
    sec = re.sub(r"<(script|style)\b.*?</\1>", "", sec, flags=re.S)
    sec = re.sub(r'src="data:[^"]+"', "", sec)
    sec = re.sub(r"<(s|del|strike)\b[^>]*>.*?</\1>", "", sec, flags=re.S)
    sec = re.sub(r"</t[dh]>", "\t", sec)
    sec = re.sub(r"</(tr|p|div|h\d|li|section|table)>|<br\s*/?>", "\n", sec)
    txt = html.unescape(re.sub(r"<[^>]+>", "", sec))
    lines = [re.sub(r"[ 　]+", " ", l).strip(" ") for l in txt.split("\n")]
    return [l.rstrip("\t") for l in lines if l.strip()]


def design_sheets():
    fmap = collections.defaultdict(list)
    for r in rd(ROOT / "functions/function-sheet-map.tsv"):
        if r["状態"] in ("確定", "候補") and r["シートID"]:
            fmap[(r["ブック"], r["シートID"])].append((r["機能No"], r["状態"]))
    sheets = collections.defaultdict(list)
    for path in sorted(glob.glob(str(ROOT / "excel_to_html/output/0*.html"))):
        if "詳細設計" in path:
            continue
        book = pathlib.Path(path).name[:4]
        s = open(path, encoding="utf-8").read()
        secs = re.split(r'(?=<section class="sheet-panel(?: is-active)?" id="sheet-\d+")', s)[1:]
        doc = not secs
        if doc:
            secs = re.split(r'(?=<section class="doc-section" id="[^"]+")', s)[1:]
        for sec in secs:
            sid = re.search(r'id="([^"]+)"', sec).group(1)
            m = re.search(r'class="sheet-heading"[^>]*>\s*(?:<h2[^>]*>)?(.*?)</h2>', sec, re.S) or re.search(r"<h[12][^>]*>(.*?)</h[12]>", sec, re.S)
            name = html.unescape(re.sub(r"<[^>]+>", "", m.group(1))).strip() if m else "?"
            if name in ("表紙", "目次"):
                continue
            fids = [(sid.upper(), "確定")] if doc else fmap.get((book, sid), [])
            conf = list(dict.fromkeys([f for f, st in fids if st == "確定"] or [f for f, st in fids]))
            if conf:
                lines = to_text(sec)
                for f in conf:
                    sheets[f].append((book, sid, name, lines))
    return sheets


def write_design(f, sheets, d):
    buf, n = [], 0
    for book, sid, name, lines in sheets.get(f, []):
        buf.append(f"##### {book} {sid} {name}\n")
        for l in lines:
            n += 1
            buf.append(f"L{n:04d}\t{l}\n")
    have = "".join(l for _, _, _, lines in sheets.get(f, []) for l in lines)
    for md in sorted(glob.glob(str(ROOT / f"functions/*/{f.lower()}_*.md"))):
        if "_archive" in md or (have and embedded(md, have)):
            continue
        buf.append(f"##### 機能設計書 {pathlib.Path(md).relative_to(ROOT)}\n")
        for l in open(md, encoding="utf-8").read().split("\n"):
            if l.strip():
                n += 1
                buf.append(f"L{n:04d}\t{l.rstrip()}\n")
    (d / "design.txt").write_text("".join(buf), encoding="utf-8")
    return n, "・".join(f"{b} {s} {nm}" for b, s, nm, _ in sheets.get(f, []))


def clean(s):
    return (s or "").replace("\t", " ").replace("\r", "").replace("\n", " ／ ")


def main():
    xlsx, ijson = sys.argv[1], sys.argv[2]
    targets = [r for r in rd(P / "bugrate_by_function.tsv") if r["判定"] == "強化テスト"]
    issues = {i["issueKey"].split("-")[1]: i for i in json.load(open(ijson, encoding="utf-8"))}
    ana = {k: analyze.analysis_result(i) for k, i in issues.items()}
    by_test = collections.defaultdict(set)
    for k, i in issues.items():
        for t in set(re.findall(r"IT-[A-Z]\d{2}-\d{2}-\d{3}", (i.get("summary") or "") + "\n" + (i.get("description") or ""))):
            by_test[t].add(k)
    idm = {r["一覧のテストID"]: r["cases/のテストID"] for r in rd(CG / "all_test_cases_id_map.tsv")}
    with zipfile.ZipFile(xlsx) as z:
        cases = analyze.read_sheet(z, analyze.SHEET_CASES)
    tf = {r["機能ID"] for r in targets}
    failed = collections.defaultdict(list)
    impl = collections.defaultdict(lambda: collections.defaultdict(list))
    for r in range(2, analyze.LAST_ROW + 1):
        row = cases.get(r, {})
        t = row.get("A", "")
        m = re.match(r"IT-([A-Z]\d{2}-\d{2})-", t)
        if not m or m.group(1) not in tf or analyze.judge(row.get("K", "")) != "不具合":
            continue
        fid = m.group(1)
        keys = set(re.findall(r"ECCUBE_HARERUYA-(\d+)", row.get("L", ""))) or by_test.get(t, set())
        keys = sorted(k for k in keys if k in ana)
        cls = next((p for p in analyze.PRI if any(ana[k] == p for k in keys)), "課題に結べない")
        failed[fid].append([t, idm.get(t, ""), cls, ",".join(f"{k}（{ana[k]}）" for k in keys), row.get("I", ""), clean(row.get("L", ""))[:600]])
        for k in keys:
            if ana[k] == "実装バグ":
                impl[fid][k].append(f"{t}（cases/ {idm.get(t, '?')}）")
    excl = collections.defaultdict(list)
    for fn, kind in (("excluded_hold_cases.tsv", "保留"), ("excluded_open_cases.tsv", "未確定"), ("excluded_scope_cases.tsv", "範囲外"),
                     ("excluded_dup_cases.tsv", "重複"), ("excluded_ut_cases.tsv", "単体テストレベル")):
        for r in rd(CG / fn):
            if kind == "重複":
                why = f"{r['種別']}（残すのは {r['残すテストID']}）：{r['理由']}"
            elif kind == "単体テストレベル":
                why = f"{r['区分']}：{r['理由']}"
            else:
                why = (r.get("除外理由") or (r.get("区分", "") + "：" + r.get("根拠", ""))) + ("：" + r["未確定の内容"] if r.get("未確定の内容") else "")
            excl[r["テストID"][3:9]].append([r["テストID"], kind, clean(why), clean(r["元_事前準備"]), clean(r["元_手順"]), clean(r["元_期待結果"])])
    tx = {r["ID"]: r for r in rd(FPW / "transactions.tsv")}
    procs = collections.defaultdict(list)
    for ap in sorted(glob.glob(str(FPW / "assign_G*.tsv"))):
        for a in rd(ap):
            for f in [x.strip().upper() for x in a["機能ID"].split(",") if x.strip()]:
                t = tx[a["ID"]]
                procs[f].append([a["ID"], t["種類"], t["コントローラアクション"], t["ルート名"], t["パス"], t["HTTPメソッド"], a["FP種別"], a["機能ID"]])
    sheets = design_sheets()
    out = []
    for tr in targets:
        f = tr["機能ID"]
        d = P / "units" / f
        d.mkdir(parents=True, exist_ok=True)
        nlines, sheetnames = write_design(f, sheets, d)
        # 開始番号: cases/ と外したケースで使った番号の続き（外した番号も欠番として残る）
        used = [int(x) for x in re.findall(rf"IT-{f}-(\d{{3}})", (CG / f"cases/{f}_test_cases.tsv").read_text(encoding="utf-8"))]
        used += [int(r[0].rsplit("-", 1)[1]) for r in excl.get(f, [])]
        start = max(used) + 1
        (d / "failed.tsv").write_text(
            "項目表のテストID\tcases/のテストID\t解析結果\t課題（解析結果）\t実施者\t備考（先頭600字）\n" +
            "".join("\t".join(r) + "\n" for r in failed[f]), encoding="utf-8")
        md = [f"# {f} {tr['機能名']} の実装バグの課題\n",
              "1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。\n",
              "課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。\n"]
        for k in sorted(impl[f], key=int):
            i = issues[k]
            md.append(f"\n---\n\n## ECCUBE_HARERUYA-{k}（{i['status']['name']}）{i.get('summary') or ''}\n")
            md.append(f"- 結んだ不合格: {'、'.join(impl[f][k])}\n")
            md.append(f"- 作成日: {(i.get('created') or '')[:10]}・更新日: {(i.get('updated') or '')[:10]}\n\n")
            md.append((i.get("description") or "").replace("\r", "") + "\n")
        (d / "bugs.md").write_text("".join(md), encoding="utf-8")
        (d / "excluded.tsv").write_text("テストID\t除外\t理由\t事前準備\t手順\t期待結果\n" +
                                        "".join("\t".join(r) + "\n" for r in excl.get(f, [])), encoding="utf-8")
        (d / "processes.tsv").write_text(
            "ID\t種類\tコントローラアクション\tルート名またはコマンド\tパス\tHTTPメソッド\tFP種別\t割り当てた機能ID\n" +
            "".join("\t".join(r) + "\n" for r in procs.get(f, [])), encoding="utf-8")
        out.append([f, tr["機能名"], tr["区分"], tr["カスタマイズ区分"], tr["消化件数"], tr["不具合件数"], tr["実装バグの不合格"],
                    str(len(impl[f])), f"{start:03d}", str(nlines), sheetnames])
    with open(P / "targets.tsv", "w", encoding="utf-8", newline="") as fp:
        w = csv.writer(fp, delimiter="\t", lineterminator="\n")
        w.writerow(["機能ID", "機能名", "区分", "カスタマイズ区分", "消化件数", "不具合件数", "実装バグの不合格", "実装バグの課題", "開始番号", "設計書の行数", "シート"])
        w.writerows(out)
    print(f"機能 {len(out)}・実装バグの課題（機能ごと）{sum(int(r[7]) for r in out)}・設計書の無い機能 {[r[0] for r in out if r[9] == '0']}")


if __name__ == "__main__":
    main()
