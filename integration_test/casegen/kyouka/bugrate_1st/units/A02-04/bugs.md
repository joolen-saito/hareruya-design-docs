# A02-04 ポップアップ用カード情報取得（旧商品ID） の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4120（未対応）【実装乖離】API_商品管理_ポップアップ用商品情報取得（旧商品ID）_該当なしのときの応答本文は code と errors の2項目で、Not Found は message ではなく errors の配列要素として返る
- 結んだ不合格: IT-A02-04-004（cases/ IT-A02-04-005）、IT-A02-04-005（cases/ IT-A02-04-006）、IT-A02-04-006（cases/ IT-A02-04-007）、IT-A02-04-007（cases/ IT-A02-04-008）、IT-A02-04-008（cases/ IT-A02-04-009）
- 作成日: 2026-11-14・更新日: 2026-12-07

# 基本情報【必須】
分類：API_商品管理
機能：ポップアップ用商品情報取得（旧商品ID）
課題カテゴリ：不具合_API_商品管理
課題：【実装乖離】API_商品管理_ポップアップ用商品情報取得（旧商品ID）_該当なしのときの応答本文は code と errors の2項目で、Not Found は message ではなく errors の配列要素として返る
設計書：0502_基本設計仕様書(API_商品管理).xlsx
要件元：現行踏襲（現行の pf-api は本文を {code, message} で返す）

# 再現手順【必須】
1. （IT-A02-03-014）開発環境（https://replace-dev.hareruyamtg.com:8443）で、どのカードの旧商品IDにも旧英語商品IDにも無い値（例 A0203NOTFOUND-014）を指定して /api/popup/old/ja/<その値>.json をブラウザで開く
2. （IT-A02-03-015）カード詳細が紐づかないグッズ商品（商品コード A0203GOODS-015。公開・在庫あり）の商品コードを旧商品IDとして /api/popup/old/en/<その値>.json を開く
3. どちらも HTTP ステータス 404 になる。応答 JSON の項目名と、Not Found がどの項目に入っているかを確認する

# 期待される挙動【必須】
- 応答本文は、コード（404）とメッセージ「Not Found」の2項目だけを持つ。メッセージは単一の文字列（項目名 message）で返る（結合試験項目表 IT-A02-03-014・015 の期待結果「コードとメッセージ「Not Found」の2項目だけ」。現行の pf-api の返し方。同じ機能群のカードIDのポップアップは ECCUBE_HARERUYA-3141 の修正で、この形に直っている）

# 現在の挙動【必須】
- HTTP ステータスは 404、本文は {"code":404,"errors":["Not Found"]}。項目名は code と errors で、Not Found は message でなく errors の配列要素として入る。message という項目は応答に無い（IT-A02-03-014・015 とも同じ。014 は該当なし、015 は商品はあるがカードに紐づかない）。
- 判定が合わないのは本文の項目名だけで、HTTP ステータス 404 とコードの値 404 は期待どおり。
- 開発環境で、同じ機能群の別のポップアップを該当なしの値で開いて確かめた（2026-11-14）。商品IDのポップアップ（/api/popup/product/ja/<存在しない商品ID>）と旧商品ID（言語なし）のポップアップ（/api/popup/old/<存在しない値>）も同じ {"code":404,"errors":["Not Found"]}。カードIDのポップアップ（/api/popup/card/ja/<存在しないカードID>）だけが {"code":404,"message":"Not Found"} になる。

ec-cube-enterprise 旧商品ID（言語あり）のポップアップの例外処理: `ec-cube-enterprise/src/Eccube/Controller/App/ProductController.php:400-404`
```php
        } catch (BaseApiException $e) {
            return $this->json([
                'code' => $e->getStatusCode(),
                'errors' => $e->getErrors(),
            ], $e->getStatusCode());
```

ec-cube-enterprise カードIDのポップアップは同じ場所を「現行 pf-api の本文 {code, message} を踏襲する」形に直してある（コミット 89887be70b、2026-10-02、ECCUBE_HARERUYA-3141）: `ec-cube-enterprise/src/Eccube/Controller/App/ProductController.php:306-311`
```php
        } catch (BaseApiException $e) {
            // 現行 pf-api の本文 {code, message} を踏襲する
            return $this->json([
                'code' => $e->getStatusCode(),
                'message' => $e->getMessage(),
            ], $e->getStatusCode());
```

ec-cube-enterprise 自動テストは、旧商品ID（言語あり）の該当なしで errors 配列に Not Found が入ることを期待している（カードIDのポップアップのテストは 3141 で message を期待する形に直っている）: `ec-cube-enterprise/tests/Eccube/Tests/Web/App/ProductControllerTest.php:751-760`
```php
        $responseData = json_decode($this->client->getResponse()->getContent(), true);
        $this->assertIsArray($responseData);
        $this->assertSame(Response::HTTP_NOT_FOUND, $responseData['code']);
        $this->assertContains('Not Found', $responseData['errors']);
```

- ベース実装（pf-api）の旧商品ID（言語あり）のポップアップは、該当なしのとき {code: 404, message: 'Not Found'} を返す。

