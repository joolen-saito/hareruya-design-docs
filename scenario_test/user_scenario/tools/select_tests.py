"""シナリオテストのケース数を絞る：組み合わせ表ごとに、実施するテスト（selected.tsv）を選ぶ。

2026-11-30 依頼者「ケース数が多すぎる。シナリオテストの網羅性を担保しつつ、ケース数を圧縮してほしい」（1,764件）→「案Mで進めて」。
案M＝各水準を1回ずつ通す最小の組（案A2）に、効き合う因子どうしの2因子の組を全部足したもの。
組み合わせ表の行・例外・テストIDは消さず、番号も変えない。selected.tsv に載らないテストは実施しない（build_test_pattern_matrix.UNSELECTED。
build_flow_proof.py・build_route_table.py・build_customer_report.py（「条件×テスト」のシートを含む）は実施するテストだけを付ける）。

実施するテストが1つ以上入ること（1つでも欠けると check が止まる）
  1. シナリオ：どのシナリオにも1件
  2. 提出用：証明用の対応表（＝提出用の対応表）のパターン・工程・分かれ道・条件の文の「通る」の行ごと、通すシナリオごと
  3. 道筋：業務パターンとシナリオの対応表の「通る」の道筋ごと、通すシナリオごと
  4. 業務条件の値：パターン×テストの値ごと（業務ごと）と、シナリオごとに〇のある値。例外が差し込む元の行から引き継いだ〇は数えない
     （例外は差し込んだところで止まり、その先の値を通らないため）
  5. 水準：組み合わせ表の因子の水準ごと（組み合わせ表の行のテストで。例外は数えない）
  6. 効き合う因子の組：禁則（prohibitions.tsv）のある因子どうしと、網羅マトリクス/効き合う因子.tsv の因子どうしは、2因子の組を全部
     （組み合わせ表の行のテストで）
  7. 例外：引用・期待値・例外の条件の3つとも同じ例外（別のシナリオに同じ確かめがある）は、その中の1つ。ほかの例外は全部
     （期待値が同じでも条件が違う例外は別の確かめとして全部残す。例：UEV-03 の定員・期間外・エントリーフラグ）
  8. 道筋の指定：routes/*.tsv の「前後のテスト」で「／」で分けて指定した組ごと（提出用に出す業務フローだけ。16-3-A の銀行振込と郵便振替など。
     行×シナリオに1本残すだけでは、その行を通らない1本が残る。2026-11-30 の点検で686行目に見つかった）
候補にしないもの：網羅マトリクス/流せないテスト.tsv（手順書に「実施不可（流せない）」とはっきり書いたもの。2026-11-30 依頼者「おすすめで」。
  一部だけ流せないもの・「できなければ実施不可」のものは入れない）。流せないテストにしか当たらない条件は、一覧に出す（足さない）。
  業務条件の値がそのテストにしか無いものは、外すと値が抜けになるので「記録だけ」として実施の表に残す（結果は実施不可と記録する）
結合テストに任せるもの：業務シナリオ/結合テストに任せるテスト.tsv（2026-12-01 依頼者「２よい」。確認だけのテストで、結合テストに同じ確かめの
  ケースがあるもの。実施不可の印のあるケースも結合テスト側で実施する予定なので任せてよい。2026-12-01 依頼者）。候補にしない。4〜7 の条件は、
  任せるテストが満たしていれば満たしたとする。1・2・3・8（シナリオ・提出用・道筋）は、シナリオテストの実施するテストで満たす
ほかに必ず残すもの
  - 網羅マトリクス/必ず残すテスト.tsv（点検で、外すと困ると分かったもの。承認の側が外れて却下の側だけが残った など）
  - 組み合わせ表の無いシナリオ（1本で1件）
  - 手順書（L4）の「マトリクスの行」（代表の行。手順書の手順はこの行で書いてある）
  - 通しシナリオの selected.tsv の行（2026-11-12 依頼者決定。UTH-04/T13・UTH-02/T11 は 2026-11-30 依頼者決定で足した）
通しシナリオの selected.tsv は読むだけで、書き換えない（足しも減らしもしない）。実施しないと決まったテストは選ばず、
通しシナリオの組み合わせ表には 4（シナリオごとの値）・5・6・7 の条件を当てない（2026-11-30 当ててしまい、49本を146本に増やして戻した）。
選び方：上の条件を満たす小さい組を貪欲法で選ぶ（同点は、今の提出用に出ているテスト → テストIDの若い順）。同じ入力からは同じ結果になる。
今も実施するテストの無い条件（通しシナリオの実施しないテストだけが当たるもの）は、一覧に出すだけで足さない。

選び直すと、関係のない組み合わせ表の選択も入れ替わることがある（2026-11-30 通しシナリオに2本足しただけで UNK-04 が入れ替わった）。
select は check が止まったときだけ使い、入れ替わりを確かめる。テストを足すだけなら selected.tsv に足して list・check を流す。

使い方（scenario_test/user_scenario で）
  uv run --with openpyxl python -I tools/select_tests.py select   selected.tsv を書き直し、網羅マトリクス/ケースの絞り込み.tsv を作る
  uv run --with openpyxl python -I tools/select_tests.py list     選び直さずに、今の selected.tsv から 網羅マトリクス/ケースの絞り込み.tsv を作る
  python3 -I tools/select_tests.py note      手順書（L4）に「実施するテスト」の行を書く（selected.tsv から。もう一度流すと書き直す）
  uv run --with openpyxl python -I tools/select_tests.py check    今の selected.tsv が上の条件を満たすか確かめる（満たさなければ終了コード1）
"""
import contextlib
import csv
import io
import itertools
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_test_pattern_matrix as tpm  # noqa: E402
from build_coverage_matrix import BIZ, US, read, scenario_index  # noqa: E402
from build_pattern_matrix import strict_index  # noqa: E402

