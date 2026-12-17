#!/usr/bin/env python3
"""止まっている原因まとめ.xlsx を作り直す（未判定・スキップの原因を区分ごと・機能ごとにまとめる。依頼者 2026-11-19「今後そこを更新しよう」）。
  /opt/homebrew/bin/python3.14 tools/blockers_report.py   → ~/Downloads/止まっている原因まとめ.xlsx
ホスト名・ポートは書かない。"""
import glob, json, re, collections, os, warnings
import openpyxl
from openpyxl.styles import Font, PatternFill, Alignment
warnings.filterwarnings("ignore")
OUT = os.path.expanduser("~/Downloads/止まっている原因まとめ.xlsx")
KAKUNIN = os.path.expanduser("~/Downloads/確認事項.xlsx")

RULES = [  # (区分, 原因の名前, 正規表現, 次の対応)
 ("仕様の確認", "承認（在庫編集の承認）が確認できない", r"承認の確認|未承認の行", "確認事項.xlsx（M05-11・F03-02・M12-04）の回答待ち"),
 ("方針の判断", "データを消すシードのため流していない", r"データを消すシード", "夜に1本だけで流して元に戻す／流さない、の方針を決める"),
 ("方針の判断", "共有のデータを書き換える・全体を数えるため流していない", r"solo_cases|共有のデータを書き換える", "夜に1本だけで流す（元に戻す手順つき）"),
 ("方針の判断", "DBを直接設定するシードのため流していない", r"DB直接設定|DBを直接", "開発に設定方法を確認／確認事項に追加"),
 ("仕様の確認", "正本とアプリの食い違い（列名・表記）", r"CSVのフォーマットが一致しません|新規登録|振替点数", "確認事項.xlsx で回答待ち"),
 ("E2Eの直し", "準備のカード等が作れず連鎖して止まる", r"この回の中ですでに作れなかった", "最初に落ちたケースの原因を直す（機能ごとに1つ）"),
 ("E2Eの直し", "店名が複数あり選べない", r"店名「.*」の店舗が複数", "店を ID で選ぶ形に直す"),
 ("E2Eの直し", "グッズ商品CSVの登録で止まる", r"グッズ商品CSV登録|値が異常です|重複して登録", "商品コード・カテゴリ列の作り方を直す"),
 ("E2Eの直し", "選択肢・カテゴリ・支払方法がデータに無い", r"選択肢「|配下にカテゴリが無い|支払方法に", "シードの前提データを直す／確認事項へ"),
 ("E2Eの直し", "対象の商品が1ページに収まらない", r"検索結果の1ページには", "取得ページを増やす（F01-01は直した）"),
 ("E2Eの直し", "共有のタグ・上限の前提が合わない", r"共有のタグ|上限 ?\d+ 件|共有の書き換えを止めている", "前の回の戻し残りを戻す／上限の扱いを決める"),
 ("E2Eの直し", "店舗の新規作成の禁止で止まる", r"店舗の新規作成は禁止", "使い回しの店舗で作り直す"),
 ("E2Eの直し", "psql（DBの確認）が失敗する", r"psql", "照会を直す"),
 ("環境・タイミング", "管理画面・公開側が開けない（500・応答なし）", r"応答 ?\d{3}|開けない|page\.goto: Timeout|ログイン画面にログインIDの欄", "環境が戻ってから流し直す"),
 ("環境・タイミング", "時間切れ（Test timeout）", r"Test timeout|TimeoutError", "流し直す／重い機能は単独で流す"),
 ("方針の判断", "DB確認の接続先が無いため流していない", r"DB確認の接続先", "読み取り専用の接続を使えるか開発に確認"),
 ("E2Eの直し", "店舗・設定の前提が表と違う（店名・閾値・設定値）", r"店名が表と違う|店舗が開発環境に無い|閾値|店舗基本設定|アプリの設定値", "表を最新に直す／確認事項へ"),
 ("E2Eの直し", "準備（シード）の個別の失敗", r"事前準備（シードの作成）で止まり", "ケースごとに原因を直す"),
 ("コード未実装", "テストコードが無く流していない", r"流していない（スキップ）|実装していない", "実装する（約360件）"),
]
def classify(state):
    for k, n, rx, nxt in RULES:
        if re.search(rx, state): return k, n, nxt
    return "要調査", "その他（原因をまだ分けていない）", "個別に見る"

rows = []
for p in glob.glob(os.path.join("evidence_dev", "*", "IT-*", "result.json")):
    try: r = json.load(open(p))
    except Exception: continue
    rows.append(r)
