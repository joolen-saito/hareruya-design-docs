#!/usr/bin/env python3
"""
結合試験項目表（Google Drive の Excel をダウンロードしたもの）の「テストケース」シートへ、
E2E の判定（integration_test/casegen/all_test_cases.tsv の 実施者・実施日・実施結果）を写すための更新分を作る。

  python3 e2e/tools/sheet_update.py ~/Downloads/結合試験項目表.xlsx [--out <出力フォルダ>]

シートは書き換えない。出力（既定は e2e/.runs/sheet_update_<日時>/）:
  更新分.tsv        … 書き込む行だけ（シートの行番号・テストID・区分・実施者・実施日・実施結果・いまのシートの値）
  貼り付け用_I-K.tsv … シートの I2:K<最終行> にそのまま貼る3列（実施者・実施日・実施結果）。
                       人の記入は残し、E2E の行だけ新しい値にしたもの。ヘッダなし、シートと同じ行順
  人の記入あり.tsv   … 人（E2E 以外）が記入済みで、E2E にも結果がある行。上書きしない。確認用
  反映済み.xlsx      … 元の Excel の写しに更新分を書き込み、書き込んだセルの背景をオレンジにしたもの
                       （--xlsx-out で置き場所を変えられる。元の Excel は書き換えない）

区分:
  新規     シートの3列が空で、E2E の判定がある
  結果     シートが E2E の行で、実施結果が変わる
  日付     シートが E2E の行で、実施結果は同じで実施日だけ新しい
人の記入（実施者が E2E（Playwright）でない、または人の名前を含む）は決して書き換えない。
"""
import argparse
import csv
import datetime
import os
import sys
from pathlib import Path

import openpyxl
from openpyxl.styles import PatternFill

