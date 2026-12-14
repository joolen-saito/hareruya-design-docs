# A14-02 カード詳細IDからカード詳細情報を取得 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4245（未対応）【実装乖離】API_デッキビルダー_ログイン・ログアウト_応答のメッセージが設計の英語（「Authentication success」「Access Token is incorrect」）でなく日本語で返る（デッキビルダーAPIの文言が翻訳の部品で日本語になる。4125・4238 と同じ原因）
- 結んだ不合格: IT-A14-02-005（cases/ IT-A14-02-005）
- 作成日: 2026-11-17・更新日: 2026-12-07

# 基本情報【必須】
分類：API_デッキビルダー
機能：ログイン（A15-01）・ログアウト（A15-02）
課題カテゴリ：不具合_API_デッキビルダー
課題：【実装乖離】API_デッキビルダー_ログイン・ログアウト_応答のメッセージが設計の英語（「Authentication success」「Access Token is incorrect」）でなく日本語で返る（デッキビルダーAPIの文言が翻訳の部品で日本語になる。4125・4238 と同じ原因）
設計書：0515_基本設計仕様書(API_デッキビルダー).html
要件元：現行踏襲（現行の deck-api は英語の固定文言を返す）

# 再現手順【必須】
1. 開発環境に、プレイヤーが1件対応する本会員を用意する
2. 開発環境（https://replace-dev.hareruyamtg.com:8443）の POST /api/user/login に、その会員のログイン情報を送る → HTTP 200 で、応答本文の message を確認する（項目表 IT-A15-01-001）
3. POST /api/user/logout に、署名が不正な認証トークンをヘッダに付けて送る → HTTP 401 で、応答本文の message を確認する（項目表 IT-A15-02-007）

# 期待される挙動【必須】
- ログインに成功したとき: HTTP 200・結果コード200で、message が「Authentication success」（項目表 IT-A15-01-001 の期待結果。設計書 A15-01 の表示メッセージ）。
- 署名が不正なトークンでログアウトしたとき: HTTP 401 で、message が「Access Token is incorrect」（項目表 IT-A15-02-007 の期待結果。設計書 A15-02 の表示メッセージ）。
- 現行（deck-api）は、どちらも英語の固定文言を返す。

# 現在の挙動【必須】
- ログイン: HTTP 200・code 200・アクセストークン・セッションIDは期待どおりで、message だけが「認証に成功しました」（日本語）（2026-11-17 開発環境）。
- ログアウト（署名が不正なトークン）: HTTP 401・結果コードは期待どおりで、message が「アクセストークンが正しくありません」（日本語）（2026-11-17 開発環境）。
- 原因は、デッキビルダーAPIが応答の文言を翻訳の部品（trans）で出しており、既定の日本語では日本語の文になること。英語（en）の語彙だけが設計どおりの文言になる。
- 同じ原因の不合格は、ECCUBE_HARERUYA-4125（他ユーザー情報参照の失敗時「Invalid request parameters」）と ECCUBE_HARERUYA-4238（ユーザー情報変更の成功時「Update user information」）でも起票済み。デッキビルダーAPIのコントローラーには、翻訳の部品を通す文言が55か所ある（DeckController 32・UserController 10・LoginController 8・CardController 3・ArchetypeController 1・MasterController 1）。窓口ごとに直すと漏れが出やすいので、デッキビルダーAPIの応答の文言を英語で返す作り（ロケールを en に固定する等）でまとめて直すことを提案する。
- 参考: ECCUBE_HARERUYA-2970（完了。メタゲーム情報参照の文言）は英語の語彙（messages.en.yaml）の値を直す対応だったため、既定の日本語では日本語の文のまま。

ec-cube-enterprise ログインの成功時の応答: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/LoginController.php:71-76`
```php
        return $this->createCorsResponse(new JsonResponse([
            'code' => Response::HTTP_OK,
            'message' => trans('api.deck_builder.login.success'),
            'access_token' => $result->accessToken,
            'session_id' => $session->getId(),
        ], Response::HTTP_OK));
```

ec-cube-enterprise ログアウトでトークンが不正なときの応答: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/LoginController.php:94-100`
```php
        try {
            $this->logoutAction->handle(new LogoutInput($token));
        } catch (InvalidTokenException) {
            return $this->createErrorResponse(
                Response::HTTP_UNAUTHORIZED,
                trans('api.deck_builder.auth.token_incorrect')
            );
```

