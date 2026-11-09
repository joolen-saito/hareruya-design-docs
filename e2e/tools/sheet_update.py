#!/usr/bin/env python3
"""
結合試験項目表（Google Drive の Excel をダウンロードしたもの）の「テストケース」シートへ、
E2E の判定（integration_test/casegen/all_test_cases.tsv の 実施者・実施日・実施結果）を写すための更新分を作る。

  python3 e2e/tools/sheet_update.py ~/Downloads/結合試験項目表.xlsx [--out <出力フォルダ>]

シートは書き換えない。出力（既定は e2e/.runs/sheet_update_<日時>/）:
  更新分.tsv        … 書き込む行だけ（シートの行番号・テストID・区分・実施者・実施日・実施結果・いまのシートの値）
  貼り付け用_I-K.tsv … シートの I2:K<最終行> にそのまま貼る3列（実施者・実施日・実施結果）。
                       人の記入は残し、E2E の行だけ新しい値にしたもの。ヘッダなし、シートと同じ行順
  人の記入あり.tsv   … 人（E2E 以外）が記入済みで、E2E にも結果がある行。上書きしない。確認用
  反映済み.xlsx      … 元の Excel の写しに更新分を書き込み、書き込んだセルの背景をオレンジにしたもの
                       （--xlsx-out で置き場所を変えられる。元の Excel は書き換えない）

区分:
  新規     シートの3列が空で、E2E の判定がある
  結果     シートが E2E の行で、実施結果が変わる
  日付     シートが E2E の行で、実施結果は同じで実施日だけ新しい
人の記入（実施者が E2E（Playwright）でない、または人の名前を含む）は決して書き換えない。
"""
import argparse
import csv
import datetime
import os
import sys
from pathlib import Path

import openpyxl
from openpyxl.styles import PatternFill

ROOT = Path(__file__).resolve().parents[2]
LIST = ROOT / "integration_test/casegen/all_test_cases.tsv"
E2E = "E2E（Playwright）"
E2E_NAMES = {E2E, "Playwright"}


