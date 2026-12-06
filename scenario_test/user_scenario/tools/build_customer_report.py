"""お客様にお渡しする「業務フローとシナリオテストの対応表」の Excel を作る。

2026-11-27 依頼者「お客さんにシナリオテストパターンが業務フローに沿って抜け漏れなく作成できていることを示す資料を作りたい」
「全部おすすめどおりで」（Excel 1冊・弊社の判断で外した34行は「ご確認いただきたい対象外」として別に出す・業務フローの無い
シナリオは「設計書から作ったシナリオ」として別のシートに載せる）。手順書の根拠に業務フローも使うものがあると分かり（codex R2）、
「対応表に結び付かないシナリオ」と名前を改め、元にした業務フローも載せた。
2026-11-28 依頼者「続けて」（おすすめどおり）：お客様の資料の誤りと判断した「画面マトリクスの〇の誤りと判断したもの」も
「ご確認いただきたい対象外」に載せる（ご確認のシートには区分の列を足す）。
2026-11-30 依頼者「直して良い」（G列の確かめ）：テストする行のうち、業務フローの手順と違う方法で確かめる行（お客様向けの文.tsv の
種類「ご確認（テストする行）」）もご確認に載せる。テストする行が入るので、シートの名前を「ご確認いただきたい行」にし、判定の列を足した。
2026-11-30 依頼者「ご確認いただきたい行シートは何を確認すればいいのかわかりませんでした」：ご確認のシートは論点ごとに1行にまとめ
（同じ問いの要素は1行）、「弊社の扱い」（確かめない・別の手順で確かめる、と理由）と「ご確認いただきたいこと」（問い）を出す。問いは
お客様向けの文.tsv の種類「ご確認の問い」（区分＝対象外の区分か段、元の文＝対象外の理由の元の文か「業務フロー R」）。問いの無いご確認の行があると止まる。
2026-11-30 依頼者「業務一覧シートの確認は不要です。業務フロー画面マトリクスシートも対応表に不要」：対応表・集計・ご確認に出す要素は
パターン・工程・分かれ道・条件の文だけ（SHOWN）。業務一覧・画面マトリクスの行も証明用の対応表の確かめと、お客様向けの文の使われ方の
確かめは今までどおり通し、出す前に外す。
2026-11-30 依頼者「集計シートは削除して。あと、手順書列も削除してほしい。…実際には手順書は参照するけど、提出用では不要」：集計のシートと、
シナリオ一覧・対応表に結び付かないシナリオの「手順書」の列を出さない。説明のシートからも、集計と手順書の列への案内を外す。
手順書（L4）があること・テストが手順書に書かれていることの確かめ（止まる条件）は残す。
2026-12-01 依頼者「Wordpress、プリンター印刷、スマレジ、MTGバイヤー、デッキビルダー、GA4などの外部連携もシナリオの中に盛り込んで」：
「外部連携の対応表」のシートを足す（連携の内容1つずつと、通すシナリオ。作り方と止まる条件は external_links.py）。外部連携の対応表に出る
シナリオは「対応表に結び付かないシナリオ」に出さない。

2026-12-01 依頼者「１よい」（シナリオ一覧を一連の業務の単位に組み直す）：「シナリオ一覧」は業務シナリオ（build_business_scenarios.py）にし、対応表・
外部連携の対応表の「通すシナリオ」は、テスト → 業務シナリオで機械的に結び直す（relink_business.py）。今までのシナリオは「手順」と呼び、
「シナリオの手順」のシートに、どのシナリオで使うかを出す。

中身は証明用の対応表（build_flow_proof.py）と同じ行を、お客様向けの言葉に直したもの。手で作らず、同じ元データから作る。
  - 業務フローは R番号でなくシート・＃・作業概要で指す（R番号は ＃ に読み替える）
  - 対象外の理由：区分ごとの決まった説明（システムを操作しない作業・見出しの行）か、提出用/お客様向けの文.tsv の書き直し
  - 通るの行の確かめ方：根拠の文からファイルの場所・値のIDを外したもの（人の判定の行は お客様向けの文.tsv）
  - テストは、そのシナリオの手順書（L4）に書いてあるものだけ

止まる条件（check・xlsx とも、終了コード1）
  - 証明用の対応表の道具が止まる（抜け・結び付いていない要素がある）
  - 対象外の行に、お客様向けの理由が無い（区分が知らない・書き直しが無い）
  - 出す文に社内向けの言葉（依頼者・ファイルの場所・値のID・R番号など）が残る
  - 通すシナリオに手順書（L4）が無い、テストがその手順書に書かれていない
  - お客様向けの文.tsv に、どの行にも使われない書き直しがある（元の文が変わった）

使い方（scenario_test/user_scenario で）
  python3 -I tools/build_customer_report.py check
  uv run --with openpyxl python -I tools/build_customer_report.py xlsx "提出用/業務フローとシナリオテストの対応表.xlsx"
"""
import csv
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_flow_proof as bfp  # noqa: E402
import external_links as xl  # noqa: E402
import flow_from_xlsx as fx  # noqa: E402
import relink_business as rb  # noqa: E402
import route_link  # noqa: E402
import condition_matrix as cm  # noqa: E402
import scenario_conditions as sc  # noqa: E402
from build_coverage_matrix import US, scenario_index  # noqa: E402

