#!/usr/bin/env python3
"""設計書 Excel の2つの版を、シートごとのセルの文字・図形の文字で比べる（取り消し線の部分は除く）。
xdiff.py <古い.xlsx> <新しい.xlsx>  → 違いのあるシートについて「シート名 / 機能No / 変わったセル」を出す。
"""
import re, sys, zipfile, html


def load(path):
    z = zipfile.ZipFile(path)
    names = set(z.namelist())
    wb = z.read("xl/workbook.xml").decode()
    rels = z.read("xl/_rels/workbook.xml.rels").decode()
    relmap = dict(re.findall(r'Id="(rId\d+)"[^>]*Target="([^"]+)"', rels)) | {a: b for b, a in re.findall(r'Target="([^"]+)"[^>]*Id="(rId\d+)"', rels)}
    sheets = [(html.unescape(n), relmap[r]) for n, r in re.findall(r'<sheet [^>]*name="([^"]+)"[^>]*r:id="(rId\d+)"', wb)]
    # フォントの取り消し線
    st = z.read("xl/styles.xml").decode()
    fonts = re.findall(r"<font>.*?</font>|<font/>|<font [^>]*>.*?</font>", re.search(r"<fonts[^>]*>(.*?)</fonts>", st, re.S).group(1), re.S)
    fstrike = ["<strike" in f and 'val="0"' not in re.search(r"<strike[^>]*>", f).group(0) if "<strike" in f else False for f in fonts]
    xfs = re.findall(r"<xf [^>]*?(?:/>|>.*?</xf>)", re.search(r"<cellXfs[^>]*>(.*?)</cellXfs>", st, re.S).group(1), re.S)
    xstrike = []
    for x in xfs:
        m = re.search(r'fontId="(\d+)"', x)
        xstrike.append(fstrike[int(m.group(1))] if m and int(m.group(1)) < len(fstrike) else False)
    sst = []
    if "xl/sharedStrings.xml" in names:
        for si in re.findall(r"<si>(.*?)</si>", z.read("xl/sharedStrings.xml").decode(), re.S):
            si = re.sub(r"<rPh\b.*?</rPh>", "", si, flags=re.S)
            if "<r>" in si:
                parts = []
                for r in re.findall(r"<r>(.*?)</r>", si, re.S):
                    rpr = re.search(r"<rPr>(.*?)</rPr>", r, re.S)
                    if rpr and re.search(r'<strike(?: val="(?:1|true)")?/>', rpr.group(1)):
                        continue
                    parts += re.findall(r"<t[^>]*>(.*?)</t>", r, re.S)
                sst.append(html.unescape("".join(parts)))
            else:
                sst.append(html.unescape("".join(re.findall(r"<t[^>]*>(.*?)</t>", si, re.S))))
    out = {}
    for name, target in sheets:
        p = "xl/" + target.lstrip("/").replace("xl/", "", 1) if not target.startswith("/") else target.lstrip("/")
        if p not in names:
            continue
        s = z.read(p).decode()
        cells = {}
        for ref, attrs, inner in re.findall(r'<c r="([A-Z]+\d+)"([^>]*?)(?:/>|>(.*?)</c>)', s, re.S):
            if not inner:
                continue
            sm = re.search(r's="(\d+)"', attrs)
            if sm and int(sm.group(1)) < len(xstrike) and xstrike[int(sm.group(1))]:
                continue
            if 't="s"' in attrs:
                v = re.search(r"<v>(\d+)</v>", inner)
                txt = sst[int(v.group(1))] if v else ""
            elif 't="inlineStr"' in attrs:
                txt = html.unescape("".join(re.findall(r"<t[^>]*>(.*?)</t>", inner, re.S)))
            else:
                v = re.search(r"<v>(.*?)</v>", inner, re.S)
                txt = html.unescape(v.group(1)) if v else ""
            if txt.strip():
                cells[ref] = txt.strip()
        # 図形の文字
        draw = []
        relp = p.replace("worksheets/", "worksheets/_rels/") + ".rels"
        if relp in names:
            for t in re.findall(r'Target="([^"]*drawing\d+\.xml)"', z.read(relp).decode()):
                dp = "xl/drawings/" + t.split("/")[-1]
                if dp in names:
                    d = z.read(dp).decode()
                    for para in re.findall(r"<a:p>(.*?)</a:p>", d, re.S):
                        parts = []
                        for r in re.findall(r"<a:r>(.*?)</a:r>", para, re.S):
                            if re.search(r'strike="(?:sngStrike|dblStrike)"', r):
                                continue
                            parts += re.findall(r"<a:t>(.*?)</a:t>", r, re.S)
                        line = html.unescape("".join(parts)).strip()
                        if line:
                            draw.append(line)
        fno = next((cells[k] for k in cells if re.fullmatch(r"[A-Z]\d\d-\d\d", cells[k] or "")), "")
        out[name] = (cells, draw, fno)
    return out


def main():
    a, b = load(sys.argv[1]), load(sys.argv[2])
    for name in b:
        if name not in a:
            print(f"## 新しいシート: {name}（機能No {b[name][2]}）")
            continue
        ca, da, _ = a[name]
        cb, db, fno = b[name]
        ch = [(k, ca.get(k, ""), cb.get(k, "")) for k in sorted(set(ca) | set(cb)) if ca.get(k, "") != cb.get(k, "")]
        import collections
        ma, mb = collections.Counter(da), collections.Counter(db)
        dd = [("-", x) for x in (ma - mb).elements()] + [("+", x) for x in (mb - ma).elements()]
        if ch or dd:
            print(f"## {name}（機能No {fno}）セル {len(ch)}・図形 {len(dd)}")
            for k, o, n in ch:
                print(f"  {k}: 「{o[:300]}」→「{n[:300]}」".replace("\n", "⏎"))
            for sgn, x in dd:
                print(f"  図形{sgn} {x[:300]}".replace("\n", "⏎"))
    for name in a:
        if name not in b:
            print(f"## なくなったシート: {name}")


if __name__ == "__main__":
    main()