INTER = US / "網羅マトリクス" / "効き合う因子.tsv"
SUMMARY = US / "網羅マトリクス" / "ケースの絞り込み.tsv"
UNRUN = US / "網羅マトリクス" / "流せないテスト.tsv"
PINS = US / "網羅マトリクス" / "必ず残すテスト.tsv"
LEAVE = US / "業務シナリオ" / "結合テストに任せるテスト.tsv"
IT_CASES = US.parents[1] / "integration_test" / "casegen" / "cases"
SOFT = ("水準", "組", "例外の組")  # 結合テストに任せるテストが満たしていればよい条件。業務条件の値（〇表）は、シナリオのテストに残す


def leave_rows():
    return read(LEAVE) if LEAVE.exists() else []


def outer(x):
    """組み合わせ表のある手順書の、「L3で変わるところ」にある表に無い行（表外の確かめ。行の1列目の文で書く）"""
    import build_business_scenarios as bbs
    sid, name = x.split("/", 1)
    return bool(bbs.l4(sid)) and name in {n for n, _ in bbs.l3_rows(sid)}


def list_ids(cache={}):
    """結合テストのケースの番号：cases/ の番号 → 一覧（結合試験項目表）の番号。結合テストに任せるテスト.tsv は cases/ の番号で書き、
    人が読むところ（手順書の行・Excel）は項目表の番号で出す（2026-12-01。2つの番号は別のケースを指すことがある）"""
    if not cache:
        for r in read(IT_CASES.parent / "all_test_cases_id_map.tsv"):
            cache[r["cases/のテストID"]] = r["一覧のテストID"]
    return cache


def shown(ids):
    return "・".join(list_ids().get(c.strip(), c.strip()) for c in ids.split("・"))


def leave_errors(tests):
    """結合テストに任せるテスト.tsv の誤り（テストが無い・結合テストのケースが無い・同じ行が2つ）"""
    errors, seen, cache = [], set(), {}
    for r in leave_rows():
        x = r["テスト"].strip()
        if x in seen:
            errors.append(f"結合テストに任せるテスト.tsv に {x} が2つある")
        seen.add(x)
        if x.split("/")[0] in {t.split("/")[0] for t in tests} and x not in tests and not outer(x):
            errors.append(f"結合テストに任せるテスト.tsv の {x} が組み合わせ表に無い")
        if not r["結合テストのケース"].strip() or not r["同じ確かめ"].strip():
            errors.append(f"結合テストに任せるテスト.tsv の {x} に、ケースか同じ確かめが無い")
        for c in r["結合テストのケース"].split("・"):
            m = re.match(r"IT-([A-Z]\d{2}-\d{2})-\d+$", c.strip())
            f = IT_CASES / f"{m.group(1)}_test_cases.tsv" if m else None
            if f is None or not f.exists():
                errors.append(f"結合テストに任せるテスト.tsv の {x}：{c} の機能のケースが無い")
                continue
            if f not in cache:
                cache[f] = {q["テストID"] for q in read(f)}
            if c.strip() not in cache[f]:
                errors.append(f"結合テストに任せるテスト.tsv の {x}：結合テストのケース {c} が無い")
            elif c.strip() not in list_ids():
                errors.append(f"結合テストに任せるテスト.tsv の {x}：結合テストのケース {c} が一覧（項目表）に無い（外したケース）")
    return errors
