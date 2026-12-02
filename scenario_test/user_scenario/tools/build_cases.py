"""テストケースのファイルを作る（1ケース＝1テスト、業務シナリオの領域ごとに1ファイル、1行＝1手順）。

2026-12-01 依頼者「３は良い」。手順書（L4）の手順はそのまま使い、テストごとに変わる所だけを差分に書いて、1件ずつ開く。
手順書の文を写し直さないので、変わらない手順は手順書と必ず同じになる。

元：
  業務シナリオ/<領域>.tsv（業務シナリオ → まとめたテスト）・網羅マトリクス/ケースの絞り込み.tsv（実施するテスト）
  手順書（<業務>/U??-NN_*.md・通しシナリオ/*/・業務シナリオ/B??-NN_*.md）
  業務シナリオ/テストケース/差分/<手順書のID>.tsv（列：テスト・扱い・対象・操作する人と操作・期待値）
    テスト＝「全部」か、ケースの名前（T01・E1・00 など）の「・」区切り。組み合わせ表の無い手順書は、代表の流れが 00、
      「L3で変わるところ」の行は行の頭のID（V1・R2・EX2。「表外 R5」は R5）。IDの無い行は V1 から順に振り、「行」で名前を書く。
      組み合わせ表のある手順書でも、「L3で変わるところ」にある組み合わせ表に無い行（表外の確かめ）は、ケースにするか仕分ける
    扱い：
      手順書    このテストの手順の元にする手順書（対象にID。書かないときは差分のファイル名の手順書。業務横断の UXB-16 のように、表の行ごとに
                  UXB-01〜15 の手順書を流すもの）
      条件      このケースの条件（操作の列に書く。どのケースにも1つ要る）
      行        IDの無い行に付けた名前（対象に「L3で変わるところ」の行の1列目の文）
      別のケース この行は別のケースで確かめる（対象にそのケースID。ケースは作らない）
      ケースでない 「L3で変わるところ」の行だが、テストではないもの（水準ごとの読み方・差し込む手順の表・依頼者の決定で外した入口の違い）。操作に理由を書く
      先に流す  前提のケース（対象にケースID。操作に何を使うか）
      置き換える 手順・前提・終わったあと・確かめる表の行を差し替える（対象：3・P2・前4・終1・メ5 など。期待値を空にすると期待値も空になる。
                  前提は操作の列だけ。操作か期待値に「＝」だけ書くと、その列は元のまま）
      足す      対象の行のあとに足す（対象：「4>4-2」。頭に足すときは「>0」）
      除く      対象の行を出さない（「・」区切り、「5〜8」のような範囲も書ける）
      終わり    対象の手順で終わる（後ろの手順と終わったあとの行を出さない。そのテストの差分で足した・差し替えた「終」の行は出す）
      語        操作の列の語を、期待値の列の語に置き換える（その列の語がどこにも無ければ止まる。{{名前}} の穴うめにも使う）
    効く順：全部 → 複数のテストを並べた行 → 1つのテストの行。語は最後

止まる条件（check・write とも、終了コード1）
  - 実施するテスト（組み合わせ表の無い手順書は、代表の流れと「L3で変わるところ」の行。結合テストに任せる行は除く）にケースが無い・余分なケースがある
  - 条件が無い・同じ条件のケースがある／差分の対象の行・先に流すケース・別のケースが無い／同じ強さの差分が同じ行にぶつかる
  - ケースに {{ }} の穴、ほかの手順書への「U??-NN の手順…」、L3・マトリクス・代表の行・例外の番号・.md などの、ケースとして読めない語が残る
  - 期待値のある手順が1つも無い／そのケースに無い手順番号を指している
  - 業務シナリオの①〜④の手順を流すケースが無い／④（フロント・次の担当での確認）まで通るケースが無い

使い方（scenario_test/user_scenario で）
  python3 -I tools/build_cases.py show UPR-04            手順書の行の名前（前1・P1・1・メ1・終1）と、要るケースを出す（差分を書くとき）
  python3 -I tools/build_cases.py case UPR-04/T03        1件のケースを出す
  python3 -I tools/build_cases.py check 商品管理 [UPR-04 …]
  uv run --with openpyxl python -I tools/build_cases.py write 商品管理   業務シナリオ/テストケース/<領域>.tsv と .xlsx を作る
"""
import csv
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_business_scenarios as bbs  # noqa: E402

