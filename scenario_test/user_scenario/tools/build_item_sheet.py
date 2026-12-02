"""シナリオテスト項目表（結合試験項目表と同じ形。1行＝1ケース）と、テストデータの一覧を作る。

2026-12-02 依頼者「テストケースと必要な値を整備していきましょう。テストケースは結合試験項目書のように整理したい」→
「1行＝1ケース」「テストデータのシートにIDで」「1冊にまとめる」「商品管理で形を見てから」。

元：tools/build_cases.py が作るケース（手順書＋差分。1ケース＝1テスト）。中身は変えず、並べ方だけ変える。
  - 事前準備：ケースの前提の文（「用意するデータ」の「・」の行はテストデータの一覧へ移し、IDで指す）と、準備の手順（P1 など）
  - 手順：操作の手順（番号は手順書のまま。手順の文の中の「手順5で控えた…」と合わせるため）
  - 期待結果：手順の番号ごとの期待値、メール・フィードの確かめ、終わったあとの確かめ
  - テストデータ：前提の「・」の行（用意するデータ・登録済みのもの・先に作るもの）を1件ずつ。同じ文は1件にまとめ、使うケースを並べる
  - 基本設計書・業務フロー：手順の根拠の欄を、重ならないように並べたもの
  - 検証方法：ブラウザのみ／ブラウザ+メール確認（メールの確かめがあるケース）。スマレジ・買取端末を操作するケースは「+スマレジ」「+買取端末」

止まる条件（終了コード1）
  - build_cases.py が止まる
  - 手順か期待結果が空のケースがある
  - テストデータの一覧に、どのケースも使わない行がある／ケースが指すIDが一覧に無い
  - 前提に「用意するデータ」があるのに、テストデータの行が1つも無い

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
TSV = bc.DIR / "項目表"
HEAD = ["テストID", "業務シナリオ", "テスト名", "条件", "基本設計書・業務フロー", "検証方法", "テストデータ", "事前準備", "手順", "期待結果",
        "実施者", "実施日", "実施結果", "備考"]
DATA_HEAD = ["データID", "区分", "項目", "内容（値・状態）", "使うケース", "ケースの数"]
DATA_MARK = "用意するデータ"
PREP = re.compile(r"^[Pp]")
CHECK_ROW = re.compile(r"^(.+?)（(メール|フィード)(\d+)）$")
KIND = [  # 区分：項目（「：」の前）の語で決める。上から順に見る
    ("控える値", r"控える"),
    ("担当者", r"担当|承認者|チーム|運用|管理者|メンバー|アカウント"),
    ("注文・売上", r"注文|購入|売上|受注"),
    ("会員・お客様", r"会員|お客様|委託者"),
    ("CSVファイル", r"CSV|ファイル"),
    ("カード・カードセット", r"カード|セット|略称タグ"),
    ("カテゴリ・購入グループ・タグ・部門", r"カテゴリ|購入グループ|タグ|部門"),
    ("在庫", r"在庫|入庫"),
    ("価格・割引", r"価格|割引|セール"),
    ("商品", r"商品|グッズ|BOX|オリパ|デッキ|規格|切替|^[A-Z]$"),
    ("設定", r"設定|店舗|支店|配送|支払|決済|機能"),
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


def methods(rows):
    text = "\n".join(r[1] for r in rows if not r[0].startswith(("前提", "終わったあと")))
    add = [x for x, hit in (("メール確認", any("（メール" in r[0] for r in rows)),
                            ("スマレジ", bool(re.search(r"スマレジ(の|で)(レジ|管理画面|試験環境)|スマレジのアプリ|レジで", text))),
                            ("買取端末", "買取端末" in text or "MTGバイヤー" in text)) if hit]
    return "ブラウザ+" + "+".join(add) if add else "ブラウザのみ"


def to_item(c, data, errors):
    """1ケース → 項目表の1行。テストデータは data（文 → [ID, 区分, 項目, 内容, 使うケース]）に足す"""
    rows = c["rows"]
    pre_text = rows[0][1]
    sid = c["id"].split("/")[0]
    lines, ids = [], []
    for ln in pre_text.split("\n"):
        if ln.startswith(DATA_MARK):   # 見出しの行（「用意するデータ（試験用の値。設計書の値ではない）」）は、テストデータのシートの説明に移す
            continue
        if ln.startswith("・"):   # 前提の「・」の行は、どれも用意するもの（登録済みのもの・先に作るものを含む）
            if ln not in data:
                label, body = split_item(ln)
                data[ln] = [None, kind_of(label), label, body, [], sid]
            data[ln][4].append(c["id"])
            ids.append(ln)
            continue
        lines.append(ln)
    prep = [r for r in rows[1:] if PREP.match(r[0])]
    steps = [r for r in rows[1:] if not PREP.match(r[0]) and not r[0].startswith("終わったあと") and not CHECK_ROW.match(r[0])]
    checks = [r for r in rows[1:] if CHECK_ROW.match(r[0])]
    after = [r for r in rows[1:] if r[0].startswith("終わったあと")]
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
    basis = list(dict.fromkeys(b for r in rows[1:] for b in (r[3] or "").split("\n") if b.strip()))
    item = [c["id"], c["bs"], title_of(sid), c["cond"], "\n".join(basis), methods(rows), ids, "\n".join(pre_out),
            "\n".join(f"{r[0]}. {r[1]}" for r in steps), "\n".join(expect), "", "", "", ""]
    if not item[8] or not item[9]:
        errors.append(f"{c['id']}：手順か期待結果が空")
    if DATA_MARK in pre_text and not ids:
        errors.append(f"{c['id']}：「{DATA_MARK}」があるのに、テストデータの行が1つも無い")
    return item


def build(areas):
    errors, items, data = [], [], {}
    for area in areas:
        cases, err, _, _ = bc.build(area)
        errors += [f"{area}：{e}" for e in err]
        for c in cases:
            items.append(to_item(c, data, errors))
    # データID：最初に使う手順書ごとの連番（D-UPR-04-01）
    seq = Counter()
    for ln, d in data.items():
        seq[d[5]] += 1
        d[0] = f"D-{d[5]}-{seq[d[5]]:02d}"
    for it in items:
        it[6] = "\n".join(data[ln][0] for ln in it[6])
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
        ["入っている領域", "・".join(areas) + f"（ケース {len(items)} 件・業務シナリオ {len(n)} 本）。ほかの領域は作成中"],
        ["テストID", "手順書のIDとテストの名前（UPR-04/T01 など）。お客様に出した「業務フローとシナリオテストの対応表」の「テスト」の列と同じ"],
        ["業務シナリオ", "そのケースが入る業務シナリオのID（対応表の「シナリオ一覧」と同じ）"],
        ["テスト名・条件", "テスト名は手順書の名前。条件は、このケースで選んだ条件の組み合わせ（例外は「例外：…」）"],
        ["検証方法", "ブラウザのみ／ブラウザ+メール確認（メールを確かめるケース）。スマレジのレジ・管理画面を使うケースは「+スマレジ」、買取端末を使うケースは「+買取端末」"],
        ["テストデータ", f"そのケースで用意するデータのID。中身は「テストデータ」のシート（{len(rows)} 件。2つ以上のケースで使うもの {shared} 件）。試験用の値で、設計書の値ではない"],
        ["事前準備", "①…は流す前に済んでいること。「準備1.」などは、流す前に行う操作と、その確かめ（→ のあと）"],
        ["手順・期待結果", "手順の番号は手順書のまま（手順の文の「手順5で控えた…」の番号と同じ）。期待結果は手順の番号ごと。"
         "「14（メール1）」はその手順で届くメールの確かめ、「終わったあと」は最後の手順のあとに確かめること"],
        ["試験データの名前", "名前・商品コード・メールアドレスは、後ろにテストID（UPR-04-T01 など）を付けて作る（事前準備の①に書いてある）。テストデータのシートの名前は付ける前のもの"],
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
