"""シナリオテスト項目表（結合試験項目表と同じ形。1行＝1ケース）と、テストデータの一覧を作る。

2026-12-02 依頼者「テストケースと必要な値を整備していきましょう。テストケースは結合試験項目書のように整理したい」→
「1行＝1ケース」「テストデータのシートにIDで」「1冊にまとめる」「商品管理で形を見てから」。

元：tools/build_cases.py が作るケース（手順書＋差分。1ケース＝1テスト）。中身は変えず、並べ方だけ変える。
  - 事前準備：ケースの前提の文（「用意するデータ」の「・」の行はテストデータの一覧へ移し、IDで指す）と、準備の手順（P1 など）
  - 手順：操作の手順（番号は手順書のまま。手順の文の中の「手順5で控えた…」と合わせるため）
  - 期待結果：手順の番号ごとの期待値、メール・フィードの確かめ、終わったあとの確かめ
  - テストデータ：前提の「・」の行（用意するデータ・登録済みのもの・先に作るもの）を1件ずつ。同じ文は1件にまとめ、使うケースを並べる
    担当者の行は、共通の担当者（担当者.tsv。D-担当-01 など）に読み替える（担当者の読み替え.tsv。手順書・差分の文は変えない）
  - 基本設計書・業務フロー：手順の根拠の欄を、重ならないように並べたもの
  - 検証方法：ブラウザのみ／ブラウザ+メール確認（メールの確かめがあるケース）。スマレジ・買取端末を操作するケースは「+スマレジ」「+買取端末」。バッチを手で起動する・サーバのファイルやログを見るケースは「+サーバ」

止まる条件（終了コード1）
  - build_cases.py が止まる
  - 手順か期待結果が空のケースがある
  - テストデータの一覧に、どのケースも使わない行がある／ケースが指すIDが一覧に無い
  - 前提に「用意するデータ」があるのに、テストデータの行が1つも無い
  - どの列かに社内の言葉（依頼者の決定・決着・判断待ち・裁定）が残る（根拠の欄の決定の括弧書きは外す）
  - 画面名の対応.tsv の行が、どのケースにも出ない（全領域を指定したときだけ）
  - 担当者の文が 担当者の読み替え.tsv に無い／読み替えの表に、どのケースにも無い文がある／読み替え先のIDが 担当者.tsv に無い

使い方（scenario_test/user_scenario で）
  python3 -I tools/build_item_sheet.py check 商品管理 [領域 …]
  uv run --with openpyxl python -I tools/build_item_sheet.py write 商品管理 [領域 …]
    → 業務シナリオ/テストケース/シナリオテスト項目表.xlsx と 項目表/テストケース.tsv・テストデータ.tsv
"""
import csv
import re
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_business_scenarios as bbs  # noqa: E402
import build_cases as bc  # noqa: E402

OUT = bc.DIR / "シナリオテスト項目表.xlsx"
STAFF = bc.DIR / "担当者.tsv"            # 共通の担当者（2026-12-02 依頼者「１～３良い」：担当者のデータを数件にまとめる）
SCREEN_MAP = bc.DIR / "画面名の対応.tsv"   # 設計書の画面名 → 新実装の表示（2026-12-07 依頼者「おすすめで」：画面名は直さず対応表を足す）
STAFF_MAP = bc.DIR / "担当者の読み替え.tsv"  # 前提の担当者の文 → 共通の担当者のID（「・」区切り）か「そのまま」
TSV = bc.DIR / "項目表"
HEAD = ["テストID", "業務シナリオ", "テスト名", "条件", "基本設計書・業務フロー", "検証方法", "テストデータ", "事前準備", "手順", "期待結果",
        "実施者", "実施日", "実施結果", "備考"]
