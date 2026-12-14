# F06-14 予約済み大会一覧 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4475（完了）【実装乖離】フロント_会員_マイイベント・デッキ登録_デッキ登録状況が「登録済み」「未登録」と表示され、設計書の「デッキ登録済み」「デッキ未登録」と違う
- 結んだ不合格: IT-F06-14-010（cases/ IT-F06-14-010）、IT-F06-14-036（cases/ IT-F06-14-041）
- 作成日: 2026-11-26・更新日: 2026-11-30

# 基本情報【必須】
分類：フロント_会員
機能：マイイベント・デッキ登録（F06-14）
課題カテゴリ：不具合_フロント_会員
課題：【実装乖離】フロント_会員_マイイベント・デッキ登録_デッキ登録状況が「登録済み」「未登録」と表示され、設計書の「デッキ登録済み」「デッキ未登録」と違う
設計書：0306_基本設計仕様書(フロント_会員).xlsx

# 再現手順【必須】
1. 開発環境で、デッキ登録ありの大会を2つ用意し、会員でログインして、一方にだけデッキを登録する（もう一方は申込だけでデッキ未登録にする）
2. マイページのマイイベント・デッキ登録（/ja/mypage/event_history）を開く
3. それぞれの大会の行の「デッキ登録状況」を確認する

# 期待される挙動【必須】
- 設計書のマイイベント・デッキ登録の画面項目定義 7「デッキ登録状況」: イベントのデッキを登録されている場合は「デッキ登録済み」、未登録の場合は「デッキ未登録」と表示する。
- 項目表 IT-F06-14-010（E2E のテストID IT-F06-14-010）は「デッキ登録済み」、項目表 IT-F06-14-036（E2E のテストID IT-F06-14-041）は「デッキ未登録」を期待する。

# 現在の挙動【必須】
- デッキを登録した大会は「登録済み」、未登録の大会は「未登録」と表示される（2026-11-19 開発環境。IT-F06-14-036 のデッキ登録/編集ボタン「デッキ登録」は期待どおり）。
- 新アプリの文言が「登録済み」「未登録」になっている。

ec-cube-enterprise デッキ登録状況の表示: `ec-cube-enterprise/src/Eccube/Resource/template/default/Mypage/event_history.twig:143`（origin/develop 81c6b7d859）
```twig
                                <dd class="p-hareruya-deckentry-list__card-value{{ deckId is null ? ' p-hareruya-deckentry-list__card-value--warning' : '' }}">{{ deckId is not null ? 'front.mypage.event_history.deck__registered'|trans : 'front.mypage.event_history.deck__not_registered'|trans }}</dd>
```

ec-cube-enterprise 文言: `ec-cube-enterprise/src/Eccube/Resource/locale/messages.ja.yaml:620-621`
```yaml
front.mypage.event_history.deck__registered: 登録済み
front.mypage.event_history.deck__not_registered: 未登録
```

ベース実装 pf-eccube3: 現行の予約済み大会一覧にはデッキ登録状況の欄が無い（デッキ登録済みの大会の表示はカスタマイズ要件で新規）。探した範囲: `pf-eccube3/app/Plugin/HareruyaEc/Resource/template/default/Mypage/event_history.twig:1-75`


キャプチャ:
![IT-F06-14-010_4.png][IT-F06-14-010_4.png]
![IT-F06-14-036_4.png][IT-F06-14-036_4.png]

# 根拠
- 設計：
  - カスタマイズ要件「予約済み大会に加えてデッキ登録済みの大会の表示を追加」: `hareruya-design-docs/excel_to_html/output/0306_基本設計仕様書(フロント_会員).html:2997`
  - 画面項目定義 7「デッキ登録状況」（「デッキ登録済み」「デッキ未登録」）: `hareruya-design-docs/excel_to_html/output/0306_基本設計仕様書(フロント_会員).html:3026`
- ec-cube-enterprise：
  - 表示: `ec-cube-enterprise/src/Eccube/Resource/template/default/Mypage/event_history.twig:143`
  - 文言: `ec-cube-enterprise/src/Eccube/Resource/locale/messages.ja.yaml:620-621`
- ベース実装：
  - 現行に該当なし（新規）。予約済み大会一覧の表示: `pf-eccube3/app/Plugin/HareruyaEc/Resource/template/default/Mypage/event_history.twig:46-55`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-F06-14-010（E2E のテストID IT-F06-14-010）、IT-F06-14-036（E2E のテストID IT-F06-14-041）。E2E（Playwright）で開発環境にて実施（2026-11-19）。


