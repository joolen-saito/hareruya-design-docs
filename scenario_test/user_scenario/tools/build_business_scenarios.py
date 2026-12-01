"""業務シナリオ（一連の業務の単位）の一覧を作る。試作＝商品管理〜ユニサーチ〜フロント。

2026-12-01 依頼者「ユニサーチであればユニサーチの確認というより、商品管理で商品登録して、ユニサーチへ登録、フロントで確認という一覧が
本来の業務フローパターンです」→「1はい」（シナリオ一覧を一連の業務の単位に組み直す。まず商品管理で試作する）。

元：業務シナリオ/商品管理.tsv（1行＝業務シナリオ1本）。
  業務パターン＝道筋のID（業務フローとの照合/routes）の「・」区切りか、「業務フローに無い（設計書）」
  手順＝①商品管理の作業 ②在庫・公開 ③連携 ④フロント・次の担当での確認 の、手順書と手順の番号（例：①UPM-01#1,2）
  まとめたテスト＝もとのシナリオIDか、テストID（空白区切り）。範囲のシナリオの実施するテストは、どれか1本だけに入る

止まる条件（check・xlsx とも、終了コード1）
  - 手順の指定の手順書・手順番号が無い／①③④のどれかが無い（連携の無い業務は無い）
  - ③の手順に、ユニサーチ・スマレジ・記事サイト・バッチ・フィードのどれも出てこない／④の手順に、お客様・店舗チーム・登録担当のどれも出てこない
  - 商品登録・編集(tobe)・価格管理の道筋（判定＝通る）が、どの業務シナリオにも無い／無い道筋を指している
  - 範囲のシナリオの実施するテストが、どの業務シナリオにも入らない・2本以上に入る／実施しないテストを指している
  - 足した手順書が無い

使い方（scenario_test/user_scenario で）
  python3 -I tools/build_business_scenarios.py check
  uv run --with openpyxl python -I tools/build_business_scenarios.py xlsx "提出用/試作/業務シナリオ一覧_商品管理（試作）.xlsx"
"""
import csv
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

US = Path(__file__).resolve().parents[1]
TSV = US / "業務シナリオ" / "商品管理.tsv"
FLOWS = {"10": ("10_商品登録・編集_tobe", "商品登録・編集 (tobe)"), "11": ("11_価格管理", "価格管理")}
SCOPE = ["UPR-%02d" % i for i in range(1, 11)] + ["UPC-%02d" % i for i in range(1, 9)] + ["UPM-%02d" % i for i in range(1, 7)] + [
    "UTH-01", "UEX-03", "UEX-05", "UEX-21", "UEX-22", "UEX-23", "USM-08", "USM-09", "USM-10", "USM-11", "UAN-07", "UAN-10", "UXB-13", "UCY-11", "UCY-12"]
LINK = re.compile(r"ユニサーチ|フィード|スマレジ|記事サイト|バッチ")
WHO = re.compile(r"お客様|会員|店舗チーム|登録担当|通販チーム|同：")
PH = "①②③④"


def rd(path):
    with open(path, encoding="utf-8") as fh:
        return list(csv.DictReader(fh, delimiter="\t"))


def l4(sid):
    r = [p for pat in ("*/%s_*.md", "通しシナリオ/*/%s_*.md") for p in US.glob(pat % sid)]
    return r[0] if r else None


def step_rows(sid, cache={}):
    """手順書の手順の表：番号 → 行の文（準備・操作の流れ）"""
    if sid not in cache:
        p, out = l4(sid), {}
        if p:
            for line in p.read_text(encoding="utf-8").split("\n"):
                c = [x.strip() for x in line.strip().strip("|").split("|")]
                if line.startswith("|") and re.fullmatch(r"P?\d+[a-z]?(-\d+)?", c[0]):
                    out.setdefault(c[0], line)
        cache[sid] = out
    return cache[sid]