DATA_HEAD = ["データID", "区分", "項目", "内容（値・状態）", "使うケース", "ケースの数"]
DATA_MARK = "用意するデータ"
PREP = re.compile(r"^[Pp]")
CHECK_ROW = re.compile(r"^(.+?)（(メール|フィード)(\d+)）$")
INTERNAL_PAREN = re.compile(r"（[^（）]*(?:依頼者|決着|判断待ち|裁定)[^（）]*）")
INTERNAL = re.compile(r"依頼者(?:決定|の決定|「)|決着|判断待ち|codex|裁定R")
KIND = [  # 区分：項目（「：」の前）の語で決める。上から順に見る（担当者は、ほかの区分の語を含んでも担当者にする）
    ("控える値", r"控える"),
    ("会員・お客様", r"店内アカウント|店内のPC|店頭PC"),   # お客様が使うログイン（担当者ではない）
    ("イベント", r"^イベント|大会|日程"),
    ("担当者", r"担当|承認者|チーム|運用|管理者|メンバー|アカウント|権限が無い|権限は無い"),
    ("会員・お客様", r"参加者|申込者|登録者|氏名|本人確認|ブラックリスト|空の項目"),
    ("買取", r"買取|査定"),
    ("入力する値", r"入力する|入れる値|更新で入れる|宛先"),
    ("在庫の移動・分割・結合", r"分割|結合|振替|移動|出庫元|入庫先"),
    ("日時・集計の条件", r"集計|時刻|日の決め方|期間|開始|起点"),
    ("注文・売上", r"注文|購入|売上|受注|入金|取引|出荷日|仕入れ"),
    ("会員・お客様", r"会員|お客様|委託者"),
    ("CSVファイル", r"CSV|ファイル"),
    ("カード・カードセット", r"カード|セット|略称タグ"),
    ("カテゴリ・購入グループ・タグ・部門", r"カテゴリ|購入グループ|タグ|部門"),
    ("在庫", r"在庫|入庫"),
    ("ポイント", r"ポイント|失効|付与"),
    ("価格・金額・送料", r"価格|割引|セール|送料|手数料|金額|消費税"),
    ("状態の作り方", r"手段|状態|書き換え|先に流す|作れない"),
    ("商品", r"商品|グッズ|BOX|オリパ|デッキ|規格|切替|アーキタイプ|^[A-Z]$|^「"),
    ("設定", r"設定|店舗|支店|配送|支払|決済|機能|試験日|開発環境|試験環境|顧客グループ|店名|EC-CUBE|許可"),
]


def kind_of(label):
    for k, p in KIND:
        if re.search(p, label):
            return k
    return "その他"


def split_item(line):
    """「・項目：内容」→（項目, 内容）。「：」が無いか40字より後ろにあるときは、項目は先頭の語"""
    body = line[1:].strip()
    i = body.find("：")
    if 0 < i <= 40:
        return body[:i], body[i + 1:].strip()
    head = re.split(r"[（、。]", body)[0]
    return head[:30], body


def title_of(sid):
    p = bbs.l4(sid)
    return p.stem.split("_", 1)[1] if p and "_" in p.stem else sid


def load_screens():
    """画面名の対応.tsv：設計書の画面名・設計書・新実装の表示・手順での書き方（「・」区切り。空なら設計書の画面名）"""
    with open(SCREEN_MAP, encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh, delimiter="\t"))
    for r in rows:
        r["terms"] = [t for t in (r["手順での書き方"] or r["設計書の画面名"]).split("・") if t]
    return rows


SCREENS = load_screens()
SCREEN_USED = Counter()


def screens_in(text):
    """手順・期待結果に、設計書の画面名で書いた画面があるか。根拠の引用（「0203 受注情報編集」「設計書：…」）は数えない"""
    out = []
    for r in SCREENS:
        for t in r["terms"]:
            # 「買い物かごに入れる」「買い物かごなどの業務データ」のような、画面を指さない言い回しも数えない
            if any(not re.search(r"0\d{3}|設計書", text[max(0, m.start() - 12):m.start()])
                   and not re.match(r"に入れ|などの|で買えない", text[m.end():m.end() + 5])
                   for m in re.finditer(re.escape(t), text)):
                out.append(r)
                break
    return out


MAIL_CHECK = re.compile(r"メール(?!アドレス|設定|テンプレート|配信設定)[^。\n「」]{0,25}?"
                        r"(届く|届かない|届いて|届き|届いた|が来|来ない|を開|本文|のURL|のリンク|を受信|を見る|送られない|を送らない)"
                        r"|メール」が届く|件名「|受信箱|メールボックス|(?<!ログの)受け口|メール → ")


