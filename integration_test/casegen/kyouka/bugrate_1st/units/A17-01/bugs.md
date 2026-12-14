# A17-01 検索クエリに一致する記事情報1件を取得 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-5058（未対応）【実装乖離】API_その他_検索クエリに一致する記事情報1件を取得_該当する記事が無いときの応答本文が code と errors（「記事が見つかりません」）で、設計書と現行の code と message（「Not Found」）の2項目にならない
- 結んだ不合格: IT-A17-01-005（cases/ IT-A17-01-005）、IT-A17-01-006（cases/ IT-A17-01-006）、IT-A17-01-016（cases/ IT-A17-01-019）
- 作成日: 2026-12-04・更新日: 2026-12-07

# 基本情報【必須】
分類：API_その他
機能：検索クエリに一致する記事情報1件を取得（A17-01）
課題カテゴリ：不具合_API_その他
課題：【実装乖離】API_その他_検索クエリに一致する記事情報1件を取得_該当する記事が無いときの応答本文が code と errors（「記事が見つかりません」）で、設計書と現行の code と message（「Not Found」）の2項目にならない
設計書：0517_基本設計仕様書(API_その他).xlsx（検索クエリに一致する記事情報1件を取得）
要件元：現行踏襲（現行の pf-api は本文を {code, message} で返す）

# 再現手順【必須】
1. 開発環境で、記事の WP投稿ID 999999005 が1件も無いことを確かめる
2. API サーバーの「/article.json?wpPostId=999999005」をブラウザで開く
3. HTTP ステータスと応答 JSON を確認する

# 期待される挙動【必須】
- HTTP 404 で、応答本文が code=404 と message="Not Found" の2項目だけを持つ JSON であること（結合試験項目表 IT-A17-01-005 の期待結果）。
- 設計書のステータスコードは「404 該当データがない場合」。機能仕様の節（現行仕様）は「該当データなしのときの応答本文は、コードとメッセージの2項目だけを持つJSONである」、表示メッセージは「API応答JSON：Not Found（条件に一致する記事が無いとき HTTP 404 を返す）」と定める。
- 現行の pf-api も {"code":404,"message":"Not Found"} を返す。

# 現在の挙動【必須】
- HTTP 404 とコードの値 404 は期待どおり。本文は {"code":404,"errors":["記事が見つかりません"]} で、message の項目が無く、「Not Found」も入らない（2026-12-04 開発環境）。
- 新アプリは、例外を受けて code と errors の本文を自分で組み立てて返している。
- 同じ形の症状は、関連記事取得（A17-02）でも ECCUBE_HARERUYA-4890 で起票済み。A17-02 は例外を投げ直して共通の処理で同じ形の本文になり、こちら（A17-01）はコントローラの中で組み立てるので、直す場所が違う。

ec-cube-enterprise 該当する記事が無いと「記事が見つかりません」の例外を投げ、code と errors の本文を返す: `ec-cube-enterprise/src/Eccube/Controller/App/ArticleController.php:59-84`
```php
    #[Route('/article.json', name: 'article_by_params', methods: ['GET'])]
    public function getSingleArticleByParamsAction(Request $request): JsonResponse
    {
        try {
            ...
            $Article = $this->dtbArticleRepository->findOneNotDeletedByWpPostId((int) $wpPostIdParam);
            if ($Article === null) {
                throw new NotFoundException('記事が見つかりません');
            }

            return $this->json($this->articleResponseBuilder->build($Article));
        } catch (BaseApiException $e) {
            // APIルートが/%eccube_api_v1_route%/ではなく、ExceptionListenerのエラーハンドリングが動作しないため、直接JSONを返す
            return $this->json([
                'code' => $e->getStatusCode(),
                'errors' => $e->getErrors(),
            ], $e->getStatusCode());
        }
    }
```

