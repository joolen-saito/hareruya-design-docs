# M13-07 イベント申込一括編集 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4508（処理済み）【要確認】イベント管理_イベント申込一括編集_更新の完了ダイアログを閉じると一覧が再読み込みされ、一括編集の入力領域が閉じて申込状況も更新後の値になる（設計書の現行仕様は再読み込みも閉じ込みも行わず、一覧は更新前の値のまま）
- 結んだ不合格: IT-M13-07-008（cases/ IT-M13-07-008）
- 作成日: 2026-11-26・更新日: 2026-12-09

# 基本情報【必須】
分類：イベント管理
機能：イベント申込一括編集（M13-07）
課題カテゴリ：不具合_イベント管理
課題：【要確認】イベント管理_イベント申込一括編集_更新の完了ダイアログを閉じると一覧が再読み込みされ、一括編集の入力領域が閉じて申込状況も更新後の値になる（設計書の現行仕様は再読み込みも閉じ込みも行わず、一覧は更新前の値のまま）
設計書：0214_基本設計仕様書(イベント管理).xlsx

# 再現手順【必須】
1. 開発環境の管理画面に、店舗の編集権限を持つ管理者でログインし、イベント管理＞イベント申込一覧（/admin/event/entry）で申込状況が「決済中」の申込を検索する
2. その申込にチェックを付け、「一括編集」を開いて申込状況で「申込済み」を選び「更新」を押す
3. 完了メッセージのダイアログ（「1 件の申込状況を更新しました。」）を閉じる

# 期待される挙動【必須】
- 設計書のイベント申込一括編集の現行仕様「一括更新後の一覧表示」: 一括更新の結果はメッセージとして応答に返すだけで、イベント申込一覧の再読み込みも一括編集の入力領域の閉じ込みも行わない。一覧に表示中の申込状況は、一覧を再表示するまで更新前の値のまま残る。「入出力」成功時出力: 完了メッセージを応答として返す。画面遷移は行わない。
- カスタマイズ要件（権限による制御）以外は現行踏襲。
- 項目表 IT-M13-07-008（E2E のテストID IT-M13-07-008）はこれに従い、画面遷移・再読み込みが無く、一括編集が開いたまま、一覧の申込状況が「決済中」のままであることを期待する。
- 現行の動き（一覧が古い値のまま残る）を刷新後も残すのか、新アプリの動き（再読み込みで最新の値を出す）を正とするのかの確認が要るため【要確認】とする。後者なら現行仕様の節とケースを直す。

# 現在の挙動【必須】
- ダイアログを閉じると一覧が再読み込みされ、一括編集の入力領域は閉じ、一覧の申込状況は「申込済み」になる（2026-11-15〜24 開発環境。申込状況の更新そのものは成功）。
- 新アプリの一括編集は、成功の応答のあとに画面を再読み込みする。

