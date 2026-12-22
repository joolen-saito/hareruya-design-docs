import json,re,collections
def cf(i,k):
    for f in i["customFields"]:
        if f["id"]==k: return (f["value"] or {}).get("name") or ""
    return ""
t=[i for i in json.load(open("other/raw.json")) if i["status"]["id"]!=4 and cf(i,132789)=="P3" and cf(i,130403)!="実装バグ"]
json.dump(t,open("other/targets.json","w"),ensure_ascii=False)
print(len(t),collections.Counter(cf(i,130403) or "空" for i in t),collections.Counter(i["status"]["name"] for i in t))
S="在庫|スマレジ|金額|価格|手数料|送料|ポイント|原価|単価|棚卸|入庫|出庫|参加費|支払|売上|欠品|集計|合計|決済|返金|請求|割引|セール|税|円|￥"
for i in t:
    s=i["summary"];cat="/".join(x["name"].replace("不具合_","") for x in i["category"] if "Ph1" not in x["name"])
    b=re.sub(r"```.*?```|`[^`]*`","",i["description"] or "",flags=re.S)
    c=collections.Counter(re.findall(S,b))
    print(i["issueKey"][16:],("★" if re.search(S,s+cat) else "・")+(cf(i,130403) or "空")[:3],cat[:14],"|",re.sub("^【.*?】","",s)[:150],"|"," ".join(f"{a}{n}" for a,n in c.most_common(4)))