US = Path(__file__).resolve().parents[1]
DIR = US / "業務シナリオ" / "テストケース"
DIFF_HEAD = ["テスト", "扱い", "対象", "操作する人と操作", "期待値"]
KINDS = {"手順書", "条件", "行", "別のケース", "ケースでない", "先に流す", "置き換える", "足す", "除く", "終わり", "語"}
HEAD = ["業務シナリオ", "ケースID", "条件", "手順", "操作する人と操作", "期待値", "根拠"]
NG = [re.compile(x) for x in (
    r"\{\{", r"L3", r"L4(?!を流すとき)", r"マトリクス", r"代表の(行|流れ|1本|手順|具体例)", r"判断待ち", r"の行だけ", r"組み合わせ表", r"scenario_list", r"\.md", r"\.tsv", r"src/",
    r"messages\.", r"\.twig", r"[UB][A-Z]{2}-\d{2}(/[A-Z0-9]+)? ?の(手順|準備|前提|終点|T\d)", r"[UB][A-Z]{2}-\d{2}/[A-Z0-9]+ ?(と同じ|のとおり)",
    r"[UB][A-Z]{2}-\d{2} ?(と同じ|のとおり)", r"例外[EXZ]\d", r"codex", r"依頼者", r"決着", r"裁定R", r"（[TEX]\d{1,2}）", r"[TEX]\d{2}(の行|では|で通す)", r"元の行", r"この行は", r"行ごと", r"全行",
)]
REF = re.compile(r"(?<!の)(?:準備の?|手順)(P?\d+[a-z]?(?:-\d+)?)(?:[〜・、](P?\d+[a-z]?(?:-\d+)?))?(?!以降)")
CELL = re.compile(r"(?<!\\)\|")


def cells(line):
    return [x.strip().replace("\\|", "|") for x in CELL.split(line.strip())[1:-1]]


def clean(s):
    s = s.replace("`", "").replace("**", "")
    s = re.sub(r"（例外[XEZ]\w*(・[XEZ]\w*)*(の元の動き)?）", "", s)
    return re.sub(r"<br ?/?>", "\n", s).strip()


def polish(s):
    """ケースの文に要らない、決めた日・レビューの記録を落とす（手順書の文は変えない）"""
    s = re.sub(r"（\d{4}-\d\d-\d\d ?(依頼者)?(決定|の決定|の決まり|「[^」]*」)[^）]*）", "", s)
    s = re.sub(r"[。、]?\d{4}-\d\d-\d\d ?(の)?codex[^。）]*", "", s)
    s = re.sub(r"。(?:判断待ち\d+の決着[^。）]*)", "。", s)
    s = re.sub(r"（(?:通販の)?裁定R\d+）", "", s)
    s = re.sub(r"[・／。、](?:通販の)?裁定R\d+(?=[。）・／、]|$)", "", s)
    s = re.sub(r"(?:^|(?<=（))(?:通販の)?裁定R\d+(?:で|・|。)", "", s)
    s = re.sub(r"(?:通販の)?裁定R\d+：", "", s)
    s = re.sub(r"（法令の表示の確かめは[^（）]*）", "", s)
    s = re.sub(r"[。、]?(試験の)?名前は、?流すとき、?後ろに「[^」]*」を付ける", "", s)
    s = re.sub(r"[。、]?(試験の)?名前の後ろに ?[UB][A-Z]{2}-\d{2} ?を付ける", "", s)
    return s.strip()


def sections(text):
    out, cur = [], None
    for ln in text.split("\n"):
        m = re.match(r"(##+) (.*)", ln)
        if m:
            cur = [len(m.group(1)), m.group(2).strip(), []]
            out.append(cur)
        elif cur:
            cur[2].append(ln)
    return out


