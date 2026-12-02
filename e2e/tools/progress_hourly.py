#!/usr/bin/env python3
"""時間帯ごとの進み具合（手元だけ・2026-11-12）。
  テストの実施: evidence_dev/*/history.tsv の実施日時を1時間ごとに数える（結果別）
  テストの実装: kurino のコミットで新しく足された caseTest の数（spec）を、コミットの時刻で1時間ごとに数える
  python3 tools/progress_hourly.py [--since 2026-11-11T12]
"""
import csv, glob, re, subprocess, sys, collections
since = sys.argv[sys.argv.index('--since') + 1] if '--since' in sys.argv else '2026-11-11T12'
run = collections.defaultdict(collections.Counter)
for f in glob.glob('evidence_dev/*/history.tsv'):
    for r in csv.DictReader(open(f), delimiter='\t'):
        t = (r.get('実施日時') or '')[:13]
        if t >= since: run[t][r.get('結果') or '?'] += 1
impl = collections.Counter()
log = subprocess.run(['git', 'log', 'kurino', f'--since={since.replace("T", " ")}:00', '--format=@@%ad', '--date=format:%Y-%m-%dT%H', '-p', '--', 'spec'], capture_output=True, text=True).stdout
cur = None
for l in log.splitlines():
    if l.startswith('@@20'): cur = l[2:]; continue
    if cur and re.match(r'^\+\s*caseTest(\.\w+)?\("IT-', l): impl[cur] += 1
    if cur and re.match(r'^-\s*caseTest(\.\w+)?\("IT-', l): impl[cur] -= 1
hours = sorted(set(run) | set(impl))
print('時間帯\t実施計\t合格\t不合格\t未判定\tスキップ\t実装（足したテスト）')
tot = collections.Counter(); ti = 0
for h in hours:
    c = run[h]; n = sum(c.values()); tot.update(c); ti += impl[h]
    print(f'{h[5:10]} {h[11:13]}時\t{n}\t{c["合格"]}\t{c["不合格"]}\t{c["未判定"]}\t{c["スキップ"]}\t{impl[h] if impl[h] else ""}')
print(f'合計\t{sum(tot.values())}\t{tot["合格"]}\t{tot["不合格"]}\t{tot["未判定"]}\t{tot["スキップ"]}\t{ti}')
