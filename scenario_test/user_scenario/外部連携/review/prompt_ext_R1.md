あなたはシナリオテストの敵対レビューの担当です。事実の誤りだけを、根拠（ファイルと引用文）つきで指摘してください。スコープの拡大・言い回しの好み・実装の直し方は書かないでください。

作業フォルダ：/home/y-saito/Developments/hareruya-design-docs/scenario_test/user_scenario（読むだけ）
正本：/home/y-saito/Developments/hareruya-design-docs/excel_to_html/output/*.html と functions/*/*.md。新実装：/home/y-saito/Developments/ec-cube-enterprise。設計書の中では、Excel 由来の欄 ＞ 表示メッセージ節 ＞ 現行仕様節。

背景：依頼者の「外部連携（WordPress・プリンター・スマレジ・MTGバイヤー・デッキビルダー・GA4 など）もシナリオの中に盛り込んで」を受け、
(1) 業務フローのシナリオの手順書に、外部連携の確かめの手順を足した（ケースの数は増やさない。1つのテストの中の手順として足す）
(2) お客様向けの「外部連携の対応表」（提出用/外部連携.tsv と tools/external_links.py）を足した

見てほしいもの：
A. 足した手順（差分：外部連携/review/diff_embed_1201.txt。対象は UTS-01 の手順1-2・2-2・4-2・9-2、UTH-01 の13-2〜13-4、UOR-01 の4-2、UPC-01 の14-2、UTH-04 の34-2・36-2、UDK-04 の4-2、UDK-02 の準備P5とT02）。
   - 期待値が設計書（0310 F10-01〜03、0301、0303、0502 A02-01、0516 A16-02、0515 A15-01・08・09・14・16、0306 F06-16）と合うか
   - その手順を書いたテストの行（T35・T28・T03・T04・T02・T01・T05・T13）の条件で、前の手順のデータからその期待値になるか（例：かごの合計金額、商品小計、在庫、価格、件数、アーキタイプが新規か既存か、直近の大会に登録する行か）
   - その行が実施するテスト（各 matrix*/selected.tsv）に入っているか
   - 根拠の節の引用が原文にあるか
B. 提出用/外部連携.tsv の各行：「元の行」の網羅の表（外部連携/・スマレジ連携/・MTGバイヤー/・分析・集計/ の scenario_list.md）の「シナリオ」の列のIDのうち、そのシナリオの手順書（*/<ID>_*.md か 通しシナリオ/*/<ID>_*.md）が、その連携の内容を実際に通っていない組。表示用に展開したものが scratchpad の rows_customer.txt（パス：/tmp/claude-1000/-home-y-saito-Developments-hareruya-design-docs/c4f1b0b4-b8fe-429f-aed8-984bea8f7da1/scratchpad/ext/rows_customer.txt）にある
C. 対象外・載せないの理由が事実と違うもの
D. 網羅の表に載っていない外部連携（設計書か業務フローにあるのに、どの行にも無いもの）

出力の形（1件ずつ）：
判定: 誤り｜疑い
対象: ファイルと行・手順（または 連携先／連携の内容／シナリオID）
事実: 何が違うか
根拠: ファイルと、原文の引用
指摘が無ければ NONE とだけ書く。
