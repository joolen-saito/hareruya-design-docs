import json,csv,collections
G={"在庫":"3980 4381 4537 4538 4539 4578 4579 4580 4583 4584 4587 4737 4979 5019 5036 5037 5044 5045 5144",
"スマレジ":"4591 5008 5050 5105 5112 5124",
"金額":"3983 3988 4008 4009 4025 4035 4114 4122 4154 4240 4271 4316 4518 4546 4568 4569 4572 4588 4598 4599 4600 4601 4605 4720 4927 4996 5001 5035 5046 5054 5089"}
g={k:n for n,v in G.items() for k in v.split()}
def cf(i,k): return next(((f["value"] or {}).get("name") or "" for f in i["customFields"] if f["id"]==k),"")
t=json.load(open("other/targets.json")); assert set(g)<={i["issueKey"][16:] for i in t}
R=[]
for i in t:
    k=i["issueKey"][16:]
    if "在庫管理" in i["summary"] or any("在庫管理" in c["name"] for c in i["category"]): g.setdefault(k,"在庫")
    R.append([i["issueKey"],i["status"]["name"],cf(i,130403),"P3","P2" if k in g else "P3",f"{g[k]}に関わるため一律でP3以外（依頼者 12/22 決定）" if k in g else "金額・在庫・スマレジに直接は関わらない（P3のまま）",i["summary"]])
w=csv.writer(open("other/plan.tsv","w"),delimiter="\t",lineterminator="\n");w.writerow("課題 状態 解析結果 判定時の重要度 新しい重要度 理由 件名".split());w.writerows(R)
u=[r for r in R if r[4]=="P2"]
print(len(R),len(u),collections.Counter(g.values()),collections.Counter(r[2] or "空" for r in u))
for n in G: print(n," ".join(r[0][16:] for r in u if g[r[0][16:]]==n))