def tables(lines):
    out, head, rows = [], None, []
    for ln in lines + [""]:
        if ln.startswith("|"):
            if re.match(r"\|[\s\-:|]+\|?$", ln):
                continue
            if head is None:
                head = cells(ln)
            else:
                rows.append(cells(ln))
        elif head is not None:
            out.append((head, rows))
            head, rows = None, []
    return out


class Doc:
    """手順書1つ：rows = [(キー, 種類, 操作, 期待値)]（種類＝前提・手順・確かめ・終わり）"""

    def __init__(self, sid):
        p = bbs.l4(sid)
        if not p:
            raise SystemExit(f"{sid} の手順書が無い")
        self.sid, self.text = sid, p.read_text(encoding="utf-8")
        self.title = re.sub(r"^# *\S+ *", "", self.text.split("\n", 1)[0])
        pre, steps, checks, end = [], [], [], []
        basis = []
        for lv, name, lines in sections(self.text):
            if name.startswith("前提"):
                pre += self._pre(lines)
            elif name.startswith(("準備", "操作の流れ")):
                for head, rows in tables(lines):
                    if not head[0].startswith("#"):
                        continue
                    ex = next(i for i, h in enumerate(head) if h.startswith("期待値"))
                    for r in rows:
                        k = re.match(r"(P?\d+[a-z]?(?:-\d+)?'?)", r[0])
                        if not k and r[0] not in ("—", "-", ""):
                            raise SystemExit(f"{sid}：手順の番号が読めない：{r[0]}")
                        key = k.group(1) if k else (re.sub(r"次\d*$", "", steps[-1][0]) if steps else "0") + "次"
                        if not k and key in {x[0] for x in steps}:
                            key += str(sum(1 for x in steps if x[0].startswith(key)) + 1)
                        ans = clean(r[ex])
                        steps.append([key, "手順", clean(r[ex - 1]), "" if ans in ("—", "-") else ans])
            elif name.startswith("終わったあと"):
                for head, rows in tables(lines):
                    end += [[f"終{len(end) + i + 1}", "終わり", clean(r[0]), clean(r[1])] for i, r in enumerate(rows)]
            elif name.startswith("根拠"):
                for head, rows in tables(lines):
                    basis += [(r[0], r[1]) for r in rows if len(r) > 1]
            else:
                for head, rows in tables(lines):
                    if head[0] == "確かめる項目":
                        tag = "メ" if "メール" in name else "フ"
                        short = re.sub(r"（.*", "", name)
                        got = []
                        for i, r in enumerate(rows):
                            ref = r[2] if len(r) > 2 and r[2] not in ("—", "") else ""
                            got.append([f"{tag}{i + 1}", "確かめ", f"{re.sub('で確かめること', '', short)}：{clean(r[0])}",
                                        clean(r[1]) + (f"\n（参考。記録だけ）{clean(ref)}" if ref else "")])
                        checks.append((short, got))
        # 「同：」を、前の手順の操作する人に直す（手順を抜いても読めるように）
        who = ""
        for r in steps:
            m = re.match(r"([^「：。]{2,40})：", r[2])
            if m and m.group(1) not in ("同", "続けて") and not m.group(1).startswith("（"):
                who = m.group(1)
            elif r[2].startswith("同：") and who:
                r[2] = who + r[2][1:]
        self.rows = pre + steps
        for short, got in checks:
            # 確かめる表を、その表を指す手順のすぐ後ろに置く
            at = [i for i, r in enumerate(self.rows) if r[1] == "手順" and (short in r[2] + r[3] or re.sub("で確かめること", "", short) in r[3])]
            i = at[-1] + 1 if at else len(self.rows)
            self.rows[i:i] = got
        self.rows += end
        for r in self.rows:
            r.append("")
        self.base_basis = [(self._keys(a), self._src(b), a) for a, b in basis]
        keys = [r[0] for r in self.rows]
        dup = [k for k, n in Counter(keys).items() if n > 1]
        if dup:
            raise SystemExit(f"{sid}：行の名前が重なる {dup}")

    def _pre(self, lines):
        out, tab = [], []
        for ln in lines:
            if ln.startswith("|"):
                tab.append(ln)
                continue
            if tab:
                out += [f"・{'：'.join(cells(x)[:2])}" for x in tab[2:]]
                tab = []
            m = re.match(r"(\s*)[-*] (.*)", ln)
            if m:
                out.append(("・" if m.group(1) else "") + clean(m.group(2)))
            elif ln.strip() and not ln.startswith(">"):
                out.append(clean(ln))
        if tab:
            out += [f"・{'：'.join(clean(c) for c in cells(x)[:2])}" for x in tab[2:]]
        out = [x for x in out if not x.startswith("共通の決まり")]
        return [[f"前{i + 1}", "前提", x, ""] for i, x in enumerate(out)]

    def _keys(self, s):
        s, out = re.sub(r"（[^）]*）", "", s), set()
        order = [r[0] for r in self.rows]
        for t in re.split(r"[・、,／/\s]+", s):
            m = re.match(r"^(.+?)[〜～](.+)$", t)
            if m and m.group(1) in order and m.group(2) in order:
                i, j = order.index(m.group(1)), order.index(m.group(2))
                out |= set(order[i:j + 1])
            elif m and re.match(r"[A-Z]+\d+$", m.group(1)) and re.match(r"[A-Z]*\d+$", m.group(2)):
                h, a = re.match(r"([A-Z]+)(\d+)", m.group(1)).groups()
                out |= {f"{h}{n}" for n in range(int(a), int(re.sub(r"\D", "", m.group(2))) + 1)}
            elif t.startswith("終わった"):
                out |= {k for k in order if k.startswith("終")}
            elif t:
                out.add(t)
        return out

    @staticmethod
    def _src(s):
        part = [p for p in re.split(r"／|\n|<br ?/?>", clean(s)) if not re.search(r"src/|\.twig|\.yaml|\.php|\.md|\.tsv|\.sql|baseline_|Migrations|matrix|新実装|開発環境|判断待ち|[UB][A-Z]{2}-\d\d", p)]
        out = "／".join(p.strip("。 ") for p in part if p.strip())
        return re.sub(r"。.*", "", out)

    def basis_of(self, key, case):
        got = [src for keys, src, _ in self.base_basis if src and key in keys]
        # 根拠の欄にも、社内の番号（裁定R2 など）は出さない
        got = [x for x in (re.sub(r"[・／]?(?:通販の)?裁定R\d+(?=[・／]|$)", "", g).strip("・／") for g in got) if x]
        return "\n".join(dict.fromkeys(got))


