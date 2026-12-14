# A06-08 カード名から買取用商品情報を取得 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4373（処理済み）【実装乖離】API_店頭買取管理_カード名から買取用商品情報を取得_カード名をクエリで渡すと読まれず、該当する商品が無くても HTTP 404 でなく 200 と空のカード一覧が返る
- 結んだ不合格: IT-A06-08-002（cases/ IT-A06-08-002）、IT-A06-08-003（cases/ IT-A06-08-004）、IT-A06-08-004（cases/ IT-A06-08-005）、IT-A06-08-005（cases/ IT-A06-08-006）、IT-A06-08-006（cases/ IT-A06-08-007）、IT-A06-08-007（cases/ IT-A06-08-008）、IT-A06-08-008（cases/ IT-A06-08-009）、IT-A06-08-009（cases/ IT-A06-08-010）、IT-A06-08-010（cases/ IT-A06-08-011）、IT-A06-08-011（cases/ IT-A06-08-012）、IT-A06-08-012（cases/ IT-A06-08-021）、IT-A06-08-013（cases/ IT-A06-08-022）、IT-A06-08-014（cases/ IT-A06-08-023）、IT-A06-08-015（cases/ IT-A06-08-024）
- 作成日: 2026-11-21・更新日: 2026-12-11

# 基本情報【必須】
分類：API_店頭買取管理
機能：カード名から買取用商品情報を取得（A06-08）
課題カテゴリ：不具合_API_店頭買取管理
課題：【実装乖離】API_店頭買取管理_カード名から買取用商品情報を取得_カード名をクエリで渡すと読まれず、該当する商品が無くても HTTP 404 でなく 200 と空のカード一覧が返る
設計書：0506_基本設計仕様書(API_店頭買取管理).xlsx

# 再現手順【必須】
1. 買取アプリ用ログインで認証トークンを取得する
2. 開発環境の API サーバー（https://replace-dev.api.hareruyamtg.com）の POST /api/v1/search?name=<どの商品にも当たらないカード名> に、認証トークンのヘッダを付けて本文なしで送る
3. HTTP ステータスと応答本文を見る

# 期待される挙動【必須】
- ケースの期待結果（項目表 IT-A06-08-011。E2E のテストID IT-A06-08-012）は、指定した名称に当たる商品が無いとき HTTP 404 になること。
- 設計書（Excel 由来）は、リクエスト書式を「クエリ」、パラメータを name と定め、指定された名称に紐づく商品が見つからなかった場合のステータスコードを 404 と定める。
- 現行（ベース実装の pf-api）は、name をクエリで受け取り、該当する商品が無ければ 404 を返す。

# 現在の挙動【必須】
- name をクエリで渡すと読まれず、カード名が空のときの扱いになって、HTTP 200 と本文 {"cards":{}} が返る（2026-11-21 開発環境。項目表 IT-A06-08-011）。
- name を本文で渡した場合も、該当する商品が無ければ 404 にはならず、空のカード一覧が返る作り。
- 0件の応答を {"cards":{}} にする扱いは、ECCUBE_HARERUYA-4237（A06-07・A06-10 の0件の応答）で開発が意図して選んだ形。この API でも同じ考えなら、設計書の 404 の定めが追いついていない。
- 買取アプリ（MTGバイヤー）がクエリと本文のどちらで送っているかは確かめていない。

ec-cube-enterprise カード名を要求の本文（request）からだけ読み、空なら空の一覧、該当なしも空の一覧を返す: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyingController.php:99-117`
```php
    #[Route('/%eccube_api_v1_route%/search', name: 'api_search', methods: ['POST'])]
    public function getByCardName(Request $request): JsonResponse
    {
        $cardName = $request->request->get('name', '');

        if (empty($cardName)) {
            return new JsonResponse($this->buyingCardsFormatter->format([]));
        }
        ...
        $cards = $this->mtbCardRepository->getBuyingCardsByCardName($cardName, $storeId, $stockLocationId);

        return new JsonResponse($this->buyingCardsFormatter->format($cards));
    }
```

ベース実装 pf-api name をクエリで受け取り、該当なしは 404: `pf-api/src/Controller/ProductController.php:196-217`
```php
     * カード名から買い取り用商品情報を取得
     * @QueryParam(name="name")
     *
     */
    public function findBuyingProductsByParamsAction(ParamFetcher $paramFetcher): array
    {
        $products = $this->getDoctrine()
            ->getRepository(DtbProduct::class)
            ->getProductsByParams($paramFetcher->all());

        if (empty($products)) {
            throw new NotFoundHttpException();
        }
```


キャプチャ:
![Playwrightの画面_2.png][Playwrightの画面_2.png]

# 根拠
- 設計：
  - リクエスト書式「クエリ」（Excel 由来 0506:カード名から買取用商品情報を取得!AH11）: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:1844`
  - ステータスコード 404「指定された名称に紐づく商品が見つからなかった場合」（Excel 由来 0506:カード名から買取用商品情報を取得!B63・J63）: `hareruya-design-docs/excel_to_html/output/0506_基本設計仕様書(API_店頭買取管理).html:1875`
- ec-cube-enterprise: `ec-cube-enterprise/src/Eccube/Controller/App/MTGBuyer/V1/Admin/BuyingController.php:99-117`
- ベース実装: `pf-api/src/Controller/ProductController.php:196-217`（経路 /search・/search.json は `pf-api/config/routes.yaml:133-140`）

# 関連
- ECCUBE_HARERUYA-4236（商品IDリストの取得でクエリが読まれない。同じ型）
- ECCUBE_HARERUYA-4237（0件の応答を {"cards":{}} にする扱い）
- ECCUBE_HARERUYA-4371（ネット買取の API でクエリが読まれない。同じ型）

