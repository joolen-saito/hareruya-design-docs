"""提出用の対応表の「条件×テスト（…）」のシート：業務条件の値（列）を、どのテスト（行）で通すかの〇表。

2026-12-01 依頼者「パターン×テスト.xlsxと業務フローとシナリオテストの対応表.xlsxをひとつのファイルに統合して」。
〇の元と決まりは build_test_pattern_matrix.py（網羅マトリクス/<業務>/ の factors・level_map・exc_map・test_map・pattern_cols）のまま。
ここでは、行に対応表と同じシナリオ（BOR-01 など）を付け、列の言葉から社内の番号（A05-01・B7-5 など）を落とし、対応表と突き合わせる。
対象外の値の列・〇の無い行は出さない（2026-11-20・11-25 依頼者。別のシートにも出さない）。

build_customer_report.py が使う（ここだけでは Excel を作らない）。
止まる条件
  (1) 〇表の道具が止まる／〇の無い列がある
  (2) 行のテストが、業務シナリオにも入れないものにも無い／「シナリオの条件」のシートで引けない
  (3) 対応表の分かれ道・条件の文の「業務条件「値」」が、その業務のシートの列に無い（パターンの名前の値は列に出さないので除く）
  (4) (3) の行のテスト（例外を除く）が、その行の値のどの列にも〇を持たない
  (5) 列の言葉・シート名に社内向けの言葉がある
"""
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_test_pattern_matrix as tpm  # noqa: E402
from build_coverage_matrix import BIZ, OUT, read, scenario_index  # noqa: E402
from build_pattern_matrix import HIDE_IN_XLSX, cid, shown_cols, strict_index  # noqa: E402

SHEET = {"通販": "通販受注管理", "商品登録・編集": "商品登録・編集 (tobe)"}   # フォルダの名前 → 業務フローのシートの名前（対応表と同じ）
NO_FLOW = {"スマレジ連携"}   # 業務フローのシートが無い（店舗販売。スマレジ経由の購入）
KEY = re.compile(r"\s+")
CODE = r"[A-Z]{1,2}\d{1,2}-[A-Z]?\d{1,2}"   # 機能番号（A05-01）・値の番号（B7-5）


# お客様に見せると誤解される言い方（元の値は factors.tsv のまま）
REWORD = {"期限が実行日の14日後以前の会員：確認済みでなくなり、更新のお願いが届く": "期限が実行日の14日後以前の会員（オンライン本人確認済み・確認中）：未確認になり、更新のお願いが届く",
          "1円～250円未満のプレイド（ストレージ等に入庫。250円ちょうどはB7-5）": "1円～250円のプレイド（ストレージ等に入庫）",
          "プレイヤーを特定できない（何も登録せず200を返す）": "プレイヤーを特定できない",
          "現行踏襲で統合仕入れとする（買取商品をすぐ棚に戻す案との二択）": "統合仕入れとする"}


# 対応表で対象外にした動きの値（列に出さない。〇表の元には、(tobe) のシートの道筋のために残してある）
DROP_COLS = {("在庫管理", "B6-3")}   # 届いたあとに在庫移動を棄却して再登録する（基本設計仕様書に記載が無い。2026-11-30 対象外）


def nz(s):
    return KEY.sub("", str(s or ""))


def text(s):
    """列の言葉から、機能番号・値の番号・ほかの値の番号を引く一文を落とす"""
    s = REWORD.get(s.strip(), s)
    s = re.sub(rf"。[^。（）]*?(?<![A-Za-z0-9]){CODE}(?![\d-])[^。（）]*(?=）)", "", s)   # 「。250円ちょうどはB7-5」
    s = re.sub(rf"（{CODE}(?:・{CODE})*）", "", s)
    s = re.sub(r"（U[A-Z]{2}-\d{2}）", "", s)   # 手順のID
    s = re.sub(rf" {CODE}(?=）)", "", s)
    return s.strip()


def sheet_name(biz):
    return f"条件×テスト（{SHEET.get(biz, biz)}）"


