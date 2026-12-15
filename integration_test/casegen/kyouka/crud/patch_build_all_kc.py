#!/usr/bin/env python3
"""build_all_test_cases.py に、項目表の末尾へ書いた強化テスト（1週目バグ率・機能間のCRUD）を一覧の末尾へ置く処理を足す。 patch_build_all_kc.py [<casegen の置き場>]

2026-12-15 依頼者が機能間のCRUDの強化テスト384件の合流を了承（「２は良い」）。項目表「テストケース」の末尾は
4721（12503〜12524）→ 消化0件（12525〜12544）→ 1週目バグ率（12545〜12651）→ 機能間のCRUD（12652〜）の順なので、
一覧も同じ順にする。消化0件と同じく、項目表のテストID と cases/ のテストID の対応表（sheet_append_id_map.tsv）の順に置き、
一覧のテストIDが項目表に書いたテストIDと同じであることを確かめる。
写しで試すときも本物に当てるときも、同じ書き換えをこれで当てる（何度流しても同じ）。引数が無ければこのリポジトリの casegen に当てる。
"""
import pathlib, sys

CG = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(__file__).resolve().parents[2]
P = CG / "build_all_test_cases.py"
s = P.read_text(encoding="utf-8")
MARK = "KYOUKA_SHEET"
if MARK in s:
    print("当て済み")
    sys.exit(0)

edits = [
    ("（zero_gap/sheet_append_id_map.tsv の順）で強化テストの後ろに置く。項目表に書いたテストIDと一覧のテストIDが同じであることを確かめる。\n",
     "（zero_gap/sheet_append_id_map.tsv の順）で強化テストの後ろに置く。項目表に書いたテストIDと一覧のテストIDが同じであることを確かめる。\n"
     "その後ろに、項目表の 12545 行から書いた強化テスト（1週目バグ率 kyouka/bugrate_1st/・機能間のCRUD kyouka/crud/。依頼者 2026-12-14・12-15）を、\n"
     "それぞれの sheet_append_id_map.tsv の順（項目表に書いた順）で置く。項目表に書いたテストIDと一覧のテストIDが同じであることを確かめる。\n"),
    ('ZERO_GAP = CG / "zero_gap" / "sheet_append_id_map.tsv"   # 消化0件の機能へ足したケース（項目表のテストID・cases/ のテストID。強化テストの後ろに置く）\n',
     'ZERO_GAP = CG / "zero_gap" / "sheet_append_id_map.tsv"   # 消化0件の機能へ足したケース（項目表のテストID・cases/ のテストID。強化テストの後ろに置く）\n'
     '# 消化0件の後ろに置く強化テスト（項目表に書いた順。項目表のテストID・cases/ のテストID）\n'
     'KYOUKA_SHEET = (("kyouka/bugrate_1st/", KYOUKA / "bugrate_1st" / "sheet_append_id_map.tsv"),\n'
     '                ("kyouka/crud/", KYOUKA / "crud" / "sheet_append_id_map.tsv"))\n'),
    ("    tail = kyouka + list(zg)\n",
     "    tail = kyouka + list(zg)\n"
     "    for name, p in KYOUKA_SHEET:\n"
     "        mp = {r[\"cases/のテストID\"]: r[\"項目表のテストID\"] for r in csv.DictReader(open(p, encoding=\"utf-8\"), delimiter=\"\\t\")} if p.exists() else {}\n"
     "        missing = sorted(set(mp) - set(ids))\n"
     "        assert not missing, f\"{name} のケースが cases/ に無い（合流していない）: {missing[:5]}\"\n"
     "        assert not set(mp) & set(tail), f\"{name} と前の末尾のケースに同じテストIDがある\"\n"
     "        off = [(t, s, renum[t]) for t, s in mp.items() if renum[t] != s]\n"
     "        assert not off, f\"{name} のケースの一覧のテストIDが項目表に書いたテストIDと違う: {off[:5]}\"\n"
     "        tail += list(mp)\n"),
]
for old, new in edits:
    assert s.count(old) == 1, f"当てる場所が1か所でない: {old[:60]}"
    s = s.replace(old, new)
P.write_text(s, encoding="utf-8")
print("当てた:", P)