ベース実装 pf-api 該当する記事が無いときは {code, message:'Not Found'}: `pf-api/src/Controller/ArticleController.php:92-108`
```php
    public function getSingleArticleByParamsAction(ParamFetcher $paramFetcher)
    {
        $article = $this->getDoctrine()
            ->getRepository(DtbArticle::class)
            ->findOneByParams($paramFetcher->all());

        if (empty($article)) {
            $view = View::create([
                "code" => 404,
                "message" => 'Not Found'
            ], 404);
```


キャプチャ:
![IT-A17-01-005_2.png][IT-A17-01-005_2.png]

# 根拠
- 設計：
  - 検索クエリに一致する記事情報1件を取得 ステータスコード 404 該当データがない場合（0517:検索クエリに一致する記事情報1件を取得!B37・J37）: `hareruya-design-docs/excel_to_html/output/0517_基本設計仕様書(API_その他).html:1052`
  - 同 機能仕様の節（現行仕様）該当データなしのときの応答本文: `hareruya-design-docs/excel_to_html/output/0517_基本設計仕様書(API_その他).html:1588-1589`
  - 同 表示メッセージ（API応答JSON Not Found）: `hareruya-design-docs/excel_to_html/output/0517_基本設計仕様書(API_その他).html:1592`
- ec-cube-enterprise：
  - 記事情報1件の取得: `ec-cube-enterprise/src/Eccube/Controller/App/ArticleController.php:59-84`
- ベース実装：
  - pf-api の記事情報1件の取得: `pf-api/src/Controller/ArticleController.php:85-108`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A17-01-005（E2E のテストID IT-A17-01-005）。E2E（Playwright）で開発環境にて実施（2026-12-04 18:26）。
- 同じ形の別の API の課題：ECCUBE_HARERUYA-4890（関連記事取得 A17-02。未対応。関連記事が無いときの本文が code と errors）


---

## ECCUBE_HARERUYA-5062（未対応）【実装乖離】API_その他_検索クエリに一致する記事情報1件を取得_拡張子を付けないURL「/article?wpPostId=…」が受け付けられず、HTMLの404ページになる（設計書の現行仕様・現行は「/article.json」と同じ取得ができる）
- 結んだ不合格: IT-A17-01-004（cases/ IT-A17-01-004）
- 作成日: 2026-12-04・更新日: 2026-12-07

# 基本情報【必須】
分類：API_その他
機能：検索クエリに一致する記事情報1件を取得（A17-01）
課題カテゴリ：不具合_API_その他
課題：【実装乖離】API_その他_検索クエリに一致する記事情報1件を取得_拡張子を付けないURL「/article?wpPostId=…」が受け付けられず、HTMLの404ページになる（設計書の現行仕様・現行は「/article.json」と同じ取得ができる）
設計書：0517_基本設計仕様書(API_その他).xlsx（検索クエリに一致する記事情報1件を取得）
要件元：現行踏襲（現行の pf-api は「/article」と「/article.json」の両方を受け付ける）

# 再現手順【必須】
1. 開発環境で、WP投稿IDが一意の記事を1件用意する
2. API サーバーの「/article.json?wpPostId=<その WP投稿ID>」を開き、HTTP ステータスと応答 JSON を記録する
3. 同じ WP投稿IDで「/article?wpPostId=<その WP投稿ID>」を開く

# 期待される挙動【必須】
- 「/article」の HTTP ステータスと応答 JSON が「/article.json」の記録と一致すること（結合試験項目表 IT-A17-01-004 の期待結果。E2E のテストID IT-A17-01-004）。
- 設計書の機能仕様の節（現行仕様）は「受け付けるURL：拡張子を付けないURL /article でも、同じ取得ができる」と定める。Excel 由来の部分はエンドポイントを「/article.json」と書き、拡張子なしの扱いは定めない。
- 現行の pf-api は「/article.json」と「/article」の両方の経路を持つ。新アプリも、関連記事取得（A17-02）は「/article/related/{id}.json」と「/article/related/{id}」の両方を受け付けている。

