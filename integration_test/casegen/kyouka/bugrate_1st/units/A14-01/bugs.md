# A14-01 カードIDからカード情報を取得 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4442（処理済み）【実装乖離】API_カード管理_カードIDからカード情報を取得_応答の関連情報が設計書の項目（cardtypes・subtypes・specialtypes・colors・card_details 等の名前・フラグつき）でなく、大文字始まりの項目名で ID だけになり、card_details が空・color_sequence に name が無い（ECCUBE_HARERUYA-3171 は完了済み）
- 結んだ不合格: IT-A14-01-003（cases/ IT-A14-01-003）、IT-A14-01-004（cases/ IT-A14-01-004）、IT-A14-01-005（cases/ IT-A14-01-005）、IT-A14-01-006（cases/ IT-A14-01-006）、IT-A14-01-007（cases/ IT-A14-01-007）、IT-A14-01-008（cases/ IT-A14-01-008）、IT-A14-01-009（cases/ IT-A14-01-009）、IT-A14-01-010（cases/ IT-A14-01-010）、IT-A14-01-011（cases/ IT-A14-01-011）、IT-A14-01-014（cases/ IT-A14-01-018）、IT-A14-01-015（cases/ IT-A14-01-020）
- 作成日: 2026-11-25・更新日: 2026-12-10

# 基本情報【必須】
分類：API_カード管理
機能：カードIDからカード情報を取得（A14-01）
課題カテゴリ：不具合_API_カード管理
課題：【実装乖離】API_カード管理_カードIDからカード情報を取得_応答の関連情報が設計書の項目（cardtypes・subtypes・specialtypes・colors・card_details 等の名前・フラグつき）でなく、大文字始まりの項目名で ID だけになり、card_details が空・color_sequence に name が無い（ECCUBE_HARERUYA-3171 は完了済み）
設計書：0514_基本設計仕様書(API_カード管理).html（A14-01 カードIDからカード情報を取得）
要件元：現行踏襲（現行の pf-api はカードの関連情報を名前つきで返す）＋カスタマイズ（色順の rank を sort_no に変更）

# 再現手順【必須】
1. 開発環境に、カードタイプ・サブタイプ・特殊タイプ・カラーが各1件紐づくカードを用意する（項目表の事前準備のとおり）
2. GET /cards/{カードID} を認証なしで開く（項目表 IT-A14-01-003。E2E の IT-A14-01-003）
3. 応答 JSON の関連情報を DB の値と比べる
4. 同じ要求で、カード詳細が紐づくカード（項目表 IT-A14-01-009・011。E2E の IT-A14-01-009・011）、関連情報が0件のカード（項目表 IT-A14-01-010。E2E の IT-A14-01-010）、色順が紐づくカード（項目表 IT-A14-01-014。E2E の IT-A14-01-018）の応答も確かめる

# 期待される挙動【必須】
- cardtypes・subtypes・specialtypes・colors に、各 ID・name_jp・name_en（cardtypes は product_search_flg も）が DB の値どおり入る（項目表 IT-A14-01-003 の期待結果。設計書 A14-01 のレスポンスデータ表）。
- 値が無い項目も省略せず、関連情報が0件のときは空の一覧で返る（項目表 IT-A14-01-009・010・011。設計書 A14-01「値が無い項目の扱い」）。
- カード詳細は card_details で、紐づくカード画像は card_images で返る。
- 色順は color_sequence の id・name・sort_no で返る（項目表 IT-A14-01-014 の期待結果）。