def diffs(sid, cache={}):
    if sid not in cache:
        p = DIR / "差分" / f"{sid}.tsv"
        cache[sid] = bbs.rd(p) if p.exists() else None
        if cache[sid] and list(cache[sid][0])[:5] != DIFF_HEAD:
            raise SystemExit(f"差分/{sid}.tsv の見出しが違う（{DIFF_HEAD}）")
    return cache[sid]


def short(name):
    return re.match(r"(?:\*\*)?(?:表外 )?([A-Z]+\d+)(?:\*\*)?(?:$|[ （(])", name)


def table_ids(sid):
    d, out = bbs.l4(sid).parent, set()
    for m in [d / f"matrix_{sid}"] + ([d / "matrix"] if sid == "UTS-01" else []):
        for f in ("matrix.tsv", "exceptions.tsv"):
            if (m / f).exists():
                out |= {r[0] for r in csv.reader(open(m / f, encoding="utf-8"), delimiter="\t") if r and r[0]}
    return out


def wanted(sid, area_tests):
    """その手順書に要るケースの名前（順番どおり）。（名前, 「L3で変わるところ」の行の文 か None）"""
    if not sid.startswith("U"):
        return [("00", None)]
    table = [t.split("/")[1] for t in area_tests[sid] if "/" in t]
    left = {n.replace("表外 ", "") for s, n, _, _ in bbs.leave_rows() if s == sid}
    cross = re.match(r"UXB-(0\d|1[0-5])$", sid)
    out, n = [(t, None) for t in table] or ([] if cross else [("00", None)]), 0
    ids = table_ids(sid) if table else set()
    for name, _ in bbs.l3_rows(sid):
        if cross and name in bbs.cross_rows():
            continue
        if any(re.search(rf"(?<![A-Z0-9]){re.escape(i)}(?![0-9])", name) for i in ids):
            continue   # 組み合わせ表の行・例外（実施するかは絞り込みで決まる）
        m = short(name)
        if name in left or m and m.group(1) in left:
            continue
        if m:
            out.append((m.group(1), name))
        else:
            n += 1
            out.append((f"V{n}", name))
    return out


