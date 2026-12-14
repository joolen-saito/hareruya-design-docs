# 敵対レビュー依頼：1週目のバグ率で選んだ機能の強化テスト（2巡目・api2）

あなたはレビュアーである。著者とは別人として、下の強化テストのケースを根拠と突き合わせ、誤りを指摘せよ。ファイルは変更しない。スクリプトやコマンドは読むだけで実行しない（grep・cat 等の閲覧は可。rg は使わない）。出力は日本語。
レビューは事実確認に限る。設計書に無い仕様を足す提案はしない。

## 背景（依頼者 2026-12-14）

結合テストの1週目で機能ごとのバグ率（不合格÷消化）を分析し、バグ率25%以上で、実装バグの不合格が全体の率より明らかに多い38機能を選んだ。依頼者は「38機能の強化テストのケースを作って」と決めた。
強化テストは、見つかった実装バグ（Backlog の課題）を手がかりに、**まだどのケースも確かめていない所**に同じ種類・近い条件の不具合が残っていないかを確かめるケースである。著者は課題ごとに3つの向き（横展開＝同じ種類の定めが別の所にあるか／周辺＝不具合が出た条件の近くで設計書が別の結果を定める値・状態／波及＝保存・更新された値が次にどこへ出るか）を検討して観点の項目（items）を挙げ、項目ごとに ケース化／既存ケースで確認済み／ケースにしない を決めた（dispositions）。**件数のノルマは無い。** 1週目に不合格になったケースは、課題の修正のあと2週目に再実施するので、同じ確かめを作らない。

## 対象（/home/y-saito/Developments/hareruya-design-docs/integration_test/casegen/ 配下）

| 機能ID | 1週目 | ファイル |
| --- | --- | --- |
| A02-04 | ポップアップ用カード情報取得（旧商品ID）・消化15・不合格5（実装バグ5・課題1） | `kyouka/bugrate_1st/cases/A02-04_kb_test_cases.tsv`・`A02-04_kb_seed_data.tsv`・`A02-04_kb_items.tsv`・`A02-04_kb_dispositions.tsv` |
| A05-04 | スマレジ受信処理・消化21・不合格9（実装バグ7・課題3） | `kyouka/bugrate_1st/cases/A05-04_kb_test_cases.tsv`・`A05-04_kb_seed_data.tsv`・`A05-04_kb_items.tsv`・`A05-04_kb_dispositions.tsv` |
| A14-01 | カードIDからカード情報を取得・消化15・不合格12（実装バグ12・課題2） | `kyouka/bugrate_1st/cases/A14-01_kb_test_cases.tsv`・`A14-01_kb_seed_data.tsv`・`A14-01_kb_items.tsv`・`A14-01_kb_dispositions.tsv` |
| A14-02 | カード詳細IDからカード詳細情報を取得・消化9・不合格4（実装バグ3・課題3） | `kyouka/bugrate_1st/cases/A14-02_kb_test_cases.tsv`・`A14-02_kb_seed_data.tsv`・`A14-02_kb_items.tsv`・`A14-02_kb_dispositions.tsv` |
| A15-01 | ログイン・消化15・不合格9（実装バグ8・課題1） | `kyouka/bugrate_1st/cases/A15-01_kb_test_cases.tsv`・`A15-01_kb_seed_data.tsv`・`A15-01_kb_items.tsv`・`A15-01_kb_dispositions.tsv` |
| A15-02 | ログアウト・消化6・不合格5（実装バグ4・課題1） | `kyouka/bugrate_1st/cases/A15-02_kb_test_cases.tsv`・`A15-02_kb_seed_data.tsv`・`A15-02_kb_items.tsv`・`A15-02_kb_dispositions.tsv` |
| A15-05 | ユーザー情報変更・消化9・不合格4（実装バグ4・課題2） | `kyouka/bugrate_1st/cases/A15-05_kb_test_cases.tsv`・`A15-05_kb_seed_data.tsv`・`A15-05_kb_items.tsv`・`A15-05_kb_dispositions.tsv` |
| A15-09 | デッキ情報登録・消化55・不合格40（実装バグ39・課題2） | `kyouka/bugrate_1st/cases/A15-09_kb_test_cases.tsv`・`A15-09_kb_seed_data.tsv`・`A15-09_kb_items.tsv`・`A15-09_kb_dispositions.tsv` |
| A15-10 | デッキ情報登更新・消化18・不合格14（実装バグ14・課題2） | `kyouka/bugrate_1st/cases/A15-10_kb_test_cases.tsv`・`A15-10_kb_seed_data.tsv`・`A15-10_kb_items.tsv`・`A15-10_kb_dispositions.tsv` |
| A15-11 | デッキ情報削除・消化4・不合格3（実装バグ3・課題1） | `kyouka/bugrate_1st/cases/A15-11_kb_test_cases.tsv`・`A15-11_kb_seed_data.tsv`・`A15-11_kb_items.tsv`・`A15-11_kb_dispositions.tsv` |
| A15-12 | デッキ情報参照・消化40・不合格10（実装バグ10・課題2） | `kyouka/bugrate_1st/cases/A15-12_kb_test_cases.tsv`・`A15-12_kb_seed_data.tsv`・`A15-12_kb_items.tsv`・`A15-12_kb_dispositions.tsv` |
| A15-18 | デッキ更新インポート・消化43・不合格17（実装バグ12・課題1） | `kyouka/bugrate_1st/cases/A15-18_kb_test_cases.tsv`・`A15-18_kb_seed_data.tsv`・`A15-18_kb_items.tsv`・`A15-18_kb_dispositions.tsv` |
| A17-01 | 検索クエリに一致する記事情報1件を取得・消化16・不合格7（実装バグ5・課題3） | `kyouka/bugrate_1st/cases/A17-01_kb_test_cases.tsv`・`A17-01_kb_seed_data.tsv`・`A17-01_kb_items.tsv`・`A17-01_kb_dispositions.tsv` |

