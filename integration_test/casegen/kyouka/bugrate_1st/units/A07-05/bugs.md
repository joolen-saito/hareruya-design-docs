# A07-05 ネット買取注文の査定終了処理 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4371（処理中）【実装乖離】API_ネット買取管理_ネット買取注文の査定終了処理・複数ネット買取IDから個別入力商品の一覧を取得_パラメータをクエリで渡すと読まれない（査定終了は HTTP 415、個別入力商品の一覧は空。新アプリは要求の本文からしか読まない。設計書・現行はクエリで受ける）
- 結んだ不合格: IT-A07-05-001（cases/ IT-A07-05-001）、IT-A07-05-002（cases/ IT-A07-05-002）、IT-A07-05-006（cases/ IT-A07-05-007）、IT-A07-05-007（cases/ IT-A07-05-011）、IT-A07-05-010（cases/ IT-A07-05-019）、IT-A07-05-011（cases/ IT-A07-05-020）、IT-A07-05-033（cases/ IT-A07-05-049）、IT-A07-05-036（cases/ IT-A07-05-052）
- 作成日: 2026-11-20・更新日: 2026-11-27

# 基本情報【必須】
分類：API_ネット買取管理
機能：ネット買取注文の査定終了処理（A07-05）、複数ネット買取IDから個別入力商品の一覧を取得（A07-07）
課題カテゴリ：不具合_API_ネット買取管理
課題：【実装乖離】API_ネット買取管理_ネット買取注文の査定終了処理・複数ネット買取IDから個別入力商品の一覧を取得_パラメータをクエリで渡すと読まれない（査定終了は HTTP 415、個別入力商品の一覧は空。新アプリは要求の本文からしか読まない。設計書・現行はクエリで受ける）
設計書：0507_基本設計仕様書(API_ネット買取管理).xlsx

# 再現手順【必須】
1. 開発環境に、ネット買取の受注を1件用意する（個別入力商品の明細あり）
2. 買取アプリ用ログインで認証トークンを取得する
3. 査定終了処理: 開発環境の API サーバー（https://replace-dev.api.hareruyamtg.com）の PUT /api/v1/admin/buyOrder/<受注ID>.json?order_status=1&order_details[0][...]=… に、認証トークンのヘッダを付けて本文なしで送る（設計書の経路 /api/admin/… は 404 のため。ECCUBE_HARERUYA-4239）
4. 個別入力商品の一覧の取得: POST /api/v1/admin/buyOrderIndivisualInputProduct.json?ids=<受注ID> に、認証トークンのヘッダを付けて本文なしで送る
5. それぞれの HTTP ステータスと応答本文を見る

# 期待される挙動【必須】
- 査定終了処理：ケースの期待結果（代表は項目表 IT-A07-05-002。E2E のテストID IT-A07-05-002）は、クエリで渡した order_status・order_details で受注が更新され、HTTP 200 になること。項目表 IT-A07-05-001・006・007・010・011・033・036 も、クエリで渡した値で更新・入力チェック（400）・受注なし（404）の判定が行われることを期待する。
- 個別入力商品の一覧の取得：項目表 IT-A07-07-002〜006 は、クエリで渡した ids の受注の個別入力商品が返ること。
- 設計書（Excel 由来）は、どちらの API もリクエスト書式を「クエリ」と定める。
- 現行（ベース実装の pf-api）は、どちらもクエリでも本文でも受け取る。

# 現在の挙動【必須】
- 査定終了処理：order_status・order_details をクエリで渡すと、どの受注でも HTTP 415 と本文 {"code":415,"errors":["システムエラーが発生しました"]} が返る。受注の更新・入力チェック・受注の有無の判定まで進まない（2026-11-20 開発環境。項目表 IT-A07-05-001・002・006・007・010・011・033・036）。
- 個別入力商品の一覧の取得：ids をクエリで渡すと読まれず、HTTP 200 で空の一覧が返る（2026-11-20 開発環境。項目表 IT-A07-07-002〜006）。
- 買取アプリ（MTGバイヤー）がどちらで送っているかは確かめていない。本文で送っているなら実害は無い。クエリで送っているなら、査定終了と個別入力商品の取得が働かない。

