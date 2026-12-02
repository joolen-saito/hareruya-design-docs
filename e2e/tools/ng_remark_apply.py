#!/usr/bin/env python3
"""不合格の行の備考(L)へ、原因の区分・理由・Backlog の課題を書くための TSV を作る（依頼者 2026-11-26「不具合の理由とチケットを備考に」）。
  python3 tools/ng_remark_apply.py <現在の項目表.xlsx> <出力 TSV>   → tools/sheet_patch.py に渡す
元: review/ng_triage_1125.tsv（区分・細目・重複先）、review/backlog_e2e_ledger.tsv（課題キー）。栗野分（I 列に栗野／E2E／Playwright）の不合格の行だけ。
人が書いた備考（【不合格の内容】も Backlog の行も無いもの）は触らない。"""
import csv, re, sys, datetime
import openpyxl
csv.field_size_limit(10**9)
xlsx, out = sys.argv[1:3]
tri = {}
for _f in ("review/ng_triage_1125.tsv", "review/ng_triage_1126.tsv", "review/ng_triage_1128.tsv"):  # 新しい切り分けが古いものを上書きする
    tri.update({r[0]: r for r in list(csv.reader(open(_f), delimiter="\t"))[1:] if len(r) > 8})
led = {}
for l in open("review/backlog_e2e_ledger.tsv"):
    f = l.rstrip("\n").split("\t")
    if len(f) > 1 and f[1].startswith("ECCUBE"): led[f[0]] = f[1]
HOLD = {"IT-F06-23-012", "IT-M14-04-010", "IT-F07-04-023", "IT-F07-04-064", "IT-F07-04-035"}  # 既存課題との付け方に判断が要る分（リンクを書かない）
URL = "https://joolen.backlog.com/view/"
wb = openpyxl.load_workbook(xlsx, read_only=True)
ws = wb["テストケース"]
rows = []; n = {}
for i, row in enumerate(ws.iter_rows(values_only=True), 1):
    if len(row) < 12 or row[0] not in tri or row[10] != "不合格": continue
    if not re.search(r"栗野|E2E|Playwright", str(row[8] or "") + str(row[3] or "")): continue
    L = str(row[11] or "")
    if L and "【不合格の内容】" not in L and "Backlog" not in L and "【" not in L[:1]: continue  # 人の記入
    t = tri[row[0]]; kind, detail, dup, e2e = t[3], t[4].strip(), t[6].strip(), t[1]
    old = re.search(r"【不合格の内容】(.*)", L, re.S); old = old.group(1).strip() if old else ""
    if detail.startswith("起票済み"): detail = old[:300] or detail; old = ""
    keep = re.findall(r"Backlog[^\n]*", L)
    rep = dup.split()[-1] if dup.startswith("まとめ先 ") else ""  # まとめた分は代表の課題を付ける
    key = led.get(e2e) or led.get(rep) or (dup if dup.startswith("ECCUBE") and e2e not in HOLD else "")
    if kind.startswith("①") or kind.startswith("⑤"):
        head = "【原因】アプリ側の不具合" + ("（既存の課題と同じ原因）" if kind.startswith("⑤") else "")
        tail = f"Backlog: {URL}{key}" if key else (keep[0] if keep else "Backlog: 起票準備中（原因は上のとおり）")
    elif kind.startswith("③"):
        head = "【原因】アプリの不具合ではなく、ケース・設計書（正本）側の問題"; tail = f"Backlog: {URL}{key}" if key else (keep[0] if keep else "")
    elif kind.startswith("④"):
        head = "【原因】開発環境の状態で確かめられていない。再実施予定"; tail = ""
    else:
        head = "【原因】E2E 側の不備。直して再実施予定"; tail = ""
    if "【原因】" in L:  # 書き足し済み。課題が後から付いたときだけ課題の行を足す
        if key and key not in L and "backlog.com" not in L:
            rows.append([i, row[0], row[3] or "", row[8] or "", (row[9].strftime("%Y-%m-%d") if hasattr(row[9], "strftime") else str(row[9] or "")), "不合格", L.replace("Backlog: 起票準備中（原因は上のとおり）", "").rstrip() + f"\nBacklog: {URL}{key}"]); n["追"] = n.get("追", 0) + 1
        continue
    # sheet_patch は「いまの備考で始まる」ときだけ上書きする（人の記入を守る）ので、いまの備考はそのまま残して後ろへ足す
    parts = [L] if L else [f"【不合格の内容】{detail}"]
    if L and detail[:40] not in L: parts.append(f"【詳細】{detail}")
    parts.append(head)
    if tail and tail not in L: parts.append(tail)
    new = "\n".join(parts)
    d = row[9]; d = d.strftime("%Y-%m-%d") if isinstance(d, (datetime.datetime, datetime.date)) else str(d or "")
    rows.append([i, row[0], row[3] or "", row[8] or "", d, "不合格", new]); n[kind[:1]] = n.get(kind[:1], 0) + 1
with open(out, "w", newline="") as f:
    w = csv.writer(f, delimiter="\t"); w.writerow(["行", "テストID", "D 検証方法", "I 実施者", "J 実施日", "K 実施結果", "L 備考"]); w.writerows(rows)
print(len(rows), n, "リンクあり", sum("backlog.com" in r[6] for r in rows))
