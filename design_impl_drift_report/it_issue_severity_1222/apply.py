#!/usr/bin/env python3
"""結合テスト課題（完了以外）の重要度（カスタム属性 132789）を判定表どおりに更新する。

- 送るのは customField_132789 だけ。--apply を付けない限り書き込まない（下見）。
- 更新の直前に課題を取り直し、完了になった／重要度が判定時の値から変わっている
  （他の人が変えた）ものは飛ばして報告する。判定と同じ値なら送らない。
- 更新後に取り直し、更新日時・更新者・重要度以外の項目が変わっていないことを確かめる。
- 台帳（ledger.json）に更新前・更新後の値を残す。再実行では台帳にある課題を飛ばす。
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, "/home/y-saito/Developments/hareruya-design-docs/design_impl_drift_report")
from lib_backlog import BacklogClient  # noqa: E402

FIELD = 132789
ITEM = {"P1": 1, "P2": 2, "P3": 3}
CLOSED = {4}  # 完了だけ対象外
IGNORE_KEYS = {"updated", "updatedUser"}


def sev(issue: dict) -> str:
    for f in issue.get("customFields") or []:
        if f["id"] == FIELD:
            v = f.get("value")
            return (v.get("name") if isinstance(v, dict) else v) or ""
    return ""


def strip(issue: dict) -> dict:
    d = {k: v for k, v in issue.items() if k not in IGNORE_KEYS}
    d["customFields"] = [f for f in issue.get("customFields") or [] if f["id"] != FIELD]
    return d


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--plan", required=True, help="判定表（課題・判定時の重要度・新しい重要度）")
    ap.add_argument("--ledger", required=True)
    ap.add_argument("--apply", action="store_true")
    ap.add_argument("--id", action="append")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--sleep", type=float, default=1.5)
    args = ap.parse_args()

    ledger_path = Path(args.ledger)
    ledger = json.loads(ledger_path.read_text(encoding="utf-8")) if ledger_path.exists() else {}
    with open(args.plan, encoding="utf-8") as fh:
        plan = list(csv.DictReader(fh, delimiter="\t"))

    targets = [r for r in plan if r["新しい重要度"] != r["判定時の重要度"]
               and (not args.id or r["課題"] in args.id) and r["課題"] not in ledger]
    for r in targets:
        if r["新しい重要度"] not in ITEM:
            print("判定の値が不正:", r["課題"], r["新しい重要度"], file=sys.stderr)
            return 1
    if args.limit:
        targets = targets[: args.limit]
    print(f"変更対象 {len(targets)}件（判定表 {len(plan)}件・台帳済み {len(ledger)}件）", flush=True)

    c = BacklogClient.from_environment(allow_write=args.apply)
    done, skipped = 0, []
    for r in targets:
        key, old, new = r["課題"], r["判定時の重要度"], r["新しい重要度"]
        before = c.get_issue(key)
        cur = sev(before)
        if before["status"]["id"] in CLOSED:
            skipped.append((key, f"状態が {before['status']['name']} に変わった"))
            continue
        if cur != old:
            skipped.append((key, f"判定時 {old or '空'} から {cur or '空'} に変わっている（他の人の変更）"))
            continue
        if not args.apply:
            print(f"  [下見] {key}\t{old or '空'} → {new}")
            continue
        c.update_issue(key, custom_fields={FIELD: ITEM[new]})
        after = c.get_issue(key)
        if sev(after) != new:
            print(f"更新後の重要度が違う: {key} {sev(after)!r}", file=sys.stderr)
            return 1
        if strip(before) != strip(after):
            changed = [k for k in strip(before) if strip(before)[k] != strip(after).get(k)]
            print(f"重要度以外の項目が変わった: {key} {changed}", file=sys.stderr)
            return 1
        ledger[key] = {"before": cur, "after": new, "at": dt.datetime.now().isoformat(timespec="seconds")}
        ledger_path.write_text(json.dumps(ledger, ensure_ascii=False, indent=1), encoding="utf-8")
        done += 1
        print(f"  更新 {key}\t{cur or '空'} → {new}（他の変化なし）", flush=True)
        time.sleep(args.sleep)

    for key, why in skipped:
        print(f"  飛ばした {key}: {why}")
    print(f"更新 {done}件・飛ばした {len(skipped)}件")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
