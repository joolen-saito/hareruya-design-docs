"""業務シナリオ（一連の業務の単位）の一覧を作る。

2026-12-01 依頼者「ユニサーチであればユニサーチの確認というより、商品管理で商品登録して、ユニサーチへ登録、フロントで確認という一覧が
本来の業務フローパターンです」→ 商品管理で試作 →「１よい」（通販・店頭受取・買取・在庫・イベントほかへ広げる）。

元：
  業務シナリオ/領域.tsv（シナリオID → 領域。今のシナリオを、どの領域でまとめるか。業務横断の組み合わせ表 UXB-16 のように、入口と出口で業務が
    違うものは、テストID（UXB-16/T09 など）ごとに領域を書ける。書かないテストはシナリオIDの領域）
  業務シナリオ/<領域>.tsv（1行＝業務シナリオ1本）
    業務パターン＝道筋のID（業務フローとの照合/routes）の「・」区切りか、「業務フローに無い（設計書）」
    手順＝①始まりの作業 ②途中の作業 ③連携 ④フロント・次の担当での確認 の、手順書と手順の番号（例：①UPM-01#1,2 ②UPM-01#3,5）。
      手順書はほかの領域のシナリオでもよい
    まとめたテスト＝今のシナリオIDか、テストID（空白区切り）。その領域のシナリオのものだけ
    足した手順書＝今の手順書をつないでも一連にならないときに足した、業務シナリオ/<ID>_*.md
  業務シナリオ/<領域>_入れないもの.tsv（テスト・区分・理由）
    業務の流れに入らないもの（障害・再送・同時に動くバッチの競り合い・画面だけの確認など）。区分＝別の表に残す／結合テストに任せる候補

止まる条件（check・xlsx とも、終了コード1。check は領域を指定できる）
  - 手順の指定の手順書・手順番号が無い／①か④が無い／「連携」が「なし」でないのに③が無い
  - ④の手順に、確かめる人（お客様・会員・担当・チーム・運用など）が出てこない
  - 領域の業務フローの道筋（判定＝通る）が、どの業務シナリオにも無い／無い道筋を指している
  - 領域のシナリオの実施するテストが、どの業務シナリオにも「入れないもの」にも入らない・2か所に入る／実施しないテストを指している
  - 足した手順書が無い／IDが重なる
  - 結合テストに任せるテスト（結合テストに任せるテスト.tsv）の行が、手順書の「L3で変わるところ」に無い（組み合わせ表の無いシナリオ）
  ケースの数は、結合テストに任せるテストを引いた数

使い方（scenario_test/user_scenario で）
  python3 -I tools/build_business_scenarios.py check [領域]
  uv run --with openpyxl python -I tools/build_business_scenarios.py xlsx 業務シナリオ/業務シナリオ一覧.xlsx
"""
import csv
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

US = Path(__file__).resolve().parents[1]
DIR = US / "業務シナリオ"
AREAS = {"商品管理": ["10", "11"], "通販": ["16"], "店頭受取": ["05"], "買取・仕入れ": ["06", "14", "15"], "在庫": ["12"], "イベント・デッキ": ["08", "18"],
         "会員・ポイント": [], "分析・記事サイト": []}
WHO = re.compile(r"お客様|会員|チーム|担当|同：|同じ担当者|運用|社員|アルバイト|経理|承認者|顧客戦略|店舗統括|参加者|記事サイトの役|デッキビルダーの役|管理者|読者|レジ")
HEAD = ["ID", "業務シナリオ", "業務パターン", "始まりの作業", "途中の作業", "連携", "フロント・次の担当での確認", "終わりの状態", "手順", "まとめたテスト", "足した手順書", "重なりの候補"]
OUT_HEAD = ["テスト", "区分", "理由"]
KINDS = ("別の表に残す", "結合テストに任せる候補")
STEP = re.compile(r"(P?\d+[a-z]?(?:-\d+)?'?)(?=$|[（(・\s])")


def rd(path):
    with open(path, encoding="utf-8") as fh:
        return list(csv.DictReader(fh, delimiter="\t"))


def l4(sid, cache={}):
    if sid not in cache:
        r = [p for pat in ("*/%s_*.md", "通しシナリオ/*/%s_*.md") for p in US.glob(pat % sid)]
        cache[sid] = r[0] if r else None
    return cache[sid]


def step_rows(sid, cache={}):
    """手順書の手順の表：番号 → 行の文（準備・操作の流れ）"""
    if sid not in cache:
        p, out = l4(sid), {}
        if p:
            for line in p.read_text(encoding="utf-8").split("\n"):
                if not line.startswith("|"):
                    continue
                m = STEP.match(line.strip().strip("|").split("|")[0].strip())
                if m:
                    out.setdefault(m.group(1), line)
        cache[sid] = out
    return cache[sid]