ROOT = Path(__file__).resolve().parents[2]
LIST = ROOT / "integration_test/casegen/all_test_cases.tsv"
E2E = "E2E（Playwright）"
E2E_NAMES = {E2E, "Playwright"}
# 依頼者 2026-11-13「実施者は E2E (Playwright) じゃなくて栗野にしてほしい。今までの自分が対応した分も全て」: 書く名前は E2E_SHEET_WRITER（既定は E2E）。
# その名前の行は、これまでにこの道具が書いたテストID（.runs/sheet_update_*/直接更新用.tsv）のときだけ自分の行とみなす（栗野さんが手で書いた行は上書きしない）
import os as _os, glob as _glob
WRITER = _os.environ.get("E2E_SHEET_WRITER", E2E)
HIST = set()
for _f in _glob.glob(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", ".runs", "sheet_update_*", "直接更新用.tsv")):
    for _l in open(_f, encoding="utf-8"):
        _p = _l.split("\t")
        if len(_p) > 1 and _p[1].startswith("IT-"): HIST.add(_p[1])


def fmt_date(v) -> str:
    if isinstance(v, (datetime.datetime, datetime.date)):
        return v.strftime("%Y-%m-%d")
    return "" if v is None else str(v).strip()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("xlsx")
    ap.add_argument("--out")
    ap.add_argument("--xlsx-out", help="更新分を書き込んだ Excel の写しの置き場所（既定は出力フォルダの 反映済み.xlsx）")
    ap.add_argument("--no-xlsx", action="store_true", help="Excel の写しを作らない")
    ap.add_argument("--only", help="このファイルに並べたテストID（1行1つ）の行だけを更新分にする（例: 開発環境で判定し終えたケース）")
    ap.add_argument("--dev-evidence", help="開発環境のエビデンスのフォルダ（evidence_dev）。与えると、--only のケースの実施日・実施結果を"
                    "判定の一覧ではなく、そのフォルダの results.tsv（一覧のテストID・実施日時・結果）から取る（2026-11-10）")
    a = ap.parse_args()

    wb = openpyxl.load_workbook(a.xlsx, read_only=True, data_only=True)
    ws = wb["テストケース"]
    header = next(ws.iter_rows(min_row=1, max_row=1, values_only=True))
    need = ["テストID", "実施者", "実施日", "実施結果"]
    col = {h: header.index(h) for h in need}
    if [header[8], header[9], header[10]] != ["実施者", "実施日", "実施結果"]:
        print(f"シートの I〜K 列が 実施者・実施日・実施結果 でない（{header[8:11]}）。貼り付け用は作らない", file=sys.stderr)

    dcol = {}  # 行番号 → いまの D 列（検証方法）
    lcol = {}  # 行番号 → いまの L 列（備考）
    sheet = []  # (行番号, テストID, 実施者, 実施日, 実施結果)
    for i, r in enumerate(ws.iter_rows(min_row=2, values_only=True), start=2):
        tid = r[col["テストID"]]
        if not tid:
            continue
        dcol[i] = "" if r[3] is None else str(r[3])
        lcol[i] = "" if len(r) < 12 or r[11] is None else str(r[11])
        sheet.append((i, str(tid).strip(), (r[col["実施者"]] or "").strip() if isinstance(r[col["実施者"]], str) else (r[col["実施者"]] or ""),
                      fmt_date(r[col["実施日"]]), (r[col["実施結果"]] or "")))

    with open(LIST, newline="") as f:
        rows = list(csv.reader(f, delimiter="\t"))
    h = rows[0]
    ix = {k: h.index(k) for k in need}
    ours = {r[ix["テストID"]]: (r[ix["実施者"]], r[ix["実施日"]], r[ix["実施結果"]]) for r in rows[1:]}
    notes = {}  # 一覧のテストID → L 列（備考）に書く一文
    ledger = {}
    if a.dev_evidence:
        # 開発環境の結果で上書きする（項目表に書くのは開発環境で実施した結果。手元の環境の判定は書かない）
        import glob
        for f in glob.glob(str(Path(a.dev_evidence) / "*" / "results.tsv")):
            with open(f, newline="", encoding="utf-8") as fh:
                for r in csv.DictReader(fh, delimiter="\t"):
                    sid = r.get("一覧のテストID") or r["テストID"]
                    if r["結果"] in ("合格", "不合格") and r.get("実施日時"):
                        ours[sid] = (E2E, r["実施日時"][:10], r["結果"])
        # PM・NG見直しの判定（review/dev_judgements.tsv: 一覧のテストID・結果（合格/不合格/実施不可）・備考）で結果を上書きし、備考を L 列へ
        jf = Path(a.dev_evidence).parent / "review" / "dev_judgements.tsv"
        ledger = {}
        lf = Path(a.dev_evidence).parent / "review" / "backlog_e2e_ledger.tsv"
        if lf.exists():
            for line in lf.read_text(encoding="utf-8").splitlines()[1:]:
                c = line.split("\t")
                if len(c) >= 2 and c[1].startswith("ECCUBE_"):
                    ledger[c[0]] = c[1]
        if jf.exists():
            with open(jf, newline="", encoding="utf-8") as fh:
                for r in csv.DictReader(fh, delimiter="\t"):
                    sid = r["一覧のテストID"]
                    if sid in ours and ours[sid][0] == E2E:
                        ours[sid] = (E2E, ours[sid][1], r["結果"])
                        notes[sid] = r.get("備考", "")
                        # 起票した課題（review/backlog_e2e_ledger.tsv: E2E のテストID・課題キー）があれば、備考にリンクを足す（依頼者 2026-11-11）
                        key = ledger.get(r.get("正本のテストID", "")) or ledger.get(sid)
                        if r["結果"] == "不合格" and key:
                            notes[sid] = f"{notes[sid]}（Backlog {key} https://joolen.backlog.com/view/{key}）".lstrip()

    # 依頼者 2026-11-17「e2eで不具合だった場合、かならず備考欄に原因を記載」: 不合格の行の L 列に、エビデンスの「実際の状態」（何がどう違ったか）を必ず入れる。
    # いまの備考（読み替えなど）は残して後ろに足す。過去に書いた栗野さんの不合格の行（備考に原因が無いもの）も同じく足す。
    CAUSE = "【不合格の内容】"
    _idmap = {}
    _mp = ROOT / "integration_test/casegen/all_test_cases_id_map.tsv"
    if _mp.exists():
        _idmap = {r["一覧のテストID"]: r["cases/のテストID"] for r in csv.DictReader(open(_mp, encoding="utf-8"), delimiter="\t")}
    def cause(sid: str) -> str:
        if not a.dev_evidence:
            return ""
        import json
        e = _idmap.get(sid, sid)
        f = Path(a.dev_evidence) / "-".join(e.split("-")[1:3]) / e / "result.json"
        try:
            d = json.load(open(f, encoding="utf-8"))
        except Exception:
            return ""
        if d.get("結果") != "不合格":
            return ""
        t = (d.get("実際の状態") or "").strip().replace("\n", " ")
        return plain_cause(f"{CAUSE}{t[:400]}") if t else ""
    def with_cause(sid: str, base: str) -> str:
        if CAUSE in base:
            base = plain_cause(base)
        c = cause(sid)
        if c and CAUSE not in base:
            base = f"{base}\n{c}" if base.strip() else c
        # 起票した課題があれば、備考に課題のリンクを足す（依頼者 2026-11-17「原因を書くのと Backlog へのリンクを書くのがいい」）
        key = ledger.get(_idmap.get(sid, sid)) or ledger.get(sid)
        if key and key not in base:
            base = f"{base}\n（Backlog {key} https://joolen.backlog.com/view/{key}）" if base.strip() else f"（Backlog {key} https://joolen.backlog.com/view/{key}）"
        return base

    missing = [t for _, t, *_ in sheet if t not in ours]
    if missing:
        print(f"一覧に無いテストIDがシートに {len(missing)} 件ある（例 {missing[:3]}）。一覧とシートの版が違う。止める", file=sys.stderr)
        return 1

    only = None
    if a.only:
        only = {l.strip() for l in open(a.only) if l.strip().startswith("IT-")}
    updates, people, paste = [], [], []
    for i, tid, who, day, res in sheet:
        o = ours[tid]
        if only is not None and tid not in only:
            paste.append((who, day, res))
            continue
        new = (who, day, res)
        if o[0] == E2E:
            if (who, day, res) == ("", "", ""):
                updates.append((i, tid, "新規", *o, who, day, res)); new = o
            elif who in E2E_NAMES or (who == WRITER and tid in HIST):
                if res != o[2]:
                    updates.append((i, tid, "結果", *o, who, day, res)); new = o
                elif day < o[1]:
                    updates.append((i, tid, "日付", *o, who, day, res)); new = o
            else:
                people.append((i, tid, who, day, res, *o))
        paste.append(new)

    # 不合格の行の備考に原因を足す（更新する行は新しい結果で、過去の栗野さんの不合格の行はいまの結果で）
    upd_tid = {u[1] for u in updates}
    for u in updates:
        if u[5] == "不合格":
            cur, add = lcol.get(u[0], "").strip(), notes.get(u[1], "").strip()
            base = cur if not add or add in cur else (f"{cur}\n{add}" if cur else add)
            notes[u[1]] = with_cause(u[1], base)
    past = 0
    for i, tid, who, day, res in sheet:
        if tid in upd_tid or res != "不合格" or who != WRITER or tid not in HIST:
            continue
        n = with_cause(tid, lcol.get(i, ""))
        if n != lcol.get(i, ""):
            updates.append((i, tid, "備考", who, day, res, who, day, res)); notes[tid] = n; past += 1
    print(f"不合格の行の備考に原因を足す: 過去の行 {past} 件")

    out = Path(a.out) if a.out else ROOT / "e2e/.runs" / f"sheet_update_{datetime.datetime.now():%Y%m%d_%H%M}"
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "更新分.tsv", "w", newline="") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(["行", "テストID", "区分", "実施者", "実施日", "実施結果", "いまの実施者", "いまの実施日", "いまの実施結果"])
        w.writerows(updates)
    # シートを直接更新するための一覧（依頼者 2026-11-10: 色は付けない。D列 検証方法は「Playwright」、I列 実施者は「E2E（Playwright）」）
    with open(out / "直接更新用.tsv", "w", newline="") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(["行", "テストID", "D 検証方法", "I 実施者", "J 実施日", "K 実施結果", "L 備考"])
        for i, tid, _kind, who, day, res, *_ in sorted(updates):
            w.writerow([i, tid, "Playwright", WRITER, day, res, notes.get(tid, "")])
    with open(out / "人の記入あり.tsv", "w", newline="") as f:
        w = csv.writer(f, delimiter="\t")
        w.writerow(["行", "テストID", "シートの実施者", "シートの実施日", "シートの実施結果", "E2Eの実施者", "E2Eの実施日", "E2Eの実施結果"])
        w.writerows(people)
    with open(out / "貼り付け用_I-K.tsv", "w", newline="") as f:
        w = csv.writer(f, delimiter="\t", lineterminator="\n")
        w.writerows(paste)

    # 人の記入のある行をまたがない範囲（ブロック）に分けた貼り付け用。範囲の中の更新しない行は、いまの値（空か E2E）をそのまま書く
    human = {i for i, _, who, day, res in sheet if (who and who not in E2E_NAMES) or (not who and (day or res))}
    byrow = {s[0]: p for s, p in zip(sheet, paste)}
    blocks, cur = [], None
    for u in sorted(x[0] for x in updates):
        if cur and not any(r in human for r in range(cur[1] + 1, u)):
            cur[1] = u
        else:
            cur = [u, u]; blocks.append(cur)
    upd_rows = {u[0] for u in updates}
    with open(out / "ブロック貼り付け.txt", "w") as f:
        for n, (s, e) in enumerate(blocks, 1):
            f.write(f"===== {n}/{len(blocks)}  I{s}:K{e}（{e - s + 1} 行）\n")
            for r in range(s, e + 1):
                f.write("\t".join(byrow[r]) + "\n")
    # D 列（検証方法）も同じ範囲で。更新する行は「Playwright」、範囲の中のほかの行はいまの値のまま
    with open(out / "ブロック貼り付け_D.txt", "w") as f:
        for n, (s, e) in enumerate(blocks, 1):
            f.write(f"===== {n}/{len(blocks)}  D{s}:D{e}（{e - s + 1} 行）\n")
            for r in range(s, e + 1):
                f.write(("Playwright" if r in upd_rows else dcol.get(r, "")) + "\n")

    xlsx_out = None
    if not a.no_xlsx:
        xlsx_out = Path(a.xlsx_out) if a.xlsx_out else out / "反映済み.xlsx"
        write_xlsx(a.xlsx, xlsx_out, updates)

    from collections import Counter
    c = Counter(u[2] for u in updates)
    last = sheet[-1][0]
    print(f"出力: {out}")
    print(f"書き込む行 {len(updates)}（新規 {c['新規']}・結果が変わる {c['結果']}・日付だけ {c['日付']}）。人の記入があって上書きしない行 {len(people)}")
    print(f"貼り付け: シートの I2:K{last} を選び、貼り付け用_I-K.tsv の中身を貼る（{len(paste)} 行）")
    if xlsx_out:
        print(f"Excel の写し（書き込んだセルはオレンジ）: {xlsx_out}")
    return 0


