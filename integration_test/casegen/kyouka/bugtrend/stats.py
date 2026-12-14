#!/usr/bin/env python3
"""base.tsv（と、あれば class/*.tsv の仕分け）から傾向の表を作る。 stats.py → 標準出力（Markdown の表）"""
import collections, csv, datetime, glob, pathlib
H = pathlib.Path(__file__).resolve().parent
R = H.parents[3]
csv.field_size_limit(10**9)
B = list(csv.DictReader(open(H / "base.tsv", encoding="utf-8"), delimiter="\t"))
ATTR = {r["機能No"]: r for r in csv.DictReader(open(R / "functions/source-attribution-all.tsv", encoding="utf-8"), delimiter="\t")}
BR = {r["機能ID"]: r for r in csv.DictReader(open(H.parent / "bugrate_1st/bugrate_by_function.tsv", encoding="utf-8"), delimiter="\t")}
KINDS = ["実装バグ", "テスト設計バグ", "設計バグ", "保留", "要望", "未設定"]
DONE = {"処理済み", "完了"}


def table(head, rows):
    out = ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
    out += ["| " + " | ".join(str(x) for x in r) + " |" for r in rows]
    return "\n".join(out)


def pct(a, b):
    return f"{a / b * 100:.0f}%" if b else "-"


print("## 1. 解析結果の内訳と処理状況\n")
rows = []
for k in KINDS:
    xs = [b for b in B if b["解析結果"] == k]
    if not xs:
        continue
    d = sum(b["状態"] in DONE for b in xs)
    sev = collections.Counter(b["重要度"] for b in xs)
    rows.append([k, len(xs), pct(len(xs), len(B)), sev["P1"], sev["P2"], sev["P3"], d, pct(d, len(xs))])
print(table(["解析結果", "件数", "割合", "P1", "P2", "P3", "処理済み・完了", "済みの割合"], rows))

print("\n## 2. 週ごとの起票（作成日の週・月曜始まり）\n")
wk = collections.defaultdict(collections.Counter)
for b in B:
    d = datetime.date.fromisoformat(b["作成日"])
    wk[d - datetime.timedelta(days=d.weekday())][b["解析結果"]] += 1
print(table(["週"] + KINDS[:4] + ["計"], [[w.strftime("%m/%d")] + [wk[w][k] for k in KINDS[:4]] + [sum(wk[w].values())] for w in sorted(wk)]))

print("\n## 3. 業務の群（機能IDの先頭3文字）ごと\n")
grp = collections.defaultdict(collections.Counter)
cons = collections.Counter()
for f, r in BR.items():
    cons[f[:3]] += int(r["消化件数"] or 0)
for b in B:
    grp[b["機能の群"] or "（不明）"][b["解析結果"]] += 1
name = {}
for f, r in ATTR.items():
    name.setdefault(f[:3], r["分類"])
rows = sorted(grp.items(), key=lambda kv: -kv[1]["実装バグ"])
print(table(["群", "分類", "実装バグ", "テスト設計バグ", "設計バグ", "保留", "計", "1週目の消化", "実装バグ/消化100件"],
            [[g, name.get(g, ""), c["実装バグ"], c["テスト設計バグ"], c["設計バグ"], c["保留"], sum(c.values()), cons.get(g, 0),
              f"{c['実装バグ'] / cons[g] * 100:.1f}" if cons.get(g) else "-"] for g, c in rows]))

print("\n## 4. 作りの区分（現行踏襲・カスタマイズ・新規実装）ごと\n")
kc = collections.defaultdict(collections.Counter)
kcons = collections.Counter()
for f, r in BR.items():
    kcons[(ATTR.get(f) or {}).get("カスタマイズ区分") or "（台帳に無い）"] += int(r["消化件数"] or 0)
for b in B:
    k = (ATTR.get(b["機能ID"]) or {}).get("カスタマイズ区分") or "（台帳に無い）"
    kc[k][b["解析結果"]] += 1
print(table(["区分", "実装バグ", "テスト設計バグ", "設計バグ", "保留", "計", "1週目の消化", "実装バグ/消化100件"],
            [[k, c["実装バグ"], c["テスト設計バグ"], c["設計バグ"], c["保留"], sum(c.values()), kcons.get(k, 0),
              f"{c['実装バグ'] / kcons[k] * 100:.1f}" if kcons.get(k) else "-"] for k, c in sorted(kc.items(), key=lambda kv: -sum(kv[1].values()))]))

print("\n## 5. 実装バグの多い機能（上位20）\n")
fc = collections.Counter(b["機能ID"] for b in B if b["解析結果"] == "実装バグ" and b["機能ID"])
rows = []
for f, n in fc.most_common(20):
    a = ATTR.get(f) or {}
    r = BR.get(f) or {}
    rows.append([f, a.get("機能名", ""), a.get("カスタマイズ区分", ""), n, r.get("消化件数", ""), r.get("バグ率", "")])
print(table(["機能ID", "機能名", "区分", "実装バグの課題", "1週目の消化", "1週目のバグ率"], rows))