ec-cube-enterprise 成功の応答でメッセージを出したあと再読み込みする: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Event/Entry/index.twig:165-167`（origin/develop 81c6b7d859）
```js
                success: function(data) {
                    alert((data.message || []).join('\n'));
                    location.reload();
```

ベース実装 pf-eccube3 は成功の応答でメッセージを出すだけ: `pf-eccube3/app/Plugin/HareruyaEc/Resource/template/admin/assets/js/entrylist.js:79-93`
```js
        $.ajax({
            ...
            success: function(data) {
                alert(data.message.join('\n'));
            },
```


キャプチャ:
![IT-M13-07-008_6.png][IT-M13-07-008_6.png]

# 根拠
- 設計：
  - カスタマイズ要件以外は現行踏襲: `hareruya-design-docs/excel_to_html/output/0214_基本設計仕様書(イベント管理).html:2526`
  - 現行仕様「一括更新後の一覧表示」: `hareruya-design-docs/excel_to_html/output/0214_基本設計仕様書(イベント管理).html:2559`
  - 現行仕様「入出力」成功時出力（画面遷移は行わない）: `hareruya-design-docs/excel_to_html/output/0214_基本設計仕様書(イベント管理).html:2561`
- ec-cube-enterprise：
  - 一括編集の更新の画面処理: `ec-cube-enterprise/src/Eccube/Resource/template/admin/Event/Entry/index.twig:140-180`
- ベース実装：
  - 一括編集の更新の画面処理: `pf-eccube3/app/Plugin/HareruyaEc/Resource/template/admin/assets/js/entrylist.js:69-93`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-M13-07-008（E2E のテストID IT-M13-07-008）。E2E（Playwright）で開発環境にて実施（2026-11-15〜24）。


---

## ECCUBE_HARERUYA-4509（処理済み）【実装乖離】イベント管理_イベント申込一括編集_非同期でない（通常のフォーム送信の）一括更新の要求も受け付けて申込状況を更新し、完了メッセージを返す（設計書の現行仕様は更新せず失敗メッセージを返す）
- 結んだ不合格: IT-M13-07-009（cases/ IT-M13-07-009）、IT-M13-07-010（cases/ IT-M13-07-010）
- 作成日: 2026-11-26・更新日: 2026-12-02

# 基本情報【必須】
分類：イベント管理
機能：イベント申込一括編集（M13-07）
課題カテゴリ：不具合_イベント管理
課題：【実装乖離】イベント管理_イベント申込一括編集_非同期でない（通常のフォーム送信の）一括更新の要求も受け付けて申込状況を更新し、完了メッセージを返す（設計書の現行仕様は更新せず失敗メッセージを返す）
設計書：0214_基本設計仕様書(イベント管理).xlsx

# 再現手順【必須】
1. 開発環境の管理画面に、店舗の編集権限を持つ管理者でログインし、イベント管理＞イベント申込一覧（/admin/event/entry）で申込状況が「決済中」の申込を表示して一括編集を開く
2. 申込状況で「申込済み」を選ぶ
3. 開発者ツールから、一括編集の更新の送信先（/admin/event/entry/bulk_update）へ、申込ID・選んだ申込状況・画面内のトークンを持つ通常のHTMLフォームを作って送信する（非同期の呼び出しにしない）
4. ブラウザに表示された応答と、その申込の申込状況・申込履歴を確認する

# 期待される挙動【必須】
- 設計書のイベント申込一括編集の現行仕様「一括編集の受け付け条件」順序2: 非同期の呼び出しであること。満たさないときは更新せず、失敗メッセージを応答として返す。「入出力」失敗時出力: 非同期でない呼び出しのときは失敗メッセージを応答として返す。
- カスタマイズ要件（権限による制御）以外は現行踏襲。
- 項目表 IT-M13-07-009（E2E のテストID IT-M13-07-009）は失敗メッセージが返ることを、項目表 IT-M13-07-010（E2E 010）は申込状況が「決済中」・申込履歴の件数がそのままであることを期待する。

# 現在の挙動【必須】
- 応答は HTTP200 で「1 件の申込状況を更新しました。」の完了メッセージが返る（2026-11-15〜24 開発環境。009）。
- 申込状況は「申込済み」に更新され、申込履歴も1件増える（2026-11-15〜18 開発環境。010。始め2件→3件）。
- 新アプリの一括更新は、非同期の呼び出しかどうかを確かめない。

ec-cube-enterprise 一括更新の処理（非同期の呼び出しかを確かめない）: `ec-cube-enterprise/src/Eccube/Controller/Admin/Event/EntryController.php:401-443`（origin/develop 81c6b7d859）
```php
    #[Route(path: '/%eccube_admin_route%/event/entry/bulk_update', name: 'admin_event_entry_bulk_update', methods: ['POST'])]
    public function bulkUpdateEntryStatus(Request $request): JsonResponse
    {
        $form = $this->formFactory->create(EventEntryBulkUpdateType::class);
        $form->handleRequest($request);

        if (!$form->isSubmitted() || !$form->isValid()) {
        ...
        return new JsonResponse(['message' => [trans('admin.event.entry.bulk_update.success', ['%count%' => count($ids)])]]);
```

ベース実装 pf-eccube3 は非同期でない呼び出しを更新せず失敗メッセージで返す: `pf-eccube3/app/Plugin/HareruyaEc/Controller/Admin/EntryController.php:590-597`
```php
    public function bulkUpdate(Application $app, Request $request)
    {
        $builder = $app['form.factory']->createBuilder('admin_entry_bulk_update');
        $form = $builder->getForm();
        $form->handleRequest($request);
        if (!$request->isXmlHttpRequest()) {
            return $app->json(['message'=> $app->trans('admin.register.failed')]);
        }
```


キャプチャ:
![IT-M13-07-009_6.png][IT-M13-07-009_6.png]
![IT-M13-07-010_6.png][IT-M13-07-010_6.png]

# 根拠
- 設計：
  - カスタマイズ要件以外は現行踏襲: `hareruya-design-docs/excel_to_html/output/0214_基本設計仕様書(イベント管理).html:2526`
  - 現行仕様「一括編集の受け付け条件」順序2: `hareruya-design-docs/excel_to_html/output/0214_基本設計仕様書(イベント管理).html:2555`
  - 現行仕様「入出力」失敗時出力: `hareruya-design-docs/excel_to_html/output/0214_基本設計仕様書(イベント管理).html:2561`
- ec-cube-enterprise：
  - 一括更新の処理: `ec-cube-enterprise/src/Eccube/Controller/Admin/Event/EntryController.php:401-443`
- ベース実装：
  - 一括更新の処理: `pf-eccube3/app/Plugin/HareruyaEc/Controller/Admin/EntryController.php:590-616`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-M13-07-009（E2E のテストID IT-M13-07-009）。E2E（Playwright）で開発環境にて実施（2026-11-15〜24）。
- 同じ原因のケース: 項目表 IT-M13-07-010（E2E のテストID IT-M13-07-010。非同期でない送信で申込状況が更新され、申込履歴が増える）。


---

## ECCUBE_HARERUYA-4928（未対応）【実装乖離】フロント_会員_マイイベント・デッキ登録_一覧の開催日時が「2030/10/23 10:00」のスラッシュ区切りで表示され、設計の「2030年10月23日10時00分」の形式でない
- 結んだ不合格: IT-M13-07-011（cases/ IT-M13-07-014）
- 作成日: 2026-12-02・更新日: 2026-12-07

# 基本情報【必須】
分類：フロント_会員
機能：マイイベント・デッキ登録（F06-15 の一覧。連携元 M13-07 イベント申込一括編集）
課題カテゴリ：不具合_フロント_会員
課題：【実装乖離】フロント_会員_マイイベント・デッキ登録_一覧の開催日時が「2030/10/23 10:00」のスラッシュ区切りで表示され、設計の「2030年10月23日10時00分」の形式でない
設計書：0306_基本設計仕様書(フロント_会員).xlsx
項目表のテストID：IT-M13-07-011（E2E のテストID IT-M13-07-014）

# 再現手順【必須】
1. 開発環境で、大会に申込済みの本会員でログインする
2. マイページの「マイイベント・デッキ登録」を開く
3. 一覧の開催日時の表示を確認する

# 期待される挙動【必須】
- 開催日時が「2030年10月23日10時00分」の形式で表示される（項目表 IT-M13-07-011）。
- 設計書 0306 マイイベント・デッキ登録 入出力「一覧の表示」: 「開催日時は年月日と時分まで表示する。月と日は先頭の0を付けず、時と分は2桁で揃える（例: 2026年3月1日09時05分）。」

# 現在の挙動【必須】
- 開催日時は「2030/10/23 10:00」と表示される（2026-11-24 開発環境）。キャンセル後に一覧から消え「予約済みの大会はありません。」が出る点は期待どおり。

ec-cube-enterprise 一覧の開催日時の書式: `ec-cube-enterprise/src/Eccube/Resource/template/default/Mypage/event_history.twig:112`
```twig
                                <dd class="p-hareruya-deckentry-list__card-value">{{ detail.getStartDate()|date('Y/n/j H:i') }}</dd>
```


キャプチャ:
![IT-M13-07-011_2.png][IT-M13-07-011_2.png]

# 根拠
- 設計: 0306_基本設計仕様書(フロント_会員).xlsx（期待される挙動に引いた節）
- ec-cube-enterprise: `ec-cube-enterprise/src/Eccube/Resource/template/default/Mypage/event_history.twig:112`
- ベース実装（pf-eccube3）: 書式は設計書の入出力の節（リニューアル後の仕様）に従う。

# 関連
- 結合試験項目表 IT-M13-07-011（E2E のテストID IT-M13-07-014）
- 関連: ECCUBE_HARERUYA-4278・ECCUBE_HARERUYA-4316（処理済み。大会詳細の開催日時の書式）