# 現在の挙動【必須】
- 「/article.json」は HTTP 200 で記事1件の JSON を返す。「/article」は HTTP 404 で、フロントの「404 Page Not Found」の HTML ページになる（2026-12-04 開発環境）。
- 新アプリの記事情報1件の取得は「/article.json」の経路しか持たない。

ec-cube-enterprise 記事情報1件の取得は「/article.json」の経路だけ（関連記事取得は拡張子なしも持つ）: `ec-cube-enterprise/src/Eccube/Controller/App/ArticleController.php:59-60,95-97`
```php
    #[Route('/article.json', name: 'article_by_params', methods: ['GET'])]
    public function getSingleArticleByParamsAction(Request $request): JsonResponse
    ...
    #[Route('/article/related/{id}.json', name: 'article_related_json', methods: ['GET'])]
    #[Route('/article/related/{id}', name: 'article_related', methods: ['GET'])]
    public function getRelatedArticlesAction(string $id, Request $request): JsonResponse
```

ベース実装 pf-api 「/article.json」と「/article」の両方を同じ処理に向ける: `pf-api/config/routes.yaml:145-151`
```yaml
get_article_by_params_json:
    path: /article.json
    controller: App\Controller\ArticleController::getSingleArticleByParamsAction
get_article_by_params:
    path: /article
    controller: App\Controller\ArticleController::getSingleArticleByParamsAction
    methods: GET
```


キャプチャ:
![IT-A17-01-004_3.png][IT-A17-01-004_3.png]

# 根拠
- 設計：
  - 検索クエリに一致する記事情報1件を取得 エンドポイントURL /article.json（0517:検索クエリに一致する記事情報1件を取得!B9）: `hareruya-design-docs/excel_to_html/output/0517_基本設計仕様書(API_その他).html:1028`
  - 同 機能仕様の節（現行仕様）受け付けるURL「拡張子を付けないURL /article でも、同じ取得ができる」: `hareruya-design-docs/excel_to_html/output/0517_基本設計仕様書(API_その他).html:1586-1587`
- ec-cube-enterprise：
  - 記事 API の経路: `ec-cube-enterprise/src/Eccube/Controller/App/ArticleController.php:46-97`
- ベース実装：
  - pf-api の経路: `pf-api/config/routes.yaml:141-151`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A17-01-004（E2E のテストID IT-A17-01-004）。E2E（Playwright）で開発環境にて実施（2026-12-04 18:47）。記事は E2E の行として DB に足し、WP投稿IDは正本の値に 800000000 を足した値に読み替えた。
- 同じ機能の起票：ECCUBE_HARERUYA-5058（該当する記事が無いときの応答本文。未対応）


---

## ECCUBE_HARERUYA-5063（未対応）【実装乖離】API_その他_検索クエリに一致する記事情報1件を取得_同じWP投稿IDの記事が複数あるとき、先頭の1件を HTTP 200 で返す（設計書の現行仕様・現行は1件に絞り込めずエラーとし、正常応答も該当データなしの応答も返さない）
- 結んだ不合格: IT-A17-01-008（cases/ IT-A17-01-008）
- 作成日: 2026-12-04・更新日: 2026-12-07

# 基本情報【必須】
分類：API_その他
機能：検索クエリに一致する記事情報1件を取得（A17-01）
課題カテゴリ：不具合_API_その他
課題：【実装乖離】API_その他_検索クエリに一致する記事情報1件を取得_同じWP投稿IDの記事が複数あるとき、先頭の1件を HTTP 200 で返す（設計書の現行仕様・現行は1件に絞り込めずエラーとし、正常応答も該当データなしの応答も返さない）
設計書：0517_基本設計仕様書(API_その他).xlsx（検索クエリに一致する記事情報1件を取得）
要件元：現行踏襲（現行の pf-api は1件に絞り込めないとエラーになる）

# 再現手順【必須】
1. 開発環境で、同じ WP投稿IDを持つ記事を2件（どちらも削除日時なし）用意する
2. API サーバーの「/article.json?wpPostId=<その WP投稿ID>」を開く
3. HTTP ステータスと応答を確認する

