# A06-05 店頭買取受注ステータス更新 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4378（処理中）【実装乖離】API_店頭買取管理_店頭買取情報コメント更新・ステータス更新・本人確認更新_パラメータ（free_comment・status・identification）をクエリで渡すと読まれず HTTP 400 になる（新アプリは要求の本文からしか読まない。設計書・現行はクエリで受ける）
- 結んだ不合格: IT-A06-05-001（cases/ IT-A06-05-001）、IT-A06-05-002（cases/ IT-A06-05-002）、IT-A06-05-004（cases/ IT-A06-05-006）、IT-A06-05-019（cases/ IT-A06-05-029）、IT-A06-05-020（cases/ IT-A06-05-030）、IT-A06-05-021（cases/ IT-A06-05-031）、IT-A06-05-022（cases/ IT-A06-05-032）、IT-A06-05-023（cases/ IT-A06-05-033）、IT-A06-05-024（cases/ IT-A06-05-034）、IT-A06-05-025（cases/ IT-A06-05-035）、IT-A06-05-026（cases/ IT-A06-05-036）、IT-A06-05-027（cases/ IT-A06-05-037）、IT-A06-05-028（cases/ IT-A06-05-038）
- 作成日: 2026-11-23・更新日: 2026-11-27

# 基本情報【必須】
分類：API_店頭買取管理
機能：店頭買取情報コメント更新（A06-04）・店頭買取情報ステータス更新（A06-05）・本人確認更新（A06-13）
課題カテゴリ：不具合_API_店頭買取管理
課題：【実装乖離】API_店頭買取管理_店頭買取情報コメント更新・ステータス更新・本人確認更新_パラメータ（free_comment・status・identification）をクエリで渡すと読まれず HTTP 400 になる（新アプリは要求の本文からしか読まない。設計書・現行はクエリで受ける）
設計書：0506_基本設計仕様書(API_店頭買取管理).xlsx

# 再現手順【必須】
1. 買取アプリ用ログインで認証トークンを取得する
2. 開発環境の API サーバー（https://replace-dev.api.hareruyamtg.com）の次のどれかに、認証トークンのヘッダを付け、パラメータをクエリに載せて本文なしで PUT を送る
   - 店頭買取情報コメント更新：/api/v1/admin/otcBuyOrder/<受注ID>/freeComment.json?free_comment=<コメント>
   - 店頭買取情報ステータス更新：/api/v1/admin/otcBuyOrder/<受注ID>/status.json?status=<ステータスID>
   - 本人確認更新：/api/v1/admin/otcBuyOrder/<受注ID>/identification.json?identification=<証明書ID>
3. HTTP ステータスと応答本文、受注の値を見る

# 期待される挙動【必須】
- ケースの期待結果（項目表 IT-A06-04-001〜003・010・011、IT-A06-05-001・002・004・020〜028、IT-A06-13-002・010・011。E2E のテストIDは下の「関連」）は、クエリで渡した値で受注が更新され、HTTP 200 になること。
- 設計書（Excel 由来）は、3つの API ともリクエスト書式を「クエリ」と定める。
- 現行（ベース実装の pf-api）は、3つの API とも `$request->get()` で値を読み、クエリでも本文でも受け取る。

# 現在の挙動【必須】
- クエリで渡すと値が読まれず、HTTP 400 になる。受注は更新されない（2026-11-22〜23 開発環境）。
  - コメント更新：「コメントを入力してください」
  - ステータス更新：「ステータスが不正です」
  - 本人確認更新：「正しい証明書IDを入力してください」
- 同じ値を要求の本文（フォームの値）で渡すと受け付ける作り。
- 買取アプリ（MTGバイヤー）がクエリと本文のどちらで送っているかは確かめていない。

ec-cube-enterprise 3つの API とも、値を要求の本文（request）からだけ読む: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/OtcBuyOrderController.php:157-169,191-199,274-282`
```php
    #[Route('/%eccube_api_v1_route%/admin/otcBuyOrder/{id}/freeComment.json', name: 'api_admin_otc_buy_order_update_free_comment', methods: ['PUT'])]
    public function updateFreeComment(int $id, Request $request): JsonResponse
    {
        ...
        $raw = $request->request->get('free_comment');
        if ($raw === null) {
            throw new MissingRequiredParameterException('コメントを入力してください');
        }
    ...
    #[Route('/%eccube_api_v1_route%/admin/otcBuyOrder/{id}/status.json', name: 'api_admin_otc_buy_order_update_status', methods: ['PUT'])]
    public function updateStatus(int $id, Request $request): JsonResponse
    {
        ...
        $raw = $request->request->get('status');
    ...
    #[Route('/%eccube_api_v1_route%/admin/otcBuyOrder/{id}/identification.json', name: 'api_admin_otc_buy_order_update_identification', methods: [...])]
    public function updateIdentification(int $id, Request $request): JsonResponse
    {
        ...
        $raw = $request->request->get('identification');
```

ベース実装 pf-api 3つの API とも `$request->get()` で読む（クエリでも本文でも受け取る）:
```php
// pf-api/src/Controller/Admin/OtcBuyOrderFreeCommentController.php:31
        if (is_null($request->get('free_comment'))) {
// pf-api/src/Controller/Admin/OtcBuyOrderStatusController.php:37
              ->findOneBy(['id' => $request->get('status')]);
// pf-api/src/Controller/Admin/OtcBuyOrderIdentificationController.php:32
        $identificationId = $request->get('identification');
```

# 根拠
- 設計：
  - リクエスト書式「クエリ」（Excel 由来 0506:店頭買取情報コメント更新!AH11）: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:1417`
  - リクエスト書式「クエリ」（Excel 由来 0506:店頭買取情報ステータス更新!AH11）: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:1498`
  - リクエスト書式「クエリ」（Excel 由来 0506:本人確認更新!AH11）: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:2116`
- ec-cube-enterprise: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/OtcBuyOrderController.php:157-169,191-199,274-282`
- ベース実装: `pf-api/src/Controller/Admin/OtcBuyOrderFreeCommentController.php:31`・`pf-api/src/Controller/Admin/OtcBuyOrderStatusController.php:37`・`pf-api/src/Controller/Admin/OtcBuyOrderIdentificationController.php:32`

# 関連
- E2E のテストID：IT-A06-04-001・002・003・018・019、IT-A06-05-001・002・006・030〜038、IT-A06-13-002・014・018
- ECCUBE_HARERUYA-4236（商品IDリストの取得でクエリが読まれない。同じ型）
- ECCUBE_HARERUYA-4345・4371（ネット買取の API でクエリが読まれない。同じ型）
- ECCUBE_HARERUYA-4373（カード名から買取用商品情報を取得でクエリが読まれない。同じ型）