TOOSHI = "通しシナリオ/"
STAGES = ("パターン", "工程", "分かれ道", "条件の文")
SID = re.compile(r"U[A-Z]{2}-\d+")
DATE = "2026-11-30"


def norm(s):
    return re.sub(r"\s", "", s or "")


def blank(v):
    return not (v or "").strip() or (v or "").strip() in ("－", "-")


def l4_rep_rows():
    """手順書（L4）の「マトリクスの行」に書いた代表の行 → テストID"""
    import build_customer_report as bcr
    out = {}
    for sid, p in bcr.l4_files().items():
        m = re.search(r"^\| マトリクスの行 \|(.*)$", p.read_text(encoding="utf-8"), flags=re.M)
        if not m:
            continue
        cell = m.group(1)
        hit = re.search(r"matrix(?:_U[A-Z]{2}-\d+)?/matrix\.md`?\s*の\s*(T\d+)", cell) or re.search(r"(?<![A-Za-z0-9])(T\d{2,3})(?![0-9])", cell)
        if hit:
            out[sid] = f"{sid}/{hit.group(1)}"
    return out


def tooshi_selected():
    """通しシナリオの selected.tsv（2026-11-12 依頼者決定）：テストID → 理由。ファイルの行の順も返す"""
    out, files = {}, {}
    for f in sorted(US.glob(TOOSHI + "*/matrix_*/selected.tsv")):
        sid = f.parent.name[len("matrix_"):]
        rows = read(f)
        files[str(f.parent.relative_to(US))] = rows
        for r in rows:
            out[f"{sid}/{r['テストID'].strip()}"] = r.get("理由", "")
    return out, files


