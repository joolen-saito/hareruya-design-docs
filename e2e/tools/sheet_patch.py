#!/usr/bin/env python3
"""
結合試験項目表（Drive の .xlsx）の「テストケース」シートの、指定の行の D・I・J・K 列だけを書き換えた写しを作る。
ほかは1バイトも変えない（Excel を開き直して保存すると、Google スプレッドシートのフィルタ表示などの拡張が消えるため、
シートの XML の該当セルだけを直接書き換える）。

  python3 e2e/tools/sheet_patch.py <元の.xlsx> <直接更新用.tsv> <出力の.xlsx>

直接更新用.tsv は sheet_update.py が作るもの（見出し: 行・テストID・D 検証方法・I 実施者・J 実施日・K 実施結果）。
- 行番号とテストID（A 列）が合わない行があれば、何も書かずに止める（シートの版が違う）。
- D・I・K は文字（inlineStr）、J は日付（シリアル値。既存の E2E の行と同じ書式番号）で書く。セルの書式番号はいまの値を引き継ぐ。
- 書いたあと、出力を読み直して、指定のセルが期待どおりで、ほかのシートの部品（XML）が元と同じことを確かめる。
"""
import csv
import datetime
import re
import sys
import zipfile
from xml.sax.saxutils import escape

SHEET_NAME = "テストケース"
DATE_FORMAT = "yyyy/mm/dd"  # 実施日の表示（依頼者の指定 2026-11-10: 「2026/11/10」にそろえる。青文字・数値のままにしない）


def date_style(z: zipfile.ZipFile, sheet_xml: str) -> str:
    """J 列で使われている書式のうち、表示形式が yyyy/mm/dd で、いちばん多く使われている書式番号を返す（ファイルごとに番号が変わるため毎回引く）"""
    st = z.read("xl/styles.xml").decode("utf-8")
    fmts = {m.group(1): m.group(2) for m in re.finditer(r'<numFmt numFmtId="(\d+)" formatCode="([^"]*)"', st)}
    xfs = re.findall(r'<xf [^>]*?(?:/>|>.*?</xf>)', re.search(r'<cellXfs[^>]*>(.*?)</cellXfs>', st, re.S).group(1), re.S)
    ok = {str(i) for i, x in enumerate(xfs) if fmts.get((re.search(r'numFmtId="(\d+)"', x) or re.search("$", "")).group(0)[10:-1] if re.search(r'numFmtId="(\d+)"', x) else "") == DATE_FORMAT}
    used = {}
    for m in re.finditer(r'<c r="J\d+"[^>]*?\bs="(\d+)"[^>]*>\s*<v>', sheet_xml):
        if m.group(1) in ok:
            used[m.group(1)] = used.get(m.group(1), 0) + 1
    if not used:
        raise SystemExit(f"J 列に表示形式 {DATE_FORMAT} の書式が見つからない。止める")
    return max(used, key=used.get)


def sheet_path(z: zipfile.ZipFile) -> str:
    wb = z.read("xl/workbook.xml").decode("utf-8")
    rid = re.search(r'<sheet [^>]*name="%s"[^>]*r:id="([^"]+)"' % SHEET_NAME, wb).group(1)
    rels = z.read("xl/_rels/workbook.xml.rels").decode("utf-8")
    target = re.search(r'Id="%s"[^>]*Target="([^"]+)"' % rid, rels) or re.search(r'Target="([^"]+)"[^>]*Id="%s"' % rid, rels)
    return "xl/" + target.group(1).lstrip("/").removeprefix("xl/")


def shared_strings(z: zipfile.ZipFile):
    x = z.read("xl/sharedStrings.xml").decode("utf-8")
    import html
    return [html.unescape(re.sub(r"<[^>]+>", "", s)) for s in re.findall(r"<si>(.*?)</si>", x, re.S)]  # 2026-11-26: & < > の読み戻し（備考の前方一致が合わず書けない行があった）


def cell_text(cell_xml: str, ss) -> str:
    m = re.search(r'<c [^>]*?(?:t="(\w+)")?[^>]*>(.*)</c>', cell_xml, re.S)
    if not m:
        return ""
    t, inner = re.search(r'\bt="(\w+)"', cell_xml), m.group(2)
    t = t.group(1) if t else ""
    if t == "s":
        return ss[int(re.search(r"<v>(\d+)</v>", inner).group(1))]
    if t == "inlineStr":
        import html
        return html.unescape(re.sub(r"<[^>]+>", "", inner))   # 2026-11-17: 備考の < > & を読み直しで比べられるように
    v = re.search(r"<v>(.*?)</v>", inner)
    return v.group(1) if v else ""


def excel_serial(day: str) -> str:
    d = datetime.date.fromisoformat(day)
    return str((d - datetime.date(1899, 12, 30)).days)


