# レビュー依頼: M13-11 イベント申込登録（検索入力）の E2E テスト（1巡目）

あなたは独立したレビュアーです。著者は別にいます。読み取りだけで、ファイルを変えないでください。

## 対象（リポジトリ /Users/kkurino/Develop/joolen/hareruya-design-docs）
- e2e/spec/m13/m13-11.spec.ts（テスト16件）
- e2e/seeds/m13-11.ts（シードの画面操作）
- e2e/pages/admin/m13_11_entry_search.ts（画面の部品・セレクタ）

## 正（オラクル）
- テストケースの正本: integration_test/casegen/cases/M13-11_test_cases.tsv（1行1ケース。手順・期待結果）
- シードの正本: integration_test/casegen/cases/M13-11_seed_data.tsv
- 設計書の写し: integration_test/casegen/datapattern/units/M13-11/design.txt
- 基盤の決まり: e2e/README.md・e2e/HANDOFF_codex.md の2章・.claude/skills/hareruya-e2e-case-evidence/references/RULES.md
- 画面の作り（セレクタ・遷移の確認だけに使う。期待値の根拠にしない）: /Users/kkurino/Develop/joolen/ec-cube-enterprise（Twig・Controller・Form）

## 重点観点
1. 操作をせずに合格にしていないか（正本の手順を実行せず元の画面を見て合格にする、など）。
2. 期待結果を弱めていないか（正本の期待結果より緩い確かめ、確かめの抜け、soft にすべき複数項目の扱い）。
3. 正本の手順を飛ばしていないか・順番が違わないか（手順1つ＝step(n) 1つ、最後に expected()）。
4. シードがシード表の投入方法どおりか（画面から作る・控える呼び名・needs）。DB で書き込んでいないか。
5. セレクタが実在する画面要素を指しているか（ec-cube-enterprise の Twig で確認）。
6. テスト・注記・確かめのメッセージに物理名（テーブル名・カラム名・ルート名）が出ていないか（セレクタ・HTTP パス・SQL の中は可）。

## 対象外（指摘しない）
- 正本（cases/）・設計書そのものの書き方。正本を直す提案はしない（食い違いは「正本の問題」として挙げるだけ）。
- テストが無い4件（DB での準備が要るなど、意図的に実装していない）。
- コードの書き方の好み・リファクタリング。

## 出力形式
指摘が無ければ `NONE` の1語だけ。
指摘ごとに次の4行（重大度は 高/中/低）:
- 主張:（何が問題か。テストIDかファイル:行）
- 実際:（根拠。file:line を必ず示す）
- 判定:（偽の合格／期待の弱め／手順の抜け／セレクタの誤り／物理名／その他）と重大度
- 修正案:（e2e/ の中での直し方）