def fmt_date(v) -> str:
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%Y-%m-%d")
    return "" if v is None else str(v).strip()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx")
    ap.add_argument("--out")
    ap.add_argument("--xlsx-out", help="更新分を書き込んだ Excel の写しの置き場所（既定は出力フォルダの 反映済み.xlsx）")
    ap.add_argument("--no-xlsx", action="store_true", help="Excel の写しを作らない")
    a = ap.parse_args()

    wb = openpyxl.load_workbook(a.xlsx, read_only=True, data_only=True)
    ws = wb["テストケース"]
    header = next(ws.iter_rows(min_row=1, max_row=1, values_only=True))
    need = ["テストID", "実施者", "実施日", "実施結果"]
    col = {h: header.index(h) for h in need}
    if [header[8], header[9], header[10]] != ["実施者", "実施日", "実施結果"]:
        print(f"シートの I〜K 列が 実施者・実施日・実施結果 でない（{header[8:11]}）。貼り付け用は作らない", file=sys.stderr)

    sheet = []  # (行番号, テストID, 実施者, 実施日, 実施結果)
    for i, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        tid = r[col["テストID"]]
        if not tid:
            continue
        sheet.append((i, str(tid).strip(), (r[col["実施者"]] or "").strip() if isinstance(r[col["実施者"]], str) else (r[col["実施者"]] or ""),
                      fmt_date(r[col["実施日"]]), (r[col["実施結果"]] or "")))

    with open(LIST, newline="") as f:
        rows = list(csv.reader(f, delimiter="\t"))
    h = rows[0]
    ix = {k: h.index(k) for k in need}
    ours = {r[ix["テストID"]]: (r[ix["実施者"]], r[ix["実施日"]], r[ix["実施結果"]]) for r in rows[1:]}

    missing = [t for _, t, *_ in sheet if t not in ours]
    if missing:
        print(f"一覧に無いテストIDがシートに {len(missing)} 件ある（例 {missing[:3]}）。一覧とシートの版が違う。止める", file=sys.stderr)
        return 1

    updates, people, paste = [], [], []
    for i, tid, who, day, res in sheet:
        o = ours[tid]
        new = (who, day, res)
        if o[0] == E2E:
            if (who, day, res) == ("", "", ""):
                updates.append((i, tid, "新規", *o, who, day, res)); new = o
            elif who in E2E_NAMES:
                if res != o[2]:
                    updates.append((i, tid, "結果", *o, who, day, res)); new = o
                elif day < o[1]:
                    updates.append((i, tid, "日付", *o, who, day, res)); new = o
            else:
                people.append((i, tid, who, day, res, *o))
        paste.append(new)

    out = Path(a.out) if a.out else ROOT / "e2e/.runs" / f"sheet_update_{datetime.datetime.now():%Y%m%d_%H%M}"
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "更新分.tsv", "w", newline="") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(["行", "テストID", "区分", "実施者", "実施日", "実施結果", "いまの実施者", "いまの実施日", "いまの実施結果"])
        w.writerows(updates)
    with open(out / "人の記入あり.tsv", "w", newline="") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(["行", "テストID", "シートの実施者", "シートの実施日", "シートの実施結果", "E2Eの実施者", "E2Eの実施日", "E2Eの実施結果"])
        w.writerows(people)
    with open(out / "貼り付け用_I-K.tsv", "w", newline="") as f:
        w = csv.writer(f, delimiter="\t", lineterminator="\n")
        w.writerows(paste)

    # 人の記入のある行をまたがない範囲（ブロック）に分けた貼り付け用。範囲の中の更新しない行は、いまの値（空か E2E）をそのまま書く
    human = {i for i, _, who, day, res in sheet if (who and who not in E2E_NAMES) or (not who and (day or res))}
    byrow = {s[0]: p for s, p in zip(sheet, paste)}
    blocks, cur = [], None
    for u in sorted(x[0] for x in updates):
        if cur and not any(r in human for r in range(cur[1] + 1, u)):
            cur[1] = u
        else:
            cur = [u, u]; blocks.append(cur)
    with open(out / "ブロック貼り付け.txt", "w") as f:
        for n, (s, e) in enumerate(blocks, 1):
            f.write(f"===== {n}/{len(blocks)}  I{s}:K{e}（{e - s + 1} 行）\n")
            for r in range(s, e + 1):
                f.write("\t".join(byrow[r]) + "\n")

    xlsx_out = None
    if not a.no_xlsx:
        xlsx_out = Path(a.xlsx_out) if a.xlsx_out else out / "反映済み.xlsx"
        write_xlsx(a.xlsx, xlsx_out, updates)

    from collections import Counter
    c = Counter(u[2] for u in updates)
    last = sheet[-1][0]
    print(f"出力: {out}")
    print(f"書き込む行 {len(updates)}（新規 {c['新規']}・結果が変わる {c['結果']}・日付だけ {c['日付']}）。人の記入があって上書きしない行 {len(people)}")
    print(f"貼り付け: シートの I2:K{last} を選び、貼り付け用_I-K.tsv の中身を貼る（{len(paste)} 行）")
    if xlsx_out:
        print(f"Excel の写し（書き込んだセルはオレンジ）: {xlsx_out}")
    return 0


ORANGE = PatternFill(fill_type="solid", start_color="FFFFC000", end_color="FFFFC000")


def write_xlsx(src: str, dst: Path, updates) -> None:
    """元の Excel を開き直し、テストケースのシートの I〜K 列へ更新分を書き、書いたセルをオレンジにして別名で保存する"""
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = openpyxl.load_workbook(src)
    ws = wb["テストケース"]
    for i, _tid, _kind, who, day, res, *_now in updates:
        vals = (who, datetime.datetime.strptime(day, "%Y-%m-%d") if day else None, res)
        for c, v in zip((9, 10, 11), vals):
            cell = ws.cell(row=i, column=c)
            if cell.value != v:
                cell.value = v
                if c == 10 and v is not None:
                    cell.number_format = "yyyy-mm-dd"
            cell.fill = ORANGE
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(dst.stem + ".tmp.xlsx")
    wb.save(tmp)
    os.replace(tmp, dst)


if __name__ == "__main__":
    sys.exit(main())