def parse_steps(s):
    out = defaultdict(list)
    for ph, body in re.findall(r"([①②③④])([^①②③④]+)", s):
        for sid, nos in re.findall(r"([A-Z]{3}-\d{2})#([0-9a-zP,\-']+)", body):
            out[ph] += [(sid, n) for n in nos.split(",") if n]
    return out


def flow_names():
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    import flow_from_xlsx as fx
    return lambda n: fx.md_source(n)[1]


def routes(area=None):
    out, name = {}, flow_names()
    for a, flows in AREAS.items():
        if area and a != area:
            continue
        for no in flows:
            for f in (US / "業務フローとの照合" / "routes").glob(f"{no}_*.tsv"):
                for r in rd(f):
                    out[r["道筋"]] = (name(no), r["パターン"], r["分かれ目"], r["判定"], a)
    return out


def l3_rows(sid):
    """手順書の「L3で変わるところ」の、代表の流れに入っていない・流せる行（1行＝1テスト）の名前と文"""
    t = l4(sid).read_text(encoding="utf-8")
    body = "".join(re.findall(r"^## L3.*?(?=^## |\Z)", t, re.M | re.S))
    out, head, skip = [], True, []
    for ln in body.split("\n"):
        if not ln.startswith("|"):
            head = True   # 次の表の1行目は見出し
            continue
        if re.match(r"\|[\s\-:|]+\|?$", ln):
            continue
        if head:
            head, skip = False, [i for i, x in enumerate(ln.strip().strip("|").split("|")) if x.strip() == "元の行"]
            continue
        c = [x.strip() for x in ln.strip().strip("|").split("|")]
        if any(re.match(r"\**代表((の行|の1本)?(（.*)?$|の手順|の行が|の行の手順|に入っている|のとおり)|\**実施不可|手順[0-9a-z'\-・、〜～]+(（[^）]*）)?(・手順?[0-9a-z'\-]+(（[^）]*）)?)*のとおり(。|（|$)", x) or "（代表）" in x for i, x in enumerate(c[:4]) if i not in skip):
            continue
        out.append((c[0], ln))
    return out


def cross_rows(cache=[]):
    if not cache:
        cache.append({f.name: {r[0] for r in csv.reader(open(f, encoding="utf-8"), delimiter="\t")} for n in ("matrix.tsv", "exceptions.tsv")
                      for f in [US / "業務横断" / "matrix_UXB-16" / n]})
    return set().union(*cache[0].values())


def l3_count(sid):
    """組み合わせ表の無いシナリオのテストの数の概算：代表の流れ1つ＋「L3で変わるところ」の行。
    UXB-01〜15 の手順書は UXB-16 の組み合わせ表の行を流すもので、その行は UXB-16 で数えるので、ここでは数えない（代表の行も同じ）"""
    if re.match(r"UXB-(0\d|1[0-5])$", sid):
        return sum(1 for n, _ in l3_rows(sid) if n not in cross_rows())
    return 1 + len(l3_rows(sid))


def l3_has(sid, name):
    """手順書の「L3で変わるところ」に、その名前の行（代表の流れに入っていない行）があるか（例：V1、表外 R2、R2）"""
    n = name.replace("表外 ", "")
    return any(re.match(rf"(?:\*\*)?(?:表外 )?{re.escape(n)}(?:\*\*)?(?:$|[ （(])", c) for c, _ in l3_rows(sid))


def leave_rows():
    """結合テストに任せるテスト（シナリオID, 行の名前, 結合テストのケース, 同じ確かめ）"""
    p = DIR / "結合テストに任せるテスト.tsv"
    return [(r["テスト"].split("/")[0], r["テスト"].split("/")[1], r["結合テストのケース"], r["同じ確かめ"]) for r in rd(p)] if p.exists() else []


def area_of():
    return {r["シナリオID"]: r["領域"] for r in rd(DIR / "領域.tsv")}


def run_tests():
    out = defaultdict(list)
    for r in rd(US / "網羅マトリクス" / "ケースの絞り込み.tsv"):
        if r["実施"] == "実施する":
            out[r["シナリオID"]].append(r["テストID"])
    return out