def methods(rows):
    text = "\n".join(r[1] for r in rows if not r[0].startswith(("前提", "終わったあと")))
    after = "\n".join(f"{r[1]}\n{r[2]}" for r in rows if r[0].startswith("終わったあと"))   # 終わったあとの確かめにも、処理を手で起動する操作がある
    # メールの確かめ：「（メール」の行のほか、操作・期待値でメールが届く（届かない）・受け口や受信箱を開く・件名を確かめるもの（2026-12-07 依頼者「直して」）
    # 終わったあとは項目表と同じ「確かめるもの → 結果」の形でつなぐ（「本人宛のメール → 増えない」）
    mail = "\n".join(f"{r[1]} → {r[2]}" if r[0].startswith("終わったあと") else f"{r[1]}\n{r[2]}"
                     for r in rows if not r[0].startswith("前提"))
    add = [x for x, hit in (("メール確認", any("（メール" in r[0] for r in rows) or bool(MAIL_CHECK.search(mail))),
                            ("スマレジ", bool(re.search(r"スマレジ(の|で)(レジ|管理画面|試験環境)|スマレジのアプリ|レジで", text))),
                            ("買取端末", "買取端末" in text or "MTGバイヤー" in text),
                            # バッチ・別の処理を手で起動する、サーバのファイルやログを見る（2026-12-07 依頼者「おすすめで」）
                            ("サーバ", bool(re.search(r"手で起動|バッチ[^。\n]*?起動(?!時間)|サーバの|処理のログ|アプリケーションのログ", text)
                                           or re.search(r"手で起動", after)))) if hit]
    return "ブラウザ+" + "+".join(add) if add else "ブラウザのみ"


# 担当者の文 → 共通の担当者（2026-12-02。読み替えの表に無い文は、役割の語で決める。表は例外だけに使う）
ROLE_RULES = [
    (r"スマレジ用アカウント|編集可能店舗に本店が無い|権限が無い|権限は無い", "そのまま"),   # 特別な設定のアカウント（権限の違いを確かめるものを含む）は、そのまま1件のデータにする
    (r"登録担当|トレードチームの担当者|トレードチームの遅番|アルバイト|商品管理（在庫一覧", "D-担当-01"),
    (r"(?<![出入]庫)承認者|在庫編集を登録する担当者と別", "D-担当-02"),
    (r"顧客戦略", "D-担当-03"),
    (r"通販チーム", "D-担当-04"),
    (r"運用担当|運用の担当者|バッチを(手で)?起動", "D-担当-05"),
    (r"トレードチームの別の担当者|確認を頼まれる", "D-担当-06"),
    (r"店舗チーム", "D-担当-07"),
    (r"経理", "D-担当-08"),
    (r"店舗統括", "D-担当-09"),
    (r"出庫承認者|入庫承認者", "D-担当-10"),
    (r"買取担当者|査定端末|MTGバイヤー", "D-担当-11"),
    (r"ダブルチェック", "D-担当-12"),
    (r"棚卸", "D-担当-13"),
    (r"ITチーム", "D-担当-14"),
    (r"ファイル管理|コンテンツ管理", "D-担当-15"),
    (r"入庫担当者|買取管理の権限|買取管理は使える", "D-担当-16"),
]
PERM = re.compile(r"使える|権限|アカウント|ログインでき|担当者|承認者|兼ねてよい|メンバー|読める人|確かめる人|別の人|起動でき")
OP = re.compile(r"押す|押し|開き|開く|入れて|選び|選ぶ|取り込|印刷|突き合わせ|生成|探し|取得し")


def staff_ids(label, body):
    text = f"{label}：{body}"
    return list(dict.fromkeys(x for p, x in ROLE_RULES if re.search(p, text)))


def all_areas():
    return list(dict.fromkeys(r["領域"] for r in bbs.rd(bbs.DIR / "領域.tsv")))


def load_staff():
    cat = {r["データID"]: r for r in bbs.rd(STAFF)}
    mp = {r["元の文"]: r["データID"] for r in bbs.rd(STAFF_MAP)}
    return cat, mp


