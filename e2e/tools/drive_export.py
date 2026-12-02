#!/usr/bin/env python3
"""
開発環境のエビデンス（evidence_dev/）から、Drive「エビデンス」フォルダへ手で置くための画像の写しを作る。
チームの決まり（結合テスト実施手順）の名前にそろえる:
  合格  … <一覧のテストID>_<連番>.png
  不合格 … <一覧のテストID>_NG_<連番>.png
連番は1から、手順の画面の順（エビデンスの画像の名前の連番のまま）。落ちたときに Playwright が撮った画面
（Playwrightの画面_N.png）は手順の画面でないので含めない。evidence_dev/ の中身は変えない（写すだけ）。

  python3 tools/drive_export.py [--ids <テストIDのファイル>] [--out <出力先>]

- --ids: 写すケース（1行1件、正本のテストIDか一覧のテストID）。省くと review/dev_judged_ids.txt。
- --out: 既定 ~/Downloads/E2Eエビデンス_<今日>/。機能ID（一覧のテストIDの機能）ごとのフォルダに分ける。
- 判定（results.tsv の「結果」）が合格・不合格のケースだけ写す。未判定・スキップは写さない（一覧に出す）。
"""
import argparse
import csv
import datetime
import glob
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVID = os.path.join(ROOT, "evidence_dev")


def main() -> int:
    ap = argparse.ArgumentParser()
    # 既定は sheet_refresh.sh が作る「項目表に書くケース」（合格・不合格だけ。実施不可は除く）
    ap.add_argument("--ids", default=os.path.join(ROOT, ".runs", "sheet_ids_to_write.txt"))
    # 依頼者 2026-11-12: 「E2Eエビデンス_11-12 として今までの自分が対応したやつはそこにまとめて」。赤枠の撮り方（lib/annotate.ts。09:45 に入れた）で撮ったものだけを写す
    ap.add_argument("--out", default=os.path.expanduser("~/Downloads/E2Eエビデンス_11-12"))
    ap.add_argument("--since", default="2026-11-12T11:22", help="この実施日時より前のエビデンス（赤枠なし）は写さず、撮り直し待ちとして数える")
    a = ap.parse_args()

    want = {l.strip() for l in open(a.ids) if l.strip() and not l.startswith("#")}
    if not want:
        print(f"写すケースが無い（{a.ids} が空）", file=sys.stderr)
        return 1

    # 毎回作り直す（前の回の画像が残ると、流し直して変わったケースの古い画像や、合否が変わったケースの両方の名前が混ざる）。
    # 消すのはこのスクリプトが作った出力先（E2Eエビデンス_<日付>）だけ。
    final = a.out.rstrip("/")
    if not os.path.basename(final).startswith("E2Eエビデンス_"):
        print(f"出力先は E2Eエビデンス_<日付> の名前にする: {final}", file=sys.stderr)
        return 1
    a.out = final + ".tmp"
    shutil.rmtree(a.out, ignore_errors=True)
    rows = {}
    for f in glob.glob(os.path.join(EVID, "*", "results.tsv")):
        for r in csv.DictReader(open(f, encoding="utf-8"), delimiter="\t"):
            rows[r["テストID"]] = r
    copied = cases = 0
    skipped = []
    for tid, r in sorted(rows.items()):
        sheet_id = r.get("一覧のテストID") or tid
        if sheet_id not in want:  # 項目表のID（一覧のテストID）だけで照合する（正本のIDとの取り違えを防ぐ）
            continue
        res = r["結果"]
        if (r.get("実施日時") or "") < a.since:
            skipped.append(f"{sheet_id}（赤枠で撮り直し待ち）")
            continue
        if res not in ("合格", "不合格"):
            skipped.append(f"{sheet_id}（{res}）")
            continue
        src = os.path.join(EVID, os.path.dirname(r["エビデンス"]))
        shots = []
        for p in glob.glob(os.path.join(src, "*.png")):
            m = re.fullmatch(r"(IT-[A-Z]\d{2}-\d{2}-\d{3})_(\d+)\.png", os.path.basename(p))
            if m:
                shots.append((int(m.group(2)), p))
        if not shots:
            skipped.append(f"{sheet_id}（画像が無い）")
            continue
        dst = os.path.join(a.out, sheet_id[3:9])
        os.makedirs(dst, exist_ok=True)
        mid = "_NG_" if res == "不合格" else "_"
        for n, p in sorted(shots):
            shutil.copy2(p, os.path.join(dst, f"{sheet_id}{mid}{n}.png"))
            copied += 1
        for p in sorted(glob.glob(os.path.join(src, "ダウンロード_*"))):  # 画面からダウンロードしたファイル（CSV など）。画像と同じ名前の頭で添える（依頼者 2026-11-26）
            shutil.copy2(p, os.path.join(dst, f"{sheet_id}_{os.path.basename(p)}"))
        cases += 1
    shutil.rmtree(final, ignore_errors=True)
    os.makedirs(a.out, exist_ok=True)
    os.rename(a.out, final)
    a.out = final
    print(f"{cases} ケース・{copied} 枚を写した: {a.out}")
    if skipped:
        print(f"写さなかった {len(skipped)} 件: {' '.join(skipped[:20])}{' …' if len(skipped) > 20 else ''}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