---

## ECCUBE_HARERUYA-4476（完了）【実装乖離】フロント_会員_マイイベント・デッキ登録_フォーマットのアイコンに略称でなくフォーマットの名称（「スタンダード」「モダン」）が表示される
- 結んだ不合格: IT-F06-14-019（cases/ IT-F06-14-020）
- 作成日: 2026-11-26・更新日: 2026-11-30

# 基本情報【必須】
分類：フロント_会員
機能：マイイベント・デッキ登録（F06-14）
課題カテゴリ：不具合_フロント_会員
課題：【実装乖離】フロント_会員_マイイベント・デッキ登録_フォーマットのアイコンに略称でなくフォーマットの名称（「スタンダード」「モダン」）が表示される
設計書：0306_基本設計仕様書(フロント_会員).xlsx

# 再現手順【必須】
1. 開発環境で、フォーマットにスタンダードとモダンの2つを持つ大会を用意し、会員で申し込む
2. その会員でログインし、マイページのマイイベント・デッキ登録（/ja/mypage/event_history）を開く
3. その大会の行のフォーマットのアイコンを確認する

# 期待される挙動【必須】
- 設計書のマイイベント・デッキ登録の画面項目定義 3「フォーマット」: イベントに登録されている各フォーマットの略称をアイコン表示する。
- 現行もフォーマットごとのアイコン（フォーマットの略称のコードで選ぶ画像）を並べている。
- 補足: 項目表 IT-F06-14-019（E2E のテストID IT-F06-14-020）は略称を「STD」「MOD」とするが、フォーマットのマスタの略称は「St」「Mo」（移行データも同じ）。ケースの略称の値は別に直す要がある。

# 現在の挙動【必須】
- フォーマットのアイコン（色付きのバッジ）の中に「スタンダード」「モダン」と、フォーマットの名称（日本語）が表示される（2026-11-19 開発環境）。
- 新アプリは、バッジの色をフォーマットの略称で選んでいるが、表示する文字に日本語の名称を出している。

ec-cube-enterprise フォーマットのバッジに日本語の名称を出す: `ec-cube-enterprise/src/Eccube/Resource/template/default/Mypage/event_history.twig:102-105`（origin/develop 81c6b7d859）
```twig
                                    <div class="p-hareruya-deckentry-list__format-badges">
                                        {% for format in Event.getFormats().getValues() %}
                                            {% set cssClass = formatCssClassMap[format.getCode()] ?? format.getCode()|lower %}
                                            <span class="p-hareruya-deckentry-list__format-badge p-hareruya-deckentry-list__format-badge--{{ cssClass }}">{{ format.getNameJp() }}</span>
```

ec-cube-enterprise フォーマットのマスタの略称（移行データ）: `ec-cube-enterprise/app/DoctrineMigrations/sql/baseline_database_records.sql:5479-5480`
```sql
	(1, 1, 'スタンダード', 'Standard', 'St', ...
	(2, 1, 'モダン', 'Modern', 'Mo', ...
```

ベース実装 pf-eccube3 はフォーマットの略称のコードでアイコンを選んで表示する: `pf-eccube3/app/Plugin/HareruyaEc/Resource/template/default/Mypage/event_history.twig:34-38`
```twig
                            <div class="event-history-list__item event-history-list__item-format pc">
                                <div class="event-history-list__item__container event-history-list__item__container--format">
                                    {% for format in event.getFormats().getValues() %}
                                        <span class="format-icon format-icon-{{ format.getCode() }} format-icon--mypage"></span>
```


キャプチャ:
![IT-F06-14-019_4.png][IT-F06-14-019_4.png]

# 根拠
- 設計：
  - 画面項目定義 3「フォーマット」（略称をアイコン表示）: `hareruya-design-docs/excel_to_html/output/0306_基本設計仕様書(フロント_会員).html:3022`
  - 現行仕様（フォーマットのアイコンの置き場所）: `hareruya-design-docs/excel_to_html/output/0306_基本設計仕様書(フロント_会員).html:3056`
- ec-cube-enterprise：
  - バッジの表示: `ec-cube-enterprise/src/Eccube/Resource/template/default/Mypage/event_history.twig:102-105`
  - フォーマットのマスタ: `ec-cube-enterprise/app/DoctrineMigrations/sql/baseline_database_records.sql:5479-5480`