print("\n## 6. 重要度 P1・P2 の実装バグの処理状況\n")
xs = [b for b in B if b["解析結果"] == "実装バグ" and b["重要度"] in ("P1", "P2")]
st = collections.Counter((b["重要度"], b["状態"]) for b in xs)
print(table(["重要度", "未対応", "処理中", "レビュー中(80%)", "処理済み", "完了"], [[p] + [st[(p, s)] for s in ("未対応", "処理中", "レビュー中(80%)", "処理済み", "完了")] for p in ("P1", "P2")]))

cls = {}
for p in sorted(glob.glob(str(H / "class/*.tsv"))):
    for r in csv.DictReader(open(p, encoding="utf-8"), delimiter="\t"):
        cls[r["課題"]] = r
if not cls:
    raise SystemExit
import json, re
PHN = dict(V="入力チェック", M="表示文言", D="画面の表示内容", S="検索・一覧", C="計算・数量", R="業務ルール・状態", U="登録・更新・削除",
           P="権限・認証", F="ファイル入出力", X="外部連携・メール", A="APIの応答", E="異常終了", N="画面遷移・操作", O="その他")
CAU = {"1": "設計書の定めと違う実装", "2": "現行踏襲の取りこぼし", "3": "EC-CUBE標準のまま", "4": "別の修正の巻き添え・デグレ",
       "5": "データ・環境・設定", "6": "本文から分からない",
       "T1": "期待値が設計書と違う（読み違い・改訂前）", "T2": "設計書に無い期待", "T3": "前提・シードの誤り", "T4": "手順の誤り",
       "T5": "環境で流せない", "T6": "対象外・重複・単体", "T7": "その他・分からない",
       "D1": "記載漏れ", "D2": "設計書の中の矛盾", "D3": "設計書の誤り・古い記述", "D4": "現行仕様と食い違う", "D5": "その他・分からない"}
impl = [b for b in B if b["解析結果"] == "実装バグ"]

print("\n## 7. 実装バグの現象（何が起きたか）\n")
c = collections.Counter(cls[b["課題"]]["現象"] for b in impl)
sv = collections.defaultdict(collections.Counter)
for b in impl:
    sv[cls[b["課題"]]["現象"]][b["重要度"]] += 1
print(table(["現象", "件数", "割合", "P1", "P2", "P1・P2の割合"], [[PHN[k], n, pct(n, len(impl)), sv[k]["P1"], sv[k]["P2"], pct(sv[k]["P1"] + sv[k]["P2"], n)] for k, n in c.most_common()]))

print("\n## 8. 層ごとの実装バグの現象（上位3つ）\n")
LAY = {"M": "管理画面", "F": "フロント", "A": "API", "B": "バッチ", "O": "MTGバイヤー"}
lay = collections.defaultdict(collections.Counter)
for b in impl:
    lay[LAY.get(b["機能の群"][:1], "（不明）")][cls[b["課題"]]["現象"]] += 1
print(table(["層", "実装バグ", "上位の現象"], [[l, sum(cc.values()), "・".join(f"{PHN[k]} {n}" for k, n in cc.most_common(3))] for l, cc in sorted(lay.items(), key=lambda kv: -sum(kv[1].values()))]))

print("\n## 9. 原因の手がかり（本文の記述からの仕分け）\n")
for kind in ("実装バグ", "保留", "テスト設計バグ", "設計バグ"):
    xs = [b for b in B if b["解析結果"] == kind]
    cc = collections.Counter(cls[b["課題"]]["原因"].rstrip("未") for b in xs)
    mi = sum(cls[b["課題"]]["原因"].endswith("未") for b in xs)
    print(f"\n### {kind}（{len(xs)}件）" + (f"　うち機能・項目そのものが無い（未実装） {mi}件" if mi else "") + "\n")
    print(table(["原因", "件数", "割合"], [[CAU[k], n, pct(n, len(xs))] for k, n in cc.most_common()]))

print("\n## 10. 期待される挙動が引いている設計書の節（課題の本文の「期待される挙動」の文字から）\n")
iss = {x["key"]: x for x in json.load(open(H / "issues.json", encoding="utf-8"))}
def exp(desc):
    m = re.search(r"#\s*期待される挙動[^\n]*\n(.*?)(?=\n#\s|\Z)", desc, re.S)
    return m.group(1) if m else None
cn = collections.defaultdict(collections.Counter)
for b in B:
    e = exp(iss[b["課題"]]["description"])
    if e is None:
        k = "期待の節が無い"
    elif re.search(r"Excel|画面項目定義|機能仕様|識別ID|処理概要|業務フロー", e):
        k = "Excel由来の節を引く"
    elif re.search(r"現行仕様|表示メッセージ", e):
        k = "現行仕様・表示メッセージの節だけ"
    else:
        k = "節の名前が無い（ケースの期待結果だけ等）"
    cn[b["解析結果"]][k] += 1
cols = ["Excel由来の節を引く", "現行仕様・表示メッセージの節だけ", "節の名前が無い（ケースの期待結果だけ等）", "期待の節が無い"]
print(table(["解析結果"] + cols, [[k] + [cn[k][c] for c in cols] for k in ("実装バグ", "保留", "テスト設計バグ", "設計バグ")]))
