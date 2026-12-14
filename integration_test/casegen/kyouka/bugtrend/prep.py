#!/usr/bin/env python3
"""issues.json から、決まった手順で取れる項目を base.tsv に、仕分けの担当へ渡す要点を batch/NN.md に書く。 prep.py

base.tsv: 課題・解析結果・重要度・状態・カテゴリ（不具合_ の付くもの）・機能ID（本文の「機能：」の括弧、無ければ件名・本文のテストIDで最も多い機能）・
          機能の群（機能IDの先頭3文字）・設計書（本文の「設計書：」の冊子番号）・要件元（本文にあれば）・作成日・件名の頭（【…】）・件名
batch/NN.md: 課題ごとに 件名・解析結果・機能・「期待される挙動」「現在の挙動」の本文（コードの塊は除く・各600字まで）。1冊151件（6冊）。本文の行頭の # は全角にして、課題の見出し（## ）と紛れないようにする。
"""
import collections, csv, json, pathlib, re
H = pathlib.Path(__file__).resolve().parent
d = json.load(open(H / "issues.json", encoding="utf-8"))
FID = re.compile(r"\b([AFMBO]\d\d-\d\d)\b")
TID = re.compile(r"IT-([A-Z]\d\d-\d\d)-\d{3}")


def section(desc, name):
    m = re.search(r"#\s*" + name + r"[^\n]*\n(.*?)(?=\n#\s|\Z)", desc, re.S)
    if not m:
        return ""
    t = re.sub(r"```.*?(```|\Z)", "", m.group(1), flags=re.S)
    t = re.sub(r"^(ec-cube-enterprise|pf-eccube3|pf-api|ec-cube|deck-api)\S*.*$", "", t, flags=re.M)
    return re.sub(r"\n{2,}", "\n", t).strip()


def line(desc, key):
    m = re.search(r"^" + key + r"[：:]\s*(.*)$", desc, re.M)
    return m.group(1).strip() if m else ""


rows, batches = [], []
for x in d:
    desc, summ = x["description"], x["summary"]
    kino = line(desc, "機能")
    m = FID.search(kino)
    fid = m.group(1) if m else ""
    if not fid:
        c = collections.Counter(TID.findall(summ + "\n" + desc))
        fid = c.most_common(1)[0][0] if c else ""
    sekkei = line(desc, "設計書")
    books = ",".join(sorted(set(re.findall(r"\b(0[1-9]\d\d)_", sekkei))))
    head = re.match(r"【([^】]+)】", summ)
    cats = [c for c in x["category"] if c.startswith("不具合_") or c == "設計要確認"]
    rows.append({"課題": x["key"], "解析結果": x["custom"].get("不具合解析結果") or "未設定", "重要度": x["custom"].get("重要度") or "未設定",
                 "状態": x["status"], "カテゴリ": ",".join(cats), "機能ID": fid, "機能の群": fid[:3], "設計書": books,
                 "要件元": line(desc, "要件元")[:60], "作成日": (x["created"] or "")[:10], "件名の頭": head.group(1) if head else "",
                 "件名": summ})
    exp = section(desc, "期待される挙動")[:600]
    cur = section(desc, "現在の挙動")[:600]
    if not exp and not cur:
        body = re.sub(r"```.*?(```|\Z)", "", desc, flags=re.S)[:900]
        txt = f"本文（形が違うので先頭）:\n{body}"
    else:
        txt = f"期待される挙動:\n{exp}\n現在の挙動:\n{cur}"
    txt = re.sub(r"^#", "＃", txt, flags=re.M)
    batches.append(f"## {x['key']}｜解析結果={rows[-1]['解析結果']}｜機能={kino or fid}\n件名: {summ}\n{txt}\n")
with open(H / "base.tsv", "w", encoding="utf-8", newline="") as f:
    w = csv.DictWriter(f, list(rows[0]), delimiter="\t", lineterminator="\n")
    w.writeheader(); w.writerows(rows)
(H / "batch").mkdir(exist_ok=True)
N = 151
for i in range(0, len(batches), N):
    (H / f"batch/{i // N + 1:02d}.md").write_text("\n".join(batches[i:i + N]), encoding="utf-8")
print(len(rows), "件", "機能IDあり", sum(1 for r in rows if r["機能ID"]), "バッチ", (len(batches) + N - 1) // N)
print(collections.Counter(r["件名の頭"] for r in rows).most_common(10))
print(collections.Counter(r["機能の群"][:1] for r in rows))
