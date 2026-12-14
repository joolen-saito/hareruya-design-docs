### 指摘（B05-02 / IT-B05-02-056）
- 主張: 在庫変動理由に、受注番号の8桁ゼロ埋めと明細価格を連結した文言が表示されることを確認する。
- 実際: [design.txt](/home/y-saito/Developments/hareruya-design-docs/integration_test/casegen/zero_gap/units/B05-02/design.txt:77) L0076 はメモの文言を定める。このケースの合否は、その文言への連結・書式変換の結果そのものに依存し、SCOPE.md はそれを単体テストの範囲としている。
- 判定: 作らないものに当たる
- 修正案: ケース056を結合テストから外し、メモの編集結果として扱う。

### 指摘（B05-02 / IT-B05-02-057）
- 主張: メールの受注番号が8桁にゼロ埋めされていることを確認する。
- 実際: [design.txt](/home/y-saito/Developments/hareruya-design-docs/integration_test/casegen/zero_gap/units/B05-02/design.txt:69) L0068 は「8桁のゼロ埋めにする」と定める。このケースが確認するのは受注番号1値のパディング結果そのもので、SCOPE.md の単体テスト範囲に当たる。
- 判定: 作らないものに当たる
- 修正案: ケース057を結合テストから外す。

### 指摘（B05-02 / IT-B05-02-060）
- 主張: 英語テンプレートのメールは「本文に日本語の文字が含まれない」ことを期待する。
- 実際: [design.txt](/home/y-saito/Developments/hareruya-design-docs/integration_test/casegen/zero_gap/units/B05-02/design.txt:79) L0078 は「会員の都道府県が海外のときは英語」のテンプレートを使うと定めるだけで、本文中の日本語文字を禁止していない。
- 判定: 設計書に無い期待
- 修正案: 日本語文字が含まれないという条件を期待結果から外し、英語テンプレートの確認に絞る。
