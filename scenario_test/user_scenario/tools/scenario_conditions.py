"""提出用の「シナリオの条件」のシート：シナリオごとに、どの条件を変えて試すか（1行＝条件の値1つ・例外1つ・条件違い1つ）。

2026-12-01 依頼者「お客さんにシナリオに抜け漏れがないことをチェックしてもらいたい」→「案Aで進めて」。対応表の「テスト」の列のID（UTS-01/T03 など）が
何の条件かを、お客様が引けるようにする。build_customer_report.py が使う。

元
  - 組み合わせ表（matrix.tsv）の因子の値と、その値を通す実施するテスト（水準が1つだけの因子は、変える条件でないので出さない）
  - 例外（exceptions.tsv）のうち実施するもの
  - 手順書の「L3で変わるところ」の行（組み合わせ表の無い手順書の行と、組み合わせ表に無い行）
  - 結合テストに任せるテスト → テストの欄は「結合テストで確かめる」
  - 網羅マトリクス/流せないテスト.tsv（実施しないもの・手順書に記録だけのもの）→「実施できない（試験の環境でこの条件を作れない）」
    （確かめには使うが、提出用の Excel には出さない。build_customer_report.py が外す。2026-12-02 依頼者「Aで進めて」）
  - 提出用/シナリオの条件_仕分け.tsv（手順・種類（水準・例外・条件違い）・元の行・扱い・文／理由）
      除く    テストでない行（水準ごとの読み方・差し込む手順・対象外・別のテストが確かめる行）。理由を書く
      書き直す お客様向けの文（元の行の文の代わりに出す）
出さないもの：通しシナリオ（UTH-）の、実施するテストの無い値（同じ値を、その業務の手順のテストで確かめる。下の ELSE に手順を書く）、
  同じ確かめがほかの手順にあって実施しない例外

止まる条件
  - 実施するテストのどれかが、どの行にも出ない／業務シナリオの1つも行が無い
  - 値を通す実施するテストが無く、結合テスト・実施できない・通しシナリオ（ELSE に書いたもの）のどれでもない
  - 出す文に社内向けの言葉が残る／仕分けの行が、元の行に無い／行の割り当て（業務シナリオ/行の割り当て.tsv）の業務シナリオが無い
"""
import csv
import re
from collections import OrderedDict, defaultdict

import build_business_scenarios as bbs
import build_cases as bc

HEAD = ["シナリオ", "手順", "変える条件", "条件の値・内容", "テスト"]
SORT = bbs.US / "提出用" / "シナリオの条件_仕分け.tsv"
CANT = "実施できない（試験の環境でこの条件を作れない）"
IT = "結合テストで確かめる"
BASE, EXC, VAR = "基本の流れ", "例外", "条件違い"
NOT_FAIL = {"UZK-07/E4", "UTS-16/E1"}   # 例外の表に足したが、止まる・失敗する確かめではないもの（条件違いで出す。2026-12-01）
OUT = "業務の流れに入らない確かめ"
# 通しシナリオの値のうち、通しでは流さない値を確かめる手順（2026-11-12 依頼者の選択。値は業務ごとの手順のテストで確かめる）
ELSE = {"UTH-01": "UPM-01・UTS-01", "UTH-02": "UNK-01・UNK-02・UNK-03・UNK-04", "UTH-03": "UKA-01", "UTH-04": "UEV-01・UEV-02・UEV-06・UDK-01", "UTH-05": "UTS-01"}


def rd(path):
    with open(path, encoding="utf-8") as fh:
        return list(csv.reader(fh, delimiter="\t"))