SID = re.compile(r"U[A-Z]{2}-\d{2}")
TEXTS = US / "提出用" / "お客様向けの文.tsv"
DOCS = US.parents[1] / "excel_to_html" / "output"
FILE_NAME = {k: v.name for k, v in fx.XLSX.items()}
STAGES = ["業務一覧", "パターン", "工程", "分かれ道", "条件の文", "画面マトリクス"]
SHOWN = ["パターン", "工程", "分かれ道", "条件の文"]  # お客様の資料に出す要素の種類（2026-11-30 依頼者：業務一覧・画面マトリクスは不要）
CHECK = "弊社の判断で対象外にしたもの"
MISMARK = "画面マトリクスの〇の誤りと判断したもの"
CHECK_CATS = (CHECK, MISMARK)  # 「ご確認いただきたい行」に載せる対象外の区分
CHECK_SHEET = "ご確認いただきたい行"
TESTED_CHECK = "業務フローと違う手順で確かめるもの"  # テストする行のご確認の区分
EXT_SHEET = "外部連携の対応表"
EXT_HEAD = ["連携先", "連携の内容", "元にした資料", "判定", "通すシナリオ", "対象外の理由"]
EXT_ROWS = []  # build() が入れる
LINK = []  # build() が入れる（業務シナリオへの結び直し）
MATRIX = []  # build() が入れる（「条件×テスト」のシート。condition_matrix.Matrix）
ROUTES = []  # build() が入れる（道筋との突き合わせ。route_link.Link）
ROW_KEYS = []  # build() が入れる：対応表の行と同じ順の、証明用の対応表の段・業務フロー・番号・行・内容（route_link.py が道筋と突き合わせる）
CONFIRM_NOTE = {}  # テストする行のご確認：行の先頭5列 → お客様向けの説明
CONFIRM_Q = {}  # ご確認の行：行の先頭5列 → ご確認いただきたいこと（問い）
# 対象外の区分 → お客様向けの区分名と、区分の説明（説明は、決まった理由を使う区分の対象外の理由に出す。説明のシートにも出す）
CAT = {
    "システムを触らない": ("システムを操作しない作業", "今回のシステム（ECサイト・管理画面）を操作しない作業。現物の作業・紙・電話・メールや、ラベル印字アプリ・Excel など別のツールでの作業。シナリオテストでは確かめない"),
    "見出し（作業ではない）": ("見出しの行", "パターンや区切りの名前の行で、作業ではない。パターンは「パターン」の行で照らし合わせている"),
    "分かれ道でない（説明・注記）": ("説明・注記の文", "作業の説明や注記の文で、業務の流れが分かれる条件ではない。その作業そのものは「工程」の行で照らし合わせている"),
    "依頼者の決定で外した値": (CHECK, "弊社の判断で対象外にしたもの。多くは入力方法・入口・探し方の違いなど、業務の流れが分かれない違い。ほかに、買取端末側の扱いとしたもの、"
                         "期待する結果を決められないもの、買取の在庫を入れる画面を絞ったもの、システムの画面でできる順で確かめるものがある。"
                         "「ご確認いただきたい行」のシートに同じ行を載せた"),
    "刷新後に使わない運用": ("刷新後は行わない現行の運用", "業務フローに書かれた現行の運用のうち、刷新後は行わないもの"),
    "フェーズ2見送り": ("フェーズ2で対応する機能", "基本設計仕様書でフェーズ2に見送ると定めた機能"),
    "廃止と決まった画面": ("打ち合わせで不要・廃止と決まった画面", "打ち合わせで不要・廃止と決まり、基本設計仕様書に注記のある画面"),
    "業務フローに流れが無い業務": ("業務フローに手順がまだ無い業務", "画面マトリクスに業務はあるが、業務フローの図に流れが無く、手順と期待する結果を決められない業務。手順が決まった時点でシナリオを足す"),
    "その移動では使えない画面": ("その業務では使わない画面", "画面マトリクスに〇があるが、その業務の移動は画面の前提（移動中を通るなど）に当たらず、使わない画面"),
    "設計書に記載が無い": ("基本設計仕様書に記載が無いもの", "業務フローに書かれているが、基本設計仕様書に記載が無く、システムでの動きが決まっていないもの"),
    "画面マトリクスの書き誤り": (MISMARK, "画面マトリクスに〇があるが、業務フローの手順にその画面が出てこないもの。画面マトリクスの誤りと判断したため、"
                           "「ご確認いただきたい行」のシートに同じ行を載せた"),
}
DEFAULT_REASON = {"システムを触らない": CAT["システムを触らない"][1], "見出し（作業ではない）": CAT["見出し（作業ではない）"][1]}
INTERNAL_WORDS = ["codex", ".tsv", ".py", ".md", "scenario_list", "step_map", "factors", "matrix_", "網羅マトリクス", "判断待ち",
                  "新実装", "〇表", "照合結果", "README", "@R", "人の判定", "決着", "照合の決まり"]
INTERNAL_RE = [re.compile(r"依頼者(?=の決定|決定|「|『|が決|の判断|の指示|（?\s?20\d\d)"),  # 社内の決定。「買取依頼者情報」「依頼者に報告する」は業務の言葉なので残す
               re.compile(r"(?<![A-Za-z0-9])R\d{2,4}(?![0-9])"),  # 業務フローの R番号
               re.compile(r"20\d\d-\d\d-\d\d"), re.compile("\t"), re.compile(r"(?<![A-Za-z])S\d+・"),
               re.compile(r"個別に確かめる分岐|代表の(?:水準|行|手順)|この行は|行ごとに確かめる|組み合わせ表 の|シナリオの業務フローの欄|識別ID|細部は"),
               re.compile(r"(?<![A-Za-z0-9])[A-Z]{1,2}\d{1,2}-[A-Z]?\d(?![0-9-])")]  # 業務条件の値のID（B1-2・D30-2・M1-G2）
HEAD = ["業務フローのファイル", "シート", "要素の種類", "＃・判断", "内容", "判定", "通すシナリオ", "テスト", "シナリオでの確かめ方",
        "対象外の区分", "対象外の理由", "ご確認"]


def internal_words(s):
    s = s or ""
    hits = [w for w in INTERNAL_WORDS if w in s]
    hits += [m.group(0) for rx in INTERNAL_RE for m in rx.finditer(s)]
    return hits


def read_texts():
    with open(TEXTS, encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh, delimiter="\t"))
    return {(r["種類"], r["区分"], r["元の文"]): r["お客様向けの文"] for r in rows}


def step_numbers():
    """業務フローの md → R番号 → (＃, 作業概要)"""
    out = defaultdict(dict)
    with open(US / "業務フローとの照合" / "03_工程.tsv", encoding="utf-8") as fh:
        for r in csv.DictReader(fh, delimiter="\t"):
            out[r["業務フロー"]][int(r["R"][1:])] = (r["#"].strip(), r["作業概要"].strip())
    return out


def step_label(steps, flow, rno):
    no, name = steps.get(flow, {}).get(rno, ("", ""))
    if not (no or name):
        return None
    return f"＃{no} {name}".strip() if no and not no.startswith("（") else name


def scenario_titles():
    titles, folder = {}, {}
    for f in sorted(US.glob("*/scenario_list.md")) + sorted(US.glob("通しシナリオ/*/scenario_list.md")):
        name = str(f.parent.relative_to(US))
        name = "通しシナリオ" if name.startswith("通しシナリオ") else name
        for sid, title in re.findall(r"^\| (U[A-Z]{2}-\d{2}) \| ([^|]+?) \|", f.read_text(encoding="utf-8"), flags=re.M):
            titles.setdefault(sid, title.strip())
            folder.setdefault(sid, name)
    return titles, folder


def l4_files():
    out = {}
    for p in list(US.glob("*/U??-[0-9][0-9]_*.md")) + list(US.glob("通しシナリオ/*/U??-[0-9][0-9]_*.md")):
        out.setdefault(p.name[:6], p)
    return out


def doc_titles():
    out = {}
    for p in DOCS.glob("0[0-9][0-9][0-9]_*.html"):
        m = re.match(r"(\d{4})_基本設計仕様書\((.+?)\)\s*(_詳細設計)?\.html$", p.name)
        if m and not m.group(3):
            out[m.group(1)] = f"{m.group(1)} 基本設計仕様書（{m.group(2)}）"
    return out


