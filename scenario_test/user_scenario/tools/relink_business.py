"""提出用の「通すシナリオ」を、業務シナリオ（一連の業務の単位）に結び直す（2026-12-01 依頼者「１よい」：シナリオ一覧を一連の業務の単位に組み直す）。

build_customer_report.py が使う。元は build_business_scenarios.py（業務シナリオ/<領域>.tsv の「まとめたテスト」）。
- 対応表：その行のテスト → 業務シナリオ（手では書かない）
- 外部連携の対応表：その行の手順（今のシナリオ）→ 業務シナリオ
- 業務の流れに入らない確かめ（<領域>_入れないもの.tsv）のテストは、業務シナリオでなく手順のIDと名前で出す（頭に「業務の流れに入らない確かめ：」）
止まる条件：業務シナリオの道具が止まる／テストが、業務シナリオにも入れないものにも入っていない／結合テストに任せたテストが対応表に残る
"""
import re
from collections import defaultdict

import build_business_scenarios as bbs

FIX = bbs.DIR / "結び直しの指定.tsv"   # 行ごとの結び付きの指定（2026-12-01 codex の点検。手順の単位で結ぶと、同じ手順を使う別の業務のシナリオまで付く）
SID = re.compile(r"U[A-Z]{2}-\d{2}")
OUT = "業務の流れに入らない確かめ"


class Relink:
    def __init__(self, titles):
        self.rows, self.rt, self.cover, self.count, self.used, self.left, self.errors = bbs.build()
        self.titles = titles
        self.name = {r["ID"]: r["業務シナリオ"] for r in self.rows}
        self.order = {r["ID"]: i for i, r in enumerate(self.rows)}
        self.by_sid = defaultdict(list)
        for x, i in self.used.items():
            s = x.split("/")[0]
            if i not in self.by_sid[s]:
                self.by_sid[s].append(i)
        place = bbs.DIR / "行の割り当て.tsv"
        for r in bbs.rd(place) if place.exists() else []:   # 組み合わせ表の無い手順書の行を、ほかの業務シナリオに割り当てたもの
            if r["業務シナリオ"] not in self.by_sid[r["手順"]]:
                self.by_sid[r["手順"]].append(r["業務シナリオ"])
        self.linked = set()
        self.fix = [dict(r, used=False) for r in (bbs.rd(FIX) if FIX.exists() else [])]

    def label(self, ids, sids=()):
        """業務シナリオのID・名前。業務の流れに入らないものは、手順のIDと名前"""
        bs = sorted({i for i in ids if i in self.order}, key=self.order.get)
        self.linked |= set(bs)
        out = [f"{i} {self.name[i]}" for i in bs]
        return "\n".join(out + [f"{OUT}：{s} {self.titles.get(s, '')}" for s in sids])

    def of_tests(self, tests):
        ids, sids, errors = set(), [], []
        for t in tests:
            i = self.used.get(t) or self.used.get(t.split("/")[0])
            if i is None:
                errors.append(t)
            elif i == "入れないもの":
                if t.split("/")[0] not in sids:
                    sids.append(t.split("/")[0])
            else:
                ids.add(i)
        return self.label(ids, [] if ids else sids), errors

    def fixes(self, table, stage="", flow="", no="", row="", content=""):
        """その行の指定（除く・足す）"""
        out = []
        for f in self.fix:
            if f["表"] != table:
                continue
            if table == "対応表":
                hit = (f["段"], f["業務フロー"]) == (stage, flow) and (not f["番号"] or f["番号"] == no) and (
                    not f["行・内容"] or f["行・内容"] == row or f["行・内容"] in content)
            else:
                hit = content.startswith(f["行・内容"]) or f["行・内容"] in content
            if hit:
                f["used"] = True
                out.append(f)
        return out

    def apply(self, fixes, tests):
        """対応表の行のテストに、指定を当てる。除くシナリオのテストは、その行のテストからも外す"""
        drop = {f["業務シナリオ"] for f in fixes if f["扱い"] == "除く"}
        out = [t for t in tests if (self.used.get(t) or self.used.get(t.split("/")[0])) not in drop]
        for f in fixes:
            if f["扱い"] == "足す":
                for t in f["テスト"].split("・"):
                    if (self.used.get(t) or self.used.get(t.split("/")[0])) != f["業務シナリオ"]:
                        self.errors.append(f"結び直しの指定：{t} は {f['業務シナリオ']} のテストでない")
                    if t not in out:
                        out.append(t)
        if not out:
            self.errors.append(f"結び直しの指定：{fixes[0]['業務フロー']} {fixes[0]['番号']}{fixes[0]['行・内容']} のテストが無くなる")
        return sorted(out)

    def unused_fixes(self):
        return [f"結び直しの指定：当たる行が無い {f['表']} {f['段']} {f['業務フロー']} {f['番号']} {f['行・内容'][:30]}" for f in self.fix if not f["used"]]

    def of_scenarios(self, sids, fixes=()):
        drop = {f["業務シナリオ"] for f in fixes}
        ids = {i for s in sids for i in self.by_sid.get(s, [])} - drop
        return self.label(ids, [s for s in sids if self.by_sid.get(s) == ["入れないもの"]])

    def pattern(self, r):
        if r["業務パターン"].startswith("業務フローに無い"):
            return None
        return "\n".join(dict.fromkeys(f"{self.rt[x][0]} {self.rt[x][1]}" for x in r["業務パターン"].split("・")))

    def list_rows(self):
        return [[r["領域"], r["ID"], r["業務シナリオ"], self.pattern(r), r["始まりの作業"], none(r["途中の作業"]), none(r["連携"]), r["フロント・次の担当での確認"], r["終わりの状態"]] for r in self.rows]

    def proc_rows(self, scen_rows):
        """手順（今のシナリオ）→ 業務シナリオ"""
        return [[r[0], r[1], "\n".join(i if i in self.order else OUT for i in sorted(self.by_sid.get(r[0], []), key=lambda i: self.order.get(i, 999)))] for r in scen_rows]

    def unlinked(self, sources):
        """対応表にも外部連携の対応表にも結び付かない業務シナリオと、元にした資料"""
        out = []
        for r in self.rows:
            if r["ID"] in self.linked:
                continue
            src = []
            for s in dict.fromkeys(t.split("/")[0] for t in (r["まとめたテスト"] or "").replace("なし", "").split()):
                for d in sources.get(s, "").split("\n"):
                    if d and d not in src:
                        src.append(d)
            out.append([r["ID"], r["業務シナリオ"], r["領域"], "\n".join(sorted(src))])
        return out


def none(v):
    return None if v == "なし" else v