def polish(s):
    s = re.sub(r"`|\*\*", "", s)
    s = re.sub(r"<br ?/?>", " ", s)
    for pat in (r"（[^（）]*因子[A-Z][^（）]*）", r"（[^（）]*まとめた水準[^（）]*）", r"[。、]?まとめた水準", r"（旧[A-Z][^（）]*）", r"（[^（）]*(?:M|A|B|F)\d\d-\d\d[^（）]*）",
                r"（[^（）]*(?:判断待ち|決着|裁定|現行ソース|依頼者)[^（）]*）", r"（20\d\d-\d\d-\d\d[^（）]*）", r"（[^（）]*scenario_list[^（）]*）", r"（[^（）]*README[^（）]*）",
                r"（値[A-Z]）", r"＝値[A-Z](?![A-Za-z])", r"(?<=受注)S\d+", r"(?<=担当者)[XY](?![A-Za-z])", r"（端末[A-Z]）", r"(?<=端末)\d(?=で)", r"（L3欄の値[^（）]*）", r"（代表の行）", r"代表の行。", r"（このうち[^（）]*）", r"（差し込み先の行[^（）]*）", r"（この行だけ、[^（）]*）", r"。?期待値：.*$", r"。G3と同じ", r"（表外 R\d+ で登録した[^（）]*）", r"（(?:0[2-6]\d\d|0302) ?[^（）]*）", r"（表の外）", r"（記録）"):
        s = re.sub(pat, "", s)
    s = re.sub(r"^手順\d+[a-z]?で、", "", re.sub(r"。期待値：.*$", "", s, flags=re.S))
    s = re.sub(r"^（(?:組み合わせ表に無い|表外の補足)）", "", s)
    s = re.sub(r"^[A-Z]\d{1,2}[：:] ?", "", s)
    s = re.sub(r"^例外：", "", s)
    s = re.sub(r"。?流し始めの状態：.*$", "", s)
    s = re.sub(r"（(?:このシナリオ|本文のとおり)）", "", s)
    s = re.sub(r"（開発環境[^（）]*）", "", s)                                 # 試験の環境の設定の注記
    s = re.sub(r"。開発環境では[^（）]*(?=）)", "", s)
    return s.strip(" 。、")


def matrix_dir(sid):
    d = bbs.l4(sid).parent
    for m in [d / f"matrix_{sid}"] + ([d / "matrix"] if sid == "UTS-01" else []):
        if (m / "matrix.tsv").exists():
            return m
    return None


def l3_cells(sid):
    """「L3で変わるところ」の行：1列目 → 見出しとセル"""
    out = {}
    for _, name, lines in [x for x in bc.sections(bbs.l4(sid).read_text(encoding="utf-8")) if True]:
        for head, rows in bc.tables(lines):
            for r in rows:
                out.setdefault(r[0], (head, r))
    return out


def cond_text(head, row):
    """行の条件の文：例外の操作 ＞ 条件 ＞ 場合・具体例（1列目）"""
    def col(*names):
        for n in names:
            for i, h in enumerate(head):
                if n in h and i < len(row) and i > 0:
                    return row[i]
        return None
    first = row[0]
    labeled = re.match(r"(?:\*\*)?(?:表外 )?[A-Z]+\d+[a-z]?(?:\*\*)?(?:$|[ （(])", first) or first == "表外"
    if labeled:
        rest = re.sub(r"^(?:\*\*)?(?:表外 ?)?[A-Z]*\d*[a-z]?(?:\*\*)?", "", first).strip()
        rest = rest[1:-1] if rest.startswith("（") and rest.endswith("）") else rest
        c = col("例外の操作", "条件・操作", "操作", "条件")
        if c and "変わるところ" in "".join(head) and not any("例外の操作" in h for h in head):
            c = col("条件") or c
        return c or rest or first
    return first


