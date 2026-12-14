# A06-03 店頭買取受注詳細更新 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4452（処理中）【実装乖離】API_店頭買取管理_店頭買取情報更新_買取成立を送るとステータス履歴が2件増え（成立への変更と未登録在庫あり・入庫待ちへの移行）、更新前と同じ買取成立を送っても入庫待ちへの移行の履歴が1件付く（設計書は更新前と異なるときだけ1件）
- 結んだ不合格: IT-A06-03-038（cases/ IT-A06-03-065）、IT-A06-03-039（cases/ IT-A06-03-066）
- 作成日: 2026-11-25・更新日: 2026-12-02

# 基本情報【必須】
分類：API_店頭買取管理
機能：店頭買取情報更新（A06-03）
課題カテゴリ：不具合_API_店頭買取管理
課題：【実装乖離】API_店頭買取管理_店頭買取情報更新_買取成立を送るとステータス履歴が2件増え（成立への変更と未登録在庫あり・入庫待ちへの移行）、更新前と同じ買取成立を送っても入庫待ちへの移行の履歴が1件付く（設計書は更新前と異なるときだけ1件）
設計書：0506_基本設計仕様書(API_店頭買取管理).html（A06-03 店頭買取情報更新）
要件元：現行踏襲（現行の pf-api は更新前と異なるときだけ履歴を1件残す）

# 再現手順【必須】
1. 開発環境に、査定中の店頭買取受注（開始時のステータス履歴は査定中の1件）を用意する（項目表 IT-A06-03-038 の事前準備のとおり）
2. 有効なトークンを付け、ステータスに買取成立・個別入力商品ありの明細を指定して、店頭買取情報更新を PUT で送る（項目表 IT-A06-03-038。E2E の IT-A06-03-065）
3. 受注のステータス履歴の件数を DB で確かめる
4. 更新前が買取成立の受注に、同じ買取成立を（個別入力商品なしの明細で）送り、履歴の件数を確かめる（項目表 IT-A06-03-039。E2E の IT-A06-03-066。同じ原因のためまとめて起票）

# 期待される挙動【必須】
- 更新前と指定ステータスが異なるときだけ、ステータス変更履歴を1件登録する。同じステータスが指定されたときは履歴を残さない（設計書 A06-03 機能仕様）。
- 項目表 IT-A06-03-038：開始時の1件から2件になる（1件増える）。
- 項目表 IT-A06-03-039：開始時の1件のまま増えない。

# 現在の挙動【必須】
- 項目表 IT-A06-03-038：応答は200で、ステータス・端末取引ID・買取成立日・合計金額・個別入力商品・実在庫は期待どおりだが、履歴は開始時の1件から2件増えて合計3件になる。成立への変更と、未登録在庫ありへの移行の2件が付く（2026-11-25 開発環境）。
- 項目表 IT-A06-03-039：応答は200で、ほかの確認項目は期待どおりだが、履歴が開始時の1件から1件増えて2件になる。更新前と同じ買取成立を送っても、入庫待ちへの移行の1件が付く。
- 原因は、買取成立のとき、更新前と異なる場合の履歴の保存とは別に、「2段階目のステータス更新と履歴保存」（個別入力商品があれば未登録在庫あり、なければ入庫待ち）を必ず行っていること。コードのコメントも「合わせて2件の履歴が必要」としている。設計書は履歴を1件に限っている。

ec-cube-enterprise 店頭買取情報更新の履歴の保存: `ec-cube-enterprise/src/Eccube/Service/App/MTGBuyer/V1/Admin/OtcBuyOrder/UpdateOtcBuyOrderAction.php:81-95`
```php
            // 以降前システムの仕様に合わせて、ステータスが変更された場合のみステータス履歴を保存する
            if ($PrevStatus !== $OtcBuyOrderStatus) {
                $this->otcBuyOrderStatusHistoryEntityManager->save($input->OtcBuyOrder, $OtcBuyOrderStatus, $input->Member, $currentTime);
            }
            // 買取成立の場合は2段階目のステータス更新と履歴保存を行う
            // (合わせて2件の履歴が必要のため、上記と分けて更新を行なっている)
            if ($OtcBuyOrderStatus->isComplete()) {
                $PostCompleteStatus = $this->entityManager->find(
                    MtbOtcBuyOrderStatus::class,
                    $input->OtcBuyOrder->resolvePostCompleteStatusId(),
                );
                $this->otcBuyOrderEntityManager->updateStatusWithHistory($input->OtcBuyOrder, $PostCompleteStatus, $input->Member, $currentTime);
            }
```