ec-cube-enterprise 翻訳の語彙（日本語は日本語の文、英語だけが設計の文言）: `ec-cube-enterprise/src/Eccube/Resource/locale/messages.ja.yaml:6455-6456`・`ec-cube-enterprise/src/Eccube/Resource/locale/messages.en.yaml:3992-3993`
```yaml
api.deck_builder.login.success: '認証に成功しました'                    # messages.ja.yaml
api.deck_builder.auth.token_incorrect: 'アクセストークンが正しくありません'  # messages.ja.yaml
api.deck_builder.login.success: 'Authentication success'                # messages.en.yaml
api.deck_builder.auth.token_incorrect: 'Access Token is incorrect'       # messages.en.yaml
```

- ベース実装（deck-api）は、どちらも英語の固定文言を返す（言語の切り替えは無い）。

ベース実装 deck-api ログインの成功時の応答: `deck-api/src/Controller/LoginController.php:68-72`
```php
        return [
            'code' => Response::HTTP_OK,
            'message' => 'Authentication success',
            'access_token' => $token,
            'session_id' => session_id(),
```

ベース実装 deck-api トークンの検証（欠落・署名不正）: `deck-api/src/Controller/BaseController.php:60-75`
```php
        $headers = $request->headers->all();
        if (empty($headers['jwt-token'])) {
            return $this->createResponse(
                Response::HTTP_UNAUTHORIZED,
                'Access Token is incorrect'
            );
        }
        $token = $headers['jwt-token'][0];
        try {
            $userInfo = JWT::decode($token, $this->container->getParameter('auth_magic'), ['HS256']);
        } catch (SignatureInvalidException $e) {
            return $this->createResponse(
                Response::HTTP_UNAUTHORIZED,
                'Access Token is incorrect'
            );
        }
```

# 根拠
- 設計：
  - A15-01 ログイン 表示メッセージ「Authentication success」（認証に成功したとき）: `hareruya-design-docs/excel_to_html/output/0515_基本設計仕様書(API_デッキビルダー).html:325`
  - A15-02 ログアウト 表示メッセージ「Access Token is incorrect」（認証ヘッダのアクセストークンが欠落しているとき、または署名が不正なとき）: `hareruya-design-docs/excel_to_html/output/0515_基本設計仕様書(API_デッキビルダー).html:345`
- ec-cube-enterprise：
  - 翻訳したメッセージを返す: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/LoginController.php:71-76`、`ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/LoginController.php:94-100`、`ec-cube-enterprise/src/Eccube/Resource/locale/messages.ja.yaml:6455-6456`、`ec-cube-enterprise/src/Eccube/Resource/locale/messages.en.yaml:3992-3993`
- ベース実装：
  - deck-api は英語の固定文言: `deck-api/src/Controller/LoginController.php:68-72`、`deck-api/src/Controller/BaseController.php:60-75`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A15-01-001・IT-A15-02-007（E2E のテストID IT-A15-01-001・IT-A15-02-009。同じ原因のためまとめて起票）。E2E（Playwright）で開発環境にて実施（2026-11-17）。応答本文を写したキャプチャは無い（判定はE2Eが受け取った応答本文で行った）
- 関連する起票: ECCUBE_HARERUYA-4125・ECCUBE_HARERUYA-4238（同じ原因・別の窓口）、ECCUBE_HARERUYA-2970（完了。同じ形の文言の件）


---

## ECCUBE_HARERUYA-4443（未対応）【実装乖離】API_カード管理_カード詳細IDからカード詳細情報を取得_frame が設計書の文字型（応答例「Usually」）でなく整数の 0 で返る
- 結んだ不合格: IT-A14-02-004（cases/ IT-A14-02-004）
- 作成日: 2026-11-25・更新日: 2026-12-07

# 基本情報【必須】
分類：API_カード管理
機能：カード詳細IDからカード詳細情報を取得（A14-02）
課題カテゴリ：不具合_API_カード管理
課題：【実装乖離】API_カード管理_カード詳細IDからカード詳細情報を取得_frame が設計書の文字型（応答例「Usually」）でなく整数の 0 で返る
設計書：0514_基本設計仕様書(API_カード管理).html（A14-02 カード詳細IDからカード詳細情報を取得）
要件元：カスタマイズ（カード詳細に「フレーム」を新規追加。設計書の応答例は "Usually"）

# 再現手順【必須】
1. 開発環境に、Foil が2・フレームが「Usually」・プロモ種別ありのカード詳細を用意する（項目表の事前準備のとおり）
2. GET /cardDetails/{カード詳細ID} を認証なしで開く（項目表 IT-A14-02-004。E2E の IT-A14-02-004）
3. 応答 JSON の foil・frame・promotion・foil_flg・promotion_flg を確認する

# 期待される挙動【必須】
- foil が整数 2、frame が文字列「Usually」、promotion がプロモ種別のオブジェクトで返り、foil_flg・promotion_flg は応答に含まれない（項目表 IT-A14-02-004 の期待結果。設計書 A14-02 のレスポンスデータ表は frame を「文字型」、応答例は "Usually"）。

# 現在の挙動【必須】
- foil・promotion の形と、foil_flg・promotion_flg が無いことは期待どおり。
- frame だけが、文字列でなく整数の 0 で返る（2026-11-25 開発環境）。
- 原因は、フレームを整数のフラグ（0=通常・1=特殊）で保持し、その整数をそのまま応答に出していること。設計書が定める文字型の値（「Usually」）への変換が無い。

ec-cube-enterprise カード詳細の応答の組み立て: `ec-cube-enterprise/src/Eccube/Service/App/DeckBuilder/CardDetailResponseBuilder.php:129-130`
```php
            'foil' => $CardDetail->getFoilFlg(),
            'frame' => $CardDetail->getFrameFlg(),
