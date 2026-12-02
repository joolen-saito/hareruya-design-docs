import csv
from pathlib import Path
U=Path('/home/y-saito/Developments/hareruya-design-docs/scenario_test/user_scenario'); D=U/'業務シナリオ/テストケース/差分'
def rd(s): return list(csv.reader(open(D/f'{s}.tsv',encoding='utf-8'),delimiter='\t'))
def wr(s,R):
    with open(D/f'{s}.tsv','w',encoding='utf-8',newline='') as f: csv.writer(f,delimiter='\t',lineterminator='\n').writerows(R)
def add(s,*rows):
    R=rd(s); ks={tuple(r) for r in R}
    for r in rows:
        r=list(r)+['']*(5-len(r))
        if tuple(r) not in ks: R.append(r)
    wr(s,R)
def rep(s,a,b,n=1,t=None):
    R=rd(s); k=0
    for r in R:
        if t and r[0]!=t: continue
        for i in range(5):
            k+=r[i].count(a); r[i]=r[i].replace(a,b)
    assert k==n,(s,a[:40],k); wr(s,R)
def drop(s,f,n=1):
    R=rd(s); K=[r for r in R if not f(r)]; assert len(R)-len(K)==n,(s,len(R)-len(K)); wr(s,K)
def setx(s,t,kind,target,a=None,b=None):
    """同じ行があれば差し替え、無ければ足す"""
    R=rd(s); hit=[r for r in R if r[0]==t and r[1]==kind and r[2]==target]
    assert len(hit)<2,(s,t,kind,target)
    if hit:
        if a is not None: hit[0][3]=a
        if b is not None: hit[0][4]=b
    else: R.append([t,kind,target,a or '',b or ''])
    wr(s,R)
def l4(sid,a,b,n=1):
    p=next(U.glob(f'*/{sid}_*.md'),None) or next(U.glob(f'通しシナリオ/*/{sid}_*.md')); t=p.read_text(encoding='utf-8'); assert t.count(a)==n,(sid,a[:40],t.count(a)); p.write_text(t.replace(a,b),encoding='utf-8')