class Conditions:
    def __init__(self, titles, internal_words):
        self.rows_bs, _, _, _, self.used, self.left, self.errors = bbs.build()
        self.titles, self.iw = titles, internal_words
        self.name = {r["ID"]: r["業務シナリオ"] for r in self.rows_bs}
        self.order = {r["ID"]: i for i, r in enumerate(self.rows_bs)}
        self.leave = {f"{s}/{n.replace('表外 ', '')}" for s, n, _, _ in bbs.leave_rows()}
        cant = bbs.rd(bbs.US / "網羅マトリクス" / "流せないテスト.tsv")
        self.cant = {r["テストID"] for r in cant if not r["扱い"].startswith("記録だけ")}
        self.record = {r["テストID"] for r in cant if r["扱い"].startswith("記録だけ")}
        self.sort = {}
        self.sort_used = set()
        for r in bbs.rd(SORT) if SORT.exists() else []:
            self.sort[(r["手順"], r["種類"], r["元の行"])] = (r["扱い"], r["文"])
        self.raw = []
        place = bbs.DIR / "行の割り当て.tsv"   # 組み合わせ表の無い手順書の行のうち、手順書の主な業務シナリオと違う業務のもの
        self.place = {(r["手順"], r["行"]): r["業務シナリオ"] for r in (bbs.rd(place) if place.exists() else [])}
        self.out = []   # (並べる順, 行)
        self.seen = set()

    def bs_of(self, sid, tests):
        ids = []
        for t in tests:
            i = self.used.get(t) or self.used.get(sid)
            if i and i not in ids:
                ids.append(i)
        return ids

    def bs_label(self, i):
        return f"{i} {self.name[i]}" if i in self.order else OUT

    def default_bs(self, sid):
        c = defaultdict(int)
        for x, i in self.used.items():
            if x.split("/")[0] == sid:
                c[i] += 1
        return sorted(c, key=lambda i: (-c[i], self.order.get(i, 999)))[:1]

    def placed(self, sid, tests):
        """実施しない値・例外（結合テスト・実施できない）の、行の割り当て"""
        ids = [self.place[(sid, t.split("/")[-1])] for t in tests if (sid, t.split("/")[-1]) in self.place]
        return list(dict.fromkeys(ids)) or None

    def add(self, bs, sid, kind, cond, text, tests, seq):
        key = (sid, {0: "基本", 1: "水準", 2: "例外"}.get(kind, "条件違い"), text)
        self.raw.append(key)
        if key in self.sort:
            self.sort_used.add(key)
            how, new = self.sort[key]
            if how == "除く":
                return
            text = new
        else:
            text = polish(text)
        cond = polish(cond)
        for x in (cond, text):
            w = self.iw(x) + [c for c in ("開発環境", "新実装", "期待値：", "差し込み", "流し始め", "代表の行", "水準に") if c in x]
            if x.count("（") != x.count("）") or x.count("「") != x.count("」"):
                w.append("かっこの数")
            if w:
                self.errors.append(f"シナリオの条件：{sid} に社内向けの言葉 {w}：{x[:100]}")
        if not text:
            self.errors.append(f"シナリオの条件：{sid} {cond} の文が空")
        for i in bs or self.default_bs(sid):
            self.out.append(((self.order.get(i, 999), sid, kind, seq), [self.bs_label(i), f"{sid} {self.titles.get(sid, '')}".strip(), cond, text, tests]))

    def table(self, sid, d, run):
        R = rd(d / "matrix.tsv")
        H, seq = R[0], 0
        for i in range(1, len(H)):
            if H[i] in ("水準ID", "水準", "備考", ""):
                continue
            vals = OrderedDict()
            for r in R[1:]:
                if len(r) > i and r[0]:
                    vals.setdefault(r[i], []).append(f"{sid}/{r[0]}")
            if len(vals) < 2 and any(len(set(r[j] for r in R[1:] if len(r) > j)) > 1 for j in range(1, len(H)) if H[j] not in ("水準ID", "水準", "備考", "")):
                continue
            for v, ts in vals.items():
                seq += 1
                got = [t for t in ts if t in run]
                if got:
                    for b in self.bs_of(sid, got):
                        mine = [t for t in got if (self.used.get(t) or self.used.get(sid)) == b]
                        self.seen |= set(mine)
                        self.add([b], sid, 1, H[i], v, "・".join(mine), seq)
                elif any(t in self.leave for t in ts):
                    self.add(self.placed(sid, ts), sid, 1, H[i], v, IT, seq)
                elif any(t in self.cant for t in ts):
                    self.add(self.placed(sid, ts), sid, 1, H[i], v, CANT, seq)
                elif sid not in ELSE:
                    self.errors.append(f"シナリオの条件：{sid} {H[i]}「{v}」を通すテストが無い（{ts}）")
        # 因子が1つも動かない組み合わせ表の実施するテスト
        for t in sorted(run):
            if t.split("/")[1] in {r[0] for r in R[1:]} and t not in self.seen:
                self.seen.add(t)
                r = next(x for x in R[1:] if x[0] == t.split("/")[1])
                self.add(self.bs_of(sid, [t]), sid, 0, BASE, "／".join(x for x, h in zip(r[1:], H[1:]) if h not in ("水準ID", "水準", "備考", "")), t, 0)
        if (d / "exceptions.tsv").exists():
            E = rd(d / "exceptions.tsv")
            k = E[0].index("例外（★）")
            for n, r in enumerate(E[1:]):
                if not r or len(r) <= k:
                    continue
                t = f"{sid}/{r[0]}"
                tests = t if t in run else IT if t in self.leave else CANT if t in self.cant else None
                if tests:
                    if t in run:
                        self.seen.add(t)
                    self.add(self.bs_of(sid, [t]) if t in run else self.placed(sid, [t]), sid, 2, VAR if t in NOT_FAIL else EXC, r[k], tests, n)

    def extra(self, sid, table_ids):
        cells = l3_cells(sid)
        n = 0
        for name, _ in bbs.l3_rows(sid):
            if any(re.search(rf"(?<![A-Z0-9]){re.escape(i)}(?![0-9])", name) for i in table_ids):
                continue
            if re.match(r"UXB-(0\d|1[0-5])$", sid) and name in bbs.cross_rows():
                continue
            m = bc.short(name)
            label = m.group(1) if m else None
            key = f"{sid}/{label or name.replace('表外 ', '')}"
            n += 1
            head, row = cells[name]
            tests = IT if key in self.leave or f"{sid}/{name}" in self.leave else CANT if key in self.cant else f"{sid}/{label}" if label else sid
            kind = EXC if "例外" in head[0] or (label or "").startswith(("E", "X")) and "条件" not in head[1] else VAR
            self.add(next(([self.place[(sid, x)]] for x in (label, f"V{n}") if (sid, x) in self.place), None), sid, 3, kind, cond_text(head, row), tests, n)
        # 手順書に「実施不可」とだけ書いた行（l3_rows に出ない）
        for k in sorted(self.cant):
            s, _, t = k.partition("/")
            if s != sid or k in self.seen or t in table_ids:
                continue
            hit = [c for c in cells if re.match(rf"(?:\*\*)?(?:表外 )?{re.escape(t)}(?:\*\*)?(?:$|[ （(])", c)]
            if hit:
                n += 1
                self.add(None, sid, 4, EXC if t.startswith(("E", "X")) else VAR, cond_text(*cells[hit[0]]), CANT, n)

    def build(self):
        tests = bbs.run_tests()
        area = [s for s in bbs.area_of() if "/" not in s]
        for sid in area:
            run = set(tests[sid])
            d = matrix_dir(sid)
            table = any("/" in t for t in run)
            if table and d:
                self.table(sid, d, run)
                self.extra(sid, bc.table_ids(sid))
            else:
                self.seen |= run
                if re.match(r"UXB-(0\d|1[0-5])$", sid):
                    self.add(None, sid, 0, BASE, f"{self.titles.get(sid, '')}（条件の組み合わせは UXB-16）", sid, 0)
                else:
                    self.add(None, sid, 0, BASE, self.titles.get(sid, ""), sid, 0)
                self.extra(sid, set())
        for r in self.rows_bs:
            if r["足した手順書"]:
                self.out.append(((self.order[r["ID"]], r["ID"], 0, 0), [self.bs_label(r["ID"]), f"{r['ID']} {r['業務シナリオ']}", BASE, r["業務シナリオ"], r["ID"]]))
        miss = [t for s in area for t in tests[s] if t not in self.seen]
        if miss:
            self.errors.append(f"シナリオの条件：実施するテストがどの行にも出ない {miss[:20]}（{len(miss)}件）")
        have = {row[0].split(" ")[0] for _, row in self.out}
        for i in self.order:
            if i not in have:
                self.errors.append(f"シナリオの条件：{i} の行が無い")
        for (s, _), b in self.place.items():
            if b not in self.order:
                self.errors.append(f"行の割り当て.tsv：{s} の業務シナリオ {b} が無い")
        for k in self.sort:
            if k not in self.sort_used:
                self.errors.append(f"シナリオの条件_仕分け.tsv：元の行が無い {k}")
        self.out.sort(key=lambda x: x[0])
        # 同じ行（同じシナリオ・手順・条件・値）は1つにする
        rows, done = [], set()
        for _, r in self.out:
            k = tuple(r)
            if k not in done:
                done.add(k)
                rows.append(r)
        return rows


if __name__ == "__main__":
    import sys
    import build_customer_report as bcr
    c = Conditions(bcr.scenario_titles()[0], bcr.internal_words)
    rows = c.build()
    print("\n".join(c.errors[:60]))
    print(len(rows), "行", "エラー", len(c.errors))
    if len(sys.argv) > 1:
        with open(sys.argv[1], "w", encoding="utf-8") as fh:
            for r in rows:
                fh.write(" | ".join(r) + "\n")
