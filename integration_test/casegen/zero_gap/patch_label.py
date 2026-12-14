#!/usr/bin/env python3
"""項目表「テストケース」の IT-B05-02-012・013（12541・12542 行）の G・H の共有文字列だけを書き換える（販売数の欄の名前を Excel 0204 に合わせる）。
patch_label.py <元.xlsx> <出力.xlsx>"""
import re, sys, zipfile, html
from xml.sax.saxutils import escape
SRC, DST = sys.argv[1:3]
z = zipfile.ZipFile(SRC)
s = z.read("xl/worksheets/sheet4.xml").decode()
ss = z.read("xl/sharedStrings.xml").decode()
sis = list(re.finditer(r"<si>(.*?)</si>", ss, re.S))
def text(i):
    return html.unescape("".join(re.findall(r"<t[^>]*>(.*?)</t>", re.sub(r"<rPh\b.*?</rPh>", "", sis[i].group(1), flags=re.S), re.S)))
want = {(12541, "A"): "IT-B05-02-012", (12542, "A"): "IT-B05-02-013"}
OLD_S = "当日・昨日・3日間・1週間・1ヶ月・90日間・180日間・365日間の各販売数"
NEW_S = "本日販売数・前日販売数・3日間販売数・1週間販売数・1ヶ月販売数・90日間販売数・180日間販売数・365日間販売数"
new_h = {12541: ("当日・3日間・1週間・1ヶ月・90日間・180日間・365日間の各販売数がすべて0から2になること",
                 "本日販売数・3日間販売数・1週間販売数・1ヶ月販売数・90日間販売数・180日間販売数・365日間販売数がすべて0から2になること"),
         12542: ("昨日販売数が0のままであること", "前日販売数が0のままであること")}
repl = {}
for rn in (12541, 12542):
    b = re.search(r'<row r="%d"[^>]*>(.*?)</row>' % rn, s, re.S).group(1)
    idx = {c: int(re.search(r'<c r="%s%d"[^>]*t="s"[^>]*><v>(\d+)</v>' % (c, rn), b).group(1)) for c in "AGH"}
    assert text(idx["A"]) == want[(rn, "A")], (rn, text(idx["A"]))
    for c in "GH":
        assert len(re.findall(r't="s"[^>]*><v>%d</v>' % idx[c], s)) == 1, (rn, c, "共有文字列を他のセルも使っている")
    g = text(idx["G"]); assert g.count(OLD_S) == 1, (rn, "手順の語が見つからない")
    h = text(idx["H"]); assert h == new_h[rn][0], (rn, h)
    repl[idx["G"]] = g.replace(OLD_S, NEW_S)
    repl[idx["H"]] = new_h[rn][1]
out, last = [], 0
for i, m in enumerate(sis):
    if i in repl:
        out.append(ss[last:m.start()]); out.append('<si><t xml:space="preserve">%s</t></si>' % escape(repl[i])); last = m.end()
out.append(ss[last:])
ss2 = "".join(out)
zo = zipfile.ZipFile(DST, "w")
for info in z.infolist():
    data = z.read(info.filename)
    if info.filename == "xl/sharedStrings.xml":
        data = ss2.encode("utf-8")
    zo.writestr(info, data, compress_type=info.compress_type)
zo.close()
print("書き換えた共有文字列", sorted(repl))