- ベース実装：
  - 略称のコードでアイコンを表示: `pf-eccube3/app/Plugin/HareruyaEc/Resource/template/default/Mypage/event_history.twig:25-38`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-F06-14-019（E2E のテストID IT-F06-14-020）。E2E（Playwright）で開発環境にて実施（2026-11-19）。


---

## ECCUBE_HARERUYA-4477（完了）【実装乖離】フロント_会員_マイイベント・デッキ登録_パンくずリストの現在地が「大会デッキ登録」と表示され、画面名「マイイベント・デッキ登録」と違う
- 結んだ不合格: IT-F06-14-020（cases/ IT-F06-14-021）
- 作成日: 2026-11-26・更新日: 2026-11-30

# 基本情報【必須】
分類：フロント_会員
機能：マイイベント・デッキ登録（F06-14）
課題カテゴリ：不具合_フロント_会員
課題：【実装乖離】フロント_会員_マイイベント・デッキ登録_パンくずリストの現在地が「大会デッキ登録」と表示され、画面名「マイイベント・デッキ登録」と違う
設計書：0306_基本設計仕様書(フロント_会員).xlsx

# 再現手順【必須】
1. 開発環境に会員でログインする
2. マイページのマイイベント・デッキ登録（/ja/mypage/event_history）を開く
3. 画面上部のパンくずリストの現在表示中のページ（末尾）を確認する

# 期待される挙動【必須】
- 設計書のマイイベント・デッキ登録のパンくずリストは「⌂ > マイページ > マイイベント・デッキ登録」。画面項目定義 1「パンくずリスト」は現在表示中のページを押下できないようにする。
- カスタマイズ要件でメニュー名を「予約済み大会一覧」から「マイイベント・デッキ登録」に変更している。
- 項目表 IT-F06-14-020（E2E のテストID IT-F06-14-021）は、現在表示中の「マイイベント・デッキ登録」が押下できない状態であることを期待する。

# 現在の挙動【必須】
- パンくずリストは「⌂ > マイページ > 大会デッキ登録」で、現在地の名前が「大会デッキ登録」になっている（2026-11-24 開発環境。現在地が押せないことは期待どおり。画面の見出しは「マイイベント・デッキ登録」）。
- 新アプリのパンくずリストは、この画面の現在地に専用の文言「大会デッキ登録」を使っている。

ec-cube-enterprise パンくずリストの現在地: `ec-cube-enterprise/src/Eccube/Resource/template/default/breadcrumb_nav.twig:141-143`（origin/develop 81c6b7d859）
```twig
        {% elseif route == 'mypage_event_history' %}
            {{ hareruya_breadcrumb.link_li(url('mypage'), 'front.mypage.title'|trans, 2) }}
            {{ hareruya_breadcrumb.current_li('front.mypage.event_history.breadcrumb_title'|trans, 3) }}
```

ec-cube-enterprise 文言（見出しは「マイイベント・デッキ登録」、パンくずは「大会デッキ登録」）: `ec-cube-enterprise/src/Eccube/Resource/locale/messages.ja.yaml:608-609`
```yaml
front.mypage.nav__event_history: マイイベント・デッキ登録
front.mypage.event_history.breadcrumb_title: 大会デッキ登録
```

ベース実装 pf-eccube3: 現行の予約済み大会一覧にパンくずリストは無い（パンくずリストはカスタマイズで新規追加）。探した範囲: `pf-eccube3/app/Plugin/HareruyaEc/Resource/template/default/Mypage/event_history.twig:1-75`


キャプチャ:
![IT-F06-14-020_5.png][IT-F06-14-020_5.png]

# 根拠
- 設計：
  - パンくずリスト「⌂ > マイページ > マイイベント・デッキ登録」: `hareruya-design-docs/excel_to_html/output/0306_基本設計仕様書(フロント_会員).html:2959`
  - カスタマイズ要件 メニュー名の変更: `hareruya-design-docs/excel_to_html/output/0306_基本設計仕様書(フロント_会員).html:2996`
  - 画面項目定義 1「パンくずリスト」: `hareruya-design-docs/excel_to_html/output/0306_基本設計仕様書(フロント_会員).html:3020`
- ec-cube-enterprise：
  - パンくずリストの現在地: `ec-cube-enterprise/src/Eccube/Resource/template/default/breadcrumb_nav.twig:141-143`
  - 文言: `ec-cube-enterprise/src/Eccube/Resource/locale/messages.ja.yaml:608-609`
