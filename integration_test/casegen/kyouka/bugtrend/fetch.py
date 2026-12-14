#!/usr/bin/env python3
"""Backlog の結合テスト課題（種別 957566）を読み取りだけで取り、傾向の分析に使う項目だけを issues.json に残す。 fetch.py

残す項目: 課題番号・件名・本文・状態・カテゴリ・優先度・作成日時・更新日時・カスタム属性（名前と値）。
人の名前（担当者・登録者・更新者）は残さない（傾向の分析に使わない）。書き込みはしない（allow_write=False）。
"""
import json, pathlib, sys
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[3] / "design_impl_drift_report"))
from lib_backlog import BacklogClient

c = BacklogClient.from_environment(allow_write=False)
pid = c.get_project("ECCUBE_HARERUYA")["id"]
out, off = [], 0
while True:
    r = c.get("/issues", {"projectId[]": [pid], "issueTypeId[]": [957566], "count": 100,
                          "offset": off, "order": "asc", "sort": "created"})
    out += r
    if len(r) < 100:
        break
    off += 100


def cf(i):
    d = {}
    for f in i.get("customFields") or []:
        v = f.get("value")
        if isinstance(v, dict):
            v = v.get("name")
        elif isinstance(v, list):
            v = [x.get("name") if isinstance(x, dict) else x for x in v]
        d[f["name"]] = v
    return d


slim = [{"key": i["issueKey"], "summary": i.get("summary") or "", "description": i.get("description") or "",
         "status": i["status"]["name"], "category": [x["name"] for x in i.get("category") or []],
         "priority": (i.get("priority") or {}).get("name"), "created": i.get("created"), "updated": i.get("updated"),
         "custom": cf(i)} for i in out]
(HERE / "issues.json").write_text(json.dumps(slim, ensure_ascii=False, indent=0), encoding="utf-8")
print(len(slim), "件")
