# A06-07 商品IDリストから買取用商品情報を取得 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4236（処理中）【実装乖離】API_店頭買取管理_商品IDリストから買取用商品情報を取得_商品IDリストをクエリで渡すと読まれず、指定した商品が返らない（新アプリは要求の本文からしか読まない。設計書・現行はクエリで受ける）
- 結んだ不合格: IT-A06-07-002（cases/ IT-A06-07-002）、IT-A06-07-003（cases/ IT-A06-07-003）、IT-A06-07-004（cases/ IT-A06-07-004）、IT-A06-07-005（cases/ IT-A06-07-005）、IT-A06-07-006（cases/ IT-A06-07-006）、IT-A06-07-007（cases/ IT-A06-07-007）、IT-A06-07-008（cases/ IT-A06-07-008）、IT-A06-07-009（cases/ IT-A06-07-009）、IT-A06-07-013（cases/ IT-A06-07-017）
- 作成日: 2026-11-17・更新日: 2026-12-04

# 基本情報【必須】
分類：API_店頭買取管理
機能：商品IDリストから買取用商品情報を取得（A06-07）
課題カテゴリ：不具合_API_店頭買取管理
課題：【実装乖離】API_店頭買取管理_商品IDリストから買取用商品情報を取得_商品IDリストをクエリで渡すと読まれず、指定した商品が返らない（新アプリは要求の本文からしか読まない。設計書・現行はクエリで受ける）
設計書：0506_基本設計仕様書(API_店頭買取管理).xlsx

# 再現手順【必須】
1. 開発環境に、取得条件を満たすカード商品を2件用意する（削除されておらず高額商品コードなし、商品画像・カード・カード詳細・レアリティ・言語・カード状態あり）
2. 買取アプリ用ログインで認証トークンを取得する
3. 開発環境の API サーバー（https://replace-dev.api.hareruyamtg.com）の POST /api/v1/buying/products?ids=<商品ID1>,<商品ID2> に、認証トークンのヘッダを付けて、本文なしで送る
4. 応答本文を確認する（カード一覧が空で、指定した商品が返らない）

# 期待される挙動【必須】
- ケースの期待結果（項目表 IT-A06-07-002。E2E のテストID IT-A06-07-002）は、指定した2商品がカード一覧に返り、指定していない商品は返らないこと。
- 設計書（Excel 由来）は、このAPIのリクエスト書式を「クエリ」、リクエストパラメータを ids（商品IDをカンマ区切りで指定）と定める。機能のカスタマイズ説明は価格・在庫の取り方だけで、受け取り方は現行のまま。
- 現行（ベース実装の pf-api）は、商品IDリストをクエリでも本文でも受け取る。

# 現在の挙動【必須】
- HTTP 200 で、応答本文は {"cards":{}}（カード一覧が空）。商品IDリストをクエリで渡すと読まれず、指定していないのと同じ扱いになる（2026-11-17 開発環境）。
- 同じ商品IDリストを要求の本文（フォームの値）で送ると商品が返ることは、別のケース（項目表 IT-A06-18-001。E2E のテストID IT-A06-18-002。合格）で確かめた。
- 同じ原因で、項目表 IT-A06-07-008（状態の階層の販売価格・基準価格の確認）も商品が返らず、確かめられていない。
- 買取アプリ（MTGバイヤー）が商品IDリストをどちらで送っているかは確かめていない。本文で送っているなら実害は無く、クエリで送っているなら査定表の印刷で商品情報が取れない。新アプリのテストは本文で送るものだけで、本文からだけ読むと決めた記録は見当たらない。

ec-cube-enterprise 商品IDリストを要求の本文（request）からだけ読む: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyingController.php:67-81`
```php
    #[Route('/%eccube_api_v1_route%/buying/products', name: 'api_buying_products', methods: ['POST'])]
    public function getByProductIds(Request $request): JsonResponse
    {
        $idsParam = $request->request->get('ids', '');

        // カンマ区切りを配列に変換し、数字のみをフィルタリング
        $productIds = array_filter(
            explode(',', $idsParam),
            static fn (string $id) => preg_match('/^\d+$/', trim($id)) === 1
        );
        $productIds = array_map('intval', $productIds);

        // カード商品以外のIDだけが来た場合、0件となり得るためエラーとはしない
        if (empty($productIds)) {
            return new JsonResponse($this->buyingCardsFormatter->format([]));
        }
```

- ベース実装は、Request::get でクエリ・本文のどちらからでも ids を読む。

ベース実装 pf-api 商品IDリストから買取用商品情報を取得: `pf-api/src/Controller/ProductController.php:181-193`
```php
    public function postBuyingProductsAction(Request $request): array
    {
        $ids = $request->get('ids');
        $productIds = explode(',', $ids);
        $products = $this->getDoctrine()
            ->getManager()
            ->getRepository(DtbProduct::class)
            ->getProductsByProductIdList($productIds);

        // カード商品以外のIDだけが来た場合、0件となり得るためエラーとはしない

        return $products;
    }
```


キャプチャ:
![Playwrightの画面_1.png][Playwrightの画面_1.png]

# 根拠
- 設計：
  - エンドポイント /api/buying/products、メソッド POST、リクエスト書式「クエリ」（Excel 由来）: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:1743-1744`
  - リクエストパラメータ ids（商品IDをカンマ区切りで指定）（Excel 由来）: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:1766`
  - カスタマイズ説明（基準価格・EC在庫の取り方だけ）: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:1745-1748`
- ec-cube-enterprise：
  - ids を要求の本文からだけ読む: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyingController.php:67-81`
- ベース実装：
  - pf-api は Request::get でクエリ・本文のどちらからでも読む: `pf-api/src/Controller/ProductController.php:181-193`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A06-07-002・IT-A06-07-008（E2E のテストID IT-A06-07-002・IT-A06-07-008。同じ原因のためまとめて起票）。E2E（Playwright）で開発環境にて実施（2026-11-17）
- 関連する起票: ECCUBE_HARERUYA-4237（該当0件の応答の形）、ECCUBE_HARERUYA-4239（MTGバイヤー向け API の経路が /api/admin でなく /api/v1）

