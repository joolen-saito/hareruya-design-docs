#!/usr/bin/env python3
"""項目表の対象機能一覧でステータス「対象」・消化件数0の機能（targets.tsv）ごとに設計書の写しを作る。 build_units.py

2026-12-14 に ../fp_gap/build_units.py を写した。違いは、FP の処理単位の表をアーカイブ（../../../../hareruya-design-docs-archive/2026-11-06/fp_scale/）から読むことと、
前回（2026-10-23 fp_gap）の観点の項目と扱いを units/<機能ID>/previous_fg.tsv に写すこと。
以下は写し元の説明。

../combination/build_units.py を 2026-10-23 に写した。違いは3つ。
- 対象は targets.tsv の機能（ケースが0件の機能も含む）。
- 外したケースに、重複（excluded_dup）と単体テストレベル（excluded_ut）の分も足す。著者が同じ観点を作り直さないため。
- units/<機能ID>/processes.tsv に、FP の割り当てでこの機能に付いた ee の処理単位（ルート・バッチのコマンド）を書く（../../../fp_scale/per_function/）。

units/<機能ID>/design.txt   その機能に対応するシート（function-sheet-map.tsv の確定・候補。Excel の無い冊子は機能ごとの節）を
                            いまのHTML設計書から文字に起こしてつないだもの。行頭に L0001 の通し番号。シートの境目に「##### 書番 シートID シート名」の行
units/<機能ID>/excluded.tsv  その機能のケースのうち、テストから外したもの（保留＝正解が設計書に無い、未確定＝作り方が決まらない）
units/_common/<書番>_<シートID>.txt   どの機能にも対応しないシート（別添資料・共通処理など）。冊子ごとの共通の定めを引くため
units/<機能ID>/processes.tsv  ee の処理単位（FP の割り当て。共有する処理は機能IDが複数）
units.tsv                    機能ID・機能名・シート・行数・ケース数・共通シート

文字に起こす規則は ../coverage_audit/build_units.py と同じ（取り消し線の中は落とす）。
対象は targets.tsv の機能（依頼者 2026-10-23「目安より少ない機能はケースを増やす・ケースが0件の機能もケースを作る」）。
"""
import csv, glob, html, pathlib, re, collections

ROOT = pathlib.Path(__file__).resolve().parents[3]
P = pathlib.Path(__file__).resolve().parent
C = P.parent
csv.field_size_limit(10**9)
FPW = ROOT.parent / "hareruya-design-docs-archive/2026-11-06/fp_scale/per_function/work"
FG = C / "fp_gap/cases"
# データで結果が変わる定めに現れやすい語。数量・件数・金額の語、条件の語、範囲の語、重ねの語
KEY = re.compile(r"数量|件数|合計|小計|端数|切り?捨|四捨五入|切り?上げ|残高|在庫数|上限|下限|複数|場合|0件|1件|１件|以上|以下|未満|超え"
                 r"|同一|既に|すでに|組み?合わ?せ|いずれか|ごとに|毎に|按分|税率|とき|時は")


def rd(p):
    return list(csv.DictReader(open(p, encoding="utf-8"), delimiter="\t"))


def _norm(s):
    return re.sub(r"[\s|｜*`#>\-]", "", s)


def embedded(md, have):
    """機能設計書がシートの文字に埋め込まれているか。埋め込まれた節は題名の行が残り、本文の行も5〜7割が一致する。
    埋め込まれていないものは題名が無く、一致はほぼ0割（2026-10-20 に全331本で分かれ方を見た）。"""
    text = open(md, encoding="utf-8").read().split("\n")
    title = text[0].lstrip("# ").strip()
    h = _norm(have)
    if title and _norm(title) in h:
        return True
    ls = [_norm(l) for l in text if len(_norm(l)) >= 25 and not l.startswith("#")]
    if not ls:   # 題名だけの機能設計書は足すものが無い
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


