# A15-12 デッキ情報参照 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4245（未対応）【実装乖離】API_デッキビルダー_ログイン・ログアウト_応答のメッセージが設計の英語（「Authentication success」「Access Token is incorrect」）でなく日本語で返る（デッキビルダーAPIの文言が翻訳の部品で日本語になる。4125・4238 と同じ原因）
- 結んだ不合格: IT-A15-12-007（cases/ IT-A15-12-007）、IT-A15-12-008（cases/ IT-A15-12-008）、IT-A15-12-009（cases/ IT-A15-12-009）、IT-A15-12-012（cases/ IT-A15-12-013）、IT-A15-12-013（cases/ IT-A15-12-014）、IT-A15-12-015（cases/ IT-A15-12-016）、IT-A15-12-016（cases/ IT-A15-12-017）、IT-A15-12-018（cases/ IT-A15-12-019）、IT-A15-12-033（cases/ IT-A15-12-034）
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

## ECCUBE_HARERUYA-4407（処理済み）【実装乖離】API_デッキビルダー_デッキ情報参照_採用カードの要素に不明カード可否の項目（is_unknown）が付かない（通常のカードでは0が付くはずが、不明カードの行にしか付かない）
- 結んだ不合格: IT-A15-12-038（cases/ IT-A15-12-039）
- 作成日: 2026-11-24・更新日: 2026-12-01

# 基本情報【必須】
分類：API_デッキビルダー
機能：デッキ情報参照（A15-12）
課題カテゴリ：不具合_API_デッキビルダー
課題：【実装乖離】API_デッキビルダー_デッキ情報参照_採用カードの要素に不明カード可否の項目（is_unknown）が付かない（通常のカードでは0が付くはずが、不明カードの行にしか付かない）
設計書：0515_基本設計仕様書(API_デッキビルダー).html（A15-12 デッキ情報参照・出力項目「採用カード」）
要件元：現行踏襲（現行の deck-api は、すべての採用カードの要素に is_unknown を付ける）

# 再現手順【必須】
1. 開発環境に、プレイヤーが所有する公開デッキを用意し、採用カードとして通常のカードを2枚入れる（管理画面のデッキ新規登録）
2. 開発環境の API（https://replace-dev.api.hareruyamtg.com）の GET /api/deck/{デッキID} に、認証なしで要求を送る
3. 応答の採用カード（cards）の各要素の項目を確認する（項目表 IT-A15-12-030・IT-A15-12-038・IT-A15-12-039）

# 期待される挙動【必須】
- 採用カードの各要素に「不明カード可否」の項目が含まれる（項目表 IT-A15-12-030。設計書の採用カードの出力項目に「ステッカー可否・アトラクション可否・不明カード可否」）。
- 通常のカードの不明カード可否は「不可」を表す値（項目表 IT-A15-12-039。現行は 0）。
- 項目表 IT-A15-12-038 は、不明カード可否が「可」の登録済みカードで「可」を表す値が返ることを求めているが、現行の仕組みでも通常のカードの値は常に0で、不明カード（カードの番号が無い行）だけが1になる。この期待結果の前提（カードごとの可否の登録）は、現行・新しいアプリのどちらにも無い（正本の側の確認が要る）。

# 現在の挙動【必須】
- 採用カードの要素は、ステッカー可否（is_sticker）・アトラクション可否（is_attraction）は期待どおりに付くが、不明カード可否（is_unknown）の項目が無い（2026-11-24 開発環境。IT-A15-12-030 の応答で確認）。
- 原因: 新しいアプリは、通常のカードの要素に is_unknown を付けず、カードの番号が無い行（不明カード）にだけ is_unknown を1で付ける。現行は、通常のカードの要素にも is_unknown を0で付ける。

ec-cube-enterprise 通常のカードの要素: `ec-cube-enterprise/src/Eccube/Service/DeckService.php:600-611`
```php
            $result[$cardId] = [
                'id' => $cardId,
                'name_jp' => $row['name_jp'],
                ...
                'is_sticker' => (int) $row['is_sticker'],
                'is_attraction' => (int) $row['is_attraction'],
            ];
```
ec-cube-enterprise 不明カードの行だけ is_unknown が付く: `ec-cube-enterprise/src/Eccube/Controller/App/DeckBuilder/DeckController.php:1043-1058`
```php
        foreach ($unknownRows as $row) {
            $cards[] = [
                'id' => null,
                ...
                'is_unknown' => 1,
```
ベース実装（deck-api） 通常のカードの要素にも is_unknown を0で付ける: `deck-api/src/Repository/DtbDeckRepository.php:323-326`
```sql
            dc.count AS count,
            dc.board_id AS board_id,
            0 AS is_unknown
```

# 根拠
- 設計: A15-12 デッキ情報参照の出力項目「採用カード」（識別子・日本語名・英語名・日本語画像・英語画像・カードタイプ・色・マナ総量・枚数・ボード区分・ステッカー可否・アトラクション可否・不明カード可否）
- ec-cube-enterprise: 上の抜き書き
- ベース実装（deck-api）: 上の抜き書き

# 関連
- 同じ原因: IT-A15-12-039（項目表 IT-A15-12-039。通常のカードで0が付かない）

