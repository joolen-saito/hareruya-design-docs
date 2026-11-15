#!/usr/bin/env python3
"""直して流し直し待ちのケース（.runs/rerun/list.tsv のうち done.tsv に無い行の番号）を、一覧のテストIDで review/rerun_hold_ids.txt に書く。手元だけ（2026-11-12）
2026-11-13 依頼者「項目表は1件ずつにして」: 行の塊が全部終わるのを待たず、その行が流れ始めたあと（run.log の「始め」より後）に
結果が出たケースは、1件ずつ止めるのをやめて項目表に出す。"""
import csv, json, os, re, datetime
os.chdir(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
m = {r['cases/のテストID']: r['一覧のテストID'] for r in csv.DictReader(open('../integration_test/casegen/all_test_cases_id_map.tsv'), delimiter='\t')}
done = set(open('.runs/rerun/done.tsv').read().splitlines()) if os.path.exists('.runs/rerun/done.tsv') else set()
# 行ごとの最後の「始め」の時刻（JST）
started = {}
if os.path.exists('.runs/rerun/run.log'):
    for l in open('.runs/rerun/run.log', errors='ignore'):
        g = re.match(r'^\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\] lane\d+ (\S+) (.*) 始め$', l.rstrip('\n'))
        if g:
            nums = '' if g.group(3) == '全件' else g.group(3)
            started[(g.group(2), nums)] = g.group(1).replace(' ', 'T')
import subprocess
_ct = {}
def commit_time(h):
    if h not in _ct:
        r = subprocess.run(['git', 'show', '-s', '--format=%ct', h], capture_output=True, text=True)
        _ct[h] = int(r.stdout.strip() or 0) if r.returncode == 0 else 0
    return _ct[h]
_ft = {}
def feature_code_time(fid):
    # その機能の spec・seeds を最後に直したコミットの時刻（2026-11-13: 同じケースが別の行にも入っていて、行が始まるまで止まり続けた）
    if fid not in _ft:
        k = fid.lower()
        r = subprocess.run(['git', 'log', '-1', '--format=%ct', '--', f'spec/{k[:3]}/{k}*', f'seeds/{k}*'], capture_output=True, text=True)
        _ft[fid] = int(r.stdout.strip() or 0)
    return _ft[fid]
def ran_after(fid, n, t0):
    p = f'evidence_dev/{fid}/IT-{fid}-{n}/result.json'
    if not os.path.exists(p): return False
    try: j = json.load(open(p))
    except Exception: return False
    when = str(j.get('実施日時') or '')[:19]
    if t0 and when >= t0: return True
    # その機能の今のコードで流れた結果なら、行がまだ始まっていなくても出す（流し直しの目的は今のコードで流すこと）
    h = str(j.get('E2Eのコミット') or '').split('（')[0].strip()
    return bool(h) and commit_time(h) >= feature_code_time(fid) > 0
ids = set(); reshoot = False; released = 0; flipped = []
for l in open('.runs/rerun/list.tsv'):
    l = l.rstrip('\n')
    if l.startswith('# 赤枠'): reshoot = True
    if l.startswith('# ここから流し直し'): reshoot = False
    if not l or l.startswith('#') or l in done or '\t' not in l: continue
    if reshoot:
        # 赤枠での撮り直し（合否は確定済み）は止めない。ただし撮り直して合格でなくなったものは、切り分けるまで止める（2026-11-13「正確かつ確実に」）
        fid, nums = l.split('\t', 1)
        for n in nums.split():
            pth = f'evidence_dev/{fid}/IT-{fid}-{n}/result.json'
            try: j = json.load(open(pth))
            except Exception: continue
            if str(j.get('実施日時') or '') >= '2026-11-13T10' and j.get('結果') != '合格':
                e = f'IT-{fid}-{n}'; ids.add(m.get(e, e)); flipped.append(e)
        continue
    fid, nums = l.split('\t', 1)
    t0 = started.get((fid, nums.strip()))
    for n in nums.split():
        if ran_after(fid, n, t0): released += 1; continue
        e = f'IT-{fid}-{n}'; ids.add(m.get(e, e))
open('review/rerun_hold_ids.txt', 'w').write('# 直して流し直し待ちのケース（一覧のテストID）。流し直しが済むまで項目表に書かない・画像を写さない（tools/rerun_hold.py が作る）\n' + '\n'.join(sorted(ids)) + '\n')
open('review/reshoot_flipped_ids.txt', 'w').write('\n'.join(sorted(flipped)) + ('\n' if flipped else ''))
print(f'止める {len(ids)} 件・流し直し済みで出す {released} 件・撮り直しで合格でなくなった {len(flipped)} 件')
