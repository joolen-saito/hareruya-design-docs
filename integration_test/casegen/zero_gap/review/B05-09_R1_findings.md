### 指摘（B05-09 / ZG-B05-09-001）
- 主張: 「取引の起こし方は設計書にも既存ケースにも無い」「Webhookで先に登録される」ためケースにしない。
- 実際: [design.txt](/home/y-saito/Developments/hareruya-design-docs/integration_test/casegen/zero_gap/units/B05-09/design.txt:20) L0019 は直近5時間の取引取得、L0031 はECCUBE側に取引IDが未登録の場合の再連携を定める。既存の IT-A01-01-039 にはスマレジ試験環境のレジで取引を完了する手順があり、今回の A01-02 ケース013・014はWebhook処理後に保存済み記録をDBから削除して未保存状態を作っている。
- 判定: ケースにできる
- 修正案: 実物のレジで専用取引を作り、Webhook処理後にその取引のECCUBE側の記録を削除して、次の定期起動後に当該取引だけを確認するケースへ仕分け直す。