# 2026-11-19 依頼者「備考の文言が曖昧なものは訂正して」: 機械の言い回し（「は＝ X を期待したのに対し、実際は「」」）を、読んで分かる言い方にする
import re as _re
def _exp_plain(e: str) -> str:
    e = e.strip()
    if e == "＝ true": return "そのとおりであること（真）"
    if e == "＝ false": return "当てはまらないこと（偽）"
    if e == "＝ []": return "空（0件）であること"
    if e == "≠ 「」": return "空ではないこと"
    m = _re.fullmatch(r"＝ (.+)", e)
    if m: return f"{m.group(1)}であること"
    m = _re.fullmatch(r"≠ (.+)", e)
    if m: return f"{m.group(1)}ではないこと"
    for op, tail in (("> ", "より大きいこと"), ("< ", "より小さいこと"), ("≧ ", "以上であること"), ("≦ ", "以下であること")):
        if e.startswith(op): return f"{e[len(op):]}{tail}"
    m = _re.fullmatch(r"(.+?) ?を含む", e)
    if m: return f"{m.group(1)}を含むこと"
    m = _re.fullmatch(r"(.+?) ?を含まない", e)
    if m: return f"{m.group(1)}を含まないこと"
    m = _re.fullmatch(r"(/.+/[a-z]*) ?に合う", e)
    if m: return f"パターン {m.group(1)} に一致すること"
    m = _re.fullmatch(r"(.+?) ?に合わない", e)
    if m: return f"{m.group(1)} に一致しないこと"
    if e == "表示されている": return "表示されていること"
    if e == "表示されていない": return "表示されていないこと"
    if e == "空（null）でない": return "値があること"
    if e == "空（null）": return "空であること"
    return f"{e}であること"
