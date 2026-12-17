#!/usr/bin/env python3
"""
開発環境で「不合格」と確定したケースを、直すべきところの一覧にまとめる（依頼者 2026-11-10）。
  python3 tools/ng_list.py [--out ~/Downloads/不合格一覧.xlsx]

元: review/dev_judgements.tsv（PM・NG見直しの判定。結果が「不合格」の行）と evidence_dev の結果・画像。
列: No・テストID（項目表）・機能ID・不具合の区分（実装バグ／設計バグ／テスト設計バグ）・内容・NGの画像・実施日・正本のテストID・対応状況。
不具合の区分は判定の一文から推定する（「設計書内で食い違う／設計書の記載と食い違う」→設計バグ、「正本の問題」→テスト設計バグ、ほか→実装バグ）。
PM が正す必要があれば review/dev_judgements.tsv に「区分」列を足して上書きできる（あればそれを使う）。
Playwright のケースの NG は Backlog への起票は不要（チームの手順）。この一覧は修正の担当へ渡すためのもの。
"""
import argparse
import csv
import glob
import os

import openpyxl
from openpyxl.styles import Alignment, Font, PatternFill

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def kind(note: str) -> str:
    if "設計書内" in note or "設計書の記載と食い違" in note or "設計書内で" in note:
        return "設計バグ"
    if "正本の問題" in note or "ケースの誤り" in note:
        return "テスト設計バグ"
    return "実装バグ"


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default=os.path.expanduser("~/Downloads/不合格一覧.xlsx"))
    a = ap.parse_args()
    ev = {}
    for f in glob.glob(os.path.join(ROOT, "evidence_dev", "*", "results.tsv")):
        for r in csv.DictReader(open(f, encoding="utf-8"), delimiter="\t"):
            ev[r.get("一覧のテストID") or r["テストID"]] = r
    led = {}
    lp = os.path.join(ROOT, "review", "backlog_e2e_ledger.tsv")
    if os.path.exists(lp):
        for l in open(lp, encoding="utf-8").read().splitlines()[1:]:
            c = l.split("\t")
            if len(c) >= 2: led[c[0]] = c[1]
    rows = []
    for r in csv.DictReader(open(os.path.join(ROOT, "review", "dev_judgements.tsv"), encoding="utf-8"), delimiter="\t"):
        if r["結果"] != "不合格":
            continue
        sid = r["一覧のテストID"]
        e = ev.get(sid, {})
        shots = sorted(os.path.basename(p) for p in glob.glob(os.path.join(ROOT, "evidence_dev", os.path.dirname(e.get("エビデンス", "x/x")), f"{sid}_*.png")))
        ng_names = [n.replace(f"{sid}_", f"{sid}_NG_", 1) for n in shots]
        rows.append([sid, sid[3:9], r.get("区分") or kind(r["備考"]), r["備考"], "、".join(ng_names[:6]) + (" …" if len(ng_names) > 6 else ""),
                     (e.get("実施日時") or "")[:10].replace("-", "/"), r.get("正本のテストID", ""), led.get(r.get("正本のテストID", ""), ""), "未対応"])
    rows.sort(key=lambda x: (x[1], x[0]))
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "不合格一覧"
    head = ["No", "テストID", "機能ID", "不具合の区分", "内容（直すべきところ）", "NGの画像（Drive「エビデンス」）", "実施日", "正本のテストID", "Backlog の課題", "対応状況"]
    ws.append(head)
    for i, r in enumerate(rows, 1):
        ws.append([i, *r])
    for i, w in enumerate([5, 16, 9, 13, 60, 44, 11, 16, 22, 10], 1):
        ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w
    for c in ws[1]:
        c.font = Font(bold=True, color="FFFFFF")
        c.fill = PatternFill("solid", fgColor="8F4F4F")
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = Alignment(vertical="top", wrap_text=True)
    ws.freeze_panes = "C2"
    ws.auto_filter.ref = ws.dimensions
    # テストできない問題（環境・アプリの不具合でテストが前に進まないもの。依頼者 2026-11-11）: review/dev_blockers.tsv
    bp = os.path.join(ROOT, "review", "dev_blockers.tsv")
    if os.path.exists(bp):
        ws2 = wb.create_sheet("テストできない問題")
        bh = ["No", "区分", "内容（直すべきところ）", "機能ID", "影響ケース数", "直す担当の見込み", "E2Eでの扱い", "対応状況"]
        ws2.append(bh)
        for i, r in enumerate(csv.DictReader(open(bp, encoding="utf-8"), delimiter="\t"), 1):
            ws2.append([i, r["区分"], r["内容（直すべきところ）"], r["機能ID"], int(r["影響ケース数"] or 0), r["直す担当の見込み"], r["E2Eでの扱い"], "未対応"])
        for i, w in enumerate([5, 12, 60, 30, 12, 30, 18, 10], 1):
            ws2.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w
        for c in ws2[1]:
            c.font = Font(bold=True, color="FFFFFF")
            c.fill = PatternFill("solid", fgColor="8F4F4F")
        for row in ws2.iter_rows(min_row=2):
            for c in row:
                c.alignment = Alignment(vertical="top", wrap_text=True)
        ws2.freeze_panes = "C2"
    wb.save(a.out)
    by = {}
    for r in rows:
        by[r[2]] = by.get(r[2], 0) + 1
    print(f"不合格 {len(rows)} 件（{'・'.join(f'{k} {v}' for k, v in sorted(by.items()))}）: {a.out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
