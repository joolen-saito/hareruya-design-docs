あなたはシナリオテストの敵対レビューの担当です。事実の誤りだけを、根拠（ファイルと引用文）つきで指摘してください。スコープの拡大・言い回しの好み・実装の直し方は書かないでください。

作業フォルダ：/home/y-saito/Developments/hareruya-design-docs/scenario_test/user_scenario（読むだけ）
正本：/home/y-saito/Developments/hareruya-design-docs/excel_to_html/output/*.html と functions/*/*.md。新実装：/home/y-saito/Developments/ec-cube-enterprise。設計書の中では、Excel 由来の欄 ＞ 表示メッセージ節 ＞ 現行仕様節。

背景：依頼者の「外部連携（WordPress・プリンター・スマレジ・MTGバイヤー・デッキビルダー・GA4 など）もシナリオの中に盛り込んで」を受け、
(1) 業務フローのシナリオの手順書に、外部連携の確かめの手順を足した（ケースの数は増やさない。1つのテストの中の手順として足す）
(2) お客様向けの「外部連携の対応表」（提出用/外部連携.tsv と tools/external_links.py）を足した

見てほしいもの（3巡目・最後。これだけ）：
提出用/外部連携.tsv の「判定」が「テストする」の行のうち、表示用の rows_customer.txt にある「通すシナリオ」の全部の組（連携の内容 × シナリオID）。1組ずつ、そのシナリオの手順書（*/<ID>_*.md か 通しシナリオ/*/<ID>_*.md）の手順・行（L3・例外）・終わったあとに確かめることを読み、その連携の内容を実際に通っていない組だけを挙げる。「別のシナリオで確かめる」と書いてあるだけのものは、通っていない。
表示用：/tmp/claude-1000/-home-y-saito-Developments-hareruya-design-docs/c4f1b0b4-b8fe-429f-aed8-984bea8f7da1/scratchpad/ext/rows_customer.txt
1・2巡目の指摘と扱い：外部連携/review/dispositions_ext_R1.md・dispositions_ext_R2.md（同じ指摘をくり返さない）

出力の形（1件ずつ）：
判定: 誤り｜疑い
対象: 連携先／連携の内容／シナリオID
事実: 何が違うか
根拠: ファイルと、原文の引用
最後に「見た組：N組」と書く。指摘が無ければ NONE と「見た組：N組」だけを書く。