def l4_sources(text, docs):
    m = re.search(r"^## 根拠[^\n]*\n(.*?)(?=^## |\Z)", text, flags=re.S | re.M)
    body = m.group(1) if m else ""
    ids = sorted({d for d in re.findall(r"(?<!\d)(0[2-6]\d{2})(?!\d)", body) if d in docs})
    funcs = sorted(set(re.findall(r"機能設計書 ?([A-Z]\d{2}-\d{2})", body)))
    flows = []
    for n in re.findall(r"業務フロー ?(\d{2})(?!\d)", body):
        try:
            name = f"業務フロー「{fx.md_source(n)[1]}」"
        except StopIteration:
            continue
        if name not in flows:
            flows.append(name)
    return [docs[d] for d in ids] + [f"機能設計書 {f}" for f in funcs] + flows


def where_of(r):
    flow = r[2]
    if flow == "業務一覧":
        return FILE_NAME["02"], fx.md_source("02")[1]
    if flow == "業務フロー画面マトリクス":
        return FILE_NAME["在庫"], fx.md_source("01")[1]
    kind, sheet = fx.md_source(flow[:2])
    return FILE_NAME[kind], sheet


def flow_sheet_names(nums):
    return "・".join(f"「{fx.md_source(n)[1]}」" for n in nums)


def clean(s):
    """シナリオの文の引用から、組み合わせ表の場所・社内の決定の注記を外し、業務フローの番号をシート名に直す"""
    s = re.sub(r"`?matrix_(U[A-Z]{2}-\d{2})/?`?", r"\1 の組み合わせ表", s)
    s = re.sub(r"。依頼者の決定で[^）」。]*", "", s)

    def sheet(m):
        try:
            return f"業務フロー「{fx.md_source(m.group(1))[1]}」"
        except StopIteration:
            return m.group(0)
    s = re.sub(r"業務フロー ?(\d{2})(?=[ 　の\d（「])", sheet, s)
    # 手順書の中の、お客様には要らない書き方を落とす（2026-12-01 お客様に送る前の点検）
    s = re.sub(r"(?<=「)S\d+・", "", s)                                   # 通しシナリオの区間の番号
    s = re.sub(r"(?<=「)— ", "", s)                                        # 番号の無い手順の印
    s = re.sub(r"（(?:業務フロー )?[\d\-]+。細部は[^（）]*）", "", s)
    s = re.sub(r"（\d{2}の\d+-\d+[^（）]*）", "", s)
    s = re.sub(r"（(?:起点は|提出の先は) ?[^（）]*）", "", s)
    s = re.sub(r"（M\d{2}-\d{2}）", "", s)
    s = s.replace("デッキ登録ありの行は、", "デッキ登録ありのイベントでは、")
    s = s.replace("（店舗A）", "").replace("・店舗A・", "・店舗・")          # 手順書の中だけの店舗の呼び名
    return re.sub(r" ?個別に確かめる分岐（20[\d-]+）：", "。", s)


def quotes(s):
    """「シナリオID「…」」の引用だけを取り出す（入れ子の「」も数える）。引用のあとの社内の注記は出さない"""
    out = []
    for m in re.finditer(r"(U[A-Z]{2}-\d{2})「", s):
        depth, i = 0, m.end() - 1
        while i < len(s):
            depth += {"「": 1, "」": -1}.get(s[i], 0)
            if depth == 0:
                break
            i += 1
        if depth == 0 and (not out or m.start() >= out[-1][1]):
            out.append((m.start(), i + 1))
    return "／".join(s[a:b] for a, b in out)


def excerpt(inner):
    """抜き書きの前後を整える：頭の閉じかぎ・助詞で始まるものは頭に …、途中で切れたかっこは切れ目の前で止めて …"""
    inner = inner.lstrip("」）").strip()
    while inner.count("）") > inner.count("（") and "）" in inner:   # かっこの途中から始まる抜き書きは、閉じかっこまでを落とす
        inner = "…" + inner[inner.index("）") + 1:].lstrip("・、。")
    if re.match(r"^[をがにはとでのへもや、。・）」]", inner):
        inner = "…" + inner.lstrip("、。・")
    if inner.startswith("「") and inner.count("「") == inner.count("」"):
        inner = "…" + inner
    for o, c in (("（", "）"), ("「", "」")):
        if inner.count(o) > inner.count(c):
            inner = inner[:inner.rfind(o)].rstrip("、。・") + "…"
    if re.search(r"[・、にをがでとへのは]$", inner):
        inner = inner.rstrip("・、") + "…"
    return inner


SCEN_TEXT = {}


def balanced(s, o="（", c="）"):
    depth = 0
    for ch in s:
        depth += 1 if ch == o else -1 if ch == c else 0
        if depth < 0:
            return False
    return depth == 0


def sentence(sid, raw, limit=160):
    """抜き書き（先頭80文字で切ってある・語の途中から始まることがある）を、シナリオの文の中で前後の句点・セルの区切りまで広げる。
    見つからない・長すぎる・社内向けの言葉が入るときは None（抜き書きのまま使う）。2026-11-27 提出用の資料の codex R3"""
    if not SCEN_TEXT:
        SCEN_TEXT.update({k: v[1] for k, v in scenario_index().items()})
    text = SCEN_TEXT.get(sid, "")
    for q in (raw, raw.lstrip("」）").strip()):
        pos = text.find(q) if q else -1
        if pos >= 0:
            break
    else:
        return None
    start = max(text.rfind(c, 0, pos) for c in "。\n|") + 1
    end = pos + len(q)
    # かっこの中の句点で切らない：終わりは後ろへ、頭は前へ、文全体のかっこの数が合うまで広げる
    while True:
        ends = [i for i in (text.find(c, end) for c in "。\n|") if i >= 0]
        end = min(ends) if ends else len(text)
        if end < len(text) and text[end] == "。":
            end += 1
        if end >= len(text) or text[end - 1] != "。" or text[start:end].count("（") <= text[start:end].count("）") or end - start > limit:
            break
    while start > 0 and text[start - 1] == "。" and text[start:end].count("）") > text[start:end].count("（") and end - start <= limit:
        start = max(text.rfind(c, 0, start - 1) for c in "。\n|") + 1
    s = re.sub(r"^[\s\-*>#]+|\*\*", "", text[start:end]).strip()
    if not s or len(s) > limit or internal_words(clean(s)) or "`" in s or not balanced(s) or not balanced(s, "「", "」"):
        return None
    return s