def parse_steps(s):
    out = defaultdict(list)
    for ph, body in re.findall(r"([①②③④])([^①②③④]+)", s):
        for sid, nos in re.findall(r"([A-Z]{3}-\d{2})#([0-9a-zP,\-]+)", body):
            out[ph] += [(sid, n) for n in nos.split(",") if n]
    return out


def routes():
    out = {}
    for no, (f, sheet) in FLOWS.items():
        for r in rd(US / "業務フローとの照合" / "routes" / f"{f}.tsv"):
            out[r["道筋"]] = (sheet, r["パターン"], r["分かれ目"], r["判定"])
    return out


def l3_count(sid):
    """組み合わせ表の無いシナリオのテストの数の概算（手順書の「L3で変わるところ」の行。無ければ1）。代表の行が別にあれば足す"""
    t = l4(sid).read_text(encoding="utf-8")
    body = "".join(re.findall(r"^## L3.*?(?=^## |\Z)", t, re.M | re.S))
    lab = [ln.split("|")[1].strip() for ln in body.split("\n") if ln.startswith("|") and not re.match(r"\|[\s\-:|]+\|$", ln)]
    lab = [x for x in lab if x not in ("行", "条件", "例外", "値", "L3", "L3の条件", "L3の値", "#", "条件（`scenario_list.md` の L3 欄の項目）")]
    return max(1, len(lab) + (0 if any("代表" in ln for ln in body.split("\n") if ln.startswith("|")) else 1))


def build():
    errors, rows, rt = [], rd(TSV), routes()
    tests = defaultdict(list)
    for r in rd(US / "網羅マトリクス" / "ケースの絞り込み.tsv"):
        if r["実施"] == "実施する":
            tests[r["シナリオID"]].append((r["テストID"], r["種類"]))
    for s in SCOPE:
        if s not in tests:
            errors.append(f"{s} に実施するテストが無い")
    used, cover, count = {}, defaultdict(list), {}
    for r in rows:
        i = r["ID"]
        st = parse_steps(r["手順"])
        for ph in "①③④":
            if not st[ph]:
                errors.append(f"{i}：{ph} の手順が無い")
        for ph, items in st.items():
            text = ""
            for sid, n in items:
                line = step_rows(sid).get(n)
                if line is None:
                    errors.append(f"{i}：{ph} の {sid}#{n} が手順書に無い")
                text += line or ""
            if ph == "③" and not LINK.search(text):
                errors.append(f"{i}：③の手順に連携先が出てこない")
            if ph == "④" and not WHO.search(text):
                errors.append(f"{i}：④の手順に確かめる人が出てこない")
        if not r["業務パターン"].startswith("業務フローに無い"):
            for x in r["業務パターン"].split("・"):
                if x not in rt or rt[x][3] != "通る":
                    errors.append(f"{i}：道筋 {x} が無い（または通るでない）")
                cover[x].append(i)
        n = 0
        for t in r["まとめたテスト"].split():
            sid = t.split("/")[0]
            if sid not in SCOPE:
                errors.append(f"{i}：{t} は範囲のシナリオでない")
            got = [x for x, _ in tests[sid] if "/" not in t or x == t]
            if not got:
                errors.append(f"{i}：{t} は実施するテストでない")
            for x in got:
                if x in used:
                    errors.append(f"{x} が {used[x]} と {i} の両方に入っている")
                used[x] = i
                n += 1 if "/" in x else l3_count(sid)
        if r["足した手順書"]:
            if not l4(i):
                errors.append(f"{i}：足した手順書が無い")
            n += 1
        count[i] = n
    for x, v in rt.items():
        if v[3] == "通る" and x not in cover:
            errors.append(f"道筋 {x} がどの業務シナリオにも無い")
    for s in SCOPE:
        for x, _ in tests[s]:
            if x not in used:
                errors.append(f"実施するテスト {x} がどの業務シナリオにも入っていない")
    before = sum(1 if "/" in x else l3_count(s) for s in SCOPE for x, _ in tests[s])
    return rows, rt, cover, count, used, before, errors


