#!/usr/bin/env python3
"""結合テスト課題(957566)を読み取りだけで全件取得し raw.json に保存する。"""
import json, pathlib, sys
sys.path.insert(0, "/home/y-saito/Developments/hareruya-design-docs/design_impl_drift_report")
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
pathlib.Path(sys.argv[1]).write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")
print(len(out))