機能ごとに次を読む。
- 追加ケース（13列。末尾の項目IDは観点の項目）、追加シード、項目（項目ID・判定ID・根拠の行・確かめること・課題・種類）、仕分け（上の表のファイル）
- 設計書 `kyouka/bugrate_1st/units/<機能ID>/design.txt`（行頭 L0001 が行番号。`#####` の行はシートの境目）。項目の根拠が他の機能のときは `kyouka/bugrate_1st/units/<その機能ID>/design.txt` か `combination/units/<その機能ID>/design.txt`
- 実装バグの課題 `kyouka/bugrate_1st/units/<機能ID>/bugs.md`、1週目の不合格の行 `kyouka/bugrate_1st/units/<機能ID>/failed.tsv`
- 外したケース `kyouka/bugrate_1st/units/<機能ID>/excluded.tsv`（保留・未確定・範囲外・重複・単体テストレベル）
- 既存のケースとシード `cases/<機能ID>_test_cases.tsv`・`<機能ID>_seed_data.tsv`、関わる機能のケース `cases/<機能ID>_test_cases.tsv`

規約は `kyouka/bugrate_1st/GEN_PROMPT.md`（「作らないもの」の表と「いま用意できる環境」を必ず読む）、裁定は `sheetmap/FIX_R1_BRIEF.md`（A〜L、C'）・`FIX_R2_BRIEF.md`（M〜O）、範囲は `integration_test/SCOPE.md`、前提条件は `precond/README.md`、判定単位は `integration_test/viewpoint_canonical/viewpoints_canonical.tsv`。
設計書の中の食い違いは、Excel 由来の本文 ＞ 埋め込みの「表示メッセージ」節 ＞ 埋め込みの「現行仕様」節の順に採り、改訂後を優先する。
期待結果の根拠は設計書に限る。**課題の本文が書く「期待」や現行の動きは根拠にならない**（設計書で確かめられるものだけ）。実装（`/home/y-saito/Developments/ec-cube-enterprise`）は、事前準備と手順の実行可能性を確かめるためにだけ読む。実装と設計書が違うことは指摘しない（それが課題であり、強化テストが見つけたいもの）。
`kyouka/bugrate_1st/review/` の `*_out.txt`・`kyouka/bugrate_1st/prompts/` と、上の表に無い機能の kyouka/bugrate_1st/cases のファイルは読まない。