def step_quotes(s):
    """工程の対応表の引用（シナリオID「…」を ／ でつないだもの）。抜き書きの中のかぎの数が合わないことがあるので、区切りで分ける"""
    out = []
    for seg in re.split(r"／(?=U[A-Z]{2}-\d{2}「)", s):
        m = re.match(r"(U[A-Z]{2}-\d{2})「(.*)」\s*$", seg, flags=re.S)
        if not m:
            return ""
        inner = sentence(m.group(1), m.group(2)) or excerpt(m.group(2))
        if re.fullmatch(r"[\d\-・（）〜～、 ]+", inner.strip("…")):   # シナリオ一覧の業務フローの欄（工程の番号の並び）
            out.append(f"{m.group(1)}（シナリオの業務フローの欄：{inner.strip()}）")
            continue
        if not inner.strip("…"):
            return ""
        out.append(f"{m.group(1)}「{inner}」")
    return "／".join(out)


def unselected_tests():
    """組み合わせ表の行・例外のうち、selected.tsv（実施するテスト）に載らないもの。実施するテストだけを流す
    （通しシナリオは 2026-11-12 依頼者決定、ほかの組み合わせ表は 2026-11-30 依頼者「案Mで進めて」）"""
    import build_test_pattern_matrix as tpm
    tpm.load_tests()
    return set(tpm.UNSELECTED)


def basis_text(r, texts, errors):
    stage, b = r[1], r[9] or ""
    arrow = f"{r[2]} {r[3]} {(r[5] or '').split(' → ')[-1]}"   # 分かれ道は、同じ判断から出る矢印ごと
    for key in (("確かめ方（行）", stage, arrow), ("確かめ方（行）", stage, f"{r[2]} {r[3]}"), ("確かめ方", stage, b)):   # 行ごとの書き直し（元の文が同じ行が2つあるとき）が先
        if key not in texts:
            continue
        USED.add(key)
        return texts[key]
    if stage == "業務一覧":
        b = b.replace("シナリオのフォルダ ", "シナリオ：")
        b = re.sub(r"業務フロー ((?:\d{2}・)*\d{2}) の", lambda m: f"業務フロー{flow_sheet_names(m.group(1).split('・'))}の", b)
        return b.replace("この表のそれぞれの段で1つずつ照合", "この表で1つずつ照らし合わせた")
    if stage == "パターン":
        if "パターン一覧に無い図の流れ" in b:
            return "業務フローのパターンの一覧には無い、図の流れ。通すシナリオの手順で、この流れをたどる"
        return "このパターンの流れを、通すシナリオの手順でたどる"
    if stage == "工程":
        m = re.match(r"工程の対応表（[^）]*）の引用：(.*)", b, flags=re.S)
        if m and step_quotes(m.group(1)):
            return clean(step_quotes(m.group(1)))
    if stage in ("分かれ道", "条件の文") and b.startswith("業務条件の値 "):
        core = b[len("業務条件の値 "):].split(" が、")[0]
        vals = [p[p.index("「") + 1:p.rindex("」")] for p in core.split("／") if "「" in p and "」" in p]
        # 値の文の中で別の値のIDを指す一文（「250円ちょうどはB7-5」など）は外す
        vals = [re.sub(r"。[^。（）「」]*?(?<![A-Za-z0-9])[A-Z]{1,2}\d{1,2}-[A-Z]?\d(?![0-9-])[^。（）「」]*(?=）)", "", v) for v in vals]
        if vals:
            where = "この分かれ道を通る" if stage == "分かれ道" else "この文のある流れを通る"
            return "業務条件" + "".join(f"「{v}」" for v in vals) + f"を、{where}テストで確かめる"
    if stage == "画面マトリクス" and quotes(b):
        return clean(quotes(b))
    errors.append(f"{stage} {r[2]} {r[4]}：確かめ方の書き直しが無い（元の文：{b[:80]}）")
    return b


USED = set()


