### 指摘（A01-02 / IT-A01-02-014）
- 主張: 返品の履歴IDが保存されることを、取引のケース013とは別に確認する。
- 実際: [design.txt](/home/y-saito/Developments/hareruya-design-docs/integration_test/casegen/zero_gap/units/A01-02/design.txt:24) L0023 は「02:取引」または「12:返品」の未保存IDを同じ条件で抽出すると定める。ケース013・014の期待結果は、どちらもそのIDが保存されることだけである。
- 判定: 重複
- 修正案: ケース014を外し、この保存結果はケース013を代表として確認する。
