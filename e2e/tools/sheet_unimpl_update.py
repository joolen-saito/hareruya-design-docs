#!/usr/bin/env python3
"""
Playwright で実装できないと決めたケース（config/sheet_not_runnable.tsv）を、項目表の「テストケース」シートに書くための
直接更新用.tsv（sheet_patch.py の入力）を作る。
  python3 tools/sheet_unimpl_update.py <項目表.xlsx> <出力.tsv>
書く行: シートの K（実施結果）と I（実施者）が空の行だけ（人の記入・齋藤さんの記入は上書きしない）。
書く値: D=Playwright／I=栗野／J=今日／K=Playwright実装不可／L=理由＋（栗野）  （依頼者 2026-11-16 の決め）
ケースの対応: sheet_not_runnable.tsv の IT-… は E2E 側（cases/）のID。integration_test/casegen/all_test_cases_id_map.tsv で一覧のIDに直す。
"""
import csv, datetime, sys
import openpyxl
ROOT = __import__("pathlib").Path(__file__).resolve().parents[2]
def main():
    src, out = sys.argv[1:3]
    c2s = {}
    for l in open(ROOT / "integration_test/casegen/all_test_cases_id_map.tsv", encoding="utf-8").read().split("\n")[1:]:
        r = l.split("\t")
        if len(r) >= 2: c2s[r[1]] = r[0]
    split = {r['機能ID']: r['受け持ち'] for r in csv.DictReader(open(ROOT / 'e2e/review/WORK_SPLIT.tsv', encoding='utf-8'), delimiter='\t')}
    reason = {}
    for l in open(ROOT / "e2e/config/sheet_not_runnable.tsv", encoding="utf-8").read().split("\n")[1:]:
        r = l.split("\t")
        if len(r) >= 2 and r[0].startswith("IT-"):
            sid = c2s.get(r[0], r[0]); reason.setdefault(sid, r[1])
    wb = openpyxl.load_workbook(src, read_only=True)
    ws = wb["テストケース"]
    today = datetime.date.today().isoformat()
    rows = []
    for n, r in enumerate(ws.iter_rows(values_only=True), 1):
        if n == 1 or not r or not r[0]: continue
        tid = str(r[0]).strip()
        if tid not in reason or split.get(tid[3:9]) != '栗野さん': continue  # 栗野さんの受け持ちの機能だけ（齋藤さんと重なる行は書かない）
        i = r[8] if len(r) > 8 else None; k = r[10] if len(r) > 10 else None
        if (i not in (None, "")) or (k not in (None, "")): continue
        rows.append([n, tid, "Playwright", "栗野", today, "Playwright実装不可", reason[tid].replace("\t", " ").replace("\n", " ") + "（栗野）"])
    with open(out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, delimiter="\t"); w.writerow(["行", "テストID", "D 検証方法", "I 実施者", "J 実施日", "K 実施結果", "L 備考"]); w.writerows(rows)
    print(f"書く行 {len(rows)}（実装不可の登録 {len(reason)} 件のうち、シートの I・K が空の行）")
main()