```

ec-cube-enterprise フレームの保持: `ec-cube-enterprise/src/Eccube/Entity/Master/MtbCardDetail.php:41-42`・`ec-cube-enterprise/src/Eccube/Entity/Master/MtbCardDetail.php:308-309`
```php
    public const FRAME_NORMAL = 0;
    public const FRAME_SPECIAL = 1;
    ...
    private ?int $frameFlg = 0;
```

- ベース実装（pf-api）には frame の項目が無い（カスタマイズで新規追加される項目）。現行に該当なし（新規）。pf-api の src 全体で frame を探したが、該当は無かった。

# 根拠
- 設計：
  - A14-02 レスポンスデータ表 frame（文字型・カスタマイズ対応で新規追加）: `hareruya-design-docs/excel_to_html/output/0514_基本設計仕様書(API_カード管理).html:1440`
  - A14-02 応答例 "frame":"Usually": `hareruya-design-docs/excel_to_html/output/0514_基本設計仕様書(API_カード管理).html:1501`
- ec-cube-enterprise：
  - 整数のまま返す: `ec-cube-enterprise/src/Eccube/Service/App/DeckBuilder/CardDetailResponseBuilder.php:129-130`、`ec-cube-enterprise/src/Eccube/Entity/Master/MtbCardDetail.php:308-309`
- ベース実装：
  - 現行に該当なし（新規）。pf-api の src 全体で frame を探した範囲

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A14-02-004（E2E のテストID IT-A14-02-004）。E2E（Playwright）で開発環境にて実施（2026-11-25）。応答本文を写したキャプチャは無い（判定は E2E が受け取った応答本文で行った）
- 関連する起票: ECCUBE_HARERUYA-2243・ECCUBE_HARERUYA-2251（完了。カードCSVのフレームの英語表記が「Usually」でなく「Normal」だった件。同じフレームの表記の件）


---

## ECCUBE_HARERUYA-4444（未対応）【実装乖離】API_カード管理_カード詳細IDからカード詳細情報を取得_レイアウト・レアリティ・カードセット・イラストレーター・プロモ種別のどれかが未設定のカード詳細でも、設計書の404でなく200で返る
- 結んだ不合格: IT-A14-02-007（cases/ IT-A14-02-007）
- 作成日: 2026-11-25・更新日: 2026-12-07

# 基本情報【必須】
分類：API_カード管理
機能：カード詳細IDからカード詳細情報を取得（A14-02）
課題カテゴリ：不具合_API_カード管理
課題：【実装乖離】API_カード管理_カード詳細IDからカード詳細情報を取得_レイアウト・レアリティ・カードセット・イラストレーター・プロモ種別のどれかが未設定のカード詳細でも、設計書の404でなく200で返る
設計書：0514_基本設計仕様書(API_カード管理).html（A14-02 カード詳細IDからカード詳細情報を取得）
要件元：現行踏襲（現行の pf-api は5つの関連が全部そろうカード詳細だけを取得する）

# 再現手順【必須】
1. 開発環境に、レイアウトだけ・レアリティだけ・カードセットだけ・イラストレーターだけ・プロモ種別だけが未設定のカード詳細を各1件用意する（項目表の事前準備のとおり）
2. 5件それぞれについて GET /cardDetails/{カード詳細ID} を認証なしで開く（項目表 IT-A14-02-007。E2E の IT-A14-02-007）
3. HTTP ステータスと応答 JSON を確認する

# 期待される挙動【必須】
- 5件とも HTTP 404 で、応答 JSON がコード404とメッセージ「Not Found」の2項目を持つ（項目表 IT-A14-02-007 の期待結果。設計書 A14-02「関連マスタが揃っていないカード詳細の扱い」「該当が無いときの応答本文」）。

# 現在の挙動【必須】
- 5件とも HTTP 200 で、未設定の関連は null、残りの項目は通常どおり返る（応答の項目は id・card_id・foil・frame・card_layout・rarity・cardset・illustrator・promotion・card_images など。コードとメッセージの2項目ではない）（2026-11-25 開発環境）。
- 原因は、カード詳細を主キーで探すだけで、5つの関連がそろっているかを確かめていないこと。未設定の関連は null として組み立てられる。

ec-cube-enterprise カード詳細の取得: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/CardController.php:174-182`
```php
        $CardDetail = $this->cardDetailRepository->find($id);
        if ($CardDetail === null) {
            return $this->createErrorResponse(
                Response::HTTP_NOT_FOUND,
                trans('api.deck_builder.common.not_found')
            );
        }

        return $this->createCorsResponse(new JsonResponse($this->cardDetailResponseBuilder->build($CardDetail), Response::HTTP_OK));
```

