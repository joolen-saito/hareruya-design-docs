#!/usr/bin/env python3
"""GEN_PROMPT.md に機能ごとの値を差し込んで prompts/<機能ID>.md を作る。 mk_prompt.py [機能ID...]（省略時は targets.tsv の全機能）

../../zero_gap/mk_prompt.py を 2026-12-14 に写した。注記（NOTE）は手で書かず、units/<機能ID>/bugs.md の課題の一覧と、
同じ課題をほかの対象機能にも結んでいるかから作る（38機能を手で書き分けない）。
"""
import collections, csv, pathlib, re, sys

P = pathlib.Path(__file__).resolve().parent
SCRATCH = "/tmp/claude-1000/s/606808930747/scratchpad/"


def rd(p):
    return list(csv.DictReader(open(p, encoding="utf-8"), delimiter="\t"))


def issues(f):
    return re.findall(r"^## ECCUBE_HARERUYA-(\d+)（([^）]+)）(.*)$", (P / f"units/{f}/bugs.md").read_text(encoding="utf-8"), re.M)


def main(args):
    T = {r["機能ID"]: r for r in rd(P / "targets.tsv")}
    where = collections.defaultdict(list)
    for f in T:
        for k, _, _ in issues(f):
            where[k].append(f)
    tpl = (P / "GEN_PROMPT.md").read_text(encoding="utf-8")
    (P / "prompts").mkdir(exist_ok=True)
    for f in (args or list(T)):
        t = T[f]
        procs = rd(P / f"units/{f}/processes.tsv")
        proc = "・".join(f"{p['種類']} {p['ルート名またはコマンド'] or p['コントローラアクション']} {p['パス']} {p['HTTPメソッド']}".strip() for p in procs) or "（割り当て無し）"
        note = ["- 実装バグの課題（bugs.md の順）:"]
        for k, st, sm in issues(f):
            others = [x for x in where[k] if x != f]
            note.append(f"  - {k}（{st}）{sm[:140]}" + (f" … **この課題は {'・'.join(others)} にも結んでいる。横展開・周辺はこの機能 {f} の定めの分だけ作る（ほかの機能の分はその機能の著者が作る）**" if others else ""))
        if t["区分"] == "バッチ":
            note.append(f"- {f} はバッチ。cron に載っていないバッチは、人がバッチサーバーで1回起動する書き方（既存ケースの形）にする。")
        rep = {"{NOTE}": "\n".join(note), "{FID}": f, "{FNAME}": t["機能名"], "{KUBUN}": t["区分"], "{CUSTOM}": t["カスタマイズ区分"],
               "{N}": t["消化件数"], "{FAIL}": t["不具合件数"], "{IMPL}": t["実装バグの不合格"], "{NISS}": t["実装バグの課題"],
               "{PROC}": proc, "{GROUP}": f"{f[:3]}-*", "{START}": t["開始番号"], "{SCRATCH}": SCRATCH,
               "{FIDC}": f.replace("-", ""), "{FIDL}": f.replace("-", "").lower()}
        left = [k for k in re.findall(r"\{[A-Z]+\}", tpl) if k not in rep]
        assert not left, (f, left)
        s = tpl
        for k, v in rep.items():
            if k != "{NOTE}":
                s = s.replace(k, v)
        s = s.replace("{NOTE}", rep["{NOTE}"])   # 課題の件名に「{ID}」などがあるので最後に入れる
        (P / f"prompts/{f}.md").write_text(s, encoding="utf-8")
    print(len(args or T), "本")


if __name__ == "__main__":
    main(sys.argv[1:])
