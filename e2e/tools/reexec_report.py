#!/usr/bin/env python3
"""再実施の整理（2026-11-25）: 未判定・スキップのケースを、根本原因（連鎖は最初に落ちたケースのエラーまで遡る）と区分に分け、
review/reexec_1125.tsv（ケース別）と review/reexec_1125.md（原因別の表）を作る。読み取りだけ。"""
import glob, json, re, collections, os
R = {}
for p in glob.glob("evidence_dev/*/IT-*/result.json"):
    try: j = json.load(open(p))
    except Exception: continue
    R[j["テストID"]] = j
def err(j): return " ".join(map(str, j.get("エラー") or [])) if isinstance(j.get("エラー"), list) else str(j.get("エラー") or "")
def root(j, depth=0):
    e = err(j)
    m = re.search(r"最初に落ちたケース: (IT-[A-Z0-9-]+).*?そのときのエラー: (.*)", e, re.S)
    if m and depth < 3:
        r = R.get(m.group(1))
        return (m.group(1), m.group(2).strip()[:200]) if not r or "すでに作れなかった" not in err(r) else root(r, depth + 1)
    return (j["テストID"], e.strip()[:200])
RULES = [  # (区分, 次の手, 正規表現)
 ("DB待ち", "AWS 復旧後に DB トンネルを開いて流す", r"15434|ENE_DB_URL|DB確認の接続先|DB へ接続|DB の参照ができない|DB を参照できない|DB で設定する|ENE_DB_WRITE|DB で|データベース"),
 ("在庫編集の承認一覧（原因を調査中）", "未承認の行が増えない原因を調べる（承認一覧の先頭50件に入らない疑い）", r"在庫編集.*未承認の行|在庫編集承認一覧|stockApprovalListConfirmModal|承認の確認"),
 ("店舗が無い・作れない（依頼者の判断待ち）", "店舗の読み替えを依頼者が決める（店舗は作らない決まり）", r"店舗は新しく作らない|店舗の新規作成は禁止|店舗が開発環境に無い|店舗「.*を登録できない"),
 ("共有タグの戻し忘れ（手で片付けてから）", "前の回で戻せなかった共有タグを確認して止めを外す", r"共有の書き換えを止めている"),
 ("管理者・店舗の設定のずれ", "使い回す管理者の所属・店舗を合わせる（M04 は直し済み）", r"登録済みだが、内容が違う|所属店舗ID"),
 ("シードが控えを控えていない", "シードの作り方に控えを足す（M06-08 は直し済み）", r"控えると定めているが"),
 ("グッズ商品CSVの登録失敗", "CSV の値（商品カテゴリ ID 等）とアプリの受け付ける形を合わせる", r"グッズ商品CSV|CSV 雛形|CSV雛形"),
 ("開発環境のデータ不足（支払方法・カードの種類など）", "開発環境のマスタが正本と違う。設定の確認を依頼者へ", r"支払方法に|カードタイプ|共有のカード"),
 ("流さない（共有データを消す・書き換える）", "夜に1本ずつ流す枠（run_shared_solo）。条件は依頼者の判断待ち", r"データを消すシード|共有のデータを書き換える|複数人が使う環境"),
 ("設計・正本側の不備", "正本の直し（依頼者・設計）を待つ。review/design_defect_audit_1125.md", r"新規受付|初心者向け|チーム人数|仮登録済み|端末種別"),
 ("環境（応答待ち・時間切れ）", "開発環境が安定したら流し直す", r"Timeout \d+ms|Test timeout|net::ERR|応答しない|開けない（応答|ECONNREFUSED|502|504|Gateway|waitForNavigation|page\.goto"),
 ("前回の残りとぶつかる（固定コード）", "実行ごとに変わるコードにするか、前の分を清掃する", r"重複して登録されようとしている|すでに存在|同じ.*が既に"),
 ("店舗の選び方", "店舗を ID で選ぶ（直し済みか確認）", r"店名.*複数|店舗が複数ある|東京店"),
 ("E2E の画面操作の不備", "コードを直して流し直す", r"toBeVisible|toHaveCount|locator|click|Expected|strict mode|is not defined|expect\("),
]
rows = []
for tid, j in R.items():
    if j.get("結果") not in ("未判定", "スキップ"): continue
    rid, rerr = root(j)
    txt = rerr + " " + str(j.get("スキップの理由") or "")
    kind, nxt = "その他（要調査）", "個別に原因を見る"
    for k, n, pat in RULES:
        if re.search(pat, txt): kind, nxt = k, n; break
    FIXED = {"F06-16","M09-10","M06-08","F05-04","F03-06","M06-09","M04-24","M04-25","M04-32","F06-22","F10-01"}
    if j["機能ID"] in FIXED and kind not in ("DB待ち","流さない（共有データを消す・書き換える）"): nxt = "【直し済み 11/25】流し直す。" + nxt
    rows.append((j["機能ID"], tid, j["結果"], kind, rid if rid != tid else "（自身）", re.sub(r"\s+", " ", rerr)[:150], nxt))
rows.sort(); NEXT = {r[3]: r[6].replace("【直し済み 11/25】流し直す。", "") for r in rows}
os.makedirs("review", exist_ok=True)
with open("review/reexec_1125.tsv", "w") as f:
    f.write("機能\tテストID\t結果\t区分\t根本のケース\t根本のエラー\t次の手\n")
    for r in rows: f.write("\t".join(r) + "\n")
c = collections.Counter((r[3], NEXT[r[3]]) for r in rows); fixedn = collections.Counter(r[3] for r in rows if r[6].startswith("【直し済み")); byf = collections.defaultdict(collections.Counter)
for r in rows: byf[r[3]][r[0]] += 1
with open("review/reexec_1125.md", "w") as f:
    f.write(f"# 再実施の整理（未判定・スキップ {len(rows)} 件）2026-11-25\n\n| 区分 | 件数 | うち直し済み(11/25) | 次の手 | 多い機能 |\n|---|---|---|---|---|\n")
    for (k, n), v in sorted(c.items(), key=lambda a: -a[1]):
        f.write(f"| {k} | {v} | {fixedn[k]} | {n} | {' '.join(f'{a} {b}' for a, b in byf[k].most_common(6))} |\n")
print(len(rows)); [print(v, k) for (k, n), v in sorted(c.items(), key=lambda a: -a[1])]