ec-cube-enterprise 未設定の関連を null にする組み立て: `ec-cube-enterprise/src/Eccube/Service/App/DeckBuilder/CardDetailResponseBuilder.php:36-44`
```php
        $CardLayout = $CardDetail->getCardLayout();
        $cardLayoutResponse = null;
        if ($CardLayout !== null) {
```

- ベース実装（pf-api）は、5つの関連を内部結合で取得するため、1つでも欠けるカード詳細は対象にならず 404 になる。

ベース実装 pf-api カード詳細の取得: `pf-api/src/Repository/MtbCardDetailRepository.php:45-50`
```php
        $result = $this->createQueryBuilder('cd')
            ->join('cd.cardLayout', 'cl')
            ->join('cd.rarity', 'ra')
            ->join('cd.cardset', 'cs')
            ->join('cd.illustrator', 'ill')
            ->join('cd.promotion', 'pr')
```

ベース実装 pf-api 該当なしの応答: `pf-api/src/Controller/CardController.php:44-57`
```php
        if (empty($cardDetail)) {
            $view = View::create([
                "code" => 404,
                "message" => 'Not Found'
            ], 404);
```

# 根拠
- 設計：
  - A14-02 関連マスタが揃っていないカード詳細の扱い（1つでも紐づけが無ければ取得の対象にせず、該当なしと同じ応答）: `hareruya-design-docs/excel_to_html/output/0514_基本設計仕様書(API_カード管理).html:1570-1571`
  - A14-02 該当が無いときの応答本文（コードとメッセージ「Not Found」）: `hareruya-design-docs/excel_to_html/output/0514_基本設計仕様書(API_カード管理).html:1573-1574`
- ec-cube-enterprise：
  - 関連の有無を確かめない: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/CardController.php:174-182`、`ec-cube-enterprise/src/Eccube/Service/App/DeckBuilder/CardDetailResponseBuilder.php:36-92`
- ベース実装：
  - pf-api: `pf-api/src/Repository/MtbCardDetailRepository.php:45-50`、`pf-api/src/Controller/CardController.php:44-57`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A14-02-007（E2E のテストID IT-A14-02-007）。E2E（Playwright）で開発環境にて実施（2026-11-25）。応答本文を写したキャプチャは無い（判定は E2E が受け取った応答本文で行った）
- 関連する起票: ECCUBE_HARERUYA-2475（完了。カード詳細情報を取得する窓口が無かった件。窓口は追加済み）

