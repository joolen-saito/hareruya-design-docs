### 指摘（B05-04 / ZG-B05-04-001）
- 主張: バッチ名の引数に関する項目を、外したケース「IT-B05-04-001と同じ確かめ」とする。
- 実際: [design.txt](/home/y-saito/Developments/hareruya-design-docs/integration_test/casegen/zero_gap/units/B05-04/design.txt:58) L0057 は引数が無い・一致しない場合を定める。一方、excluded.tsv の IT-B05-04-001 は連携対象外の受注を確かめるケースであり、引数を確かめるのは IT-B05-04-014・015 である。
- 判定: 根拠の誤り
- 修正案: 仕分けの除外ケースIDを014・015に訂正する。
