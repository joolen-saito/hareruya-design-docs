import sys; sys.path.insert(0,'tools')
import re,build_cases as bc
area=sys.argv[1]; only=set(sys.argv[2:])
cases,err,where,bs=bc.build(area,only)
for c in cases:
    pre=c['rows'][0][1]; sid,name=c['id'].split('/')
    txt='\n'.join(r[1]+'\n'+r[2] for r in c['rows'][1:])
    names=set(re.findall(r'シナリオ試験[^\s「」、。・（）()：＝/／]*',txt)); pn=set(re.findall(r'シナリオ試験[^\s「」、。・（）()：＝/／]*',pre))
    miss={n for n in names if n not in pn and not any(p in n or n in p for p in pn if len(p)>6)}
    other=set(re.findall(r'(?<![A-Z0-9-])([TEXZVR]\d{1,2})(?!\d)',pre+txt))-{name}
    pub=[]
    m=set(re.findall(r'「(公開|非公開|廃止)」',pre))
    print(c['id'],'| 前提に無い名前:' ,sorted(miss) if miss else '-','| ほかの行の番号:',sorted(other) if other else '-') if miss or other else None
