# A07-06 複数ネット買取IDからネット買取受注の商品一覧を取得 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4345（処理中）【実装乖離】API_ネット買取管理_ネット買取受注ステータス更新・複数ネット買取IDからネット買取受注の商品一覧を取得_パラメータ（status・ids）をクエリで渡すと読まれない（新アプリは要求の本文からしか読まない。設計書・現行はクエリで受ける）
- 結んだ不合格: IT-A07-06-002（cases/ IT-A07-06-002）、IT-A07-06-003（cases/ IT-A07-06-003）、IT-A07-06-004（cases/ IT-A07-06-004）、IT-A07-06-005（cases/ IT-A07-06-005）、IT-A07-06-006（cases/ IT-A07-06-006）、IT-A07-06-007（cases/ IT-A07-06-007）、IT-A07-06-012（cases/ IT-A07-06-016）、IT-A07-06-013（cases/ IT-A07-06-017）、IT-A07-06-014（cases/ IT-A07-06-018）、IT-A07-06-015（cases/ IT-A07-06-019）、IT-A07-06-016（cases/ IT-A07-06-020）、IT-A07-06-017（cases/ IT-A07-06-021）、IT-A07-06-018（cases/ IT-A07-06-022）、IT-A07-06-019（cases/ IT-A07-06-023）
- 作成日: 2026-11-19・更新日: 2026-11-20

# 基本情報【必須】
分類：API_ネット買取管理
機能：ネット買取受注ステータス更新（A07-04）、複数ネット買取IDからネット買取受注の商品一覧を取得（A07-06）
課題カテゴリ：不具合_API_ネット買取管理
課題：【実装乖離】API_ネット買取管理_ネット買取受注ステータス更新・複数ネット買取IDからネット買取受注の商品一覧を取得_パラメータ（status・ids）をクエリで渡すと読まれない（新アプリは要求の本文からしか読まない。設計書・現行はクエリで受ける）
設計書：0507_基本設計仕様書(API_ネット買取管理).xlsx

# 再現手順【必須】
1. 開発環境に、ネット買取の受注を1件用意する（買取代表カードあり）
2. 買取アプリ用ログインで認証トークンを取得する
3. ステータス更新: 開発環境の API サーバー（https://replace-dev.api.hareruyamtg.com）の PUT /api/v1/admin/buyOrder/<受注ID>/status.json?status=<ステータスID> に、認証トークンのヘッダを付けて本文なしで送る（設計書の経路 /api/admin/… は 404 のため。ECCUBE_HARERUYA-4239）
4. 買取代表カードの取得: POST /api/v1/admin/buyMainCard.json?ids=<受注ID> に、認証トークンのヘッダを付けて本文なしで送る
5. それぞれの応答本文を見る

# 期待される挙動【必須】
- ケースの期待結果（代表は項目表 IT-A07-04-009。E2E のテストID IT-A07-04-012）は、クエリで渡した status で更新の判定が行われること（例：査定終了の受注を査定中に戻そうとすると「この査定はすでに終了しているためステータスの更新に失敗しました。」が返る）。
- 項目表 IT-A07-06-003（E2E のテストID IT-A07-06-003）ほかは、クエリで渡した ids の受注の買取代表カードが返ること。
- 設計書（Excel 由来）は、どちらの API もリクエスト書式を「クエリ」と定める。ステータス更新のパラメータは「ネット買取注文ステータス／数値／必須」、商品一覧の取得のパラメータは「ids／文字列／必須（ネット買取IDをカンマ区切りで指定する）」。
- 現行（ベース実装の pf-api）は、どちらもクエリでも本文でも受け取る。

# 現在の挙動【必須】
- ステータス更新: status をクエリで渡すと読まれず、どの受注でも「正しい店頭買取ステータスIDを入力してください」が返る。業務の条件（査定終了からの戻しの禁止など）の判定まで進まない（2026-11-19 開発環境。項目表 IT-A07-04-009・017・018・021・022・023）。
- 商品一覧の取得: ids をクエリで渡すと読まれず、HTTP 200 で空の配列が返る（2026-11-19 開発環境。項目表 IT-A07-06-002〜007・012〜019）。同じ ids を要求の本文（フォームの値）で送ると、受注の買取代表カードが返ることを確かめた（例：IT-A07-06-003 で2件）。
- 買取アプリ（MTGバイヤー）がどちらで送っているかは確かめていない。本文で送っているなら実害は無く、クエリで送っているなら、ステータス更新と商品一覧の取得が働かない。