ec-cube-enterprise 査定終了処理は要求の本文を DTO に写す（本文が無いと 415）: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyOrderController.php:170-176`
```php
    #[Route('/%eccube_api_v1_route%/admin/buyOrder/{id}.json', name: 'api_admin_buy_order_update', methods: ['PUT'])]
    public function updateBuyOrder(int $id, #[MapRequestPayload(validationFailedStatusCode: Response::HTTP_BAD_REQUEST)] UpdateBuyOrderDto $updateBuyOrderDto): JsonResponse
    {
        $BuyOrder = $this->buyOrderRepository->find($id);
        if (!$BuyOrder instanceof DtbBuyOrder) {
            throw new NotFoundException('買取情報が見つかりません');
        }
```

ec-cube-enterprise ids を要求の本文（request）からだけ読む: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyOrderIndivisualInputProductController.php:37-45`
```php
    #[Route(path: '/%eccube_api_v1_route%/admin/buyOrderIndivisualInputProduct.json', name: 'api_admin_buy_order_indivisual_input_product', methods: ['POST'])]
    public function getByBuyOrderIds(Request $request): JsonResponse
    {
        $ids = $request->request->get('ids');

        // 旧システム互換目的：クライアントAppが空のリクエストを送信する可能性があり、400エラーで返すとハンドリングできないため空配列を返す
        if ($ids === null || $ids === '') {
            return new JsonResponse([]);
        }
```

- ベース実装（pf-api）は、どちらも `$request->get()`（経路の値・クエリ・本文の順に探す）で受け取る。

ベース実装 pf-api 査定終了処理: `pf-api/src/Controller/Admin/BuyOrderController.php:69-72`
```php
        $buyOrderEditEntity = new BuyOrderEdit();
        $buyOrderEditEntity
            ->setOrderStatusId($request->get('order_status'))
            ->setOrderDetails($request->get('order_details'));
```

ベース実装 pf-api 個別入力商品の一覧の取得: `pf-api/src/Controller/Admin/BuyOrderIndivisualInputProductController.php:20-24`
```php
    public function postAction(Request $request)
    {
        $this->authAdminToken($request);
        $ids = $request->get('ids');
        $buyOrderIds = explode(',', $ids);
```


キャプチャ:
![IT-A07-05-002_4.png][IT-A07-05-002_4.png]
![IT-A07-07-003_4.png][IT-A07-07-003_4.png]

# 根拠
- 設計：
  - 査定終了処理 リクエスト書式「クエリ」（Excel 由来 0507:ネット買取注文の査定終了処理!AH11）: `hareruya-design-docs/excel_to_html/output/0507_基本設計仕様書(API_ネット買取管理).html:1418`
  - 個別入力商品の一覧の取得 リクエスト書式「クエリ」（Excel 由来 0507:複数ネット買取IDから個別入力商品の一覧を取得!AH11）: `hareruya-design-docs/excel_to_html/output/0507_基本設計仕様書(API_ネット買取管理).html:1663`
- ec-cube-enterprise：
  - 本文からだけ読む: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyOrderController.php:170-176`、`ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyOrderIndivisualInputProductController.php:37-45`
- ベース実装：
  - `$request->get()` でクエリでも受ける: `pf-api/src/Controller/Admin/BuyOrderController.php:69-72`、`pf-api/src/Controller/Admin/BuyOrderIndivisualInputProductController.php:20-24`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A07-05-002（E2E のテストID IT-A07-05-002）を代表に、IT-A07-05-001・006・007・010・011・033・036、IT-A07-07-002〜006 の13件をまとめた。E2E（Playwright）で開発環境にて実施（2026-11-20）
- 関連する起票: ECCUBE_HARERUYA-4345（ネット買取受注ステータス更新・複数ネット買取IDからネット買取受注の商品一覧の取得で、同じくクエリを読まない件）、ECCUBE_HARERUYA-4236（店頭買取管理の商品IDリストの件）、ECCUBE_HARERUYA-4239（MTGバイヤー向け API の経路 /api/v1）