def universe():
    """全部のテスト（selected.tsv を効かせない）と、満たすべき条件を作る"""
    tpm.FULL_SET = True
    import build_flow_proof as bfp
    import build_route_table as brt
    tests, by_sid, mdirs = tpm.load_tests()
    idx = scenario_index()
    sidx = strict_index(idx)
    with contextlib.redirect_stdout(io.StringIO()):
        rows, errs = bfp.build(rerun=False)
    if errs:
        sys.exit(f"証明用の対応表の道具が止まる（全部のテストで）：{errs[0]}（ほか {len(errs) - 1} 件）")
    unrun = {r["テストID"].strip() for r in read(UNRUN) if r["扱い"] == "実施しない"}
    leave = {r["テスト"].strip() for r in leave_rows()}
    cand = {x for x in tests if x not in tpm.UNSELECTED and x not in unrun and x not in leave} | {s for s in idx if s not in by_sid}   # 通しシナリオの実施しないテストは候補にしない
    is_t = lambda x: tests.get(x, {}).get("matrix", "").startswith(TOOSHI)
    kind = {x: tests[x]["kind"] if x in tests else "1本" for x in cand}
    cons, problems, notes = {}, [], []

    def add(key, label, c):
        if key[0] in SOFT and set(c) & leave:
            return
        c = frozenset(x for x in c if x in cand)
        if c:
            cons[key] = (label, c)
        else:
            notes.append(f"実施できるテストが無い（流せないテスト・通しシナリオの実施しないテストだけ）：{label}")

    for s in sorted(idx):
        add(("シナリオ", s), f"シナリオ {s} の1件", by_sid.get(s) or [s])
    prefer = set()
    for r in rows:
        stage, flow, no, verdict, scen, tl = r[1], r[2], r[4], r[6], r[7], r[8]
        if verdict != "通る" or stage not in STAGES:
            continue
        tl = [x for x in (tl or "").split("・") if x]
        prefer |= set(tl)
        for s in sorted(set(SID.findall(scen or ""))):
            add(("提出用", stage, flow, r[3], no, r[5][:40], s), f"提出用 {flow[:-3]} {stage} {no}（{s}）", [x for x in tl if x.split("/")[0] == s])
    for rid, ri in brt.ROUTE_INFO.items():
        if ri["verdict"] != "通る":
            continue
        per = defaultdict(list)
        for x in ri["tests"]:
            per[x.split("/")[0]].append(x)
        for s, xs in per.items():
            add(("道筋", rid, s), f"道筋 {rid}（{s}）", xs)
    flows = {r[2] for r in rows if r[6] == "通る" and r[1] in STAGES}
    for rt in brt.load_routes():
        if rt["判定"] != "通る" or rt["業務フロー"] not in flows:
            continue
        for ent in [e.strip() for e in (rt.get("前後のテスト") or "").split("／") if e.strip()]:
            for s, ts in brt.side_tests(ent, idx, rt["道筋"], []).items():
                if not str(idx[s][0]).startswith(TOOSHI):
                    add(("道筋の指定", rt["道筋"], ent), f"道筋 {rt['道筋']} の指定「{ent[:40]}」", ts)
    for biz in BIZ:
        fac, marks, why, _ = tpm.build_marks(biz, sidx, tests, by_sid, mdirs)
        inv, inv_s = defaultdict(set), defaultdict(set)
        for tid, vs in marks.items():
            for v in vs:
                if kind.get(tid) == "例外" and (tid, v) not in why:   # 差し込む元の行から引き継いだ〇
                    continue
                inv[v].add(tid)
                if not is_t(tid):
                    inv_s[(tid.split("/")[0], v)].add(tid)
        for v, xs in inv.items():
            add(("値", biz, v), f"業務条件 {biz}/{v}「{fac[v]['値'][:30]}」", xs)
        for (s, v), xs in inv_s.items():
            add(("シナリオの値", biz, s, v), f"業務条件 {biz}/{v}「{fac[v]['値'][:30]}」（{s}）", xs)
    # 水準と効き合う因子の組（組み合わせ表の行のテストだけ）
    inter = set()
    for rel in mdirs:
        d = US / rel
        if not (d / "prohibitions.tsv").exists() or not (d / "fl_table.tsv").exists():
            continue
        fl = {r["水準ID"].strip(): r["因子"].strip() for r in read(d / "fl_table.tsv")}
        for r in read(d / "prohibitions.tsv"):
            f1, f2 = fl.get((r.get("水準1") or "").strip()), fl.get((r.get("水準2") or "").strip())
            if f1 and f2 and f1 != f2:
                inter.add((rel,) + tuple(sorted((f1, f2))))
    for r in read(INTER):
        rel, f1, f2 = r["マトリクス"].strip(), r["因子1"].strip(), r["因子2"].strip()
        heads = set()
        for x in by_sid.get(mdirs.get(rel, ""), []):
            if tests[x]["matrix"] == rel and tests[x]["kind"] == "行":
                heads = set(tests[x]["row"])
                break
        if rel not in mdirs or f1 not in heads or f2 not in heads:
            problems.append(f"効き合う因子.tsv の {rel} {f1}×{f2} が組み合わせ表に無い")
            continue
        inter.add((rel,) + tuple(sorted((f1, f2))))
    lv, pair = defaultdict(set), defaultdict(set)
    for x in tests:
        if tests[x]["kind"] != "行" or is_t(x):
            continue
        rel = tests[x]["matrix"]
        row = {k.strip(): v.strip() for k, v in tests[x]["row"].items() if not blank(v)}
        for k, v in row.items():
            lv[(rel, k, v)].add(x)
        for (k1, v1), (k2, v2) in itertools.combinations(sorted(row.items()), 2):
            if (rel, k1, k2) in inter:
                pair[(rel, k1, v1, k2, v2)].add(x)
    for (rel, k, v), xs in lv.items():
        add(("水準", rel, k, v), f"水準 {k}＝{v[:30]}", xs)
    for (rel, k1, v1, k2, v2), xs in pair.items():
        add(("組", rel, k1, v1, k2, v2), f"組 {k1}＝{v1[:20]} × {k2}＝{v2[:20]}", xs)
    # 同じ確かめの例外（引用・期待値・例外の条件が同じ）
    grp = defaultdict(list)
    for rel, sid in mdirs.items():
        for e in read(US / rel / "exceptions.tsv") if (US / rel / "exceptions.tsv").exists() else []:
            tid = f"{sid}/{e['例外ID'].strip()}"
            if tid in cand and not is_t(tid) and norm(e.get("引用")):
                grp[(norm(e.get("引用")), norm(e.get("期待値")), norm(e.get("例外（★）")))].append(tid)
    dup_of = {}
    for i, (k, xs) in enumerate(sorted(grp.items(), key=lambda kv: sorted(kv[1])[0])):
        if len(xs) > 1:
            add(("例外の組", i), "同じ確かめの例外（" + "・".join(sorted(xs)) + "）", xs)
            for x in xs:
                dup_of[x] = sorted(xs)
    return dict(tests=tests, by_sid=by_sid, mdirs=mdirs, idx=idx, cand=cand, kind=kind, cons=cons,
                problems=problems + leave_errors(tests), notes=notes, prefer=prefer, dup_of=dup_of, inter=inter, leave=leave)