class Matrix:
    def __init__(self, link):
        self.errors, self.link, self.sheets, self.exceptions = [], link, [], set()
        idx = strict_index(scenario_index())
        tests, by_sid, mdirs = tpm.load_tests()
        for biz in BIZ:
            fac, marks, why, errs = tpm.build_marks(biz, idx, tests, by_sid, mdirs)
            self.errors += [f"(1) {biz}：{e}" for e in errs[:3]]
            if errs:
                continue
            # 例外のテストには、その例外で変わる値（exc_map・その例外に書いた test_map）だけに〇を付ける。元の行の値は引き継がない
            # （途中で止まる例外なのに、その先の値にも〇が付いていた。2026-12-02 codex。引き継ぎを外しても〇の無い列は増えない）
            marks = {t: {v for v in vs if tests.get(t, {}).get("kind") != "例外" or why.get((t, v), "").startswith(("例外", "このテスト"))}
                     for t, vs in marks.items()}
            self.exceptions |= {t for t in marks if tests.get(t, {}).get("kind") == "例外"}
            cls = {r["条件ID"].strip(): r["分類"].strip() for r in read(OUT / biz / "pattern_cols.tsv")}
            cols = [f for f in shown_cols(read(OUT / biz / "factors.tsv"), cls) if (biz, f["値ID"]) not in DROP_COLS]
            shown = {f["値ID"] for f in cols}
            mine, others = tpm.scope_tests(biz, tests, by_sid, marks)
            rows = [t for t in dict.fromkeys(mine + others) if marks.get(t, set()) & shown]
            rows.sort(key=lambda t: (self.order(t), tpm.sort_key(t)))
            self.sheets.append(dict(
                biz=biz, rows=rows, marks=marks,
                cols=[(f["値ID"], cls.get(cid(f), "その他"), cid(f), text(f["業務条件"]), text(f["値"])) for f in cols],
                hidden={nz(text(f["値"])) for f in fac.values() if cid(f) in HIDE_IN_XLSX}))

    def bs(self, t):
        return self.link.used.get(t) or self.link.used.get(t.split("/")[0])

    def order(self, t):
        return self.link.order.get(self.bs(t), 999)

    @property
    def tests(self):
        return {t for s in self.sheets for t in s["rows"]}

    @property
    def values(self):
        return sum(len(s["cols"]) for s in self.sheets)

    def check(self, rows, keys, internal):
        e = list(self.errors)
        by_no = {no: s for s in self.sheets for no in BIZ[s["biz"]]}
        for s in self.sheets:
            for vid, cat, _, biz, val in s["cols"]:
                if not any(vid in s["marks"].get(t, ()) for t in s["rows"]):
                    e.append(f"(1) {s['biz']}「{val}」に〇が無い")
                for w in (cat, biz, val):
                    hit = internal(w)
                    if hit or re.search(rf"(?<![A-Za-z0-9]){CODE}(?![\d-])", w):
                        e.append(f"(5) {s['biz']} の列「{w[:50]}」に社内向けの言葉・番号 {hit}")
            for t in s["rows"]:
                if self.bs(t) is None:
                    e.append(f"(2) {s['biz']} のテスト {t} が、業務シナリオにも入れないものにも無い")
        n = 0
        for row, key in zip(rows, keys):
            if row[5] != "テストする" or row[2] not in ("分かれ道", "条件の文"):
                continue
            m = re.match(r"業務条件(.*)を、この", row[8] or "")
            if not m:
                continue
            s = by_no[key[1][:2]]
            cols = defaultdict(set)
            for vid, _, _, _, val in s["cols"]:
                cols[nz(val)].add(vid)
            got = set()
            vals = re.findall(r"「(.*?)」(?=「|$)", m[1])
            for v in vals:
                if nz(text(v)) in cols:
                    got |= cols[nz(text(v))]
                elif nz(text(v)) not in s["hidden"]:
                    e.append(f"(3) {row[1]} {row[2]} {row[3]}「{v[:40]}」が「{sheet_name(s['biz'])}」の列に無い")
            if not got:
                continue
            n += 1
            lack = [t for t in row[7].split("・") if not (s["marks"].get(t, set()) & got) and t not in self.exceptions]
            if lack:
                e.append(f"(4) {row[1]} {row[2]} {row[3]}：テスト {lack} が、値 {vals} のどの列にも〇を持たない")
        self.checked = n
        return e

    def check_conditions(self, have):
        return [f"(2) 「条件×テスト」のテスト {t} が「シナリオの条件」のシートに無い" for t in sorted(self.tests - have)]

    def write(self, wb, titles, out_label):
        from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
        from openpyxl.utils import get_column_letter
        green, head = PatternFill("solid", fgColor="B6D7A8"), PatternFill("solid", fgColor="DDEBF7")
        thin = Side(style="thin", color="BBBBBB")
        box = Border(left=thin, right=thin, top=thin, bottom=thin)
        center = Alignment(horizontal="center", vertical="center", wrap_text=True)
        wrap = Alignment(vertical="top", wrap_text=True)
        for s in self.sheets:
            ws, cols = wb.create_sheet(sheet_name(s["biz"])), s["cols"]
            C0 = 5
            for r_, label in ((1, "分類"), (2, "業務条件")):
                ws.cell(r_, C0 - 1, label)
            for c_, v in enumerate(["シナリオID", "シナリオ", "手順", "テスト"], 1):
                ws.cell(3, c_, v)
            for j, (_, cat, _, biz, val) in enumerate(cols):
                for r_, v in ((1, cat), (2, biz), (3, val)):
                    ws.cell(r_, C0 + j, v)
            for r_, keyf in ((1, lambda c: c[1]), (2, lambda c: (c[1], c[2]))):
                start = 0
                for j in range(1, len(cols) + 1):
                    if j == len(cols) or keyf(cols[j]) != keyf(cols[start]):
                        if j - 1 > start:
                            ws.merge_cells(start_row=r_, start_column=C0 + start, end_row=r_, end_column=C0 + j - 1)
                        start = j
            for r_ in (1, 2, 3):
                for c_ in range(1, C0 + len(cols)):
                    cell = ws.cell(r_, c_)
                    cell.fill, cell.border, cell.alignment = head, box, center
                    cell.font = Font(bold=r_ <= 2 or c_ < C0, size=9 if r_ == 3 and c_ >= C0 else 10)
            for i, t in enumerate(s["rows"]):
                r_, sid, b = 4 + i, t.split("/")[0], self.bs(t)
                for c_, v in enumerate([b if b in self.link.order else out_label, self.link.name.get(b), f"{sid} {titles.get(sid, '')}", t], 1):
                    ws.cell(r_, c_, v).alignment = wrap
                    ws.cell(r_, c_).border = box
                for j, c in enumerate(cols):
                    cell = ws.cell(r_, C0 + j)
                    cell.border, cell.alignment = box, center
                    if c[0] in s["marks"].get(t, ()):
                        cell.value, cell.fill = "〇", green
            last = 4 + len(s["rows"])
            ws.cell(last, C0 - 1, "〇の数")
            for c_ in range(1, C0 + len(cols)):
                cell = ws.cell(last, c_)
                cell.border, cell.alignment, cell.font = box, center, Font(bold=True)
                if c_ >= C0:
                    cell.value = sum(1 for t in s["rows"] if cols[c_ - C0][0] in s["marks"].get(t, ()))
            ws.row_dimensions[2].height, ws.row_dimensions[3].height = 48, 110
            for k, w in zip("ABCD", (11, 40, 34, 13)):
                ws.column_dimensions[k].width = w
            for j in range(len(cols)):
                ws.column_dimensions[get_column_letter(C0 + j)].width = 11
            ws.freeze_panes = ws.cell(4, C0)
            ws.auto_filter.ref = f"A3:{get_column_letter(C0 + len(cols) - 1)}{last - 1}"