- ベース実装：
  - 現行に該当なし（新規）: `pf-eccube3/app/Plugin/HareruyaEc/Resource/template/default/Mypage/event_history.twig:1-20`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-F06-14-020（E2E のテストID IT-F06-14-021）。E2E（Playwright）で開発環境にて実施（2026-11-15〜24）。


---

## ECCUBE_HARERUYA-4478（処理済み）【実装乖離】フロント_会員_マイイベント・デッキ登録_英語表示の処理状態・ツールチップの文言が設計書と違う（「Processing Payment」「Event Ended」、ツールチップ「If your payment was interrupted, …」）
- 結んだ不合格: IT-F06-14-030（cases/ IT-F06-14-034）、IT-F06-14-031（cases/ IT-F06-14-035）、IT-F06-14-032（cases/ IT-F06-14-036）、IT-F06-14-036（cases/ IT-F06-14-041）
- 作成日: 2026-11-26・更新日: 2026-12-08

# 基本情報【必須】
分類：フロント_会員
機能：マイイベント・デッキ登録（F06-14）
課題カテゴリ：不具合_フロント_会員
課題：【実装乖離】フロント_会員_マイイベント・デッキ登録_英語表示の処理状態・ツールチップの文言が設計書と違う（「Processing Payment」「Event Ended」、ツールチップ「If your payment was interrupted, …」）
設計書：0306_基本設計仕様書(フロント_会員).xlsx

# 再現手順【必須】
1. 開発環境で、会員に「申込状態が決済中の大会」と「開催日を過ぎた大会（決済中以外）」の申込を用意する
2. その会員でログインし、英語表示のマイイベント・デッキ登録（/en/mypage/event_history）を開く
3. 決済中の大会の処理状態と、ヘルプアイコンを指したときのツールチップを確認する
4. 開催日を過ぎた大会の処理状態を確認する

# 期待される挙動【必須】
- 設計書の表示メッセージ（英語表示）:
  - ステータス列 決済中: 「Proceeding Payment」
  - ステータス列 イベント終了: 「Event Finished」
  - 決済中のヘルプアイコンのツールチップ: 「Your payment procedure has been interrupted or suspended. Please try your registration 30 minutes after.」
- 現行の英語版の画面も同じ文言を出している。
- 項目表 IT-F06-14-030・031・032（E2E のテストID IT-F06-14-034・035・036）の期待結果も同じ。

# 現在の挙動【必須】
- 決済中の処理状態が「Processing Payment」、イベント終了が「Event Ended」、ツールチップが「If your payment was interrupted, please try again after approximately 30 minutes.」と表示される（2026-11-19 開発環境。表示される条件は期待どおり）。

ec-cube-enterprise 英語の文言: `ec-cube-enterprise/src/Eccube/Resource/locale/messages.en.yaml:717-721`（origin/develop 81c6b7d859）
```yaml
front.mypage.event_history.status__finished: Event Ended
front.mypage.event_history.status__not_applied: Not Applied
front.mypage.event_history.status__processing_payment: Processing Payment
front.mypage.event_history.status__nothing_order_id: No Order ID
front.mypage.event_history.status__processing_payment_help: "If your payment was interrupted, please try again after approximately 30 minutes."
```

ec-cube-enterprise 処理状態とツールチップの表示: `ec-cube-enterprise/src/Eccube/Resource/template/default/Mypage/event_history.en.twig:116-131`
```twig
                                {% if Entry is not null and Entry.getEntryStatus().getId() == 1 %}
                                    ...
                                            <span>{{ 'front.mypage.event_history.status__processing_payment'|trans }}</span>
                                    ...
                                                    <p class="c-hareruya-text--sm">{{ 'front.mypage.event_history.status__processing_payment_help'|trans|raw }}</p>
                                    ...
                                {% elseif isFinished %}
                                    <dd class="p-hareruya-deckentry-list__card-value">{{ 'front.mypage.event_history.status__finished'|trans }}</dd>
```

ベース実装 pf-eccube3 の英語版: `pf-eccube3/app/Plugin/HareruyaEc/Resource/template/default/Mypage/event_history.en.twig:49-52`
```twig
                                    Proceeding Payment<a href="/en/help/guide#block4" class="event-history-list__item__errorLink"><img src="/ja/assets/img/help.png" title="Your payment procedure has been interrupted or suspended. Please try your registration 30 minutes after.。"></a>
                                ...
                                    {{ detail.hasFinished() ? 'Event Finished' : entry.getEntryStatus().getNameEn() }}
```