- ベース実装（pf-api）は、更新前と異なるときだけ履歴を1件登録し、2段階目の更新・履歴は無い。

ベース実装 pf-api 店頭買取情報更新の履歴の保存: `pf-api/src/Controller/Admin/OtcBuyOrderController.php:216-232`
```php
        if ($oldStatus !== $otcBuyOrderStatus) {
            ...
            $otcBuyOrderStatusHistory = new DtbOtcBuyOrderStatusHistory();
            ...
            $em->persist($otcBuyOrderStatusHistory);
        }
```

# 根拠
- 設計：
  - A06-03 機能仕様（更新前と指定ステータスが異なるときだけ履歴を1件登録、同じなら残さない）: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:1365`
  - A06-03 同じ契機でステータス変更履歴を1件残す: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:1569`
- ec-cube-enterprise：
  - 履歴の保存: `ec-cube-enterprise/src/Eccube/Service/App/MTGBuyer/V1/Admin/OtcBuyOrder/UpdateOtcBuyOrderAction.php:81-95`
- ベース実装：
  - pf-api: `pf-api/src/Controller/Admin/OtcBuyOrderController.php:216-232`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A06-03-038・039（E2E のテストID IT-A06-03-065・066。同じ原因のためまとめて起票）。E2E（Playwright）で開発環境にて実施（2026-11-25）。応答と DB の値で判定したため、画面のキャプチャは無い


---

## ECCUBE_HARERUYA-4453（処理中）【実装乖離】API_店頭買取管理_店頭買取情報更新_ステータス8（査定中断）を送ると「ステータスが不正です: 8」でHTTP 400になり何も保存されない（設計書は店頭買取ステータスに存在するIDなら受け付ける。アプリは買取成立・買取キャンセル・経理払い出し待ちの3つだけを許す）
- 結んだ不合格: IT-A06-03-043（cases/ IT-A06-03-070）、IT-A06-03-044（cases/ IT-A06-03-071）
- 作成日: 2026-11-25・更新日: 2026-11-30

# 基本情報【必須】
分類：API_店頭買取管理
機能：店頭買取情報更新（A06-03）
課題カテゴリ：不具合_API_店頭買取管理
課題：【実装乖離】API_店頭買取管理_店頭買取情報更新_ステータス8（査定中断）を送ると「ステータスが不正です: 8」でHTTP 400になり何も保存されない（設計書は店頭買取ステータスに存在するIDなら受け付ける。アプリは買取成立・買取キャンセル・経理払い出し待ちの3つだけを許す）
設計書：0506_基本設計仕様書(API_店頭買取管理).html（A06-03 店頭買取情報更新。判定の順序・ステータスコード）
要件元：現行踏襲（現行の pf-api は存在するステータスならそのまま受け付ける）

# 再現手順【必須】
1. 開発環境に、査定中の店頭買取受注を用意する（項目表 IT-A06-03-043 の事前準備のとおり）
2. 有効なトークンを付け、ステータスに 8（査定中断）、明細1件を指定して、店頭買取情報更新を PUT で送る（項目表 IT-A06-03-043。E2E の IT-A06-03-070）
3. 応答と、受注のステータス・合計金額・履歴・実在庫を DB で確かめる
4. 査定中断の受注に、同じく 8 と明細3件（同じ商品規格の明細を含む）を送って確かめる（項目表 IT-A06-03-044。E2E の IT-A06-03-071。同じ原因のためまとめて起票）