## 前の巡

1巡目の指摘が `kyouka/bugrate_1st/review/<機能ID>_R1_findings.md`、著者の処置が `kyouka/bugrate_1st/review/<機能ID>_R1_dispositions.tsv` にある。却下の理由が設計書の原文に照らして妥当なら、同じ指摘を繰り返さない。採用したはずの指摘が実際に直っているか、直した結果に新しい誤りが入っていないかを見て、新しい事実の指摘だけを挙げる。

## 意図的であり指摘対象外のもの

- 連鎖IDが空欄、要求IDが空欄であること。既存ケースを変えていないこと。出典に強化テストの印・課題の番号が無いこと（合流のときに付ける）。
- ケースが0件の機能や、課題の向きの一部に項目が無いこと（件数のノルマは無い）。
- 画面で作れない状態（送信履歴・連携フラグ・日時など）を理由つきで DB へ直接入れること、バッチを cron の次の実行で起動されたものとして書くこと、日時を投入時点からの相対で書くこと（2026-10-19・12-03 の依頼者決定）。
- 「作らないもの」の表に当たるケースが無いこと。
- シードの投入方法が「未確定: …」と書かれていること。
- 商品がグッズ商品CSV登録で作られ、在庫が在庫変更CSV登録と承認で入ること（2026-10-19 の決まり）。URL が `https://replace-dev.hareruyamtg.com:8443`・`img/goods/…` であること。

## 重点観点

1. **期待結果の誤り・設計書に無い期待**: 期待結果が設計書の記述（項目の根拠の行とその節）と事前準備の値だけから一意に出るか。課題の本文や現行の動きだけを根拠にしていないか。
2. **項目の根拠**: 根拠の行が、項目の「確かめること」を本当に定めているか。判定IDの観点表の判定単位・適用条件がその定めに当たるか。
3. **作らないものに当たるのに作ったケース**: 単体テストレベル（1項目・相関の入力チェック、1つの値の書式・変換・型、計算式、検索の一致のしかた・並び順、サニタイズ、1つの文言の言い回し）、**1週目のケース（不合格のものを含む）・関わる機能のケースと同じ確かめ**（同じ扱いの値を含む）、外したケースと同じ確かめ、用意しない前提（中継・模擬応答・時刻固定・障害・他のケースの隔離）を使うもの。
4. **成立しない前提・手順**: 事前準備の状態から手順を実行して期待結果に到達できるか。単独で成立するか。共有の開発環境で他の方のデータがあっても期待結果が変わらないか。API を直接呼ぶ手順が、同じ冊子の既存ケースの認証・ヘッダの書き方と合っているか。
5. **仕分けの誤り**: 「既存ケースで確認済み」としたもののうち、挙げたケースが実際にはその定め・条件を確かめていないもの。「ケースにしない」としたもののうち、設計書から期待結果が一意に決まり、作らないものにも当たらないもの。
6. 1ケースに確かめる所の違う期待結果が混じっていないか。物理名の混入。

## 出力形式

指摘が無ければ `NONE` の1語。あれば1件ごとに次の形で、テストIDの順に書く。確信の持てないものは挙げない。見出しの括弧の先頭は必ず機能ID。

```
### 指摘（<機能ID> / <テストID または 項目ID>）
- 主張: ケースまたは仕分けの記述（要点の引用）
- 実際: 設計書の事実（design.txt の行番号。原文を引く）
- 判定: 期待結果の誤り／設計書に無い期待／根拠の誤り／作らないものに当たる／成立しない前提・手順／確認済みでない／ケースにできる／複数の期待結果／重複
- 修正案: 結論を先に置いた1〜2文
```