キャプチャ:
![IT-F06-14-030_5.png][IT-F06-14-030_5.png]
![IT-F06-14-031_5.png][IT-F06-14-031_5.png]
![IT-F06-14-032_5.png][IT-F06-14-032_5.png]

# 根拠
- 設計：
  - 表示メッセージ（英語表示の「Proceeding Payment」「Event Finished」、ツールチップの英文）: `hareruya-design-docs/excel_to_html/output/0306_基本設計仕様書(フロント_会員).html:3061`
  - 画面項目定義 6「ヘルプ」（決済中のときだけ表示、ツールチップ）: `hareruya-design-docs/excel_to_html/output/0306_基本設計仕様書(フロント_会員).html:3025`
- ec-cube-enterprise：
  - 英語の文言: `ec-cube-enterprise/src/Eccube/Resource/locale/messages.en.yaml:717-721`
  - 表示: `ec-cube-enterprise/src/Eccube/Resource/template/default/Mypage/event_history.en.twig:116-131`
- ベース実装：
  - 英語版の文言: `pf-eccube3/app/Plugin/HareruyaEc/Resource/template/default/Mypage/event_history.en.twig:49-52`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-F06-14-030（E2E のテストID IT-F06-14-034）、IT-F06-14-031（E2E のテストID IT-F06-14-035）、IT-F06-14-032（E2E のテストID IT-F06-14-036）。E2E（Playwright）で開発環境にて実施（2026-11-19）。
- 関連する課題（完了）: ECCUBE_HARERUYA-2726（日本語のツールチップの文言）。


---

## ECCUBE_HARERUYA-4671（未対応）フロント_会員_マイイベント・デッキ登録_ページ番号が現在ページの前後2つまでしか表示されない（設計は前後最大3つ）
- 結んだ不合格: IT-F06-14-017（cases/ IT-F06-14-018）
- 作成日: 2026-11-27・更新日: 2026-11-27

# 基本情報
マイページのマイイベント・デッキ登録画面（/ja/mypage/event_history）のページ送りで、現在ページの前後に表示されるページ番号が2つまでになっている。

# 完了条件
現在表示しているページ番号の前後最大3つまでのページ番号が表示されること。

# 再現手順
1. 一覧対象（申込済みのイベント）が130件ある会員（f0614_member-018@example.test、プレイヤーID 100035060）でログインする （PW: F0614Pw018!0
![image][IT-F06-14-017_1.png]

![image][IT-F06-14-017_3.png]

![image][IT-F06-14-017_2.png]
）
2. マイページ > マイイベント・デッキ登録を開く（表示件数10件、13ページ）
3. ページ番号5 → 7 → 8 を押す

# 期待される挙動
8ページ目で、8の前に 5・6・7、後に 9・10・11 のページ番号リンクが表示される（4・12 は表示されない）。

# 現在の挙動
8ページ目のページ送りが「前 1 … 6 7 [8] 9 10 … 13 次」になり、5 と 11 が表示されない。
1ページ目も「[1] 2 3 4 5 … 13 次」で、範囲が5ページ分に固定されている。

# 補足情報
▼原因（コードの箇所）
src/Eccube/Controller/Front/Mypage/EventHistoryController.php index() の $paginator->paginate() に page_range の指定が無く、KnpPaginator の既定値（5）になっている（前後2ページ分）。

▼要求元
0306_基本設計仕様書(フロント_会員)　シート「マイイベント・デッキ登録」　画面項目定義 識別ID 10 ページネーション「ページ番号は現在表示しているページ番号から前後最大3つまで表示できる」

▼参考：同種の既起票
ECCUBE_HARERUYA-4669（ポイント履歴）、ECCUBE_HARERUYA-4474（買取履歴一覧）、ECCUBE_HARERUYA-4225（商品一覧）

▼失敗した結合テスト
・IT-F06-14-017（観点 ITA-09・ITA-11）期待結果：8ページ選択時に表示されるページ番号リンクが、現在のページ8の前後3つまで（5〜11ページの範囲）であり、4ページと12ページのリンクは表示されないこと
・実施日 2026/11/27、実施環境 replace-dev
・添付：IT-F06-14-017_2.png、IT-F06-14-017_3.png

