### 指摘（A06-16 / IT-A06-16-010）
- 主張: `PUT /api/otcBuyOrder/〔受注ID〕/doublecheck.json` を送信し、HTTP 200を確認する。
- 実際: [design.txt](/home/y-saito/Developments/hareruya-design-docs/integration_test/casegen/zero_gap/units/A06-16/design.txt:16) L0015 はそのURLを記すが、eeの実行入口は `processes.tsv` 上 `/api/v1/admin/otcBuyOrder/{id}/doublecheck.json` である。記載された送信先では本機能の入口に到達しない。
- 判定: 成立しない前提・手順
- 修正案: 試験環境で本機能に到達できる送信手順を確定し、ケースを直す。

### 指摘（A06-16 / IT-A06-16-011）
- 主張: ケース010と同じURLへのPUT後、買取詳細画面のダブルチェック者を確認する。
- 実際: [design.txt](/home/y-saito/Developments/hareruya-design-docs/integration_test/casegen/zero_gap/units/A06-16/design.txt:16) L0015 のURLと、eeの実行入口 `/api/v1/admin/otcBuyOrder/{id}/doublecheck.json` は異なる。この手順では画面確認に先立つ更新要求が本機能に届かない。
- 判定: 成立しない前提・手順
- 修正案: ケース010と併せて、更新要求が届く手順を確定する。
