#!/usr/bin/env python3
"""根拠の確かめ（../../kyouka_check/result.tsv。review/<機能ID>_C1_findings.tsv に切り出し済み）の直しの依頼文を作る。 mk_fix_c1.py → prompts/fix_C1_<機能ID>.md"""
import glob, pathlib
G = pathlib.Path(__file__).resolve().parent
XL = "/tmp/claude-1000/s/606808930747/scratchpad/xl/txt"
INFO = {  # 機能ID: (区分, 現行ソースの参照元, Excel)  区分と参照元は functions/source-attribution-all.tsv
    "A05-04": ("カスタマイズ", "pf-eccube3", "0505"), "A06-03": ("カスタマイズ", "pf-api", "0506"),
    "A07-05": ("現行踏襲", "pf-api", "0507"), "A15-09": ("現行踏襲", "deck-api", None),
    "A15-10": ("現行踏襲", "deck-api", None), "A15-12": ("現行踏襲", "deck-api", None),
    "B06-01": ("新規実装", "なし", "0406"), "M03-27": ("カスタマイズ", "pf-eccube3", "0204"),
    "M04-05": ("現行踏襲", "pf-eccube3", "0202"), "M04-13": ("新規実装", "なし", "0202"),
    "M04-17": ("カスタマイズ", "pf-eccube3", "0202"), "M11-01": ("カスタマイズ", "pf-eccube3", "0201"),
    "M13-08": ("カスタマイズ", "pf-eccube3", "0214"),
}
tpl = (G / "FIX_C1_PROMPT.md").read_text(encoding="utf-8")
for p in sorted(glob.glob(str(G / "review/*_C1_findings.tsv"))):
    f = pathlib.Path(p).name[:6]
    kind, repo, xl = INFO[f]
    ex = (f"`{XL}/{xl}/`（{xl} の最新版。共有ドライブ 04_開発フェーズ/設計書 から 2026-12-14 に写した。シートの一覧は `_sheets.tsv`）" if xl
          else "{f} の設計書（0515）には Excel が無い（共有ドライブの設計書のフォルダに 0515 が無い）。期待値は現行ソースだけで決める".replace("{f}", f))
    s = tpl.replace("{KIND}", kind).replace("{REPO}", repo).replace("{EXCEL}", ex).replace("{FID}", f)
    (G / f"prompts/fix_C1_{f}.md").write_text(s, encoding="utf-8")
    print(f, kind, repo, xl)