# 期待される挙動【必須】
- 指定ステータスIDが店頭買取ステータスに存在すれば受け付ける。存在しない（または省略）ときだけ入力不正（HTTP 400）とし、受注も履歴も書き換えない（設計書 A06-03 判定の順序）。
- 項目表 IT-A06-03-043：ステータスが査定中断、合計金額が370円、履歴が1件から2件、商品規格の実在庫が数量3の1件、実在庫履歴が数量3の1件になる。
- 項目表 IT-A06-03-044：ステータスが査定中断のまま、合計金額が670円、個別入力商品が1件、実在庫が数量5の1件、実在庫履歴が数量5の1件になる。

# 現在の挙動【必須】
- 項目表 IT-A06-03-043：HTTP 400 で「ステータスが不正です: 8」が返る。ステータスは査定中のまま、合計金額は0円、実在庫・実在庫履歴は0件、履歴は1件のまま（2026-11-25 開発環境）。
- 項目表 IT-A06-03-044：同じ400。ステータスは査定中断のまま、合計金額は0円、個別入力商品・実在庫・実在庫履歴は0件。
- 原因は、リクエストの入力検査が、ステータスの許可値を「買取成立・買取キャンセル・経理払い出し待ち」の3つ（査定完了系）に絞っていること。マスタに存在する査定中断（8）などは、検査で弾かれる。マスタの存在確認はその後にあるが、そこまで届かない。

ec-cube-enterprise 入力検査のステータスの許可値: `ec-cube-enterprise/src/Eccube/Dto/App/MTGBuyer/V1/Admin/UpdateOtcBuyOrderDto.php:31-36`
```php
        #[SerializedName('order_status')]
        #[Assert\NotNull(message: 'ステータスを選択してください。')]
        #[Assert\Type('int')]
        #[Assert\Choice(choices: MtbOtcBuyOrderStatus::ASSESSMENT_COMPLETED_STATUSES, message: 'ステータスが不正です: {{ value }}')]
        public ?int $orderStatusId,
```

ec-cube-enterprise 許可値の定義（3つだけ）: `ec-cube-enterprise/src/Eccube/Entity/Master/MtbOtcBuyOrderStatus.php:91-95`
```php
    public const ASSESSMENT_COMPLETED_STATUSES = [
        self::STATUS_COMPLETE,
        self::STATUS_CANCEL,
        self::STATUS_ACCOUNTING_PAYMENT_PENDING,
    ];
```

ec-cube-enterprise マスタの存在確認（ここは設計書どおり）: `ec-cube-enterprise/src/Eccube/Service/App/MTGBuyer/V1/Admin/OtcBuyOrder/UpdateOtcBuyOrderAction.php:48-51`

- ベース実装（pf-api）は、ステータスの許可値を絞らず、マスタから引いたステータスをそのまま設定する。

ベース実装 pf-api ステータスの取得: `pf-api/src/Controller/Admin/OtcBuyOrderController.php:118-121`
```php
        $otcBuyOrderStatus = $this->getDoctrine()
            ->getRepository(MtbOtcBuyOrderStatus::class)
            ->findOneBy(['id' => $otcBuyOrderEditEntity->getOrderStatus()]);
```