ec-cube-enterprise ステータスを要求の本文（request）からだけ読む: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyOrderController.php:126-138`
```php
    #[Route('/%eccube_api_v1_route%/admin/buyOrder/{id}/status.json', name: 'api_admin_buy_order_update_status', methods: ['PUT'])]
    public function updateStatus(int $id, Request $request): JsonResponse
    {
        ...
        $statusId = $request->request->get('status');
        if ($statusId === null || $statusId === '' || !ctype_digit((string) $statusId)) {
            // 旧システム互換性目的：「店頭」ではないが、「店頭買取」という表現を使っている
            throw new MissingRequiredParameterException('正しい店頭買取ステータスIDを入力してください');
        }
```

ec-cube-enterprise ids を要求の本文（request）からだけ読む: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyMainCardController.php:37-45`
```php
    #[Route('/%eccube_api_v1_route%/admin/buyMainCard.json', name: 'api_admin_buy_main_card', methods: ['POST'])]
    public function getByBuyOrderIds(Request $request): JsonResponse
    {
        $ids = $request->request->get('ids');

        // 旧システム互換目的：クライアントAppが空のリクエストを送信する可能性があり、400エラーで返すとハンドリングできないため空配列を返す
        if ($ids === null || $ids === '') {
            return new JsonResponse([]);
        }
```

- ベース実装（pf-api）は、どちらも `$request->get()`（経路の値・クエリ・本文の順に探す）で受け取る。

ベース実装 pf-api ステータス更新: `pf-api/src/Controller/Admin/BuyOrderStatusController.php:35-37`
```php
        $putStatus = $this->getDoctrine()
              ->getRepository(MtbBuyOrderStatus::class)
              ->find($request->get('status'));
```

ベース実装 pf-api 買取代表カードの取得: `pf-api/src/Controller/Admin/BuyMainCardController.php:21-25`
```php
    public function postAction(Request $request)
    {
        $this->authAdminToken($request);
        $ids = $request->get('ids');
        $buyOrderIds = explode(',', $ids);
```


キャプチャ:
![IT-A07-06-003_4.png][IT-A07-06-003_4.png]

# 根拠
- 設計：
  - ステータス更新 リクエスト書式「クエリ」（Excel 由来 0507:ネット買取受注ステータス更新!AH11）: `hareruya-design-docs/excel_to_html/output/0507_基本設計仕様書(API_ネット買取管理).html:1310`
  - ステータス更新 パラメータ「ネット買取注文ステータス／数値／必須」（Excel 由来 0507:ネット買取受注ステータス更新!B58・J58・M58）: `hareruya-design-docs/excel_to_html/output/0507_基本設計仕様書(API_ネット買取管理).html:1349`
  - 商品一覧の取得 リクエスト書式「クエリ」（Excel 由来 0507:複数ネット買取IDからネット買取受注の商品一覧を取得!AH11）: `hareruya-design-docs/excel_to_html/output/0507_基本設計仕様書(API_ネット買取管理).html:1548`
  - 商品一覧の取得 パラメータ「ids／文字列／必須」（Excel 由来 同!B43・J43・M43）: `hareruya-design-docs/excel_to_html/output/0507_基本設計仕様書(API_ネット買取管理).html:1571`
- ec-cube-enterprise：
  - 本文からだけ読む: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyOrderController.php:126-138`、`ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyMainCardController.php:37-45`
- ベース実装：
  - `$request->get()` でクエリでも受ける: `pf-api/src/Controller/Admin/BuyOrderStatusController.php:35-37`、`pf-api/src/Controller/Admin/BuyMainCardController.php:21-25`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A07-04-009（E2E のテストID IT-A07-04-012）を代表に、IT-A07-04-017・018・021・022・023、IT-A07-06-002〜007・012〜019 の20件をまとめた。E2E（Playwright）で開発環境にて実施（2026-11-19）
- 関連する起票: ECCUBE_HARERUYA-4236（店頭買取管理の商品IDリストから買取用商品情報を取得で、同じくクエリを読まない件）、ECCUBE_HARERUYA-4239（MTGバイヤー向け API の経路 /api/v1）