def _act_plain(a: str) -> str:
    a = a.strip()
    return {"「」": "空", "true": "そのとおり（真）", "false": "当てはまらない（偽）", "[]": "空（0件）"}.get(a, a)
def plain_cause(text: str) -> str:
    """【不合格の内容】の文を、「項目」 期待: … ／ 実際: … の形に直す（直せない文はそのまま）"""
    def seg(x: str) -> str:
        m = _re.fullmatch(r"「(.+?)」は(.*?)を期待したのに対し、実際は(.*)", x)
        return f"「{m.group(1)}」 期待: {_exp_plain(m.group(2))} ／ 実際: {_act_plain(m.group(3))}" if m else x
    out = []
    for line in text.split("\n"):
        if "【不合格の内容】" in line:
            head, _, body = line.partition("【不合格の内容】")
            body = _re.sub(r"https?://[A-Za-z0-9.-]+(:\d+)?", "", body)  # 共有の項目表に開発環境のホスト名・ポートは書かない（依頼者 2026-11-18）
            line = head + "【不合格の内容】" + "。".join(seg(x) for x in body.split("。"))
        out.append(line)
    return "\n".join(out)

ORANGE = PatternFill(fill_type="solid", start_color="FFFFC000", end_color="FFFFC000")


def write_xlsx(src: str, dst: Path, updates) -> None:
    """元の Excel を開き直し、テストケースのシートの I〜K 列へ更新分を書き、書いたセルをオレンジにして別名で保存する"""
    import warnings
    with warnings.catch_warnings():
        warnings.simplefilter("ignore")
        wb = openpyxl.load_workbook(src)
    ws = wb["テストケース"]
    for i, _tid, _kind, who, day, res, *_now in updates:
        vals = (who, datetime.datetime.strptime(day, "%Y-%m-%d") if day else None, res)
        for c, v in zip((9, 10, 11), vals):
            cell = ws.cell(row=i, column=c)
            if cell.value != v:
                cell.value = v
                if c == 10 and v is not None:
                    cell.number_format = "yyyy-mm-dd"
            cell.fill = ORANGE
    dst.parent.mkdir(parents=True, exist_ok=True)
    tmp = dst.with_name(dst.stem + ".tmp.xlsx")
    wb.save(tmp)
    os.replace(tmp, dst)


if __name__ == "__main__":
    sys.exit(main())