# 期待される挙動【必須】
- HTTP 200 の正常応答と、HTTP 404 の該当データなしの応答の、どちらも返らないこと（結合試験項目表 IT-A17-01-008 の期待結果。E2E のテストID IT-A17-01-008）。
- 設計書の機能仕様の節（現行仕様）は「一件に絞り込めないとき：WPの投稿IDには一意性の保証がなく、同じWPの投稿IDを持つ記事が複数登録されている状態があり得る。そのWPの投稿IDを指定した場合は1件に絞り込めずエラーとなり、正常応答も該当データなしの応答も返さない」と定める。Excel 由来の部分は、同じ WP投稿IDが複数あるときの扱いを定めない。
- 現行の pf-api は、WP投稿IDで1件だけを取る問い合わせのため、2件あるとエラーになる。

# 現在の挙動【必須】
- HTTP 200 で、2件（記事ID 100000404・100000405）のうち 100000404 の情報を返した（2026-12-04 開発環境）。並び順の指定は無い。
- 新アプリは、WP投稿IDに一意の制約が無いことを前提に、先頭の1件だけを取る作りにしている（コードのコメントに「置き換え前の findOneBy() と同じ「先頭1件」の挙動を維持する」とある）。現行の挙動とも設計書の現行仕様とも違う。

ec-cube-enterprise 同じ WP投稿IDの記事が複数あっても先頭の1件だけを取る: `ec-cube-enterprise/src/Eccube/Repository/DtbArticleRepository.php:39-49`
```php
    public function findOneNotDeletedByWpPostId(int $wpPostId): ?DtbArticle
    {
        return $this->createQueryBuilder('a')
            ->where('a.wpPostId = :wpPostId')
            ->andWhere('a.deletedAt IS NULL')
            ->setParameter('wpPostId', $wpPostId)
            // wp_post_idにユニーク制約が無く、置き換え前のfindOneBy()と同じ「先頭1件」の挙動を維持する
            ->setMaxResults(1)
            ->getQuery()
            ->getOneOrNullResult();
    }
```

ベース実装 pf-api 件数を絞らずに1件だけを取る（2件あるとエラー）: `pf-api/src/Repository/DtbArticleRepository.php:19-29`
```php
    public function findOneByParams($params)
    {
        $result = $this->createQueryBuilder('article')
            ->select('article')
            ->where('article.wpPostId = :wpPostId')
            ->setParameter('wpPostId', $params['wpPostId'])
            ->getQuery()
            ->getOneOrNullResult();

        return $result;
    }
```


キャプチャ:
![IT-A17-01-008_2.png][IT-A17-01-008_2.png]

# 根拠
- 設計：
  - 検索クエリに一致する記事情報1件を取得 機能仕様の節（現行仕様）一件に絞り込めないとき: `hareruya-design-docs/excel_to_html/output/0517_基本設計仕様書(API_その他).html:1583-1584`
- ec-cube-enterprise：
  - 記事の引き当て: `ec-cube-enterprise/src/Eccube/Repository/DtbArticleRepository.php:39-49`
  - 記事情報1件の取得: `ec-cube-enterprise/src/Eccube/Controller/App/ArticleController.php:59-84`
- ベース実装：
  - pf-api の記事の引き当て: `pf-api/src/Repository/DtbArticleRepository.php:19-29`
  - pf-api の記事情報1件の取得: `pf-api/src/Controller/ArticleController.php:85-108`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A17-01-008（E2E のテストID IT-A17-01-008）。E2E（Playwright）で開発環境にて実施（2026-12-04 18:48）。記事は E2E の行として DB に足し、WP投稿IDは正本の値に 800000000 を足した値に読み替えた。
- 同じ機能の起票：ECCUBE_HARERUYA-3087（完了。削除日時の有無を条件にした）／ECCUBE_HARERUYA-5058（該当する記事が無いときの応答本文。未対応）
- 確認してほしいこと: 現行どおりエラーにするか、新アプリの「先頭の1件を返す」を正として設計書の現行仕様を直すか。