# 根拠
- 設計：
  - A06-03 判定の順序（3 指定ステータスIDが店頭買取ステータスに存在するか。存在しなければ入力不正 HTTP 400）: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:1560`
- ec-cube-enterprise：
  - 入力検査: `ec-cube-enterprise/src/Eccube/Dto/App/MTGBuyer/V1/Admin/UpdateOtcBuyOrderDto.php:31-36`、`ec-cube-enterprise/src/Eccube/Entity/Master/MtbOtcBuyOrderStatus.php:91-95`
- ベース実装：
  - pf-api: `pf-api/src/Controller/Admin/OtcBuyOrderController.php:118-121`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A06-03-043・044（E2E のテストID IT-A06-03-070・071。同じ原因のためまとめて起票）。E2E（Playwright）で開発環境にて実施（2026-11-25〜26）。応答と DB の値で判定したため、画面のキャプチャは無い
- 前の課題: ECCUBE_HARERUYA-3013（完了。範囲外のステータスIDの応答文言の件）。開け直さず、新しい課題で起票した。範囲内のステータスを許可値で弾く点は別の原因。


---

## ECCUBE_HARERUYA-5038（未対応）API_店頭買取管理_店頭買取情報更新_成功時の応答に本文 {"code":200} が付く（設計書のレスポンスデータは「なし」）
- 結んだ不合格: IT-A06-03-002（cases/ IT-A06-03-002）
- 作成日: 2026-12-03・更新日: 2026-12-08

# 基本情報
分類：API_店頭買取管理
機能：店頭買取情報更新（A06-03）
設計書：0506_基本設計仕様書(API_店頭買取管理).xlsx シート「店頭買取情報更新」

# 完了条件
- 店頭買取情報更新が成功したとき、HTTP 200 で応答本文を返さない（設計書のレスポンスデータ「なし」どおり）

# 再現手順
1. 開発環境に査定中の店頭買取を用意する（フロントの店頭買取申込み → PUT /api/v1/admin/otcBuyOrder/{id}/status.json status=6）
2. POST /api/v1/admin/login.json でトークンを取得する（https://replace-dev.api.hareruyamtg.com）
3. PUT /api/v1/admin/otcBuyOrder/{id}.json に jwt-token を付け、本文 {"order_status":10,"qualified_invoice_issuer_confirmation_flg":true,"smaregi_transaction_id":null,"order_details":[{"product_class_id":51120639,"name":"テスト商品A","quantity":2,"price":123,"sell_price":300,"section_id":1}]} を送る
4. 応答の HTTP ステータスと本文を見る

# 期待される挙動
- HTTP 200 となり、レスポンスデータがないこと（項目表 IT-A06-03-002 の期待結果）

# 現在の挙動
- HTTP 200 で、本文 {"code":200} が返る（2026-12-03 開発環境、査定 100023206）。更新自体は正しく行われる

ec-cube-enterprise: `src/Eccube/Controller/App/MTGBuyer/V1/Admin/OtcBuyOrderController.php`（updateOtcBuyOrder）
```php
        return new JsonResponse(['code' => Response::HTTP_OK], Response::HTTP_OK);
```

# 補足情報
▼原因
- updateOtcBuyOrder が成功時に code を本文に入れて返している
- 同じコントローラの freeComment.json・status.json・doublecheck.json・identification.json も同じ返し方。設計書の各シート（店頭買取情報コメント更新・店頭買取情報ステータス更新・本人確認更新・【新規】ダブルチェック者更新）もレスポンスデータは「なし」。本件の対象は A06-03 だが、直すなら揃える必要があるかも合わせて判断してほしい
- 現行 pf-api の返し方は未確認

▼要求元
- 0506_基本設計仕様書(API_店頭買取管理).xlsx シート「店頭買取情報更新」 ステータスコード「200」・レスポンスデータ「なし」

▼失敗した結合テスト
- テストケースID：IT-A06-03-002（観点 ITA-04・ITA-07）
- 期待結果：HTTP 200となり、レスポンスデータがないこと
- 実施日：2026/12/03 ／ 実施環境：開発環境（replace-dev）
- 関連：ECCUBE_HARERUYA-4344（401 の応答に本文が付く件。本件は成功時の本文）、ECCUBE_HARERUYA-4239（経路 /api/v1）
- 試験表の JSON は確認済みフラグを文字列 "true" で送り HTTP 400 になるため、真偽値 true で送って確認した（型の件は別の仕様確認で起票）


---

## ECCUBE_HARERUYA-5041（未対応）API_店頭買取管理_店頭買取情報更新_存在しないステータスIDの応答が「ステータスが不正です: {ID}」になる（現行は「MtbOtcBuyOrderStatusに{ID}が見つかりません。」）
- 結んだ不合格: IT-A06-03-018（cases/ IT-A06-03-031）
- 作成日: 2026-12-03・更新日: 2026-12-08

# 基本情報
分類：API_店頭買取管理
機能：店頭買取情報更新（A06-03）
設計書：0506_基本設計仕様書(API_店頭買取管理).xlsx シート「店頭買取情報更新」（order_status 備考「マスターにあるステータス以外はエラー」）／現行 pf-api

# 完了条件
- 店頭買取ステータスマスタに存在しないステータスIDを送ったとき、HTTP 400 の errors に「MtbOtcBuyOrderStatusに{指定ID}が見つかりません。」を含めて返す（現行どおり）

# 再現手順
1. 開発環境に査定中の店頭買取を用意する（フロントの店頭買取申込み → PUT /api/v1/admin/otcBuyOrder/{id}/status.json status=6）
2. POST /api/v1/admin/login.json でトークンを取得する（https://replace-dev.api.hareruyamtg.com）
3. PUT /api/v1/admin/otcBuyOrder/{id}.json に jwt-token を付け、本文 {"order_status":699999031,"qualified_invoice_issuer_confirmation_flg":true,"smaregi_transaction_id":null,"order_details":[{"product_class_id":51120639,"name":"状態不存在商品","quantity":1,"price":100,"sell_price":200,"section_id":1}]} を送る
4. 応答の HTTP ステータスと errors を見る

# 期待される挙動
- HTTP 400 となり、errors に「MtbOtcBuyOrderStatusに699999031が見つかりません。」が含まれること（項目表 IT-A06-03-018 の期待結果）

# 現在の挙動
- HTTP 400 {"code":400,"errors":["ステータスが不正です: 699999031"]}（2026-12-03 開発環境、査定 100023233）。更新はされない
- IT-A06-03-021（ステータス 699999043）でも同じ文言

ec-cube-enterprise: `src/Eccube/Dto/App/MTGBuyer/V1/Admin/UpdateOtcBuyOrderDto.php`
```php
        #[Assert\Choice(choices: MtbOtcBuyOrderStatus::ASSESSMENT_COMPLETED_STATUSES, message: 'ステータスが不正です: {{ value }}')]
        public ?int $orderStatusId,