cnt = collections.defaultdict(collections.Counter)
for r in rows: cnt[r["機能ID"]][r.get("結果")] += 1
stuck = [r for r in rows if r.get("結果") in ("未判定", "スキップ")]
cls = []
for r in stuck:
    k, n, nxt = classify(r.get("実際の状態", ""))
    cls.append((r, k, n, nxt))

wb = openpyxl.Workbook()
H = PatternFill("solid", fgColor="DDEBF7")
def sheet(title, header, data, widths):
    ws = wb.create_sheet(title); ws.append(header)
    for c in ws[1]: c.font = Font(bold=True); c.fill = H
    for d in data: ws.append(list(d))
    for i, w in enumerate(widths): ws.column_dimensions[chr(65 + i)].width = w
    for row in ws.iter_rows(min_row=2):
        for c in row: c.alignment = Alignment(wrap_text=True, vertical="top")
    ws.freeze_panes = "A2"; return ws
wb.remove(wb.active)

tot = collections.Counter(r.get("結果") for r in rows)
byk = collections.Counter((k, r.get("結果")) for r, k, n, nxt in cls)
ov = [("全体", f"合格 {tot['合格']}／不合格 {tot['不合格']}／未判定 {tot['未判定']}／スキップ {tot['スキップ']}（計 {sum(tot.values())}）")]
for k in ["E2Eの直し", "環境・タイミング", "仕様の確認", "方針の判断", "コード未実装", "要調査"]:
    ov.append((k, f"未判定 {byk[(k,'未判定')]}／スキップ {byk[(k,'スキップ')]}"))
ov.append(("使い方", "シート「原因別」→「機能別」→「ケース一覧」の順に細かくなる。「仕様の確認」は確認事項.xlsx の未回答の行。"))
sheet("概要", ["項目", "件数・説明"], ov, [20, 90])

g = collections.defaultdict(lambda: [0, collections.Counter(), ""])
for r, k, n, nxt in cls:
    e = g[(k, n)]; e[0] += 1; e[1][r["機能ID"]] += 1; e[2] = nxt
data = [(k, n, e[0], "、".join(f"{f}({c})" for f, c in e[1].most_common(8)), e[2]) for (k, n), e in sorted(g.items(), key=lambda x: (x[0][0], -x[1][0]))]
sheet("原因別", ["区分", "原因", "件数", "多い機能（件数）", "次の対応"], data, [16, 46, 8, 60, 50])

fe = collections.defaultdict(collections.Counter); fn = {}
for r, k, n, nxt in cls: fe[r["機能ID"]][n] += 1; fn[r["機能ID"]] = fn.get(r["機能ID"]) or classify(r.get("実際の状態", ""))[0]
data = []
for f in sorted(cnt):
    s = cnt[f]; st = s["未判定"] + s["スキップ"]
    if not st: continue
    top = fe[f].most_common(1)[0]
    data.append((f, s["合格"], s["不合格"], s["未判定"], s["スキップ"], top[0], top[1], classify(top[0] if False else "")[0] if False else [c[1] for c in cls if c[0]["機能ID"] == f and c[2] == top[0]][0], [c[3] for c in cls if c[0]["機能ID"] == f and c[2] == top[0]][0]))
data.sort(key=lambda d: -(d[3] + d[4]))
sheet("機能別", ["機能ID", "合格", "不合格", "未判定", "スキップ", "いちばん多い止まりの原因", "その件数", "区分", "次の対応"], data, [10, 7, 7, 7, 8, 56, 8, 16, 50])

sheet("ケース一覧", ["テストID（項目表）", "機能ID", "結果", "区分", "原因", "次の対応", "詳しい理由"],
      sorted(((r.get("一覧のテストID") or r["テストID"], r["機能ID"], r["結果"], k, n, nxt, re.sub(r"https?://\S+", "", r.get("実際の状態", ""))[:300]) for r, k, n, nxt in cls)),
      [20, 10, 8, 16, 40, 40, 80])

if os.path.exists(KAKUNIN):
    w0 = openpyxl.load_workbook(KAKUNIN).active
    hd = [c.value for c in w0[1]]; ix = {h: i for i, h in enumerate(hd)}
    data = [r for r in w0.iter_rows(min_row=2, values_only=True) if r[0] and not r[ix["回答"]]]
    sheet("仕様の確認", hd, data, [5, 18, 8, 22, 28, 50, 50, 36, 14, 20, 8, 10])
wb.save(OUT); print(OUT, len(stuck), "件の止まり")