def must_set(u, tsel):
    """必ず残すテストと、その理由"""
    must = {}
    for x in u["cand"]:
        k, sid = u["kind"][x], x.split("/")[0]
        if k == "1本":
            must[x] = "組み合わせ表の無いシナリオ（1本で1件）"
        elif k == "例外" and not u["tests"][x]["matrix"].startswith(TOOSHI) and x not in u["dup_of"]:
            must[x] = "例外（ほかのシナリオに同じ確かめが無い）"
    for r in read(PINS):
        x = r["テストID"].strip()
        if x not in u["cand"]:
            sys.exit(f"必ず残すテスト.tsv の {x} が無い")
        must[x] = "必ず残すテスト：" + r["理由"]
    for x, why in tsel.items():
        if x in u["cand"]:
            must[x] = "通しシナリオの実施するテスト（依頼者決定。日付の無いものは 2026-11-12）" + (f"：{why}" if why else "")
    for sid, x in l4_rep_rows().items():
        if x in u["cand"] and x not in must:
            must[x] = "手順書（L4）の手順を書いた代表の行（マトリクスの行）"
    return must


def cover(u, must, tsel):
    """条件を満たす組を貪欲法で選ぶ"""
    sel = set(must)
    newly = defaultdict(list)
    left = {n: c for n, c in u["cons"].items() if not (c[1] & sel)}
    order = {x: i for i, x in enumerate(sorted(u["cand"], key=tpm.sort_key))}
    inv = defaultdict(set)
    for n, (_, c) in left.items():
        for x in c:
            inv[x].add(n)
    while left:
        best = min(inv, key=lambda x: (-len(inv[x]), x not in u["prefer"], order[x]))
        sel.add(best)
        for n in sorted(inv[best], key=str):
            newly[best].append(left[n][0])
            for y in left[n][1]:
                if y != best and y in inv:
                    inv[y].discard(n)
            del left[n]
        inv = {k: v for k, v in inv.items() if v and k != best}
    return sel, newly, left


def reason_text(labels, limit=4):
    s = "／".join(labels[:limit])
    return s + (f"／ほか {len(labels) - limit} 件" if len(labels) > limit else "")