def rng(s, order, err):
    out = []
    for t in re.split(r"[・、]", s):
        m = re.match(r"(.+?)[〜～](.+)$", t)
        if m:
            if m.group(1) not in order or m.group(2) not in order:
                err(f"対象の行が無い：{t}")
                continue
            out += order[order.index(m.group(1)):order.index(m.group(2)) + 1]
        elif t in order:
            out.append(t)
        else:
            err(f"対象の行が無い：{t}")
    return out


def build_case(sid, name, errors, docs={}):
    """→ {条件, 先, rows=[[手順, 操作, 期待値, 根拠]]}"""
    d = diffs(sid) or []
    base = [r["対象"] for r in d if r["扱い"] == "手順書" and name in re.split(r"[・、]", r["テスト"])]
    src = base[-1] if base else sid
    doc = docs.setdefault(src, None) or docs.__setitem__(src, Doc(src)) or docs[src]
    err = lambda m: errors.append(f"{sid}/{name}：{m}")
    mine = []
    for r in d:
        ts = re.split(r"[・、]", r["テスト"])
        lv = 0 if r["テスト"] == "全部" else 1 if len(ts) > 1 else 2
        if lv == 0 or name in ts:
            mine.append((lv, r))
    mine.sort(key=lambda x: x[0])
    rows = [list(r) for r in doc.rows]
    up = ""
    for r in rows:
        r[4] = up if r[1] == "確かめ" else doc.basis_of(r[0], name)
        up = r[4]
    cond, first, words, level, stop = None, [], [], {}, None
    changed, own = set(), set()   # own＝「全部」でない差分で書いた行
    for lv, r in mine:
        if lv and r["扱い"] in ("置き換える", "足す"):
            own.add((r["対象"] or "").rpartition(">")[2])
        k, t, a, b = r["扱い"], r["対象"] or "", (r["操作する人と操作"] or "").replace("\\n", "\n"), (r["期待値"] or "").replace("\\n", "\n")
        order = [x[0] for x in rows]
        if k == "手順書":
            continue
        elif k == "条件":
            cond = a
        elif k == "先に流す":
            first.append((t, a))
        elif k == "置き換える":
            if t not in order:
                err(f"置き換える行が無い：{t}")
                continue
            if level.get(t) == lv and lv:
                err(f"同じ強さの差分が {t} にぶつかる")
            level[t] = lv
            x = rows[order.index(t)]
            if a != "＝":
                x[2] = clean(a)
            if b != "＝" and x[1] != "前提":
                x[3] = clean(b)
            changed.add(t)
        elif k == "足す":
            at, _, new = t.partition(">")
            if not new or (at and at not in order) or new in order:
                err(f"足す場所が無いか、名前が重なる：{t}")
                continue
            i = order.index(at) + 1 if at else 0
            kind = "前提" if new.startswith("前") else "終わり" if new.startswith("終") else "手順"
            while i < len(rows) and at and rows[i][0].startswith(at + "-") and kind == rows[i][1]:
                i += 1
            rows.insert(i, [new, kind, clean(a), clean(b), doc.basis_of(new, name) or doc.basis_of(re.match(r'終|P?\d*', new).group(0), name) if kind == "手順" else ""])
            changed.add(new)
        elif k == "除く":
            out = set(rng(t, order, err))
            rows = [x for x in rows if x[0] not in out]
        elif k == "終わり":
            stop = t
        elif k == "語":
            words.append((a, b))
    if stop:
        order = [x[0] for x in rows]
        if stop not in order:
            err(f"終わりの手順が無い：{stop}")
        else:
            i = order.index(stop)
            rows = rows[:i + 1] + [x for x in rows[i + 1:] if x[1] in ("終わり", "確かめ") and x[0] in own]
    for a, b in words:
        hit = False
        for x in rows:
            for c in (2, 3):
                if a in x[c]:
                    x[c], hit = x[c].replace(a, b), True
        if cond and a in cond:
            cond, hit = cond.replace(a, b), True
        if not hit:
            err(f"置き換える語が無い：{a}")
    if not cond:
        err("条件が無い")
    case_basis = "\n".join(dict.fromkeys(src for keys, src, _ in doc.base_basis if src and name in keys))
    if case_basis:
        for x in rows:
            if x[0] in changed and x[1] == "手順" and (name[0] in "EXZ" or not x[4]):
                x[4] = "\n".join(dict.fromkeys(filter(None, [x[4], case_basis])))
    pre = [x[2] for x in rows if x[1] == "前提" and x[2]]
    tag = f"{sid}-{name}"
    head = [f"試験データの名前・商品コード・メールアドレスは、後ろに「{tag}」を付けて作り、手順と期待値の名前も読み替える（先に流すケースで作ったものは、そのケースで付けた名前のまま使う）"]
    head += [f"先に流すケース：{t}（{a}）" if a else f"先に流すケース：{t}" for t, a in first]
    out = [["前提", "\n".join(head + pre), "", ""]]
    last = ""
    for x in rows:
        if x[1] == "前提":
            continue
        no = x[0]
        if x[1] == "確かめ":
            no = f"{last}（{'メール' if x[0][0] == 'メ' else 'フィード'}{x[0][1:]}）"
        elif x[1] == "終わり":
            no = f"終わったあと{sum(1 for y in out if y[0].startswith('終わったあと')) + 1}"
        else:
            last = x[0]
        out.append([no, x[2], x[3], x[4]])
    for x in out:
        for c in (1, 2):
            # 手順書が名前の後ろに付けたシナリオIDは落とす（前提の頭の「後ろに … を付ける」と重なるため）
            x[c] = re.sub(rf"((?:シナリオ試験|Scenario Test )[^「」\n]*?) (?:{sid}|{src})(?: {name})?(?=[」、。（）\s・]|$)", r"\1", polish(x[c]))
            x[c] = re.sub(rf"「([^」\n]*?) (?:{sid}|{src})(?: {name})?」", r"「\1」", x[c])
    if not any(x[2] for x in out):
        err("期待値のある手順が無い")
    for x in out:
        for c in (1, 2):
            for p in NG:
                m = p.search(x[c])
                if m:
                    i = max(0, m.start() - 25)
                    err(f"{x[0]}：ケースとして読めない語「{m.group(0)}」…{x[c][i:m.end() + 25]}".replace("\n", " "))
    keys = {x[0] for x in out}
    for x in out:
        for c in (1, 2):
            for m in REF.finditer(x[c]):
                for k in m.groups():
                    if k and k not in keys:
                        err(f"{x[0]}：無い手順 {k} を指している「{m.group(0)}」")
    return dict(id=f"{sid}/{name}", cond=cond or "", first=first, rows=out)