def build():
    rows, errors = bfp.build()
    if errors:
        return [], [], errors + [f"証明用の対応表の道具（build_flow_proof.py）が止まった（{len(errors)}件）"]
    texts = read_texts()
    steps = step_numbers()
    titles, folder = scenario_titles()
    l4 = l4_files()
    l4_text = {}
    unselected = unselected_tests()
    raw_key = {}   # 行 → 証明用の対応表の段・業務フロー・番号・行（結び直しの指定を当てるのに使う）
    out = []
    order = {s: i for i, s in enumerate(STAGES)}
    for r in rows:
        stage, flow, verdict = r[1], r[2], r[6]
        file_name, sheet = where_of(r)
        no, content = r[4] or "", r[5] or ""
        if stage == "パターン":
            content = content.split("（図の流れ：")[0]
        if stage == "条件の文":
            m = re.fullmatch(r"工程 R(\d+)", no)
            lab = step_label(steps, flow, int(m.group(1))) if m else None
            if not lab:
                errors.append(f"条件の文 {flow} {no}：工程の＃に読み替えられない")
            no = lab or no

        def dest(m):
            lab = step_label(steps, flow, int(m.group(1)))
            lane = m.group(2)
            if lab:
                return f"（{lab.split(' ')[0]}・{lane}）" if lane else f"（{lab.split(' ')[0]}）"
            return f"（{lane}）" if lane else ""
        if stage == "分かれ道":
            content = re.sub(r"@R(\d+)(?:（([^）]*)）)?", dest, content)
        scen, tests, basis, cat, why, check = "", "", "", "", "", ""
        qk = None
        if verdict == "通る":
            judged = "テストする"
            ids = SID.findall(r[7] or "")
            scen = "\n".join(f"{s} {titles.get(s, '')}".strip() for s in ids)
            for s in ids:
                if s not in titles:
                    errors.append(f"{stage} {flow} {no}：シナリオ {s} が一覧に無い")
                if stage != "業務一覧" and s not in l4:
                    errors.append(f"{stage} {flow} {no}：シナリオ {s} に手順書（L4）が無い")
            tlist = [t for t in (r[8] or "").split("・") if t]
            tlist = [t for t in tlist if t not in unselected]
            if not tlist and stage != "業務一覧":
                errors.append(f"{stage} {flow} {no}：実施するテストが1つも無い")
            # 通すシナリオのどれにも、この行の実施するテストが付くこと（2026-11-30 業務パターンとシナリオの対応表と揃える）
            lack = sorted(set(ids) - {t.split("/")[0] for t in tlist})
            if tlist and lack and stage != "業務一覧":
                errors.append(f"{stage} {flow} {no}：通すシナリオ {lack} に、この行の実施するテストが無い")
            for t in tlist:
                s, _, tid = t.partition("/")
                if not tid:
                    continue
                if s not in l4_text and s in l4:
                    l4_text[s] = l4[s].read_text(encoding="utf-8")
                if not re.search(rf"(?<![A-Za-z0-9]){re.escape(tid)}(?![0-9])", l4_text.get(s, "")):
                    errors.append(f"{stage} {flow} {no}：テスト {t} が手順書（L4）に書かれていない")
            tests = "・".join(tlist)
            basis = basis_text(r, texts, errors)
            ref = f"{flow} {r[3]}"
            if stage == "分かれ道":
                m = re.search(r"→ (.+?@R\d+)", r[5] or "")
                ref += f" → {m.group(1)}" if m else ""
            ck = ("ご確認（テストする行）", stage, ref)
            if ck in texts:
                USED.add(ck)
                check = "ご確認ください"
                note = texts[ck]
                qk = ("ご確認の問い", stage, ref)
        else:
            judged = "対象外"
            if r[10] not in CAT:
                errors.append(f"{stage} {flow} {no}：知らない対象外の区分「{r[10]}」")
                cat = r[10]
            else:
                cat = CAT[r[10]][0]
            key = ("対象外の理由", r[10], r[11])
            if key in texts:
                USED.add(key)
                why = texts[key]
            elif r[10] in DEFAULT_REASON:
                why = DEFAULT_REASON[r[10]]
            else:
                errors.append(f"{stage} {flow} {no}：対象外の理由の書き直しが無い（区分 {r[10]}・元の文：{(r[11] or '')[:60]}）")
                why = r[11]
            check = "ご確認ください" if cat in CHECK_CATS else ""
            qk = ("ご確認の問い", r[10], r[11])
        row = [file_name, sheet, stage, no, content, judged, scen, tests, basis, cat, why, check]
        if verdict == "通る" and check:
            CONFIRM_NOTE[tuple(row[:5])] = note
        if check and stage in SHOWN:
            if qk in texts:
                USED.add(qk)
                CONFIRM_Q[tuple(row[:5])] = texts[qk]
            else:
                errors.append(f"{stage} {flow} {no}：ご確認の行に、ご確認いただきたいこと（お客様向けの文.tsv の種類「ご確認の問い」・区分「{qk[1]}」・元の文「{(qk[2] or '')[:60]}」）が無い")
        for h, v in zip(HEAD, row):
            if h == "内容":
                if "@R" in v:
                    errors.append(f"{stage} {flow} {no}：内容に R番号が残る")
                continue
            hit = internal_words(v)
            if hit:
                errors.append(f"{stage} {flow} {no}：「{h}」に社内向けの言葉 {hit}（{v[:70]}）")
        grp = 0 if stage == "業務一覧" else (2 if stage == "画面マトリクス" else 1)
        raw_key[id(row)] = (stage, flow, r[4] or "", r[3] or "", r[5] or "")
        out.append(((grp, flow if grp == 1 else "", order[stage], r[0]), row, [s for s in SID.findall(r[7] or "")] if verdict == "通る" and stage != "業務一覧" else []))
    for k in texts:
        if k not in USED:
            errors.append(f"お客様向けの文.tsv の「{k[2][:50]}」が、どの行にも使われない（元の文が変わった）")
    out.sort(key=lambda x: x[0])
    out = [x for x in out if x[1][2] in SHOWN]
    linked = Counter(s for _, _, ss in out for s in set(ss))
    scen_rows = []
    docs = doc_titles()
    for sid in sorted(titles, key=lambda s: (folder[s], s)):
        p = l4.get(sid)
        if not p:
            errors.append(f"シナリオ {sid} に手順書（L4）が無い")
        rel = str(p.relative_to(US)) if p else ""
        src = l4_sources(p.read_text(encoding="utf-8"), docs) if p else []
        scen_rows.append([sid, titles[sid], folder[sid], linked.get(sid, 0), rel, "\n".join(src)])
    ext, ext_errors = xl.rows(titles, docs, lambda n: fx.md_source(n)[1])
    EXT_ROWS[:] = ext
    errors += ext_errors
    for r in ext:
        for i, h in enumerate(EXT_HEAD):
            hit = internal_words(r[i])
            if hit:
                errors.append(f"外部連携の対応表「{r[1][:30]}」：「{h}」に社内向けの言葉 {hit}")
    link = rb.Relink(titles)
    LINK[:] = [link]
    errors += [f"業務シナリオ：{e}" for e in link.errors]
    for _, row, _ in out:
        if row[5] != "テストする":
            continue
        fx_ = link.fixes("対応表", raw_key[id(row)][0], raw_key[id(row)][1], raw_key[id(row)][2], raw_key[id(row)][3], row[4])
        if fx_:
            row[7] = "・".join(link.apply(fx_, row[7].split("・")))
        row[6], lost = link.of_tests(row[7].split("・"))
        errors += [f"{row[2]} {row[1]} {row[3]}：テスト {t} が業務シナリオにも入れないものにも無い" for t in lost]
    for r in EXT_ROWS:
        if r[3] == "テストする":
            r[4] = link.of_scenarios(SID.findall(r[4] or ""), link.fixes("外部連携の対応表", content=r[1]))
            if not r[4]:
                errors.append(f"外部連携の対応表「{r[1][:30]}」が業務シナリオに結び付かない")
    errors += [f"業務シナリオ：{e}" for e in link.errors if e.startswith("結び直し")] + link.unused_fixes()
    for r in link.list_rows():
        for v in r[2:]:
            hit = internal_words(v or "")
            if hit:
                errors.append(f"シナリオ一覧 {r[1]}：社内向けの言葉 {hit}（{(v or '')[:60]}）")
    ROW_KEYS[:] = [raw_key[id(x[1])] for x in out]
    if not errors:   # 道筋（業務パターンとシナリオの対応表）・シナリオ一覧と合うこと（2026-12-01）。シナリオ一覧のパターンは対応表の行から作る
        rl = route_link.Link([x[1] for x in out], ROW_KEYS, link)
        ROUTES[:] = [rl]
        errors += rl.check()
        mx = cm.Matrix(link)
        MATRIX[:] = [mx]
        errors += mx.check([x[1] for x in out], ROW_KEYS, internal_words)
        link.pat = {} if rl.errors else {r["ID"]: rl.patterns(r["ID"]) for r in link.rows}
    return [x[1] for x in out], scen_rows, errors


def confirm_items(rows):
    """ご確認のシートの行：同じシートで同じ問いの要素を1行にまとめる（2026-11-30 依頼者「何を確認すればいいのかわかりませんでした」）"""
    groups = {}
    for r in rows:
        if not r[11]:
            continue
        q = CONFIRM_Q[tuple(r[:5])]
        how = r[10] if r[5] == "対象外" else f"{TESTED_CHECK.replace('もの', '')}。{CONFIRM_NOTE[tuple(r[:5])]}"
        g = groups.setdefault((r[0], r[1], q), {"no": [], "text": [], "how": []})
        for k, v in (("no", r[3]), ("text", r[4]), ("how", how)):
            if v not in g[k]:
                g[k].append(v)
    return [[f, s, "・".join(g["no"]), "\n".join(g["text"]), "\n".join(g["how"]), q] for (f, s, q), g in groups.items()]