def build(area=None):
    errors, ar, tests = [], area_of(), run_tests()
    rt, all_rt = routes(area), routes()   # 業務パターンは、ほかの領域の業務フローの道筋も指してよい（2026-12-01 対応表の行と合わせる）
    rows, used, cover, count, left, ids = [], {}, defaultdict(list), {}, [], set()
    for a in AREAS:
        if area and a != area:
            continue
        p = DIR / f"{a}.tsv"
        if not p.exists():
            errors.append(f"業務シナリオ/{a}.tsv が無い")
            continue
        got = rd(p)
        if got and list(got[0]) != HEAD:
            errors.append(f"{a}.tsv の見出しが違う（{HEAD}）")
            continue
        for r in got:
            i = r["ID"]
            if i in ids:
                errors.append(f"{i} が2つある")
            ids.add(i)
            for h in HEAD[:10]:
                if not (r[h] or "").strip() and not (h == "まとめたテスト" and r["足した手順書"]):
                    errors.append(f"{i}：「{h}」が空（無いときは「なし」）")
            st = parse_steps(r["手順"] or "")
            for ph in "①④":
                if not st.get(ph):
                    errors.append(f"{i}：{ph} の手順が無い")
            if r["連携"] != "なし" and not st.get("③"):
                errors.append(f"{i}：連携があるのに③の手順が無い")
            for ph, items in st.items():
                text = ""
                for sid, n in items:
                    line = step_rows(sid).get(n)
                    if line is None:
                        errors.append(f"{i}：{ph} の {sid}#{n} が手順書に無い")
                    text += line or ""
                if ph == "④" and items and not WHO.search(text):
                    errors.append(f"{i}：④の手順に確かめる人が出てこない")
            if not r["業務パターン"].startswith("業務フローに無い"):
                for x in r["業務パターン"].split("・"):
                    if x not in all_rt or all_rt[x][3] != "通る":
                        errors.append(f"{i}：道筋 {x} が無い（または判定が「通る」でない）")
                    else:
                        cover[x].append(i)
            n = 0
            for t in (r["まとめたテスト"] or "").replace("なし", "").split():
                sid = t.split("/")[0]
                if ar.get(t, ar.get(sid)) != a:
                    errors.append(f"{i}：{t} は領域「{a}」のシナリオでない")
                hit = [x for x in tests[sid] if ("/" not in t or x == t) and ar.get(x, ar.get(sid)) == a]
                if not hit:
                    errors.append(f"{i}：{t} は実施するテストでない")
                for x in hit:
                    if x in used:
                        errors.append(f"{x} が {used[x]} と {i} の両方に入っている")
                    used[x] = i
                    n += 1 if "/" in x else l3_count(sid)
            if r["足した手順書"]:
                if not l4(i):
                    errors.append(f"{i}：足した手順書（業務シナリオ/{i}_*.md）が無い")
                n += 1
            count[i] = n
            rows.append(dict(r, 領域=a))
        p = DIR / f"{a}_入れないもの.tsv"
        for r in rd(p) if p.exists() else []:
            t = r["テスト"]
            sid = t.split("/")[0]
            if ar.get(t, ar.get(sid)) != a:
                errors.append(f"入れないもの：{t} は領域「{a}」のシナリオでない")
            if r["区分"] not in KINDS or not (r["理由"] or "").strip():
                errors.append(f"入れないもの：{t} の区分（{KINDS}）か理由が無い")
            hit = [x for x in tests[sid] if "/" not in t or x == t]
            if not hit:
                errors.append(f"入れないもの：{t} は実施するテストでない")
            for x in hit:
                if x in used:
                    errors.append(f"{x} が {used[x]} と 入れないもの の両方に入っている")
                used[x] = "入れないもの"
                left.append((a, x, r["区分"], r["理由"], 1 if "/" in x else l3_count(sid)))
    for sid, name, _, _ in leave_rows():
        if area and ar.get(sid) != area:
            continue
        x = f"{sid}/{name}" if f"{sid}/{name}" in tests[sid] else sid if tests[sid] == [sid] else None
        if x is None:   # 組み合わせ表から外し終わったテスト
            continue
        if x == sid and not l3_has(sid, name):
            errors.append(f"結合テストに任せる：{sid} の手順書に {name} の行が無い")
        i = used.get(x)
        if i == "入れないもの":
            k = next(k for k, v in enumerate(left) if v[1] == x)
            left[k] = left[k][:4] + (left[k][4] - 1,)
        if i in count:
            count[i] -= 1
            if count[i] < 1 and "/" not in x:
                errors.append(f"結合テストに任せる：{i} のケースが無くなる（{sid}/{name}）")
    for x, v in rt.items():
        if v[3] == "通る" and x not in cover:
            errors.append(f"道筋 {x}（{v[1][:30]}｜{v[2][:30]}）がどの業務シナリオにも無い")
    for s in [s for s in ar if "/" not in s]:
        for x in tests[s]:
            a = ar.get(x, ar[s])
            if area and a != area:
                continue
            if x not in used:
                errors.append(f"実施するテスト {x}（{a}）がどこにも入っていない")
    return rows, rt, cover, count, used, left, errors


