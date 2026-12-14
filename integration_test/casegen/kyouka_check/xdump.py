#!/usr/bin/env python3
"""最新の設計書 Excel から、名前に<語>を含むシートの文字を行順に出す（取り消し線の部分は除く）。
xdump.py <xlsx> <シート名に含む語 または 機能No>   例: xdump.py 0201.xlsx 権限管理 / xdump.py 0214.xlsx M13-08
"""
import re, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
from xdiff import load

def key(ref):
    m = re.fullmatch(r"([A-Z]+)(\d+)", ref)
    col = 0
    for ch in m.group(1):
        col = col * 26 + ord(ch) - 64
    return int(m.group(2)), col

d = load(sys.argv[1])
w = sys.argv[2]
hit = [n for n in d if w in n or d[n][2] == w]
if not hit:
    print("該当シートなし。シート一覧:", " / ".join(d)); sys.exit(1)
for n in hit:
    cells, draw, fno = d[n]
    print(f"##### {n}（機能No {fno}）")
    row = None
    for ref in sorted(cells, key=key):
        r, _ = key(ref)
        if r != row:
            print(); print(f"R{r}:", end="")
            row = r
        print(f" [{ref}] {cells[ref]}".replace("\n", "⏎"), end="")
    print()
    if draw:
        print("--- 図形の文字"); [print(" ", x.replace("\n", "⏎")) for x in draw]