COND = []   # 「シナリオの条件」の行（scenario_conditions.py）


def conditions(rows, errors):
    """「シナリオの条件」の行を作り、対応表の「テスト」の列のIDが、どれもこのシートで引けることを確かめる"""
    c = sc.Conditions(scenario_titles()[0], internal_words)
    COND[:] = c.build()
    errors += c.errors
    have = {t for r in COND for t in r[4].split("・")}
    errors += MATRIX[0].check_conditions(have)
    for r in rows:
        for x in (r[7] or "").split("・"):
            if x and x not in have:
                errors.append(f"{r[1]} {r[2]} {r[3]}：テスト {x} が「シナリオの条件」のシートに無い")
    # 試験の環境で作れない条件（網羅マトリクス/流せないテスト.tsv）は、確かめには使い、お客様の資料には出さない
    # （2026-12-02 依頼者「Aで進めて」。行わない条件は別のシートにも出さない決まり 11/20・11/25 と同じ）
    COND[:] = [r for r in COND if r[4] != sc.CANT]


def report(rows, scen_rows, errors):
    c = Counter((r[2], r[5]) for r in rows)
    for s in SHOWN:
        print(f"{s}: テストする{c[(s, 'テストする')]}・対象外{c[(s, '対象外')]}")
    print(f"行 {len(rows)}・ご確認 {sum(1 for r in rows if r[11])}・シナリオ {len(LINK[0].rows) if LINK else 0}・手順 {len(scen_rows)}（業務フローに結び付かない {sum(1 for r in scen_rows if not r[3])}）・外部連携 {len(EXT_ROWS)}行・シナリオの条件 {len(COND)}行")
    for e in errors[:60]:
        print("NG", e)
    print("OK" if not errors else f"NG {len(errors)}件")