# 現在の挙動【必須】
- HTTP 200 では返るが、関連情報の項目名が大文字始まり（Cardtypes・Subtypes・Specialtypes・Colors）で、中身は {"id":4} のように ID だけ。name_jp・name_en・product_search_flg が無く、設計書の小文字の項目名は応答に無い（2026-11-25 開発環境。項目表 IT-A14-01-003）。
- card_details は無く、大文字始まりの CardDetails が空の配列で返る。カード詳細の項目も card_images も応答に出ない（項目表 IT-A14-01-009・011）。
- 関連情報が0件のカードでも、小文字の cardtypes 等の空の一覧は返らず、項目名自体が大文字始まり（Cardtypes: []）（項目表 IT-A14-01-010）。
- color_sequence は id と sort_no だけで、設計書の name が無い（項目表 IT-A14-01-014）。
- 原因は、カードの応答を「エンティティの項目を写し、関連はキー（ID）だけに縮める」関数でそのまま作っていること。名前・フラグ・カード詳細の中身は縮められて消える。色順だけは id と sort_no を個別に組み直しているが name を足していない。
- 完了済みの ECCUBE_HARERUYA-3171（色順の並び順 sort_no が応答に現れない）は、同じ原因の一部（色順の sort_no）だけを直した形で、関連情報の名前・カード詳細は直っていない。

ec-cube-enterprise カードIDの応答の組み立て: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/CardController.php:150-166`
```php
    private function buildCardResponse(MtbCard $Card): array
    {
        $response = $Card->toNormalizedArray();
        unset($response['ColorSequence']);

        $ColorSequence = $Card->getColorSequence();
        $response['color_sequence'] = null;
        if ($ColorSequence !== null) {
            $response['color_sequence'] = [
                'id' => $ColorSequence->getId(),
                'sort_no' => $ColorSequence->getSortNo(),
            ];
        }

        return $response;
    }
