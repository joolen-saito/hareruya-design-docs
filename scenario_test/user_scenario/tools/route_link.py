"""道筋（業務パターンとシナリオの対応表）・提出用の対応表・シナリオ一覧のシナリオが合うことを確かめ、道筋のシナリオを出す。

2026-12-01 依頼者「業務フローとシナリオテストの対応表.xlsxと業務パターンとシナリオの対応表.xlsxは関連付けできていますか」「おすすめの進め方で直して」。
シナリオを一連の業務の単位（業務シナリオ）に組み直したときに提出用だけを直し、道筋の表は手順（UOR-01 など）のままだった。

道筋のシナリオ＝業務シナリオ/<領域>.tsv の「業務パターン」（人が書く）。それが提出用の対応表の行と両向きで合わなければ止まる。
  (1) 通る道筋に、シナリオが1つも無い
  (2) 提出用の対応表の行（テストする）のシナリオが、その行を引く道筋のどれにも無い
      行を引く道筋：パターンはそのパターンの道筋、工程はその工程を引く道筋、分かれ道はその矢印を選ぶ道筋、条件の文はその文の行を引く道筋
      （文の行を引く道筋が無ければ、その文のある工程を引く道筋。見出しの行は、その区間の道筋）
  (3) 道筋のシナリオが、その道筋の提出用の行のどれにも出ない
  (4) シナリオ一覧の「業務フローのパターン」が、対応表の行のパターンと合わない（「業務フローに無い」シナリオが対応表の行に出る、を含む）
  (6) 道筋のシナリオのテストが、その道筋のテスト（どの道筋とも違う組み合わせのテストを含む）に1つも無い
  (5) 提出用の対応表の行のテストの手順が、その工程を引く道筋の手順に無い
シナリオ一覧の「業務フローのパターン」は対応表の行から作る（patterns()）。

使い方（scenario_test/user_scenario で）
  uv run --with openpyxl python -I tools/route_link.py check
"""
import bisect
import contextlib
import io
import re
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import flow_from_xlsx as fx  # noqa: E402

BS = re.compile(r"^(B[A-Z]{2}-\d+)", re.M)


def step_keys(brt):
    keys = defaultdict(list)
    for r in brt.tsv("03_工程.tsv"):
        keys[r["業務フロー"]].append(int(r["R"][1:]))
    return {f: sorted(v) for f, v in keys.items()}


