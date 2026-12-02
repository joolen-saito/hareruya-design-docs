#!/usr/bin/env python3
"""
開発環境のエビデンス（evidence_dev/）のうち、人（PM）が見なくても確定してよい合格を、review/dev_judged_ids.txt に足す。
PM の手が空かない（Claude の使用量の上限など）あいだも、項目表に書ける件数を増やすため（依頼者 2026-11-10）。

  python3 tools/dev_auto_judge.py [--dry-run]

確定してよい合格の条件（すべて満たすもの）:
  - 結果が合格（Playwright も合格）で、時間切れでない
  - 正本との一致が「一致」（取ったときのケースの中身が今の正本と同じ）
  - 注記が無いか、「手順の注記」（画面の開き方の補足など）だけ。シード作成時の問題・正本の外の補いがあるものは PM が見る
  - 開発環境（環境 dev）の実施で、手順ごとの画面の画像がある
不合格・未判定・注記のある合格は足さない（PM と NG見直しの担当が見る）。
dev_judged_ids.txt には項目表のテストID（一覧のテストID）を書く。すでにあるものは足さない。
"""
import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IDS = os.path.join(ROOT, "review", "dev_judged_ids.txt")


def main() -> int:
    dry = "--dry-run" in sys.argv
    have = set()
    if os.path.exists(IDS):
        have = {l.strip() for l in open(IDS) if l.strip()}
    add, hold = [], 0
    for p in glob.glob(os.path.join(ROOT, "evidence_dev", "*", "IT-*", "result.json")):
        try:
            r = json.load(open(p, encoding="utf-8"))
        except Exception:
            continue
        sid = r.get("一覧のテストID") or r.get("テストID")
        if not sid or sid in have:
            continue
        shots = [f for f in os.listdir(os.path.dirname(p)) if re.fullmatch(re.escape(sid) + r"_\d+\.png", f)]
        ok = (r.get("結果") == "合格" and r.get("Playwrightの結果") in ("passed", "合格", None)
              and not r.get("時間切れ") and (r.get("環境") or {}).get("E2E_ENV") == "dev"
              and all(n.get("種類") == "手順の注記" for n in (r.get("注記") or [])) and shots)
        if not ok:
            if r.get("結果") == "合格":
                hold += 1
            continue
        # 正本との一致は evidence_index.mjs が results.tsv に書く。result.json には指紋しかないので results.tsv で確かめる
        add.append((sid, r.get("機能ID"), r.get("テストID")))
    # results.tsv の「正本との一致」で絞る
    match = {}
    for f in glob.glob(os.path.join(ROOT, "evidence_dev", "*", "results.tsv")):
        lines = open(f, encoding="utf-8").read().splitlines()
        head = lines[0].split("\t")
        it, im = head.index("テストID"), head.index("正本との一致")
        for l in lines[1:]:
            c = l.split("\t")
            if len(c) > im:
                match[c[it]] = c[im]
    final = sorted({sid for sid, _, tid in add if match.get(tid) == "一致"})
    hold += len(add) - len(final)
    print(f"確定してよい合格を {len(final)} 件足す（PM が見る合格 {hold} 件）{'（試しだけ）' if dry else ''}")
    if final and not dry:
        with open(IDS, "a") as f:
            f.write("\n".join(final) + "\n")
    return 0


if __name__ == "__main__":
    sys.exit(main())
