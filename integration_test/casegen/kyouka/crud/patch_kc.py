#!/usr/bin/env python3
"""（強化テスト 機能間のCRUD 用に ../bugrate_1st/patch_kb.py を 2026-12-15 に写したもの。中身は同じ）項目表「テストケース」の最終行の後ろへ行を書き込む（XMLを直に書き換える。openpyxl で保存しない）。

  patch_sheet.py <元のxlsx> <出力xlsx> <all_test_cases.tsv> <テストID,...（一覧のテストID・足す順）>

- 最終行（A列に値のある最後の行）の次の行から、A〜H の8列を inlineStr で書く。書式は最終行の各セルの s をそのまま写す。
- 書く先の行が空（値なし）であることを確かめ、空でなければ止まる。足すテストIDがすでにA列にあれば止まる。
- テストケースのシートのオートフィルタ（autoFilter と _xlnm._FilterDatabase）の終わりの行を、新しい最終行へ延ばす。
  ほかの人の保存済みフィルタ表示（customSheetView）・ほかのシート・集計の式は触らない。
- ほかの zip の中身はバイト単位でそのまま写す。
"""
import csv, re, sys, zipfile
from xml.sax.saxutils import escape

SRC, DST, TSV, IDS = sys.argv[1:5]
ids = IDS.split(",")
SHEET_NAME = "テストケース"

zin = zipfile.ZipFile(SRC)
wbxml = zin.read("xl/workbook.xml").decode("utf-8")
rels = zin.read("xl/_rels/workbook.xml.rels").decode("utf-8")
m = re.search(r'<sheet [^>]*name="%s" sheetId="\d+" r:id="(rId\d+)"' % SHEET_NAME, wbxml)
rid = m.group(1)
target = re.search(r'Id="%s" [^>]*Target="([^"]+)"' % rid, rels).group(1)
path = "xl/" + target
sheet_index = [x.group(1) for x in re.finditer(r'<sheet [^>]*name="([^"]+)"', wbxml)].index(SHEET_NAME)
s = zin.read(path).decode("utf-8")

# 足す行（sheet_append.tsv: 見出しつき17列。A〜H の8列だけ使う）
csv.field_size_limit(10**9)
rows = {r[0]: r for r in list(csv.reader(open(TSV, encoding="utf-8", newline=""), delimiter="\t"))[1:]}
add = [rows[t][:8] for t in ids]

# 共有文字列（A列の値を読むため）
sst = re.findall(r"<si>(.*?)</si>", zin.read("xl/sharedStrings.xml").decode("utf-8"), re.S)


def sst_text(i):
    return "".join(re.findall(r"<t[^>]*>(.*?)</t>", sst[i], re.S))


row_re = re.compile(r'<row r="(\d+)"[^>]*>(.*?)</row>|<row r="(\d+)"[^>]*/>', re.S)
last, a_vals = 0, set()
for mm in row_re.finditer(s):
    rn = int(mm.group(1) or mm.group(3))
    body = mm.group(2) or ""
    cm = re.search(r'<c r="A%d"([^>]*?)(?:/>|>(.*?)</c>)' % rn, body, re.S)
    if cm and cm.group(2) and ("<v>" in cm.group(2) or "<is>" in cm.group(2)):
        attrs, inner = cm.group(1), cm.group(2)
        if 't="s"' in attrs:
            val = sst_text(int(re.search(r"<v>(\d+)</v>", inner).group(1)))
        else:
            val = "".join(re.findall(r"<t[^>]*>(.*?)</t>", inner, re.S)) or re.sub(r"<[^>]+>", "", inner)
        a_vals.add(val)
        last = rn
dup = [t for t in ids if t in a_vals]
assert not dup, f"すでに項目表にあるテストID: {dup}"
print("最終行", last)

# 最終行のセルの書式
lm = re.search(r'<row r="%d"[^>]*>(.*?)</row>' % last, s, re.S)
styles = re.findall(r'<c r="([A-Z]+)%d"(?: s="(\d+)")?' % last, lm.group(1))
assert [c for c, _ in styles][:8] == list("ABCDEFGH"), styles
row_open = re.search(r'<row r="%d"([^>]*)>' % last, s).group(1)


def cell(col, rn, st, text=None):
    sa = f' s="{st}"' if st else ""
    if text is None or text == "":
        return f'<c r="{col}{rn}"{sa}/>'
    t = escape(re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", text))
    return f'<c r="{col}{rn}"{sa} t="inlineStr"><is><t xml:space="preserve">{t}</t></is></c>'


new = s
for k, vals in enumerate(add):
    rn = last + 1 + k
    om = re.search(r'<row r="%d"[^>]*>(.*?)</row>|<row r="%d"[^>]*/>' % (rn, rn), new, re.S)
    if om:
        assert "<v>" not in om.group(0) and "<is>" not in om.group(0), f"書く先の行 {rn} が空でない"
    cells = "".join(cell(c, rn, st, vals[i] if i < 8 else None) for i, (c, st) in enumerate(styles))
    xml = f'<row r="{rn}"{row_open}>{cells}</row>'
    if om:
        new = new[:om.start()] + xml + new[om.end():]
    else:
        e = new.find("</sheetData>")
        assert int(re.findall(r'<row r="(\d+)"', new[:e])[-1]) < rn
        new = new[:e] + xml + new[e:]
end = last + len(add)

# オートフィルタ（このシートの本体のものだけ）
old_ref = f"$A$1:$Q${last}"
n_af = new.count(f'<autoFilter ref="{old_ref}"/>')
assert n_af == 1, n_af
new = new.replace(f'<autoFilter ref="{old_ref}"/>', f'<autoFilter ref="$A$1:$Q${end}"/>')
fd_old = f"<definedName hidden=\"1\" localSheetId=\"{sheet_index}\" name=\"_xlnm._FilterDatabase\">'{SHEET_NAME}'!{old_ref}</definedName>"
assert wbxml.count(fd_old) == 1, "フィルタの名前の定義が見つからない"
wb_new = wbxml.replace(fd_old, fd_old.replace(old_ref, f"$A$1:$Q${end}"))

zout = zipfile.ZipFile(DST, "w")
for info in zin.infolist():
    data = zin.read(info.filename)
    if info.filename == path:
        data = new.encode("utf-8")
    elif info.filename == "xl/workbook.xml":
        data = wb_new.encode("utf-8")
    zout.writestr(info, data, compress_type=info.compress_type)
zout.close()
print(f"書いた行 {last + 1}〜{end}（{len(add)} 行）・シート {path}・フィルタ $A$1:$Q${end}")