def write_summary(u, sel, why_of):
    """一覧（全部のテスト：実施する・しない と理由）"""
    with open(SUMMARY, "w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh, delimiter="\t", lineterminator="\n")
        w.writerow(["シナリオID", "テストID", "種類", "実施", "理由"])
        for x in sorted(u["cand"], key=tpm.sort_key):
            if x in sel:
                why = why_of.get(x, "")
            elif x in u["dup_of"]:
                why = "同じ確かめ（引用・期待値・例外の条件が同じ）を " + "・".join(y for y in u["dup_of"][x] if y in sel) + " で行う"
            else:
                why = "水準・効き合う因子の組・業務フローの要素・業務条件の値は、ほかの実施するテストで通る"
            w.writerow([x.split("/")[0], x, u["kind"][x], "実施する" if x in sel else "実施しない", why])
        for r in sorted(leave_rows(), key=lambda r: tpm.sort_key(r["テスト"].strip())):
            x = r["テスト"].strip()
            if x in u["tests"]:
                w.writerow([x.split("/")[0], x, u["tests"][x]["kind"], "実施しない", f"結合テストに任せる（{shown(r['結合テストのケース'])}）：{r['同じ確かめ']}"])


def cmd_list():
    tsel, _ = tooshi_selected()
    u = universe()
    must = must_set(u, tsel)
    why = {}
    for rel, sid in u["mdirs"].items():
        f = US / rel / "selected.tsv"
        if f.exists():
            why.update({f"{sid}/{r['テストID'].strip()}": r.get("理由", "") for r in read(f)})
    why.update(must)
    tpm.FULL_SET = False
    tpm.load_tests()
    sel = {x for x in u["cand"] if x not in tpm.UNSELECTED}
    write_summary(u, sel, {x: why.get(x) or "組み合わせ表の全部のテストを実施する" for x in sel})
    print(f"実施するテスト {len(sel)} / {len(u['cand'])}。{SUMMARY.relative_to(US)} を作った")
    return 0


def cmd_select():
    tsel, _ = tooshi_selected()
    u = universe()
    if u["problems"]:
        sys.exit("\n".join(u["problems"]))
    for p in u["notes"]:
        print("注意", p)
    must = must_set(u, tsel)
    sel, newly, left = cover(u, must, tsel)
    if left:
        sys.exit(f"満たせない条件が {len(left)} 件：{[v[0] for v in list(left.values())[:5]]}")
    tests, mdirs = u["tests"], u["mdirs"]
    # 組み合わせ表ごとの selected.tsv
    written = removed = 0
    for rel, sid in sorted(mdirs.items()):
        mine = sorted([x for x in u["by_sid"][sid] if tests[x]["matrix"] == rel], key=tpm.sort_key)
        f = US / rel / "selected.tsv"
        if rel.startswith(TOOSHI):   # 2026-11-12 依頼者決定。書き換えない
            continue
        if all(x in sel for x in mine):
            if f.exists():
                f.unlink()
                removed += 1
            continue
        with open(f, "w", encoding="utf-8", newline="") as fh:
            w = csv.writer(fh, delimiter="\t", lineterminator="\n")
            w.writerow(["テストID", "理由"])
            for x in mine:
                if x in sel:
                    w.writerow([x.split("/")[1], must.get(x) or reason_text(newly[x]) or "（ほかの条件と一緒に選んだ）"])
        written += 1
    write_summary(u, sel, {x: must.get(x) or reason_text(newly[x]) for x in sel})
    c = Counter(u["kind"][x] for x in sel)
    print(f"実施するテスト {len(sel)} / {len(u['cand'])}（行 {c['行']}・例外 {c['例外']}・1本 {c['1本']}）。"
          f"selected.tsv を {written} 個書いた・{removed} 個消した。{SUMMARY.relative_to(US)} を作った")
    return 0


NOTE = "> 実施するテスト（2026-11-30 依頼者決定「案M」）："


def note_lines():
    """手順書（L4）のファイル → 書くべき「実施するテスト」の行（絞っていないシナリオは None）"""
    import build_customer_report as bcr
    l4, want = bcr.l4_files(), {}
    for rel, sid in tpm.matrix_dirs().items():
        if rel.startswith(TOOSHI) or sid not in l4:
            continue
        f = US / rel / "selected.tsv"
        ids = [r["テストID"].strip() for r in read(f)] if f.exists() else []
        want[l4[sid]] = (f"{NOTE}このシナリオで実施するのは `{Path(rel).name}/selected.tsv` の{len(ids)}本（{'・'.join(ids)}）。"
                         "組み合わせ表のほかの行と、載っていない例外は実施しない。") if ids else None
    # UXB-01〜15 の手順書は UXB-16 の組み合わせ表の行を載せている。実施する行だけを流す
    tests, by_sid, _ = tpm.load_tests()
    for sid, p in l4.items():
        if not sid.startswith("UXB-") or sid in by_sid:
            continue
        ids = list(dict.fromkeys(m.group(1) for ln in p.read_text(encoding="utf-8").split("\n")
                                 if (m := re.match(r"\|\s*([TE]\d+)\s*\|", ln)) and f"UXB-16/{m.group(1)}" in tests))
        run = [i for i in ids if f"UXB-16/{i}" not in tpm.UNSELECTED]
        if len(run) < len(ids):
            want[p] = (f"{NOTE}この手順書に載る UXB-16 の組み合わせ表の行のうち、実施するのは `matrix_UXB-16/selected.tsv` に載る{len(run)}本"
                       f"（{'・'.join(run)}）。ほかの行は実施しない。")
        elif ids:
            want[p] = None
    return want


LEAVE_NOTE = "> 結合テストに任せるテスト（2026-12-01 依頼者決定。ここでは実施しない）："


def leave_lines():
    """手順書（L4）のファイル → 書くべき「結合テストに任せるテスト」の行"""
    import build_customer_report as bcr
    l4, by = bcr.l4_files(), {}
    for r in leave_rows():
        sid, name = r["テスト"].strip().split("/", 1)
        by.setdefault(sid, []).append(f"{name}（{shown(r['結合テストのケース'])}）")
    return {p: f"{LEAVE_NOTE}{'、'.join(by[s])}" if s in by else None for s, p in l4.items()}


def note_lines_cache(cache=[]):
    if not cache:
        cache.append(set(note_lines()))
    return cache[0]


def cmd_note():
    n, extra = 0, leave_lines()
    for p, line in {**{p: None for p in extra}, **note_lines()}.items():
        text = p.read_text(encoding="utf-8")
        keep = NOTE in text and p not in note_lines_cache()
        new = text if keep else re.sub(r"^" + re.escape(NOTE) + r".*\n\n", "", text, flags=re.M)
        new = re.sub(r"^" + re.escape(LEAVE_NOTE) + r".*\n\n", "", new, flags=re.M)
        for ln in [x for x in (line, extra.get(p)) if x]:
            if len(re.findall(r"^## 前提", new, flags=re.M)) != 1:
                sys.exit(f"{p.relative_to(US)}：「## 前提」の見出しが1つでない")
            new = re.sub(r"^## 前提", lambda m: ln + "\n\n" + m.group(0), new, count=1, flags=re.M)
        if new != text:
            p.write_text(new, encoding="utf-8")
            n += 1
    print(f"手順書 {n} 本の「実施するテスト」の行を書いた")
    return 0


def cmd_check():
    u = universe()
    errors = list(u["problems"])
    tsel, _ = tooshi_selected()
    tpm.FULL_SET = False
    tpm.load_tests()
    sel = {x for x in u["cand"] if x not in tpm.UNSELECTED}
    for x in sorted({r["テストID"].strip() for r in read(UNRUN) if r["扱い"] == "実施しない"} & set(u["tests"])):
        if x not in tpm.UNSELECTED:
            errors.append(f"流せないテストを実施することになっている：{x}")
    for x in sorted(u["leave"] & set(u["tests"])):
        if x not in tpm.UNSELECTED:
            errors.append(f"結合テストに任せるテストを実施することになっている：{x}")
    for x in u["notes"]:
        print("注意", x)
    for n, (label, c) in u["cons"].items():
        if not (c & sel):
            errors.append(f"実施するテストが無い：{label}")
    for x, why in must_set(u, tsel).items():
        if x not in sel:
            errors.append(f"必ず残すテストが実施しないになっている：{x}（{why[:40]}）")
    for p, line in leave_lines().items():
        have = [x for x in p.read_text(encoding="utf-8").split("\n") if x.startswith(LEAVE_NOTE)]
        if have != ([line] if line else []):
            errors.append(f"手順書の「結合テストに任せるテスト」の行が表と合わない：{p.relative_to(US)}")
    for p, line in note_lines().items():
        have = [x for x in p.read_text(encoding="utf-8").split("\n") if x.startswith(NOTE)]
        if have != ([line] if line else []):
            errors.append(f"手順書の「実施するテスト」の行が selected.tsv と合わない：{p.relative_to(US)}")
    c = Counter(u["kind"][x] for x in sel)
    print(f"実施するテスト {len(sel)} / {len(u['cand'])}（行 {c['行']}・例外 {c['例外']}・1本 {c['1本']}）・条件 {len(u['cons'])}")
    for e in errors[:40]:
        print("NG", e)
    print("OK" if not errors else f"NG {len(errors)}件")
    return 1 if errors else 0


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "select":
        sys.exit(cmd_select())
    if cmd == "list":
        sys.exit(cmd_list())
    if cmd == "note":
        sys.exit(cmd_note())
    if cmd == "check":
        sys.exit(cmd_check())
    sys.exit(__doc__)


if __name__ == "__main__":
    main()