def main() -> int:
    if len(sys.argv) != 4:
        print(__doc__, file=sys.stderr)
        return 2
    src, tsv, dst = sys.argv[1:]
    with open(tsv, newline="") as f:
        rows = [r for r in csv.reader(f, delimiter="\t")][1:]
    want = {int(r[0]): (r[1], r[2], r[3], r[4], r[5], r[6] if len(r) > 6 else "") for r in rows if r and r[0].isdigit()}
    kept_l = []  # L 列（備考）に既に何か書かれていて、書かなかった行
    if not want:
        print("書き換える行が無い", file=sys.stderr)
        return 1

    zin = zipfile.ZipFile(src)
    sp = sheet_path(zin)
    ss = shared_strings(zin)
    xml = zin.read(sp).decode("utf-8")
    dstyle = date_style(zin, xml)

    def patch_row(m):
        head, n, body = m.group(1), int(m.group(2)), m.group(3)
        if n not in want:
            return m.group(0)
        tid, d, i, j, k, l = want[n]
        a = re.search(r'<c r="A%d"[^>]*?(?:/>|>.*?</c>)' % n, body, re.S)
        if not a or cell_text(a.group(0), ss).strip() != tid:
            raise SystemExit(f"{n} 行目のテストIDが {tid} でない（{cell_text(a.group(0), ss) if a else '空'}）。シートの版が違うので止める")
        cols = [("D", d), ("I", i), ("J", j), ("K", k)]
        if l:
            lm = re.search(r'<c r="L%d"[^>]*?(?:/>|>.*?</c>)' % n, body, re.S)
            if lm and cell_text(lm.group(0), ss).strip() and not l.startswith(cell_text(lm.group(0), ss).strip()):
                kept_l.append(n)  # 人などが書いた備考は上書きしない
                want[n] = (tid, d, i, j, k, None)
            else:
                cols.append(("L", l))
        for col, val in cols:
            ref = f"{col}{n}"
            cm = re.search(r'<c r="%s"([^>]*?)(/>|>.*?</c>)' % ref, body, re.S)
            style = re.search(r'\bs="(\d+)"', cm.group(1)).group(1) if cm and re.search(r'\bs="(\d+)"', cm.group(1)) else None
            if col == "J":
                new = f'<c r="{ref}" s="{dstyle}"><v>{excel_serial(val)}</v></c>' if val else f'<c r="{ref}"{f" s={chr(34)}{style}{chr(34)}" if style else ""}/>'
            else:
                sattr = f' s="{style}"' if style else ""
                new = f'<c r="{ref}"{sattr} t="inlineStr"><is><t>{escape(val)}</t></is></c>'
            if cm:
                body = body[:cm.start()] + new + body[cm.end():]
            elif col == "L":
                # L のセルが無い行: 行の中で L より右のセルの前、なければ行の最後に足す
                def colnum(letters):
                    v = 0
                    for ch in letters:
                        v = v * 26 + ord(ch) - 64
                    return v
                after = next((m2 for m2 in re.finditer(r'<c r="([A-Z]+)%d"' % n, body) if colnum(m2.group(1)) > 12), None)
                pos = after.start() if after else len(body)
                body = body[:pos] + new + body[pos:]
            else:
                raise SystemExit(f"{ref} のセルがシートに無い（想定外の形）。止める")
        return head + body + "</row>"

    new_xml = re.sub(r'(<row r="(\d+)"[^>]*>)(.*?)</row>', patch_row, xml, flags=re.S)

    with zipfile.ZipFile(dst, "w") as zout:
        for info in zin.infolist():
            data = new_xml.encode("utf-8") if info.filename == sp else zin.read(info.filename)
            ni = zipfile.ZipInfo(info.filename, date_time=info.date_time)  # 元の ZipInfo は書き込みで位置が変わるので写して使う
            ni.external_attr, ni.create_system, ni.compress_type = info.external_attr, info.create_system, zipfile.ZIP_DEFLATED
            zout.writestr(ni, data)

    # 確かめ: ほかの部品は元と同じ、指定のセルは期待どおり
    zchk = zipfile.ZipFile(dst)
    for info in zin.infolist():
        if info.filename != sp and zin.read(info.filename) != zchk.read(info.filename):
            raise SystemExit(f"{info.filename} が元と違う。出力を使わない")
    chk = zchk.read(sp).decode("utf-8")
    bad = 0
    for n, (tid, d, i, j, k, l) in want.items():
        rowm = re.search(r'<row r="%d"[^>]*>(.*?)</row>' % n, chk, re.S).group(1)
        got = {c: cell_text((re.search(r'<c r="%s%d"[^>]*?(?:/>|>.*?</c>)' % (c, n), rowm, re.S) or re.search("$", "")).group(0), ss)
               for c in ("DIJKL" if l else "DIJK")}
        exp = {"D": d, "I": i, "J": excel_serial(j) if j else "", "K": k}
        if l:
            exp["L"] = l
        if got != exp:
            bad += 1
            print(f"{n} 行目が期待と違う: {got} ≠ {exp}", file=sys.stderr)
    if bad:
        raise SystemExit("確かめで食い違いがあった。出力を使わない")
    if kept_l:
        print(f"L 列（備考）に既に書かれていたので備考を書かなかった行: {kept_l}")
    print(f"{len(want)} 行の D・I・J・K（備考のある行は L も）を書き換えた: {dst}（ほかの部品は元と同じことを確かめた）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