def build(area, only=()):
    errors, tests = [], bbs.run_tests()
    bs = bbs.rd(bbs.DIR / f"{area}.tsv")
    ar = bbs.area_of()
    where = {}
    plan = []   # (業務シナリオ, 手順書, 名前の一覧)
    for r in bs:
        t = (r["まとめたテスト"] or "").replace("なし", "").split()
        if r["足した手順書"]:
            t.insert(0, r["ID"])
        for x in t:
            sid = x.split("/")[0]
            plan.append((r["ID"], sid, x.split("/")[1] if "/" in x else None))
    # 手順書のテストを領域で分けたとき（UXB-16）、領域の違うテストは作らない
    out_rows = bbs.DIR / f"{area}_入れないもの.tsv"
    for r in bbs.rd(out_rows) if out_rows.exists() else []:
        x = r["テスト"]
        plan.append(("業務の流れに入らない確かめ", x.split("/")[0], x.split("/")[1] if "/" in x else None))
    docs, cases, made = {}, [], set()
    first_bs = {}
    for bid, sid, one in plan:
        first_bs.setdefault(sid, (bid, one))
    for bid, sid, one in plan:
        if only and sid not in only:
            continue
        if diffs(sid) is None:
            errors.append(f"差分/{sid}.tsv が無い")
            continue
        elsewhere = {}
        rows_named = {}
        for d in diffs(sid):
            if d["扱い"] not in KINDS:
                errors.append(f"差分/{sid}.tsv：知らない扱い「{d['扱い']}」")
            if d["扱い"] in ("別のケース", "ケースでない"):
                for n in re.split(r"[・、]", d["テスト"]):
                    elsewhere[n] = d["対象"] if d["扱い"] == "別のケース" else None
                if d["扱い"] == "ケースでない" and not d["操作する人と操作"]:
                    errors.append(f"差分/{sid}.tsv：{d['テスト']} の「ケースでない」に理由が無い")
            if d["扱い"] == "行":
                rows_named[d["テスト"]] = d["対象"]
        want = wanted(sid, tests)
        names = {n for n, _ in want}
        for n, txt in want:
            if txt and not short(txt) and rows_named.get(n) != txt:
                errors.append(f"差分/{sid}.tsv：{n} の「行」に、L3の行の1列目の文「{txt}」を書く")
        for d in diffs(sid):
            for n in re.split(r"[・、]", d["テスト"]):
                if n != "全部" and n not in names:
                    errors.append(f"差分/{sid}.tsv：実施しないケース {n} の差分がある")
        for n, txt in want:
            if ar.get(f"{sid}/{n}", ar.get(sid, area)) != area:
                continue
            # 手順書のテストを2本以上の業務シナリオに分けたとき、組み合わせ表に無い行は、その手順書が最初に出る業務シナリオに入れる
            if one and n != one and not (txt and first_bs[sid] == (bid, one)):
                continue
            if n in elsewhere:
                where[f"{sid}/{n}"] = elsewhere[n]
                continue
            c = build_case(sid, n, errors)
            c["bs"] = bid
            if c["id"] in made:
                errors.append(f"{c['id']} が2つある")
            made.add(c["id"])
            cases.append(c)
        by = defaultdict(list)
        for c in cases:
            if c["id"].startswith(sid + "/"):
                by[c["cond"]].append(c["id"])
        for k, v in by.items():
            if len(v) > 1 and k:
                errors.append(f"条件が同じケース：{'・'.join(v)}")
    for sid in dict.fromkeys(s for _, s, _ in plan):
        if diffs(sid) is not None and (not only or sid in only):
            miss = [n for n, _ in wanted(sid, tests) if ar.get(f"{sid}/{n}", ar.get(sid, area)) == area and f"{sid}/{n}" not in made and f"{sid}/{n}" not in where]
            if miss:
                errors.append(f"{sid}：ケースが無い {'・'.join(miss)}")
    if not only:
        # 業務シナリオの①〜④の手順が、その業務シナリオのケースで流れるか・①〜④を最後まで通るケースがあるか
        for r in bs:
            mine = [c for c in cases if c["bs"] == r["ID"]]
            st = bbs.parse_steps(r["手順"])
            for ph, items in st.items():
                for sid, n in items:
                    if not any(c["id"].startswith(sid + "/") and n in {x[0] for x in c["rows"]} for c in mine):
                        errors.append(f"{r['ID']}：{ph} の {sid}#{n} を流すケースが無い")
            goal = {s: [n for q, n in st["④"] if q == s] for s, _ in st["④"]}
            if not any(all(n in {x[0] for x in c["rows"]} for n in goal.get(c["id"].split("/")[0], ["無い"])) for c in mine):
                errors.append(f"{r['ID']}：④（フロント・次の担当での確認）まで通るケースが無い")
    ids = {c["id"] for c in cases}

    def known(t):
        if t in ids:
            return True
        s, _, n = t.partition("/")
        if not only and ar.get(t, ar.get(s)) == area:
            return False
        return bool(bbs.l4(s)) and n in {x for x, _ in wanted(s, tests)}
    for c in cases:
        for t, _ in c["first"]:
            if not known(t):
                errors.append(f"{c['id']}：先に流すケース {t} が無い")
    for k, t in where.items():
        if t and not known(t):
            errors.append(f"{k}：別のケース {t} が無い")
    return cases, errors, where, bs