def to_item(c, data, errors, staff):
    """1ケース → 項目表の1行。テストデータは data（文 → [ID, 区分, 項目, 内容, 使うケース]）に足す"""
    rows = c["rows"]
    pre_text = rows[0][1]
    sid = c["id"].split("/")[0]
    lines, ids = [], []
    for ln in pre_text.split("\n"):
        if ln.startswith(DATA_MARK):   # 見出しだけの行（「用意するデータ（試験用の値。設計書の値ではない）」）は、テストデータのシートの説明に移す
            rest = re.sub(r"^用意するデータ(（[^）]*）)?", "", ln).strip()
            if rest.startswith("：") and rest[1:].strip():   # 「用意するデータ：…」と1行で書いた中身は、事前準備に残す
                lines.append(ln)
            continue
        if ln.startswith("・"):   # 前提の「・」の行は、どれも用意するもの（登録済みのもの・先に作るものを含む）
            label, body = split_item(ln)
            keys = [ln]
            if kind_of(label) == "担当者" and OP.search(body) and not PERM.search(body):
                lines.append(f"{label}：{body}")   # 担当者の名前で始まる、流す前の操作の文は、事前準備に残す
                continue
            if kind_of(label) == "担当者":   # 担当者は共通の担当者に読み替える（担当者の読み替え.tsv が先、無ければ役割の語）
                cat, mp = staff
                to = mp.get(body)
                staff_used.add(body)
                if to is None:
                    found = staff_ids(label, body)
                    to = "そのまま" if "そのまま" in found else ("・".join(found) if found else None)
                if to is None:
                    errors.append(f"{c['id']}：担当者の文の役割が分からない（担当者の読み替え.tsv に足す）「{body[:60]}」")
                elif to != "そのまま":
                    # 担当者の文に、控える値などのほかの用意が混ざるときは、元の文も残す
                    keys = [ln] if "控える" in body and body not in mp else []
                    for x in to.split("・"):
                        if x not in cat:
                            errors.append(f"担当者の読み替え.tsv：{x} が 担当者.tsv に無い")
                            continue
                        k = "#" + x
                        if k not in data:
                            r = cat[x]
                            data[k] = [x, "担当者", r["担当者"], r["使える画面・権限"] + (f"。{r['注意']}" if r["注意"] else ""), [], sid]
                        keys.append(k)
            for k in keys:
                if k not in data:
                    data[k] = [None, kind_of(label), label, body, [], sid]
                data[k][4].append(c["id"])
                ids.append(k)
            continue
        lines.append(ln)
    prep = [r for r in rows[1:] if PREP.match(r[0])]
    steps = [r for r in rows[1:] if not PREP.match(r[0]) and not r[0].startswith("終わったあと") and not CHECK_ROW.match(r[0])]
    checks = [r for r in rows[1:] if CHECK_ROW.match(r[0])]
    after = [r for r in rows[1:] if r[0].startswith("終わったあと")]
    found = screens_in("\n".join(f"{r[1]}\n{r[2]}" for r in prep + steps + checks + after))
    if found:
        for r in found:
            SCREEN_USED[r["設計書の画面名"]] += 1
        lines.append("設計書の画面名で書いた画面は、新実装では次の名前で出る（「画面名の対応」のシート）："
                     + "、".join(f"{r['設計書の画面名']} → {r['新実装の表示']}" for r in found))
    circ = "①②③④⑤⑥⑦⑧⑨⑩⑪⑫⑬⑭⑮⑯⑰⑱⑲⑳"
    pre_out = [f"{circ[i] if i < len(circ) else '・'} {x}" for i, x in enumerate(lines)]
    if ids:
        pre_out.append(f"{circ[len(lines)] if len(lines) < len(circ) else '・'} {DATA_MARK}：「テストデータ」の列のデータ（テストデータのシート）")
    for r in prep:
        pre_out.append(f"準備{r[0][1:]}. {r[1]}" + (f"\n　→ {r[2]}" if r[2] else ""))
    expect = []
    for r in steps:
        if r[2]:
            expect.append(f"{r[0]}. {r[2]}")
        for x in checks:
            m = CHECK_ROW.match(x[0])
            if m.group(1) == r[0]:
                expect.append(f"{r[0]}（{m.group(2)}{m.group(3)}）{x[1]}：{x[2]}")
    for r in after:
        expect.append(f"終わったあと：{r[1]} → {r[2]}")
    # 根拠の欄の社内の決定の括弧書き（「（2026-12-01 依頼者決定：…）」）は外す
    basis = list(dict.fromkeys(INTERNAL_PAREN.sub("", b).strip() for r in rows[1:] for b in (r[3] or "").split("\n") if b.strip()))
    item = [c["id"], c["bs"], title_of(sid), c["cond"], "\n".join(basis), methods(rows), ids, "\n".join(pre_out),
            "\n".join(f"{r[0]}. {r[1]}" for r in steps), "\n".join(expect), "", "", "", ""]
    for col, v in zip(HEAD, item):
        m = INTERNAL.search(v) if isinstance(v, str) else None
        if m:
            errors.append(f"{c['id']}：{col} に社内の言葉「{m.group(0)}」が残る")
    if not item[8] or not item[9]:
        errors.append(f"{c['id']}：手順か期待結果が空")
    if re.search(r"^用意するデータ(（[^）]*）)?\s*$", pre_text, flags=re.M) and not ids:
        errors.append(f"{c['id']}：「{DATA_MARK}」があるのに、テストデータの行が1つも無い")
    return item