def cmd_xlsx(path, rows, scen_rows):
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    head = PatternFill("solid", fgColor="DDEBF7")
    wrap = Alignment(wrap_text=True, vertical="top")
    wb = Workbook()

    def table(ws, header, body, widths, freeze="A2"):
        ws.append(header)
        for cell in ws[ws.max_row]:
            cell.fill = head
            cell.font = Font(bold=True)
        top = ws.max_row
        for r in body:
            ws.append(r)
        for i, w in enumerate(widths, 1):
            ws.column_dimensions[get_column_letter(i)].width = w
        for r in ws.iter_rows(min_row=top):
            for cell in r:
                cell.alignment = wrap
        if freeze:
            ws.freeze_panes = freeze
            ws.auto_filter.ref = f"A{top}:{get_column_letter(len(header))}{ws.max_row}"

    total = len(rows)
    tested = sum(1 for r in rows if r[5] == "テストする")
    excluded = total - tested
    checks = sum(1 for r in rows if r[11])
    link, mx = LINK[0], MATRIX[0]
    no_flow = link.unlinked({r[0]: r[5] for r in scen_rows})
    procs = link.proc_rows(scen_rows)
    outs = sum(1 for r in procs if r[2] == rb.OUT)
    cats = Counter(r[9] for r in rows if r[5] == "対象外")
    areas = list(dict.fromkeys(r["領域"] for r in csv.DictReader(open(US / "業務シナリオ" / "領域.tsv", encoding="utf-8"), delimiter="\t")))
    made = [a for a in areas if (US / "業務シナリオ" / "テストケース" / f"{a}.tsv").exists()]  # テストケースを作った領域（担当者の一覧などのファイルは数えない）
    ws = wb.active
    ws.title = "説明"
    lines = [
        ["業務フローとシナリオテストの対応表"],
        [],
        ["この資料について", "業務フローの Excel にある要素を1つずつ取り出し、それぞれをシナリオテストのどのシナリオ・テストで確かめるかを示した資料です。"
         "シナリオテストが業務フローに沿って抜け漏れなく作られていることを、要素ごとに確かめられるようにしています。"],
        ["元にした資料", f"業務フロー：{FILE_NAME['在庫']}、{FILE_NAME['02']}\nシナリオの手順と期待する結果：基本設計仕様書（設計書に定めの無いところは、"
         "業務フローや画面の案内で補ったものがあります）"],
        ["照らし合わせた要素", "パターン：各シートの業務フローパターンの表と図の流れ\n工程：各シートの作業の行（＃ の付いた作業と、図にあって ＃ の無い作業）\n"
         "分かれ道：判断の図形から出る矢印1本ずつ\n条件の文：「〜の場合」など、流れが分かれる条件を書いた文"],
        ["照らし合わせ方", "業務フローの Excel から要素を全部取り出し、1つずつシナリオとテストに結び付けました。シナリオで確かめないものは、理由を付けて「対象外」にしています。"
         "取り出しと結び付けは道具で行い、結び付いていない要素が1つでも残ると、この資料を作れないようにしています。"],
        ["(tobe) のあるシート", "(tobe) のあるシートの組は、どちらか一方のシートだけを元にしました。もう一方のシートの要素は載せていません。\n"
         "・店頭買取：(tobe) の無い方（3行目の注記「※tobeではなくこちらを新フローとして記載しています。」）\n"
         "・商品登録・編集：(tobe) の方（(tobe) の無い方の3行目の注記「※商品登録・編集 (tobe)シートに4.6.7の業務について在庫に関するtobeを記載」。"
         "(tobe) は全パターンを含み、9 スタン落ちが増えます）\n"
         "・在庫管理：(tobe) の無い方（3行目の注記「※asis→tobeの形式ではなく、新規に業務フローを起こしている（このファイルを新業務に修正）。」）\n"
         "・通販受注管理：(tobe) の無い方（3行目の注記「※すでにあるtobeで問題ないので変更なし」。(tobe) の方はパターンが2つだけです）\n"
         "「商品登録・編集 (tobe)」の図の asis（現状）の区間にある 4-6 部門更新は、現状の業務で使う部門更新CSV登録を確かめるため、テストしています。"],
        ["結果", f"要素 {total} 件のうち、テストする {tested} 件・対象外 {excluded} 件・抜け 0 件です。"],
        ["シナリオ", f"シナリオ（{len(link.rows)} 本）は、一連の業務の単位です。1本が、業務の始まり（登録・注文・申込など）から、途中の作業、外部との連携を経て、"
         "結果をお客様か次の担当が確かめるところまでを通ります。"],
        ["手順とテスト", f"シナリオは、1つ以上の手順（{len(procs)} 本。UPM-01 など）でできています。テストは、手順の中の条件の組み合わせ1通り（UPM-01/T01 など）と、例外の確かめ（UPM-01/E1 など）です。"
         "組み合わせ表の無い手順は、テストの欄に手順のIDだけを載せています（手順と、条件違い・例外の確かめを含みます）。手順とシナリオの対応は「シナリオの手順」のシートにあります。"
         + (f"手順のうち {outs} 本は、障害のあとの回復・同時に動く処理の競り合い・1つの画面だけの確かめなどで、業務の流れに入りません（「{rb.OUT}」）。" if outs else "")],
        ["シナリオの条件", f"シナリオごとに、どの条件を変えて試すかを載せました（{len(COND)} 行）。「変える条件」は、値を変えて試す条件（支払方法・配送方法など）の名前か、"
         f"「{sc.BASE}」「{sc.EXC}」（止まる・失敗するときの確かめ）「{sc.VAR}」（条件を1つ変えた確かめ）です。対応表の「テスト」のIDは、このシートの「テスト」の列で引けます。"
         f"「テスト」が「{sc.IT}」の行は、同じ確かめを結合テストで行うため、シナリオテストでは行いません（{sum(1 for r in COND if r[4] == sc.IT)} 行）。"
         "1つのテストは、条件の値を1つずつ選んだ組み合わせなので、同じテストのIDが複数の行に出ます。"],
        ["条件×テスト", f"業務ごとに、業務条件の値（{mx.values} 件）を、どのテスト（{len(mx.tests)} 件）で通すかを〇で示しました（{len(mx.sheets)} 枚）。〇が1つも無い値は0件です。"
         "対応表の「シナリオでの確かめ方」に「業務条件「…」」とある行は、同じ言葉の列に、その行のテストの〇があります（例外のテストを除く）。"
         "例外のテスト（E1 など）は、その例外で変わる値だけに〇を付けました。変わる値の無い例外は、行を載せていません（「シナリオの条件」のシートにあります）。"
         "シナリオID・テストのIDは、対応表・シナリオ一覧・シナリオの条件と同じです。1つのテストが、2つ以上の業務のシートに出ることがあります。"
         f"業務フローの業務の条件（{len(mx.sheets) - len(cm.NO_FLOW)} 業務）と、店舗のレジでの販売（スマレジ連携）の条件の表なので、会員・分析・記事サイトなどのテストは出ません。"
         "それらの条件は「シナリオの条件」のシートにあります。"
         "「シナリオの条件」は手順ごとの条件の言葉、「条件×テスト」は業務ごとの条件の言葉なので、同じ条件でも書き方が違うことがあります（テストのIDで引けます）。"],
        [CHECK_SHEET, f"弊社の判断で扱いを決めた {len(confirm_items(rows))} 件（業務フローの要素 {checks} 行）を「{CHECK_SHEET}」のシートに載せました。"
         "1行が1つの論点です。「弊社の扱い」に、シナリオテストで確かめないことか、業務フローと違う手順で確かめることと、その理由を書いています。"
         "「ご確認いただきたいこと」に、お答えいただきたいことを書いています。弊社の扱いのままでよい行は、お知らせいただかなくて結構です。"
         "扱いを変える必要がある行だけ、お知らせください。"],
        [EXT_SHEET, f"外部のシステム・サービス・機器との連携を、連携の内容1つずつ取り出し（{len(EXT_ROWS)} 件）、どのシナリオで確かめるかを示しました"
         f"（テストする {sum(1 for r in EXT_ROWS if r[3] == 'テストする')} 件・対象外 {sum(1 for r in EXT_ROWS if r[3] == '対象外')} 件）。"
         "業務フローに出てこない連携は、基本設計仕様書から取り出しています。"
         "連携先のシステム・機器の側の画面の見え方は、原則として合否に入れず、ECサイト・管理画面が送る・受ける値と、その結果で合否を付けます"
         "（アクセス解析は、GA4 へ値を渡すところまで）。"],
        ["対応表に結び付かないシナリオ", f"シナリオ {len(link.rows)} 本のうち {len(no_flow)} 本は、業務フローの図が無い業務（会員管理・分析など）や、"
         "毎日・毎月の処理・例外の処理など、業務フローの要素にも外部連携にも結び付かないシナリオです。主に基本設計仕様書から作りました。"
         "シナリオの根拠に業務フローも使ったものは、その業務フローも載せています（「対応表に結び付かないシナリオ」のシート）。"],
        [],
        # ご覧いただく範囲（2026-12-02 依頼者「１〜３よい」：お客様への案内文の【3】〜【5】を説明のシートにも出す）
        ["ご覧いただく範囲", "中身"],
        ["ご覧いただかなくてよいもの",
         "・「テスト」の列と、UPM-01/T01 などのテストのID：弊社が手順書とテストケースを引くための番号です\n"
         "・「シナリオの手順」のシート：同じく、番号を引くための一覧です\n"
         f"・「対応表」の対象外のうち「{CAT['見出し（作業ではない）'][0]}」{cats[CAT['見出し（作業ではない）'][0]]} 件と"
         f"「{CAT['分かれ道でない（説明・注記）'][0]}」{cats[CAT['分かれ道でない（説明・注記）'][0]]} 件：作業ではありません\n"
         f"・「対応表」の対象外のうち「{CAT['システムを触らない'][0]}」{cats[CAT['システムを触らない'][0]]} 件：現物の作業・紙・電話や、別のツールでの作業です。"
         "システムを操作するものが混ざっていれば、お知らせください\n"
         f"・「シナリオの条件」のシート（{len(COND)} 行）：全部の行をご覧いただく必要はありません。気になるシナリオだけ絞り込んで、条件に不足が無いかをご覧ください\n"
         f"・「条件×テスト」のシート（{len(mx.sheets)} 枚）：全部をご覧いただく必要はありません。気になる業務のシートだけ、業務条件の値ごとに通すテストがあるかをご覧ください"],
        ["まだ対応していないもの",
         ("・テストケース（操作の手順・試験データ・合格の基準）：この資料には載っていません。全部の領域の分を作成済みで、シナリオを合意いただいたあとにお出しします"
            if made and len(made) == len(areas) else
            "・テストケース（操作の手順・試験データ・合格の基準）：シナリオを合意いただいたあとに作ります。この資料には載っていません"
            + (f"（作成済みは、領域「{'」「'.join(made)}」の分だけです）" if made else "")) + "\n"
         "・シナリオテストの実施と結果：これからです\n"
         f"・「シナリオの条件」で「{sc.IT}」の {sum(1 for r in COND if r[4] == sc.IT)} 行：シナリオテストでは行わず、結合テストで確かめます"],
        ["この資料に入れていないもの",
         "・業務フローの Excel の「業務一覧」シートと「業務フロー画面マトリクス」シート\n"
         "・(tobe) のあるシートの組のうち、元にしなかった方のシート（上の「(tobe) のあるシート」の行）\n"
         "・非機能のテスト（性能・負荷、サーバーの障害からの復旧、脆弱性の検査など）、データ移行、現行システムとの比較"],
        [],
        ["シート", "中身"],
        ["対応表", "業務フローの要素1つずつの判定（テストする・対象外）、通すシナリオ・テスト、シナリオでの確かめ方、対象外の理由"],
        [CHECK_SHEET, "弊社の判断で対象外にした要素と、業務フローと違う手順で確かめる要素"],
        [EXT_SHEET, "外部のシステム・サービス・機器との連携の内容と、通すシナリオ、対象外の理由"],
        ["シナリオ一覧", "全部のシナリオ（一連の業務の単位）と、始まりの作業・途中の作業・連携・フロントや次の担当での確認・終わりの状態。"
         "「業務フローのパターン」は、対応表でそのシナリオが出る行のパターンです。パターンの流れを通さず、途中の工程だけを確かめるものは「（＃ だけ）」（対応表の工程・条件の文の行の ＃）を添えました（空の行は、業務フローの要素に結び付かないシナリオ）"],
        ["シナリオの条件", "シナリオごとに、変える条件とその値・例外・条件違いと、それを試すテスト。1行が、条件の値1つ・例外1つ・条件違い1つです"],
        ["シナリオの手順", "手順と、その手順を使うシナリオ"],
        [f"条件×テスト（業務の名前） {len(mx.sheets)}枚", "業務条件の値（列）を、どのテスト（行）で通すかを〇で示した表です。列は、上から 分類（数量・金額・決済・キャンセルなど）→ 業務条件 → 値。"
         "いちばん下の「〇の数」が、その値を通すテストの数です"],
        ["対応表に結び付かないシナリオ", "業務フローの要素にも外部連携にも結び付かないシナリオと、元にした基本設計仕様書（と業務フロー）"],
        [],
        ["対応表の列", "中身"],
        ["業務フローのファイル・シート", "要素のある業務フローの Excel のファイルとシート"],
        ["要素の種類", "パターン・工程・分かれ道・条件の文"],
        ["＃・判断", "パターンはパターンの ＃、工程は ＃、分かれ道は判断の名前、条件の文はその文のある工程の ＃ と作業概要"],
        ["内容", "業務フローに書かれている文（工程は「作業概要｜作業内容」、分かれ道は「判断 → 行き先（＃・担当）」）。条件の文は業務フローの文をそのまま載せ、"
         "その文のある工程は「＃・判断」の列にあります"],
        ["判定", "テストする：その要素をシナリオのテストで確かめる。対象外：シナリオで確かめない（理由は「対象外の理由」）"],
        ["通すシナリオ・テスト", "その要素を確かめるシナリオと、テスト（手順のID/T01 など）"],
        ["シナリオでの確かめ方", "シナリオのどの操作・どの条件で、その要素を確かめるか。工程の行は、手順の文から、その作業に当たるところを"
         "抜き書きしたもの（手順のID「…」。前後を省いたところは …）"],
    ]
    # 対象外の区分の説明（集計のシートを外したので説明のシートに出す。2026-11-30 依頼者「おすすめで」）。使っている区分だけ、行の多い順
    expl = {v[0]: v[1] for v in CAT.values()}
    lines += [[], ["対象外の区分", "説明"]] + [[c, expl[c]] for c, _ in Counter(r[9] for r in rows if r[5] == "対象外").most_common()]
    items = confirm_items(rows)
    if not items:  # ご確認の行が無いときは、ご確認のシートと説明の行を出さない（2026-11-30 依頼者「設計書に記載がない場合は対象外にして」で0行になった）
        lines = [ln for ln in lines if not ln or ln[0] != CHECK_SHEET]
    for ln in lines:
        ws.append(ln)
    ws["A1"].font = Font(bold=True, size=14)
    for r in ws.iter_rows():
        for cell in r:
            cell.alignment = wrap
    for rr in [i for i, ln in enumerate(lines, 1) if ln and ln[0] in ("ご覧いただく範囲", "シート", "対応表の列", "対象外の区分")]:
        for cell in ws[rr]:
            cell.fill = head
            cell.font = Font(bold=True)
    ws.column_dimensions["A"].width = 28
    ws.column_dimensions["B"].width = 110

    ws = wb.create_sheet("対応表")
    widths = [26, 20, 10, 22, 50, 10, 40, 34, 60, 22, 60, 12]
    if items:
        table(ws, HEAD, rows, widths, freeze="F2")
        ws = wb.create_sheet(CHECK_SHEET)
        table(ws, ["業務フローのファイル", "シート", "＃・判断", "業務フローの記載", "弊社の扱い", "ご確認いただきたいこと"], items,
              [26, 20, 24, 50, 60, 60])
    else:  # ご確認の列が空になるので出さない（空の列を出さない決まり）
        table(ws, HEAD[:-1], [r[:-1] for r in rows], widths[:-1], freeze="F2")

    ws = wb.create_sheet(EXT_SHEET)
    table(ws, EXT_HEAD, EXT_ROWS, [24, 56, 44, 10, 70, 50], freeze="C2")

    ws = wb.create_sheet("シナリオ一覧")
    # 結び付く業務フローの要素の数の列は出さない（2026-12-01 依頼者「不要です」）。1行＝一連の業務（2026-12-01 依頼者「１よい」）
    table(ws, ["領域", "シナリオID", "シナリオ（始まり → 終わり）", "業務フローのパターン", "始まりの作業", "途中の作業", "連携", "フロント・次の担当での確認", "終わりの状態"],
          link.list_rows(), [14, 11, 46, 34, 38, 40, 36, 46, 36], freeze="D2")
    ws = wb.create_sheet("シナリオの条件")
    table(ws, sc.HEAD, COND, [48, 46, 30, 76, 44], freeze="C2")
    ws = wb.create_sheet("シナリオの手順")
    table(ws, ["手順のID", "手順", "シナリオID"], procs, [10, 80, 26])

    ws = wb.create_sheet("対応表に結び付かないシナリオ")
    table(ws, ["シナリオID", "シナリオ", "領域", "元にした資料（基本設計仕様書・業務フロー）"], no_flow, [11, 70, 18, 48])
    mx.write(wb, scenario_titles()[0], rb.OUT)
    wb.save(path)
    print(f"{path} を作った（条件×テスト {len(mx.sheets)}枚・{len(mx.tests)}テスト・{mx.values}値。対応表 {total}行・ご確認 {checks}行・シナリオ {len(link.rows)}本・手順 {len(procs)}本）")


def main():
    if len(sys.argv) < 2 or sys.argv[1] not in ("check", "xlsx"):
        sys.exit(__doc__)
    rows, scen_rows, errors = build()
    if not errors:
        conditions(rows, errors)
    report(rows, scen_rows, errors)
    if sys.argv[1] == "xlsx":
        if len(sys.argv) < 3:
            sys.exit(__doc__)
        if errors:
            print("止まる条件に当たったので Excel は書かない")
        else:
            cmd_xlsx(sys.argv[2], rows, scen_rows)
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