def titles():
    out = {}
    for f in sorted(US.glob("*/scenario_list.md")) + sorted(US.glob("通しシナリオ/*/scenario_list.md")):
        for sid, t in re.findall(r"^\| (U[A-Z]{2}-\d{2}) \| ([^|]+?) \|", f.read_text(encoding="utf-8"), re.M):
            out.setdefault(sid, t)
    return out


def xlsx(path, rows, rt, cover, count, used, left):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    head, wrap = PatternFill("solid", fgColor="DDEBF7"), Alignment(wrap_text=True, vertical="top")
    wb, ti, ar = Workbook(), titles(), area_of()
    import route_link   # パターンは提出用の対応表の行から（シナリオ一覧と同じ。2026-12-01）
    li, bad = route_link.load()
    if bad:
        sys.exit("道筋・提出用の対応表・シナリオが合わないので Excel を書かない（route_link.py check）")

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
        return li.patterns(r["ID"]) or r["業務パターン"]

    ws = wb.active
    ws.title = "業務シナリオ一覧"
    table(ws, ["領域", "業務シナリオID", "業務シナリオ（始まり → 終わり）", "業務フローのパターン", "始まりの作業", "途中の作業", "連携", "フロント・次の担当での確認", "終わりの状態", "ケースの数"],
          [[r["領域"], r["ID"], r["業務シナリオ"], pattern(r), r["始まりの作業"], r["途中の作業"], r["連携"], r["フロント・次の担当での確認"], r["終わりの状態"], count[r["ID"]]] for r in rows],
          [14, 13, 44, 34, 38, 38, 38, 46, 36, 9], "D2")
    name = {r["ID"]: r["業務シナリオ"] for r in rows}
    ws = wb.create_sheet("業務パターンとの対応")
    table(ws, ["業務フローのシート", "パターン", "道筋", "分かれ目", "業務シナリオID", "業務シナリオ"],
          [[rt[x][0], " ".join(li.pat[x]), x, rt[x][2], "・".join(li.scen(x)), "\n".join(name[i] for i in li.scen(x))]
           for x in li.routes], [22, 44, 11, 56, 16, 70], "D2")
    ws = wb.create_sheet("まとめ方")
    by = defaultdict(lambda: defaultdict(list))
    for x, i in used.items():
        by[x.split("/")[0]][i].append(x.split("/")[1] if "/" in x else "全部")
    table(ws, ["今のシナリオID", "今のシナリオ", "まとめた業務シナリオ"],
          [[s, ti.get(s, ""), "\n".join(f"{i}（{'・'.join(v) if len(by[s]) > 1 else '全部'}）" for i, v in by[s].items())] for s in ar if s in by], [14, 70, 60], "C2")
    if left:
        ws = wb.create_sheet("業務シナリオに入れないもの")
        table(ws, ["領域", "テスト", "今のシナリオ", "区分", "理由"], [[a, x, ti.get(x.split("/")[0], ""), k, w] for a, x, k, w, _ in left], [14, 16, 60, 22, 70], "C2")
    lv = leave_rows()
    if lv:
        ws = wb.create_sheet("結合テストに任せるテスト")
        import select_tests as st
        table(ws, ["今のシナリオID", "今のシナリオ", "テスト", "確かめること", "結合テストのケース（結合試験項目表の番号）"], [[s, ti.get(s, ""), n, w, st.shown(c).replace("・", "\n")] for s, n, c, w in sorted(lv)], [14, 60, 12, 80, 22], "D2")
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    wb.save(path)
    print(f"{path} を作った")


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("check", "xlsx"):
        sys.exit(__doc__)
    area = sys.argv[2] if sys.argv[1] == "check" and len(sys.argv) > 2 else None
    if area and area not in AREAS:
        sys.exit(f"領域は {list(AREAS)} のどれか")
    rows, rt, cover, count, used, left, errors = build(area)
    for e in errors[:80]:
        print("NG", e)
    n = Counter(r["領域"] for r in rows)
    print(f"業務シナリオ {len(rows)}本 {dict(n)}・道筋 {sum(1 for v in rt.values() if v[3] == '通る')}本・"
          f"ケース {sum(count.values())}（足した手順書 {sum(1 for r in rows if r['足した手順書'])}本を含む）＋入れないもの {sum(x[4] for x in left)}（どちらも概算を含む）")
    print("OK" if not errors else f"NG {len(errors)}件")
    if sys.argv[1] == "xlsx" and not errors:
        xlsx(sys.argv[2], rows, rt, cover, count, used, left)
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