```

ec-cube-enterprise 関連を ID だけに縮める処理: `ec-cube-enterprise/src/Eccube/Entity/AbstractEntity.php:167-190`、`ec-cube-enterprise/src/Eccube/Entity/AbstractEntity.php:238-257`
```php
            } elseif ($value instanceof AbstractEntity) {
                // Entity の場合は [id => value] の配列を返す
                $value = $this->getEntityIdentifierAsArray($value);
            } elseif ($value instanceof Collection) {
                // Collection の場合は ID を持つオブジェクトの配列を返す
                ...
                    $value[] = $this->getEntityIdentifierAsArray($Child);
```

- ベース実装（pf-api）は、カードのエンティティをそのまま返し、関連情報はエンティティの定義どおりの項目名（cardtypes 等）で返す。

ベース実装 pf-api カードIDの取得: `pf-api/src/Controller/CardController.php:20-37`
```php
        $card = $this->getDoctrine()
            ->getRepository(MtbCard::class)
            ->find($id);
        ...
        return $card;
```

ベース実装 pf-api カードの関連の項目名: `pf-api/src/Resources/config/doctrine/MtbCard.orm.yml:143`
```yaml
        cardtypes:
```

# 根拠
- 設計：
  - A14-01 レスポンスデータ表 cardtypes・subtypes・specialtypes・colors・card_details・color_sequence の各項目（名前・フラグつき）: `hareruya-design-docs/excel_to_html/output/0514_基本設計仕様書(API_カード管理).html:1094-1098`、`hareruya-design-docs/excel_to_html/output/0514_基本設計仕様書(API_カード管理).html:1115-1171`、`hareruya-design-docs/excel_to_html/output/0514_基本設計仕様書(API_カード管理).html:1175-1179`
  - A14-01 値が無い項目の扱い（項目名を残し、関連情報が0件なら空の一覧）: `hareruya-design-docs/excel_to_html/output/0514_基本設計仕様書(API_カード管理).html:1348-1349`
- ec-cube-enterprise：
  - 応答の組み立て: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/CardController.php:150-166`、`ec-cube-enterprise/src/Eccube/Entity/AbstractEntity.php:167-190`、`ec-cube-enterprise/src/Eccube/Entity/AbstractEntity.php:238-257`
- ベース実装：
  - pf-api: `pf-api/src/Controller/CardController.php:20-37`、`pf-api/src/Resources/config/doctrine/MtbCard.orm.yml:143`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A14-01-003・009・010・011・014（E2E のテストID IT-A14-01-003・009・010・011・018。同じ原因のためまとめて起票）。E2E（Playwright）で開発環境にて実施（2026-11-25）。応答本文を写したキャプチャは無い（判定は E2E が受け取った応答本文で行った）
- 前の課題: ECCUBE_HARERUYA-3171（完了。色順の sort_no の件）。開け直さず、新しい課題で起票した。


---

## ECCUBE_HARERUYA-4451（未対応）【実装乖離】API_カード管理_カードIDからカード情報を取得_カードIDを付けない GET /api/cards/ が、設計書の404でなく200でカードの検索一覧（total_count・cards）を返す
- 結んだ不合格: IT-A14-01-013（cases/ IT-A14-01-013）
- 作成日: 2026-11-25・更新日: 2026-12-07

# 基本情報【必須】
分類：API_カード管理
機能：カードIDからカード情報を取得（A14-01）
課題カテゴリ：不具合_API_カード管理
課題：【実装乖離】API_カード管理_カードIDからカード情報を取得_カードIDを付けない GET /api/cards/ が、設計書の404でなく200でカードの検索一覧（total_count・cards）を返す
設計書：0514_基本設計仕様書(API_カード管理).html（A14-01 カードIDからカード情報を取得。ステータスコード）
要件元：現行踏襲（現行の pf-api はカードIDが無い要求を受け付けない）

# 再現手順【必須】
1. 開発環境のカード情報取得APIの公開URLに、カードIDを付けずに GET /api/cards/ を認証なしで送る（項目表 IT-A14-01-013。E2E の IT-A14-01-013）
2. HTTPステータスと応答本文を確認する

# 期待される挙動【必須】
- リクエストパラメータ「id」が未指定のため HTTPステータス 404 になる（項目表 IT-A14-01-013 の期待結果。設計書 A14-01 のステータスコード）。

# 現在の挙動【必須】
- HTTPステータス 200 で、カードの検索一覧（total_count と cards の配列）が返る（2026-11-25 開発環境。項目表 IT-A14-01-013）。
- 原因は、カードIDを付けない同じ入口を、デッキ作成用のカード検索（検索条件つきの一覧取得）が使っていること。末尾のスラッシュは転送され、最終的に検索用のルートに着く。
- 応答の形の食い違いの課題 ECCUBE_HARERUYA-4442 とは原因が別（あちらはカードIDつきの応答の組み立て）。

ec-cube-enterprise カード検索ルート（カードIDなし）: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/CardController.php:82-96`
```php
    #[Route('/api/cards', name: 'api_deck_builder_cards_search', methods: ['GET', 'OPTIONS'])]
    public function searchCards(Request $request): JsonResponse
    {
        ...
        $result = $this->cardRepository->findBySearchParams($this->normalizeSearchParams($request->query->all()));

        return $this->createCorsResponse(new JsonResponse([
            'code' => Response::HTTP_OK,
            'total_count' => $result['total_count'],
            'cards' => $result['cards'],
        ], Response::HTTP_OK));
```

ec-cube-enterprise カードIDつきのルート（数字のIDだけ受ける）: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/CardController.php:132`

- ベース実装（pf-api）は、カードの取得ルートが /cards/{id} だけで、IDが無い要求を受けるルートは無い。

ベース実装 pf-api カードの取得ルート: `pf-api/config/routes.yaml:167-170`
```yaml
get_card:
    path: /cards/{id}
    controller: App\Controller\CardController::getCardAction
    methods: GET
```

# 根拠
- 設計：
  - A14-01 ステータスコード 404（リクエストパラメータ「id」が未指定の場合）: `hareruya-design-docs/excel_to_html/output/0514_基本設計仕様書(API_カード管理).html:1069`
- ec-cube-enterprise：
  - カード検索ルート: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/CardController.php:82-96`
- ベース実装：
  - pf-api: `pf-api/config/routes.yaml:167-170`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A14-01-013（E2E のテストID IT-A14-01-013）。E2E（Playwright）で開発環境にて実施（2026-11-25）。応答本文を写したキャプチャは無い（判定は E2E が受け取った応答の状態コードで行った）
- 関連: ECCUBE_HARERUYA-4442（応答の形。原因は別）。

