# A15-05 ユーザー情報変更 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4238（未対応）【実装乖離】API_デッキビルダー_ユーザー情報変更_更新に成功したときの応答のメッセージが、設計の「Update user information」でなく日本語の「ユーザー情報を更新しました」で返る
- 結んだ不合格: IT-A15-05-001（cases/ IT-A15-05-001）
- 作成日: 2026-11-17・更新日: 2026-12-07

# 基本情報【必須】
分類：API_デッキビルダー
機能：ユーザー情報変更（A15-05）
課題カテゴリ：不具合_API_デッキビルダー
課題：【実装乖離】API_デッキビルダー_ユーザー情報変更_更新に成功したときの応答のメッセージが、設計の「Update user information」でなく日本語の「ユーザー情報を更新しました」で返る
設計書：0515_基本設計仕様書(API_デッキビルダー).html
要件元：現行踏襲（現行の deck-api は英語の固定文言を返す）

# 再現手順【必須】
1. 開発環境に、プレイヤーが1件対応する本会員を用意し、その会員の認証トークンを用意する
2. 開発環境（https://replace-dev.hareruyamtg.com:8443）の PUT /api/user に、認証トークンのヘッダを付け、ユーザー名とプロフィールを指定して送る
3. HTTP ステータスと応答本文の message の値を確認する

# 期待される挙動【必須】
- HTTP 200 で、応答本文の code が 200、message が「Update user information」になる（結合試験項目表 IT-A15-05-001 の期待結果。設計書の A15-05 は、業務ロジックの入出力「成功時出力」・出力のレスポンス（成功）・表示メッセージの3か所とも同じ英語の文言を定めている）

# 現在の挙動【必須】
- HTTP 200・code 200 で、ニックネームとプロフィールの更新も期待どおり。合わないのは message だけで、「ユーザー情報を更新しました」（日本語）で返る（2026-11-17 開発環境）。
- 原因は、アプリがこのメッセージを翻訳の部品（trans）で出し、日本語の語彙に日本語の文が入っていること。英語（en）の語彙だけが設計どおりの「Update user information」になる。ECCUBE_HARERUYA-4125（他ユーザー情報参照の失敗時のメッセージ）と同じ作りで、別の窓口・別の文言。

ec-cube-enterprise ユーザー情報変更の成功時の応答（翻訳したメッセージを返す）: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/UserController.php:140-143`
```php
        return $this->createCorsResponse(new JsonResponse([
            'code' => Response::HTTP_OK,
            'message' => trans('api.deck_builder.user.update_success'),
        ], Response::HTTP_OK));
```

ec-cube-enterprise 翻訳の語彙（日本語は日本語の文、英語だけが設計の文言）: `ec-cube-enterprise/src/Eccube/Resource/locale/messages.ja.yaml:6459`・`ec-cube-enterprise/src/Eccube/Resource/locale/messages.en.yaml:3996`
```yaml
api.deck_builder.user.update_success: 'ユーザー情報を更新しました'   # messages.ja.yaml
api.deck_builder.user.update_success: 'Update user information'       # messages.en.yaml
```

- ベース実装（deck-api）は、英語の固定文言「Update user information」を返す（言語の切り替えは無い）。

ベース実装 deck-api ユーザー情報変更の成功時の応答: `deck-api/src/Controller/CustomerController.php:111-114`
```php
        return [
            'code' => Response::HTTP_OK,
            'message' => 'Update user information'
        ];
```

# 根拠
- 設計：
  - A15-05 業務ロジック 入出力「成功時出力 HTTP 200。処理結果コード200とメッセージ『Update user information』」: `hareruya-design-docs/excel_to_html/output/0515_基本設計仕様書(API_デッキビルダー).html:411`
  - 出力: レスポンス（成功）の message・応答例: `hareruya-design-docs/excel_to_html/output/0515_基本設計仕様書(API_デッキビルダー).html:418-422`
  - 表示メッセージ「Update user information」（ユーザー情報の更新に成功したとき）: `hareruya-design-docs/excel_to_html/output/0515_基本設計仕様書(API_デッキビルダー).html:429`
- ec-cube-enterprise：
  - 翻訳したメッセージを返す: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/UserController.php:140-143`、`ec-cube-enterprise/src/Eccube/Resource/locale/messages.ja.yaml:6459`、`ec-cube-enterprise/src/Eccube/Resource/locale/messages.en.yaml:3996`
- ベース実装：
  - deck-api は英語の固定文言: `deck-api/src/Controller/CustomerController.php:111-114`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A15-05-001（E2E のテストID IT-A15-05-001）。E2E（Playwright）で開発環境にて実施（2026-11-17）。応答本文を写したキャプチャは無い（判定はE2Eが受け取った応答本文で行った）
- 関連する起票: ECCUBE_HARERUYA-4125（他ユーザー情報参照の失敗時のメッセージが日本語で返る。同じ作り）


---

## ECCUBE_HARERUYA-4245（未対応）【実装乖離】API_デッキビルダー_ログイン・ログアウト_応答のメッセージが設計の英語（「Authentication success」「Access Token is incorrect」）でなく日本語で返る（デッキビルダーAPIの文言が翻訳の部品で日本語になる。4125・4238 と同じ原因）
- 結んだ不合格: IT-A15-05-005（cases/ IT-A15-05-005）、IT-A15-05-006（cases/ IT-A15-05-006）、IT-A15-05-007（cases/ IT-A15-05-007）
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