def titles():
    out = {}
    for f in sorted(US.glob("*/scenario_list.md")) + sorted(US.glob("通しシナリオ/*/scenario_list.md")):
        for sid, t in re.findall(r"^\| (U[A-Z]{2}-\d{2}) \| ([^|]+?) \|", f.read_text(encoding="utf-8"), re.M):
            out.setdefault(sid, t)
    return out


def xlsx(path, rows, rt, cover, count, used, before):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    head, wrap = PatternFill("solid", fgColor="DDEBF7"), Alignment(wrap_text=True, vertical="top")
    wb = Workbook()

    def table(ws, header, body, widths, freeze):
        ws.append(header)
        for c in ws[1]:
            c.fill, c.font = head, Font(bold=True)
        for r in body:
            ws.append(r)
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w
        for r in ws.iter_rows():
            for c in r:
                c.alignment = wrap
        ws.freeze_panes = freeze
        ws.auto_filter.ref = f"A1:{get_column_letter(len(header))}{ws.max_row}"

    def pattern(r):
        if r["業務パターン"].startswith("業務フローに無い"):
            return r["業務パターン"]
        return "\n".join(dict.fromkeys(f"{rt[x][0]} {rt[x][1]}" for x in r["業務パターン"].split("・")))

    ws = wb.active
    ws.title = "業務シナリオ一覧"
    table(ws, ["業務シナリオID", "業務シナリオ（始まり → 終わり）", "業務フローのパターン", "商品管理の作業", "在庫・公開", "連携", "フロント・次の担当での確認", "終わりの状態", "ケースの数"],
          [[r["ID"], r["業務シナリオ"], pattern(r), r["商品管理の作業"], r["在庫・公開"], r["連携"], r["フロント・次の担当での確認"], r["終わりの状態"], count[r["ID"]]] for r in rows],
          [13, 44, 34, 40, 34, 40, 46, 36, 9], "C2")
    name = {r["ID"]: r["業務シナリオ"] for r in rows}
    ws = wb.create_sheet("業務パターンとの対応")
    table(ws, ["業務フローのシート", "パターン", "分かれ目", "業務シナリオID", "業務シナリオ"],
          [[v[0], v[1], v[2] if v[3] == "通る" else v[2] + "（対象外）", "・".join(cover.get(x, [])) or None, "\n".join(name[i] for i in cover.get(x, [])) or None]
           for x, v in rt.items() if v[3] == "通る"], [22, 44, 56, 16, 70], "C2")
    ti = titles()
    ws = wb.create_sheet("まとめ方")
    by = defaultdict(lambda: defaultdict(list))
    for x, i in used.items():
        by[x.split("/")[0]][i].append(x.split("/")[1] if "/" in x else "全部")
    table(ws, ["今のシナリオID", "今のシナリオ", "まとめた業務シナリオ"],
          [[s, ti.get(s, ""), "\n".join(f"{i}（{'・'.join(v) if len(by[s]) > 1 else '全部'}）" for i, v in by[s].items())] for s in SCOPE], [14, 70, 60], "C2")
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)
    print(f"{path} を作った")


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("check", "xlsx"):
        sys.exit(__doc__)
    rows, rt, cover, count, used, before, errors = build()
    for e in errors:
        print("NG", e)
    print(f"業務シナリオ {len(rows)}本（今のシナリオ {len(SCOPE)}本をまとめた）・道筋 {sum(1 for v in rt.values() if v[3] == '通る')}本・"
          f"ケース 前 {before} → 後 {sum(count.values())}（足した手順書 {sum(1 for r in rows if r['足した手順書'])}本を含む。組み合わせ表の無いシナリオは手順書の行で数えた概算）・"
          f"重なりの候補 {sum(len(r['重なりの候補'].split('／')) for r in rows if r['重なりの候補'])}組")
    print("OK" if not errors else f"NG {len(errors)}件")
    if sys.argv[1] == "xlsx" and not errors:
        xlsx(sys.argv[2], rows, rt, cover, count, used, before)
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