staff_used = set()


def build(areas):
    errors, items, data = [], [], {}
    staff = load_staff()
    for area in areas:
        cases, err, _, _ = bc.build(area)
        errors += [f"{area}：{e}" for e in err]
        for c in cases:
            items.append(to_item(c, data, errors, staff))
    if set(areas) >= set(all_areas()):
        for r in SCREENS:
            if not SCREEN_USED[r["設計書の画面名"]]:
                errors.append(f"画面名の対応.tsv：どのケースにも出ない「{r['設計書の画面名']}」")
    for k in staff[1]:
        if k not in staff_used:
            errors.append(f"担当者の読み替え.tsv：どのケースにも無い文「{k[:60]}」")
    # データID：最初に使う手順書ごとの連番（D-UPR-04-01）。共通の担当者は 担当者.tsv のID（D-担当-01）
    seq = Counter()
    for ln, d in data.items():
        if d[0]:
            continue
        seq[d[5]] += 1
        d[0] = f"D-{d[5]}-{seq[d[5]]:02d}"
    for it in items:
        it[6] = "\n".join(dict.fromkeys(data[ln][0] for ln in it[6]))
    data = dict(sorted(data.items(), key=lambda kv: (not kv[0].startswith("#"), kv[0] if kv[0].startswith("#") else "")))
    used = {x for it in items for x in it[6].split("\n") if x}
    for d in data.values():
        if d[0] not in used:
            errors.append(f"{d[0]}：どのケースも使わない")
    rows = [[d[0], d[1], d[2], d[3], "・".join(dict.fromkeys(d[4])), len(set(d[4]))] for d in data.values()]
    return items, rows, errors