class Link:
    def __init__(self, rows, keys, link):
        """rows・keys・link は提出用の対応表の道具（build_customer_report.py）の行・行のキー・業務シナリオへの結び直し"""
        self.errors = []
        import build_route_table as brt
        with contextlib.redirect_stdout(io.StringIO()):
            out, _, errs = brt.build()
        self.errors += [f"道筋の道具が止まった：{e}" for e in errs[:3]]
        self.link, self.info = link, brt.ROUTE_INFO
        shown = {r[0]: r for r in out}   # (tobe) の組の元にしないシートの道筋は入らない
        self.routes = [k for k in shown if self.info[k]["verdict"] == "通る"]
        self.pat = {k: brt.table_pattern(self.info[k]["flow"], shown[k][2]) for k in shown}
        self.decl = defaultdict(list)
        for r in link.rows:
            for x in r["業務パターン"].split("・"):
                if x in self.info:
                    self.decl[x].append(r["ID"])
        self.keys = step_keys(brt)
        self.rows = []   # (対応表の行, キー, シナリオ, その行を引く道筋)
        for row, key in zip(rows, keys):
            if row[5] == "テストする":
                self.rows.append((row, key, set(BS.findall(row[6])), self.drawn(row, key)))
        self.by_route = defaultdict(list)
        for x in self.rows:
            for k in x[3]:
                self.by_route[k].append(x)
        # シナリオ → 対応表の行のパターン（シート名, ＃, 名前）
        self.row_pat = defaultdict(dict)
        for row, key, ids, rs in self.rows:
            ps = {self.pat[k] for k in rs}
            for i in ids:
                for p in sorted(ps, key=lambda p: (len(p[0]), p[0])):
                    self.row_pat[i].setdefault((key[1][:2], p), []).append(row)

    def step_at(self, flow, x):
        ks = self.keys.get(flow, [])
        i = bisect.bisect_right(ks, x)
        return ks[i - 1] if i else None

    def at_step(self, flow, x):
        """その行のある工程を引く道筋"""
        s = self.step_at(flow, x)
        return [k for k in self.routes if self.info[k]["flow"] == flow and any(self.step_at(flow, y) == s for y in self.info[k]["rows"])]

    def drawn(self, row, key):
        stage, flow, no, ref, raw = key
        mine = [k for k in self.routes if self.info[k]["flow"] == flow]
        if stage == "パターン":
            return [k for k in mine if self.pat[k] == (no, row[4].strip())]
        x = int(ref[1:])
        if stage == "分かれ道":
            return [k for k in mine if any(d == ref and dest in raw for d, dest in self.info[k]["arrows"])]
        if stage == "条件の文":
            got = [k for k in mine if x in self.info[k]["rows"]]
            if got:   # その条件に当たらないので飛ばす道筋（飛ばす工程にその行と理由がある）は、その文の「そうでない側」
                return got + [k for k in mine if str(x) in self.info[k]["skip"] and k not in got]
        got = self.at_step(flow, x)
        if not got:   # 区間の見出しの行：見出しのすぐ下の工程のある区間の道筋
            ks = self.keys[flow]
            nxt = ks[bisect.bisect_right(ks, x):][:1]
            got = [k for k in mine if set(nxt) & set(self.info[k]["sec"])]
        return got

    def part(self, sid, key):
        """パターンの行に出ず、途中の工程だけに出るシナリオの＃（「3-5・3-6」）。パターンの行に出れば空"""
        rows = self.row_pat[sid][key]
        if any(r[2] == "パターン" for r in rows):
            return ""
        nos = list(dict.fromkeys(r[3].lstrip("＃").split(" ")[0] for r in rows if r[2] != "分かれ道"))
        nos = [n for n in nos if not any(x.startswith(n + "-") for x in nos)]   # 区間の見出しの＃（1-①）は、中の工程の＃（1-①-1）があれば出さない
        return "・".join(nos) or "・".join(dict.fromkeys(f"分かれ道「{r[3]}」" for r in rows))

    def patterns(self, sid):
        """シナリオ一覧の「業務フローのパターン」：対応表でそのシナリオが出る行のパターン（シートごと・＃の順）。途中の工程だけに出るときは＃を添える"""
        order = {f: i for i, f in enumerate(sorted({k[0] for v in self.row_pat.values() for k in v}))}
        num = lambda s: [(0, int(y), "") if y.isdecimal() and y.isascii() else (1, 0, y) for y in re.findall(r"[0-9]+|[^0-9]+", s)]
        out = []
        for key in sorted(self.row_pat.get(sid, {}), key=lambda k: (order[k[0]], num(k[1][0]))):
            f, (no, name) = key
            # パターンの表に無い図の流れ（＃が「（一覧に無い）」）は、＃を名前のうしろに置く
            text = f"{fx.md_source(f)[1]} " + (f"{name}{no}" if no.startswith("（") else f"{no} {name}")
            part = self.part(sid, key)
            out.append(f"{text}（{part} だけ）" if part else text)
        return "\n".join(out) or None

    def parts(self, k):
        """道筋のシナリオのうち、パターンの途中の工程だけを通るもの"""
        key = (self.info[k]["flow"][:2], self.pat[k])
        got = [(i, self.part(i, key)) for i in self.scen(k)]
        return "\n".join(f"{i}：{p}" for i, p in got if p)

    def check(self):
        if self.errors:
            return self.errors
        e, info = [], self.info
        for k in self.routes:
            if not self.decl[k]:
                e.append(f"(1) 道筋 {k}（{info[k]['fork'][:30]}）にシナリオが無い")
        for row, key, ids, rs in self.rows:
            where = f"{row[1]} {row[2]} {row[3]}「{row[4][:24]}」"
            if not rs:
                e.append(f"(2) {where} を引く道筋が無い")
                continue
            lack = ids - {i for k in rs for i in self.decl[k]}
            if lack:
                e.append(f"(2) {where} のシナリオ {sorted(lack)} が、行を引く道筋 {rs} のどれにも無い")
            us = {t.split("/")[0] for t in row[7].split("・")}
            near = rs if key[0] == "パターン" else self.at_step(key[1], int(key[3][1:])) or rs
            lack = us - {u for k in near for u in self.steps(k)}
            if lack:
                e.append(f"(5) {where} の手順 {sorted(lack)} が、その工程を引く道筋 {near} のどれにも無い")
        for k in self.routes:
            got = {self.bs_of(t) for t in self.tests(k)} | {self.bs_of(t) for ln in self.other_tests(k).split("\n") if ln for t in ln.rsplit("：", 1)[1].split("・")}
            lack = set(self.decl[k]) - got
            if lack:
                e.append(f"(6) 道筋 {k} のシナリオ {sorted(lack)} のテストが、道筋のテストに1つも無い")
            lack = set(self.decl[k]) - {i for x in self.by_route[k] for i in x[2]}
            if lack:
                e.append(f"(3) 道筋 {k} のシナリオ {sorted(lack)} が、提出用のこの道筋の行に出ない")
        for r in self.link.rows:
            want = {(info[x]["flow"][:2], self.pat[x]) for x in r["業務パターン"].split("・") if x in self.pat}
            got = set(self.row_pat.get(r["ID"], {}))
            if want != got:
                e.append(f"(4) {r['ID']} のパターン：業務シナリオの「業務パターン」にだけ {sorted(want - got)}・対応表の行にだけ {sorted(got - want)}")
        return e

    def scen(self, k):
        """道筋のシナリオ（シナリオ一覧の順）"""
        return sorted(dict.fromkeys(self.decl[k]), key=self.link.order.get)

    def name(self, i):
        return f"{i} {self.link.name[i]}"

    def bs_of(self, t):
        return self.link.used.get(t) or self.link.used.get(t.split("/")[0])

    def test_text(self, k):
        """手順の通る順に、手順ごとの実施するテスト"""
        import build_route_table as brt
        groups, extras = brt.scen_groups(self.info[k]["scen"])
        ts, parts = self.tests(k), []
        order = [x for g in groups for x in sorted(g)] + sorted(extras)
        n = sum(len(g) for g in groups)
        for i, s in enumerate(order):
            mine = sorted({t for t in ts if t.split("/")[0] == s})
            if mine:
                parts.append((i < n, s if mine == [s] else f"{s}：" + "・".join(t.split("/")[1] for t in mine)))
        main, rest = " → ".join(x for a, x in parts if a), "、".join(x for a, x in parts if not a)
        return main + (f"、{rest}" if main and rest else rest)

    def other_scen(self, k):
        """道筋のテストのうち、ほかのシナリオのもの（前の業務・後の業務・同じ手順を使うほかの業務）"""
        by = defaultdict(list)
        for t in sorted(set(self.tests(k))):
            if self.bs_of(t) not in self.decl[k]:
                by[self.bs_of(t)].append(t)
        order = self.link.order
        return "\n".join(f"{i if i in order else '業務の流れに入らない確かめ'}：" + "・".join(by[i]) for i in sorted(by, key=lambda i: order.get(i, 999)))

    def other_tests(self, k):
        """提出用のこの道筋の行（分かれ道・条件の文・工程）に出る、道筋のシナリオのテストのうち、その工程を引くどの道筋のテストにも無いもの
        （同じ分かれ目を、どの道筋とも違う条件の組み合わせで確かめる）"""
        out = []
        for row, key, ids, rs in self.by_route[k]:
            if key[0] == "パターン":
                continue
            near = self.at_step(key[1], int(key[3][1:])) or rs
            have = {t for x in near for t in self.tests(x)}
            ts = [t for t in row[7].split("・") if t not in have and self.bs_of(t) in self.decl[k]]
            if ts:
                text = re.sub(r"\s*[|｜]\s*", " ", row[4])
                text = re.sub(r"\s+", " ", re.sub(r"（＃?[^（）]*(チーム|お客様)[^（）]*）", "", text)).strip()
                head = row[3].lstrip("＃").split(" ")[0] if key[0] != "分かれ道" else ""
                text = text if not head or text.startswith(head) else f"{head} {text}"
                out.append(f"{key[0]}「{text[:46]}{'…' if len(text) > 46 else ''}」：" + "・".join(ts))
        return "\n".join(dict.fromkeys(out))

    def steps(self, k):
        import build_route_table as brt
        return brt.SID.findall(brt.ROUTE_INFO[k]["scen"])

    def tests(self, k):
        """道筋の実施するテスト（実施しない通しシナリオのテストは除く）"""
        return [t for t in self.info[k]["tests"] if self.link.used.get(t) or self.link.used.get(t.split("/")[0])]


def load():
    """提出用の対応表の道具を動かして Link を作る → (Link, 止まる条件)"""
    import build_customer_report as cr
    with contextlib.redirect_stdout(io.StringIO()):
        _, _, errs = cr.build()
    return (cr.ROUTES[0] if cr.ROUTES else None), errs


def main():
    if sys.argv[1:] != ["check"]:
        sys.exit(__doc__)
    li, errors = load()
    for e in errors:
        print("NG", e)
    if li and not li.errors:
        print(f"通る道筋 {len(li.routes)}・対応表の行 {len(li.rows)}・シナリオ {len(li.link.rows)}（対応表に出る {len(li.row_pat)}）")
    print("OK" if not errors else f"NG {len(errors)}件")
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