def main():
    fmap = collections.defaultdict(list)
    names = {}
    for r in rd(ROOT / "functions/function-sheet-map.tsv"):
        names.setdefault(r["機能No"], r["機能名"])
        if r["状態"] in ("確定", "候補") and r["シートID"]:
            fmap[(r["ブック"], r["シートID"])].append((r["機能No"], r["状態"]))
    ncase = {}
    for p in glob.glob(str(C / "cases/*_test_cases.tsv")):
        f = pathlib.Path(p).name[:6]
        ncase[f] = len(rd(p))
    excl = collections.defaultdict(list)
    for fn, kind in (("excluded_hold_cases.tsv", "保留"), ("excluded_open_cases.tsv", "未確定"), ("excluded_scope_cases.tsv", "範囲外"),
                     ("excluded_dup_cases.tsv", "重複"), ("excluded_ut_cases.tsv", "単体テストレベル")):
        for r in rd(C / fn):
            if kind == "重複":
                why = f"{r['種別']}（残すのは {r['残すテストID']}）：{r['理由']}"
            elif kind == "単体テストレベル":
                why = f"{r['区分']}：{r['理由']}"
            else:
                why = (r.get("除外理由") or (r.get("区分", "") + "：" + r.get("根拠", ""))) + ("：" + r["未確定の内容"] if r.get("未確定の内容") else "")
            excl[r["テストID"][3:9]].append([r["テストID"], kind, why.replace("\t", " "),
                                             r["元_事前準備"], r["元_手順"], r["元_期待結果"]])
    sheets = collections.defaultdict(list)   # 機能 -> [(書番, シートID, 名前, 行)]
    common = collections.defaultdict(list)   # 書番 -> [ファイル名]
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
            lines = to_text(sec)
            fids = [(sid.upper(), "確定")] if doc else fmap.get((book, sid), [])
            conf = list(dict.fromkeys([f for f, st in fids if st == "確定"] or [f for f, st in fids]))
            if not conf:
                d = P / "units/_common"
                d.mkdir(parents=True, exist_ok=True)
                fn = f"{book}_{sid}.txt"
                (d / fn).write_text(f"##### {book} {sid} {name}\n" +
                                    "".join(f"L{i:04d}\t{l}\n" for i, l in enumerate(lines, 1)), encoding="utf-8")
                common[book].append(f"{fn}（{name}）")
                continue
            for f in conf:
                sheets[f].append((book, sid, name, lines))
    out = []
    targets = [r["機能ID"] for r in rd(P / "targets.tsv")]
    tx = {r["ID"]: r for r in rd(FPW / "transactions.tsv")}
    procs = collections.defaultdict(list)
    for ap in sorted(glob.glob(str(FPW / "assign_G*.tsv"))):
        for a in rd(ap):
            for f in [x.strip().upper() for x in a["機能ID"].split(",") if x.strip()]:
                t = tx[a["ID"]]
                procs[f].append([a["ID"], t["種類"], t["コントローラアクション"], t["ルート名"], t["パス"], t["HTTPメソッド"], a["FP種別"], a["機能ID"]])
    for f in targets:
        ncase.setdefault(f, 0)
        d = P / "units" / f
        d.mkdir(parents=True, exist_ok=True)
        buf, n = [], 0
        for book, sid, name, lines in sheets.get(f, []):
            buf.append(f"##### {book} {sid} {name}\n")
            for l in lines:
                n += 1
                buf.append(f"L{n:04d}\t{l}\n")
        # HTML設計書にシートが無い機能（M01-01・M05-14・M11-05）は機能設計書を使う。
        # シートはあっても機能設計書がHTMLに埋め込まれていない機能（一覧画面のシートを共にする一括削除・CSV出力など）は、
        # 機能設計書を写しの末尾に足す。末尾なので、シートの行番号は変わらない（2026-10-20）
        have = "".join(l for _, _, _, lines in sheets.get(f, []) for l in lines)
        for md in sorted(glob.glob(str(ROOT / f"functions/*/{f.lower()}_*.md"))):
            if "_archive" in md:
                continue
            if have and embedded(md, have):
                continue
            buf.append(f"##### 機能設計書 {pathlib.Path(md).relative_to(ROOT)}\n")
            for l in open(md, encoding="utf-8").read().split("\n"):
                if l.strip():
                    n += 1
                    buf.append(f"L{n:04d}\t{l.rstrip()}\n")
        (d / "design.txt").write_text("".join(buf), encoding="utf-8")
        (d / "excluded.tsv").write_text(
            "テストID\t除外\t理由\t事前準備\t手順\t期待結果\n" +
            "".join("\t".join(x.replace("\t", " ").replace("\n", " ") for x in r) + "\n" for r in excl.get(f, [])),
            encoding="utf-8")
        (d / "processes.tsv").write_text(
            "ID\t種類\tコントローラアクション\tルート名またはコマンド\tパス\tHTTPメソッド\tFP種別\t割り当てた機能ID\n" +
            "".join("\t".join(r) + "\n" for r in procs.get(f, [])), encoding="utf-8")
        prev = []
        if (FG / f"{f}_fg_items.tsv").exists():
            disp = {r["項目ID"]: r for r in rd(FG / f"{f}_fg_dispositions.tsv")}
            for r in rd(FG / f"{f}_fg_items.tsv"):
                d0 = disp.get(r["項目ID"], {})
                prev.append([r["項目ID"], r["判定ID"], r["確かめること"], d0.get("扱い", ""), d0.get("理由", "")])
        (d / "previous_fg.tsv").write_text("項目ID\t判定ID\t確かめること\t扱い\t理由\n" +
            "".join("\t".join(x.replace("\t", " ").replace("\n", " ") for x in r) + "\n" for r in prev), encoding="utf-8")
        books = sorted({b for b, *_ in sheets.get(f, [])})
        out.append([f, names.get(f, ""), "・".join(f"{b} {s} {nm}" for b, s, nm, _ in sheets.get(f, [])), n, ncase[f],
                    "・".join(c for b in books for c in common.get(b, []))])
    with open(P / "units.tsv", "w", encoding="utf-8", newline="") as fp:
        w = csv.writer(fp, delimiter="\t", lineterminator="\n")
        w.writerow(["機能ID", "機能名", "シート", "行数", "ケース数", "共通シート"])
        w.writerows(out)
    print(f"機能 {len(out)}・設計書の無い機能 {sum(1 for r in out if r[3] == 0)}・共通シート {sum(map(len, common.values()))}")


main()
