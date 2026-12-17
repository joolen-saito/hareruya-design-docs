#!/usr/bin/env python3
"""
このリポジトリで動かした Claude Code（PM の会話と、その担当＝サブエージェント）の使用量を、手元の会話の記録から数える。

  python3 e2e/tools/claude_usage.py                 # 今日（日本時間）
  python3 e2e/tools/claude_usage.py --since 2026-11-10 [--until 2026-11-10]
  python3 e2e/tools/claude_usage.py --by agent       # 担当ごと（既定は 日・種類・モデル）

読むもの: ~/.claude/projects/<このリポジトリ>/*.jsonl（PM）と */subagents/agent-*.jsonl（担当。*.meta.json に種類と説明）。
外へは何も送らない。同じ応答が記録に何度も出るので、要求ID（なければ応答ID）で1回だけ数える。

金額は「API の単価で払ったとしたら」の目安（Max などの定額プランでは実際の請求ではない）。単価は claude-api スキルの表（2026-11-03 時点）:
  Opus 5.5 入力 $4・出力 $20・キャッシュ読み $0.20／Sonnet 5.5 $2・$10・$0.10／Haiku 5.5 $0.10・$0.50（キャッシュ読みは入力の1割と仮定）。
  キャッシュの書き込みは入力の 1.25 倍（5分）・2 倍（1時間）と仮定（表に無いため）。思考のトークンは出力に含まれる。
"""
import argparse
import collections
import datetime
import glob
import json
import os

PROJ = os.path.expanduser("~/.claude/projects/-Users-kkurino-Develop-joolen-hareruya-design-docs")
JST = datetime.timezone(datetime.timedelta(hours=9))
# モデル: (入力, 出力, キャッシュ読み) $/100万トークン
PRICE = {
    "claude-opus-5-5": (4.00, 20.00, 0.20),
    "claude-sonnet-5-5": (2.00, 10.00, 0.10),
    "claude-haiku-5-5": (0.10, 0.50, 0.01),
}


def cost(model, u):
    p = PRICE.get(model)
    if not p:
        return None
    inp, out, rd = p
    cc = u.get("cache_creation") or {}
    w1h = cc.get("ephemeral_1h_input_tokens", 0)
    w5m = cc.get("ephemeral_5m_input_tokens", u.get("cache_creation_input_tokens", 0) - w1h)
    return (u.get("input_tokens", 0) * inp + w5m * inp * 1.25 + w1h * inp * 2
            + u.get("cache_read_input_tokens", 0) * rd + u.get("output_tokens", 0) * out) / 1e6


def files():
    for f in glob.glob(os.path.join(PROJ, "*.jsonl")):
        yield f, "PM（メインの会話）", ""
    for f in glob.glob(os.path.join(PROJ, "*", "subagents", "agent-*.jsonl")):
        meta = {}
        try:
            meta = json.load(open(f[:-6] + ".meta.json"))
        except Exception:
            pass
        yield f, meta.get("agentType") or "サブエージェント", meta.get("description", "")


def main():
    ap = argparse.ArgumentParser()
    today = datetime.datetime.now(JST).date().isoformat()
    ap.add_argument("--since", default=today)
    ap.add_argument("--until", default=today)
    ap.add_argument("--by", choices=["day", "agent"], default="day")
    a = ap.parse_args()

    seen = set()
    agg = collections.defaultdict(lambda: collections.Counter())
    for f, kind, desc in files():
        for line in open(f, encoding="utf-8"):
            try:
                j = json.loads(line)
            except Exception:
                continue
            m = j.get("message") or {}
            u = m.get("usage")
            if j.get("type") != "assistant" or not u:
                continue
            key = j.get("requestId") or m.get("id")
            if key in seen:
                continue
            seen.add(key)
            ts = j.get("timestamp")
            if not ts:
                continue
            day = datetime.datetime.fromisoformat(ts.replace("Z", "+00:00")).astimezone(JST).date().isoformat()
            if not (a.since <= day <= a.until):
                continue
            model = m.get("model", "?")
            k = (day, kind, model) if a.by == "day" else (kind, desc or os.path.basename(f), model)
            c = agg[k]
            c["要求"] += 1
            c["入力"] += u.get("input_tokens", 0)
            c["キャッシュ書き"] += u.get("cache_creation_input_tokens", 0)
            c["キャッシュ読み"] += u.get("cache_read_input_tokens", 0)
            c["出力"] += u.get("output_tokens", 0)
            usd = cost(model, u)
            if usd is not None:
                c["usd_micro"] += round(usd * 1e6)

    cols = ["要求", "入力", "キャッシュ書き", "キャッシュ読み", "出力"]
    head = ["日", "種類", "モデル"] if a.by == "day" else ["種類", "担当", "モデル"]
    print("\t".join(head + cols + ["API換算(USD)"]))
    tot = collections.Counter()
    for k in sorted(agg, key=lambda k: (k[0], -agg[k]["usd_micro"])):
        c = agg[k]
        tot.update(c)
        print("\t".join(list(k) + [f"{c[x]:,}" for x in cols] + [f"{c['usd_micro'] / 1e6:,.2f}"]))
    print("\t".join(["合計", "", ""] + [f"{tot[x]:,}" for x in cols] + [f"{tot['usd_micro'] / 1e6:,.2f}"]))


if __name__ == "__main__":
    main()
