#!/usr/bin/env python3
"""栗野さんの受け持ちの機能について、「実装できない・見送り」「スキップ」「未実施（テストはあるが開発環境でまだ流していない）」
「未判定（流したが合否が付かない）」「確認が必要なこと」を1つの xlsx にまとめる（依頼者 2026-11-12）。手元だけ。
  /opt/homebrew/bin/python3.14 tools/status_book.py  → ~/Downloads/E2E_未実施・確認一覧.xlsx
"""
import csv, glob, json, os, re, subprocess, datetime
import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
R = '..'
mine = [r['機能ID'] for r in csv.DictReader(open('review/WORK_SPLIT.tsv'), delimiter='\t') if r['受け持ち'] == '栗野さん']
mine_set = set(mine)
idmap = {r['cases/のテストID']: r['一覧のテストID'] for r in csv.DictReader(open(f'{R}/integration_test/casegen/all_test_cases_id_map.tsv'), delimiter='\t')}
saito = {l.strip() for l in open('review/saito_overlap_e2e_ids.txt') if l.startswith('IT-')}
# 正本（タイトル用に期待結果の頭）
cases = {}
for f in glob.glob(f'{R}/integration_test/casegen/cases/*_test_cases.tsv'):
    for r in csv.DictReader(open(f), delimiter='\t'):
        cases[r.get('テストID', '')] = r
def head(t, n=60): return re.sub(r'\s+', ' ', t or '')[:n]
# テストのあるケース
tested = set()
for fid in mine:
    # 流しの最中は node が落ちて空を返すことがある（2026-11-13 に F08-05 などが「未着手」と誤って数えられた）。空なら取り直す
    # 2回取って合わせる（1回だけだと一部が欠けることがあった。2026-11-13）
    got = set()
    for _ in range(2):
        r = subprocess.run(['node', 'tools/coverage.mjs', '--list', fid], capture_output=True, text=True)
        got |= {l.split('\t')[0] for l in r.stdout.splitlines() if l.startswith('IT-')}
    tested |= got
# 1) 見送り（理由つき）
skip_rows, listed = [], set()
for l in open('review/dev_unrunnable_candidates.tsv'):
    p = l.rstrip('\n').split('\t')
    if len(p) < 3 or p[0] not in mine_set: continue
    nums = []
    for a, b in re.findall(r'(\d{3})(?:\s*[〜~～-]\s*(\d{3}))?', p[1]):  # 「036〜043」のような範囲も展開する（2026-11-13 未着手が多く数えられていた）
        nums += [f'{k:03d}' for k in range(int(a), int(b) + 1)] if b else [a]
    for n in nums:
        e = f'IT-{p[0]}-{n}'
        if e in tested or e in saito: continue
        listed.add(e); skip_rows.append([p[0], e, idmap.get(e, e), p[2], head(cases.get(e, {}).get('期待結果'))])
# テストが無く理由も無いもの
untested = []
for e, c in cases.items():
    fid = '-'.join(e.split('-')[1:3])
    if fid in mine_set and e not in tested and e not in listed and e not in saito and e.startswith('IT-'):
        untested.append([fid, e, idmap.get(e, e), '未着手（テストを書けるか見ていない／書いている途中）', head(c.get('期待結果'))])
# 2) スキップ・3) 未実施・4) 未判定（いまのエビデンス）
skipped, notrun, undecided = [], [], []
for e in sorted(tested):
    if e in saito: continue
    fid = '-'.join(e.split('-')[1:3]); p = f'evidence_dev/{fid}/{e}/result.json'
    if not os.path.exists(p):
        notrun.append([fid, e, idmap.get(e, e), head(cases.get(e, {}).get('期待結果'))]); continue
    try: j = json.load(open(p))
    except Exception: continue
    res = j.get('結果'); when = str(j.get('実施日時') or '')[:16]
    err = re.sub(r'\x1b\[[0-9;]*m', '', str(j.get('エラー') or j.get('スキップの理由') or ''))
    err = re.sub(r'\s+', ' ', err.replace("['", '').replace("']", ''))[:200]
    if res == 'スキップ': skipped.append([fid, e, idmap.get(e, e), when, str(j.get('スキップの理由') or err)[:200]])
    elif res == '未判定': undecided.append([fid, e, idmap.get(e, e), when, str(j.get('落ちた場面') or ''), err])
# 5) 確認事項
conf = []
cp = os.path.expanduser('~/Downloads/確認事項.xlsx')
if os.path.exists(cp):
    ws = openpyxl.load_workbook(cp).active
    for r in ws.iter_rows(min_row=2, values_only=True):
        if r and r[0]: conf.append(list(r[:12]))
wb = openpyxl.Workbook()
def sheet(title, header, rows, widths):
    ws = wb.create_sheet(title); ws.append(header)
    for r in rows: ws.append(r)
    for i, w in enumerate(widths, 1): ws.column_dimensions[openpyxl.utils.get_column_letter(i)].width = w
    for c in ws[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = PatternFill('solid', fgColor='4F6D8F'); c.alignment = Alignment(vertical='center', wrap_text=True)
    for row in ws.iter_rows(min_row=2):
        for c in row: c.alignment = Alignment(vertical='top', wrap_text=True)
    ws.freeze_panes = 'A2'; ws.auto_filter.ref = ws.dimensions
s = wb.active; s.title = '概要'
now = datetime.datetime.now().strftime('%Y-%m-%d %H:%M')
s.append(['E2E 未実施・確認一覧（栗野さんの受け持ちの機能・齋藤さんが記入済みのケースは除く）', now])
for k, v in [('実装できない・見送り（理由つき）', len(skip_rows)), ('未着手（テストが無く、理由もまだ無い）', len(untested)),
             ('スキップ（流したが基盤が飛ばした）', len(skipped)), ('未実施（テストはあるが開発環境でまだ流していない）', len(notrun)),
             ('未判定（流したが合否が付かない）', len(undecided)), ('確認が必要なこと（確認事項.xlsx と同じ）', len(conf))]:
    s.append([k, v])
s.column_dimensions['A'].width = 60; s.column_dimensions['B'].width = 18
sheet('実装できない・見送り', ['機能ID', 'E2EのテストID', '一覧のテストID', '理由', '期待結果（頭）'], skip_rows, [10, 16, 16, 70, 50])
sheet('未着手', ['機能ID', 'E2EのテストID', '一覧のテストID', '状態', '期待結果（頭）'], untested, [10, 16, 16, 40, 50])
sheet('スキップ', ['機能ID', 'E2EのテストID', '一覧のテストID', '実施日時', '理由'], skipped, [10, 16, 16, 16, 80])
sheet('未実施', ['機能ID', 'E2EのテストID', '一覧のテストID', '期待結果（頭）'], notrun, [10, 16, 16, 60])
sheet('未判定', ['機能ID', 'E2EのテストID', '一覧のテストID', '実施日時', '止まった場面', 'エラー（頭）'], undecided, [10, 16, 16, 16, 24, 80])
sheet('確認事項', ['No', '区分', '聞く相手', '機能ID', '対象ケース', '確認したいこと', '背景・根拠', 'E2Eのいまの扱い', '影響件数', '回答', '回答者', '回答日'], conf, [5, 14, 16, 18, 24, 48, 40, 30, 10, 30, 10, 11])
out = os.path.expanduser('~/Downloads/E2E_未実施・確認一覧.xlsx'); wb.save(out)
print(out, {'見送り': len(skip_rows), '未着手': len(untested), 'スキップ': len(skipped), '未実施': len(notrun), '未判定': len(undecided), '確認事項': len(conf)})