def write(area, cases, bs):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter
    title = {r["ID"]: r["業務シナリオ"] for r in bs}
    DIR.mkdir(parents=True, exist_ok=True)
    with open(DIR / f"{area}.tsv", "w", encoding="utf-8", newline="") as fh:
        w = csv.writer(fh, delimiter="\t", lineterminator="\n")
        w.writerow(HEAD)
        for c in cases:
            for no, a, b, s in c["rows"]:
                w.writerow([c["bs"], c["id"], c["cond"], no, a, b, s])
    wb = Workbook()
    fill, wrap = PatternFill("solid", fgColor="DDEBF7"), Alignment(wrap_text=True, vertical="top")
    top = Border(top=Side(style="medium", color="5B9BD5"))

    def table(ws, header, body, widths, freeze, marks=()):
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
        for i in marks:
            for c in ws[i]:
                c.border = top
        ws.freeze_panes = freeze
        ws.auto_filter.ref = f"A1:{get_column_letter(len(header))}{ws.max_row}"

    ws = wb.active
    ws.title = "ケース一覧"
    table(ws, ["業務シナリオID", "業務シナリオ（始まり → 終わり）", "ケースID", "条件", "先に流すケース", "手順の数", "実施者", "実施日", "結果", "備考"],
          [[c["bs"], title.get(c["bs"], c["bs"]), c["id"], c["cond"], "\n".join(t for t, _ in c["first"]), len(c["rows"]) - 1, "", "", "", ""] for c in cases],
          [14, 52, 13, 64, 14, 9, 12, 12, 10, 30], "D2")
    ws = wb.create_sheet("テストケース")
    body, marks = [], []
    for c in cases:
        marks.append(len(body) + 2)
        for no, a, b, s in c["rows"]:
            body.append([c["bs"], c["id"], c["cond"] if no == "前提" else "", no, a, b, s, "", ""])
    table(ws, ["業務シナリオID", "ケースID", "条件", "手順", "操作する人と操作", "期待値", "根拠（設計書・業務フロー）", "結果", "備考"], body,
          [14, 13, 34, 12, 70, 70, 36, 10, 26], "E2", marks)
    wb.save(DIR / f"{area}.xlsx")
    print(f"業務シナリオ/テストケース/{area}.tsv・{area}.xlsx を作った（ケース {len(cases)}・行 {len(body)}）")