```
`src/Eccube/Service/App/MTGBuyer/V1/Admin/OtcBuyOrder/UpdateOtcBuyOrderAction.php`（マスタに無いときの例外も同じ文言）
```php
            throw new InvalidRequestParameterException('ステータスが不正です: '.$input->UpdateOtcBuyOrderDto->orderStatusId);
```

# 補足情報
▼原因
- ステータス不正の文言が「ステータスが不正です: {ID}」になっている（DTO の Choice と Action のマスタ検索の両方）
- ECCUBE_HARERUYA-3013（完了）の完了条件は「MtbOtcBuyOrderStatusに{指定ID}が見つかりません。」を返すことだったが、PR #3054 では「ステータスが不正です: {ID}」に変えて完了になっている
- ECCUBE_HARERUYA-4453（処理中）で許可するステータスを広げると、存在しないIDは Action のマスタ検索で止まるため、Action 側の文言も合わせて直す必要がある
▼要求元
- 現行 pf-api：`src/Entity/Api/OtcBuyOrderEdit.php` の order_status に `@AppAssert\MasterValue(table = "MtbOtcBuyOrderStatus")`、`src/Validator/Constraints/MasterValue.php` の message「{{ table }}に{{ id }}が見つかりません。」
- 0506 シート「店頭買取情報更新」 order_status 備考「店頭買取注文ステータス、マスターにあるステータス以外はエラー」（文言は記載なし）
▼失敗した結合テスト
- テストケースID：IT-A06-03-018（観点 ITA-10・ITA-11・ITA-14）
- 期待結果：HTTP 400となり、JSONのerrors配列に「MtbOtcBuyOrderStatusに699999031が見つかりません。」が含まれること
- 実施日：2026/12/03 ／ 実施環境：開発環境（replace-dev）
- 試験表の JSON は確認済みフラグを文字列 "true" で送り、型エラー「この値はbool|null型でなければなりません。」だけが返る（型の件は ECCUBE_HARERUYA-5039 で仕様確認中）。真偽値 true で送って確認した
- 関連：ECCUBE_HARERUYA-3013、ECCUBE_HARERUYA-4453、ECCUBE_HARERUYA-4239（経路 /api/v1）
- 添付：IT-A06-03-018_2_api.txt

