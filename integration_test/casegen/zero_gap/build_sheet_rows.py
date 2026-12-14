#!/usr/bin/env python3
"""項目表「テストケース」の末尾に足す行を作る。 build_sheet_rows.py <gate_dry_zg.sh の置き場>

gate_dry_zg.sh が写しで作った一覧（all_test_cases.tsv）から、今回ケースを足した機能の行だけを取り出し、
項目表の17列（A〜Q）の形にする。A〜H は一覧の8列（セル内の改行もそのまま）、I〜L（実施者・実施日・実施結果・備考）は空、
M（集計判定）は項目表の既存の行と同じ式、N〜Q（再実施者・再実施日・再実施結果・備考）は空。
これらの機能は項目表に1行も無いので、一覧のテストID（機能ごとの001からの連番）がそのまま項目表のテストIDになる。
出力: sheet_append.tsv（17列・見出しつき・式は2行目を起点にした行番号）、sheet_append.xlsx（同じ内容。Excel で行ごと写すと式の行番号が貼った先に合わせて変わる）、
sheet_append_id_map.tsv（項目表のテストID・cases/ のテストID）。
"""
import csv, pathlib, re, sys

G = pathlib.Path(__file__).resolve().parent
csv.field_size_limit(10**9)
W = pathlib.Path(sys.argv[1])
FIDS = sorted({p.name.split("_")[0] for p in (G / "cases").glob("*_zg_test_cases.tsv")
               if len(p.read_text(encoding="utf-8").strip().split("\n")) > 1})
HDR = ["テストID", "観点ID", "基本設計書", "検証方法", "テストデータ", "事前準備", "手順", "期待結果",
       "実施者", "実施日", "実施結果", "備考", "集計判定", "再実施者", "再実施日", "再実施結果", "備考"]


def formula(r):
    return (f'=IF($A{r}="","",IF(OR(ISNUMBER(SEARCH("再テスト合格",K{r})),LEFT(TRIM(K{r}),2)="合格",LEFT(UPPER(TRIM(K{r})),2)="OK"),"合格",'
            f'IF(OR(LEFT(TRIM(K{r}),3)="不合格",LEFT(UPPER(TRIM(K{r})),2)="NG"),"不具合",IF(OR(TRIM(K{r})="",TRIM(K{r})="未実施"),"未実施",'
            f'IF(TRIM(K{r})="同上",IF(LEFT($A{r},10)=LEFT($A{r - 1},10),M{r - 1},"要確認"),"未確定")))))')


lst = list(csv.DictReader(open(W / "all_test_cases.tsv", encoding="utf-8"), delimiter="\t"))
idm = {r["一覧のテストID"]: r["cases/のテストID"] for r in csv.DictReader(open(W / "all_test_cases_id_map.tsv", encoding="utf-8"), delimiter="\t")}
rows = [r for r in lst if re.match(r"IT-([A-Z]\d\d-\d\d)-", r["テストID"]).group(1) in FIDS]
out = []
for i, r in enumerate(rows, 2):
    out.append([r[h] for h in HDR[:8]] + ["", "", "", "", formula(i), "", "", "", ""])
with open(G / "sheet_append.tsv", "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f, delimiter="\t", lineterminator="\n")
    w.writerow(HDR); w.writerows(out)
with open(G / "sheet_append_id_map.tsv", "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f, delimiter="\t", lineterminator="\n")
    w.writerow(["項目表のテストID", "cases/のテストID"])
    w.writerows([[r["テストID"], idm[r["テストID"]]] for r in rows])
try:
    import openpyxl
    from openpyxl.styles import Alignment
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = "テストケース（末尾に足す行）"
    ws.append(HDR)
    for x in out:
        ws.append(x)
    for row in ws.iter_rows(min_row=2):
        for c in row[:8]:
            c.alignment = Alignment(wrap_text=True, vertical="top")
    wb.save(G / "sheet_append.xlsx")
except ImportError:
    print("openpyxl が無いので xlsx は作らない（excel_to_html/.venv/bin/python で流す）")
print(f"{len(out)}行（{', '.join(f + ':' + str(sum(1 for r in rows if r['テストID'][3:9] == f)) for f in FIDS)}）")