ベース実装 pf-api 旧商品ID（言語あり）の該当なし応答: `pf-api/src/Controller/ProductController.php:137-148`
```php
    public function getPopupOldProductAction($lang, $oldProductId)
    {
        $product = $this->getDoctrine()
            ->getRepository(DtbProductSubClass::class)
            ->findPopupProductByOldProductIdAndLang($oldProductId, $lang);

        if (empty($product)) {
            $view = View::create([
                "code" => 404,
                "message" => 'Not Found'
            ], 404);
```


キャプチャ:
![IT-A02-03-014_2.png][IT-A02-03-014_2.png]
![IT-A02-03-015_2.png][IT-A02-03-015_2.png]

# 根拠
- 設計：
  - Excel ステータスコード: 404 は「該当データがない場合」。応答本文の項目は書いていない。Excel のレスポンスデータの code は言語コード（"JP"）で、エラー応答の項目ではない: `hareruya-design-docs/excel_to_html/output/0502_基本設計仕様書(API_商品管理).html:1328-1332`（ステータスコード）・`:1349`（レスポンス項目の code）
  - 現行仕様 入出力「出力: 該当データが無いときの応答本文」: 「該当する商品が無いときの応答本文は、コードとメッセージ「Not Found」の2項目を持つ」: `hareruya-design-docs/excel_to_html/output/0502_基本設計仕様書(API_商品管理).html:1399`
  - 表示メッセージ節: 「本APIは画面メッセージを扱わない」。Excel と表示メッセージ節に項目名の定めが無く、優先順位（Excel 由来＞表示メッセージ節＞現行仕様節）では現行仕様節の「コードとメッセージの2項目」が最も具体的。メッセージを配列の要素とする記述は設計のどこにも無い: `hareruya-design-docs/excel_to_html/output/0502_基本設計仕様書(API_商品管理).html:1401-1402`
  - 設計の中で食い違うわけではなく、設計は項目名を明記していない（結合試験項目表の期待結果は現行の pf-api の返し方に合わせた読み）。
- ec-cube-enterprise：
  - 旧商品ID（言語あり）・旧商品ID（言語なし）・商品IDの3つのポップアップが BaseApiException を {code, errors} で返す: `ec-cube-enterprise/src/Eccube/Controller/App/ProductController.php:180-184`（商品ID）・`:351-355`（旧商品ID 言語なし）・`:400-404`（旧商品ID 言語あり）
  - カードIDのポップアップと、商品名検索（/product/search）、`/{_locale}/goods_api/get_goods` は {code, message}: `ec-cube-enterprise/src/Eccube/Controller/App/ProductController.php:306-311`・`:124-128`・`:464-469`
  - API 全体の共通の例外処理は「必ず(code, errors)を返す」作りで、APIエラークラスの雛形（ECCUBE_HARERUYA-609、2026-01-13 マージ）で入った。現行互換が要る API は、個別に {code, message} へ直している（トップバナー系 ECCUBE_HARERUYA-3154・3157・3159、ポップアップ用カード情報 3141）。今回の3つのポップアップはその直しが当たっていない: `ec-cube-enterprise/src/Eccube/EventListener/ExceptionListener.php:76-116`
- ベース実装：
  - 5つのポップアップとも該当なしは {code: 404, message: 'Not Found'}: `pf-api/src/Controller/ProductController.php:61-72`（商品ID）・`:87-100`（カードID）・`:113-124`（旧商品ID 言語なし）・`:137-148`（旧商品ID 言語あり）
  - 探した範囲: pf-api の ProductController、ec-cube-enterprise の ProductController・ExceptionListener・ProductControllerTest。応答の message を読む呼び出し元（記事サイト・デッキビルダー）は、手元の deck-builder・front-application を popup/old 等のパスで探したが見つからず、確かめていない。

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A02-03-014・IT-A02-03-015（E2E のテストID も同じ）。同じ原因の2件を1件にまとめた。E2E（Playwright）で開発環境にて実施（2026-11-14 17:40）
- 同じ原因で、まだ判定していないケース: IT-A02-01-006・018（商品IDのポップアップの該当なし。流し直しの途中）。A02-04（旧商品ID 言語なし）のケースも、流せば同じ形で落ちる見込み。カードIDのポップアップ（A02-02）は 3141 で直っている。
- 修正の影響: 3つのポップアップの例外処理を、3141 と同じ {code, message} の形に揃えるだけでよい（共通の例外処理は変えない。変えると他の API の errors 配列が消える）。3つ同時に直さないと、同じ機能群のポップアップで本文の形が揃わない。
- 同じ種類の完了済みの課題（開き直さず参考）: ECCUBE_HARERUYA-3141（完了。カードIDのポップアップ。{code, message} へ直した）／ECCUBE_HARERUYA-3154・3157・3159（完了。トップバナー API の404本文）／ECCUBE_HARERUYA-3172（完了。カード情報 API の message の文字列）／ECCUBE_HARERUYA-609（完了。API エラークラスの雛形。共通の errors 形式の出どころ）
- 同じ作りの別の API（今回の範囲外）: 商品IDに紐づく商品詳細の取得（/api/product/detail/<商品ID>）も開発環境で {code, errors} を返す（pf-api は {code, message}）。ECCUBE_HARERUYA-3090（完了）は別の指摘