def main():
    if len(sys.argv) < 3 or sys.argv[1] not in ("show", "case", "check", "write"):
        print(__doc__)
        sys.exit(2)
    cmd, arg = sys.argv[1:3]
    if cmd == "show":
        doc = Doc(arg)
        print("要るケース：", wanted(arg, bbs.run_tests()))
        ar = {k: v for k, v in bbs.area_of().items() if k.startswith(arg + "/")}
        if ar:
            print("ほかの領域で作るテスト：", ar)
        for k, kind, a, b, _ in doc.rows:
            print(f"[{k}]（{kind}） {a}" + (f"\n      → {b}" if b else "") + (f"\n      根拠：{doc.basis_of(k, '')}".replace("\n", " ") if doc.basis_of(k, "") else ""))
        return
    if cmd == "case":
        sid, name = arg.split("/")
        err = []
        c = build_case(sid, name, err)
        print(c["id"], c["cond"])
        for r in c["rows"]:
            print(f"[{r[0]}] {r[1]}\n   → {r[2]}\n   根拠：{r[3]}")
        print("\n".join(err))
        return
    cases, errors, where, bs = build(arg, set(sys.argv[3:]))
    if errors:
        print("\n".join(errors))
        print(f"止まる（{len(errors)}件）")
        sys.exit(1)
    if cmd == "write":
        write(arg, cases, bs)
    n = Counter(c["bs"] for c in cases)
    print(f"{arg}：ケース {len(cases)}（業務シナリオ {len(n)}）・行 {sum(len(c['rows']) for c in cases)}・ケースにしない行 {len(where)}（別のケースで確かめる {sum(1 for x in where.values() if x)}）")
    print("OK")


if __name__ == "__main__":
    main()