def write(items, rows, areas):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    TSV.mkdir(parents=True, exist_ok=True)
    for name, head, body in (("テストケース", HEAD, items), ("テストデータ", DATA_HEAD, rows)):
        with open(TSV / f"{name}.tsv", "w", encoding="utf-8", newline="") as fh:
            w = csv.writer(fh, delimiter="\t", lineterminator="\n")
            w.writerow(head)
            w.writerows(body)
    fill, wrap = PatternFill("solid", fgColor="DDEBF7"), Alignment(wrap_text=True, vertical="top")
    wb = Workbook()

    def table(ws, header, body, widths, freeze):
        ws.append(header)
        for c in ws[1]:
            c.fill, c.font = fill, Font(bold=True)
        for r in body:
            ws.append([x if x != "" else None for x in r])
        for i, x in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = x
        for r in ws.iter_rows():
            for c in r:
                c.alignment = wrap
        ws.freeze_panes = freeze
        ws.auto_filter.ref = f"A1:{get_column_letter(len(header))}{ws.max_row}"

    ws = wb.active
    ws.title = "概要"
    n = Counter(it[1] for it in items)
    shared = sum(1 for r in rows if r[5] > 1)
    lines = [
        ["シナリオテスト項目表"],
        [],
        ["この表について", "シナリオテストのケースを、結合試験項目表と同じ形（1行＝1ケース）で並べた。ケースは、業務シナリオの手順書のテスト1つに1件"],
        ["入っている領域", "・".join(areas) + f"（ケース {len(items)} 件・業務シナリオ {len(n)} 本）"
         + ("" if set(areas) >= set(all_areas()) else "。ほかの領域は作成中")],
        ["テストID", "手順書のIDとテストの名前（UPR-04/T01 など）。お客様に出した「業務フローとシナリオテストの対応表」の「テスト」の列と同じ"],
        ["業務シナリオ", "そのケースが入る業務シナリオのID（対応表の「シナリオ一覧」と同じ）"],
        ["テスト名・条件", "テスト名は手順書の名前。条件は、このケースで選んだ条件の組み合わせ（例外は「例外：…」）"],
        ["検証方法", "ブラウザのみ／ブラウザ+メール確認（メールを確かめるケース）。スマレジのレジ・管理画面を使うケースは「+スマレジ」、買取端末を使うケースは「+買取端末」、バッチなどの処理を手で起動するケースやサーバのファイル・ログを見るケースは「+サーバ」"],
        ["テストデータ", f"そのケースで用意するデータのID。中身は「テストデータ」のシート（{len(rows)} 件。2つ以上のケースで使うもの {shared} 件）。試験用の値で、設計書の値ではない。担当者は、権限の違う共通の担当者（D-担当-01 など）にまとめ、どのケースでも同じ人を使う"],
        ["事前準備", "①…は流す前に済んでいること。「準備1.」などは、流す前に行う操作と、その確かめ（→ のあと）"],
        ["手順・期待結果", "手順の番号は手順書のまま（手順の文の「手順5で控えた…」の番号と同じ）。期待結果は手順の番号ごと。"
         "「14（メール1）」はその手順で届くメールの確かめ、「終わったあと」は最後の手順のあとに確かめること"],
        ["試験データの名前", "名前・商品コード・メールアドレスは、後ろにテストID（UPR-04-T01 など）を付けて作る（事前準備の①に書いてある）。テストデータのシートの名前は付ける前のもの"],
        ["画面の名前", "手順・期待結果には、設計書の画面名で書いた画面がある（受注情報検索など）。新実装での名前は「画面名の対応」のシートと、そのケースの事前準備に書いた"],
        ["実施者・実施日・実施結果・備考", "流した人が書く"],
    ]
    for ln in lines:
        ws.append(ln)
    ws["A1"].font = Font(bold=True, size=14)
    for r in ws.iter_rows():
        for c in r:
            c.alignment = wrap
    ws.column_dimensions["A"].width = 24
    ws.column_dimensions["B"].width = 110
    ws = wb.create_sheet("テストケース")
    table(ws, HEAD, items, [13, 11, 30, 34, 34, 14, 16, 60, 70, 70, 10, 11, 10, 24], "B2")
    ws = wb.create_sheet("テストデータ")
    table(ws, DATA_HEAD, rows, [15, 18, 24, 80, 40, 8], "B2")
    ws = wb.create_sheet("画面名の対応")
    table(ws, ["設計書の画面名", "設計書", "新実装の表示", "出てくるケースの数"],
          [[r["設計書の画面名"], r["設計書"], r["新実装の表示"], SCREEN_USED[r["設計書の画面名"]]] for r in SCREENS],
          [26, 36, 44, 12], "B2")
    wb.save(OUT)
    print(f"{OUT.relative_to(bc.US)} を作った（ケース {len(items)}・テストデータ {len(rows)}）")


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ("check", "write"):
        print(__doc__)
        sys.exit(2)
    areas = sys.argv[2:]
    items, rows, errors = build(areas)
    if errors:
        print("\n".join(errors[:60]))
        print(f"止まる（{len(errors)}件）")
        sys.exit(1)
    if sys.argv[1] == "write":
        write(items, rows, areas)
    k = Counter(r[1] for r in rows)
    print(f"ケース {len(items)}・テストデータ {len(rows)}（" + "・".join(f"{a} {b}" for a, b in k.most_common()) + "）")
    print("OK")


if __name__ == "__main__":
    main()
