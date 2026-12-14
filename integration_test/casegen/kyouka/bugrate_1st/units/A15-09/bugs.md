# A15-09 デッキ情報登録 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-4245（未対応）【実装乖離】API_デッキビルダー_ログイン・ログアウト_応答のメッセージが設計の英語（「Authentication success」「Access Token is incorrect」）でなく日本語で返る（デッキビルダーAPIの文言が翻訳の部品で日本語になる。4125・4238 と同じ原因）
- 結んだ不合格: IT-A15-09-001（cases/ IT-A15-09-001）、IT-A15-09-015（cases/ IT-A15-09-020）、IT-A15-09-017（cases/ IT-A15-09-024）、IT-A15-09-018（cases/ IT-A15-09-025）、IT-A15-09-019（cases/ IT-A15-09-026）、IT-A15-09-020（cases/ IT-A15-09-027）、IT-A15-09-021（cases/ IT-A15-09-028）、IT-A15-09-022（cases/ IT-A15-09-029）、IT-A15-09-023（cases/ IT-A15-09-030）、IT-A15-09-024（cases/ IT-A15-09-031）、IT-A15-09-025（cases/ IT-A15-09-032）、IT-A15-09-026（cases/ IT-A15-09-033）、IT-A15-09-027（cases/ IT-A15-09-034）、IT-A15-09-031（cases/ IT-A15-09-038）、IT-A15-09-036（cases/ IT-A15-09-043）、IT-A15-09-037（cases/ IT-A15-09-044）、IT-A15-09-039（cases/ IT-A15-09-046）、IT-A15-09-040（cases/ IT-A15-09-047）、IT-A15-09-041（cases/ IT-A15-09-048）、IT-A15-09-042（cases/ IT-A15-09-049）、IT-A15-09-043（cases/ IT-A15-09-050）、IT-A15-09-044（cases/ IT-A15-09-051）、IT-A15-09-045（cases/ IT-A15-09-052）、IT-A15-09-046（cases/ IT-A15-09-053）、IT-A15-09-047（cases/ IT-A15-09-054）、IT-A15-09-048（cases/ IT-A15-09-055）、IT-A15-09-049（cases/ IT-A15-09-056）、IT-A15-09-050（cases/ IT-A15-09-057）、IT-A15-09-051（cases/ IT-A15-09-058）、IT-A15-09-052（cases/ IT-A15-09-059）、IT-A15-09-053（cases/ IT-A15-09-060）、IT-A15-09-054（cases/ IT-A15-09-061）、IT-A15-09-055（cases/ IT-A15-09-062）、IT-A15-09-056（cases/ IT-A15-09-063）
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

## ECCUBE_HARERUYA-4455（処理中）【実装乖離】API_デッキビルダー_デッキ情報更新_フォーマットを指定しない更新が HTTP 400「フォーマットを指定してください。」で拒まれ、何も更新されない（設計書は指定が無い項目は扱わず、HTTP 200 で更新前の値のまま）
- 結んだ不合格: IT-A15-09-003（cases/ IT-A15-09-003）、IT-A15-09-004（cases/ IT-A15-09-004）、IT-A15-09-005（cases/ IT-A15-09-005）、IT-A15-09-006（cases/ IT-A15-09-006）、IT-A15-09-007（cases/ IT-A15-09-007）
- 作成日: 2026-11-26・更新日: 2026-12-03

# 基本情報【必須】
分類：API_デッキビルダー
機能：デッキ情報更新（A15-10）
課題カテゴリ：不具合_API_デッキビルダー
課題：【実装乖離】API_デッキビルダー_デッキ情報更新_フォーマットを指定しない更新が HTTP 400「フォーマットを指定してください。」で拒まれ、何も更新されない（設計書は指定が無い項目は扱わず、HTTP 200 で更新前の値のまま）
設計書：0515_基本設計仕様書(API_デッキビルダー).html（A15-10 デッキ情報更新。入出力）
要件元：現行踏襲（現行のデッキ情報更新）

# 再現手順【必須】
1. 開発環境に、フォーマット・アーキタイプ・公開範囲などを持つデッキと、その所有者の有効なトークンを用意する（項目表 IT-A15-10-003 の事前準備のとおり）
2. 即時保存=真・公開範囲=1だけを指定し、フォーマットなどを指定せずにデッキ情報更新を送る（項目表 IT-A15-10-003。E2E の IT-A15-10-003）
3. 応答と、DB のデッキを確かめる
4. 公開範囲とキャンペーンタグだけ（項目表 IT-A15-10-004・005）、公開範囲だけ（006・007）、デッキ名・公開範囲・採用カードだけ（項目表 IT-A15-10-018・019。E2E の IT-A15-10-031・032）を指定した更新も同じ結果になる（同じ原因のためまとめて起票）

# 期待される挙動【必須】
- フォーマット・アーキタイプ・デッキ名・キャンペーンタグ・採用カードなどは、指定が無いときは扱わない（設計書 A15-10 入出力）。HTTP 200 で、指定が無い項目は更新前の値のまま。
- 項目表 IT-A15-10-003：デッキ名・フォーマット・アーキタイプ・代表カード画像・キャンペーンタグ・採用カードが更新前から変わらない。IT-A15-10-004・005：指定したキャンペーンタグが保存される。IT-A15-10-006・007：公開範囲が更新され、限定公開のときだけ閲覧用トークンが返る。IT-A15-10-018・019：指定したデッキ名と採用カードが保存される。

# 現在の挙動【必須】
- どのケースも HTTP 400「フォーマットを指定してください。」で拒まれ、公開範囲・キャンペーンタグ・デッキ名・採用カードのいずれも保存されない（2026-11-26 開発環境。項目表 IT-A15-10-003〜007・018・019）。更新前の値は変わらない。
- 原因は、フォーマットの指定が無いとフォーマットを「なし」として扱い、デッキの属性の検査がフォーマット必須として400を返すこと。

ec-cube-enterprise フォーマットの取得（指定が無いと null）: `ec-cube-enterprise/src/Eccube/Service/DeckService.php:193-196`
```php
        $Format = null;
        if (isset($params['format_id']) && $params['format_id'] !== '') {
            $Format = $this->entityManager->getRepository(MtbFormat::class)->find($params['format_id']);
        }
```

ec-cube-enterprise フォーマット必須の検査: `ec-cube-enterprise/src/Eccube/Service/DeckService.php:73`、`ec-cube-enterprise/src/Eccube/Service/DeckService.php:292-294`
```php
        if ($Format === null) {
            $messages[] = trans('api.deck_builder.deck.format_required');
        }
```

- ベース実装（deck-api）も、フォーマットの指定が無いとフォーマットに null を入れ、デッキの検証（フォーマットは必須）で 400 になる（現行も同じ動き）。設計書が「指定が無いときは扱わない」としているのは、現行の動きと一致しない。

ベース実装 deck-api フォーマットの取得と設定: `deck-api/src/Service/DeckService.php:155-157`、`deck-api/src/Service/DeckService.php:189`
```php
            if (isset($params['format_id']) && StringUtil::isNotBlank($params['format_id'])) {
                $format = $this->em->getRepository(MtbFormat::class)->find($params['format_id']);
            }
            ...
                ->setFormat($format ?? null)
```

ベース実装 deck-api デッキの検証（フォーマット必須）: `deck-api/src/Entity/DtbDeck.php:218`
```php
     * @Assert\NotNull(message="Specify the format.")
```

# 確認したいこと
- 項目表 IT-A15-10-018・019（E2E の IT-A15-10-031・032）は、事前準備にフォーマットのマスタがあるのに、手順にフォーマットの指定が無い。ケース側の抜けの可能性がある。手順にフォーマットを足せば、この2件だけは通る見込み（他の5件は、フォーマットを指定しないこと自体が内容）。
- 設計書は「指定が無いときは扱わない」だが、現行もフォーマット未指定は400。設計書とベース実装のどちらを正とするかの確認が要る（Excel 由来＞現行仕様の節の決まりに従い、設計書を正として実装差異で起票した）。

# 根拠
- 設計：
  - A15-10 入出力（フォーマットなどは指定が無いときは扱わない。成功時は HTTP 200）: `hareruya-design-docs/excel_to_html/output/0515_基本設計仕様書(API_デッキビルダー).html:582`
- ec-cube-enterprise：
  - フォーマットの取得と必須の検査: `ec-cube-enterprise/src/Eccube/Service/DeckService.php:193-196`、`ec-cube-enterprise/src/Eccube/Service/DeckService.php:73`、`ec-cube-enterprise/src/Eccube/Service/DeckService.php:292-294`
- ベース実装：
  - deck-api: `deck-api/src/Service/DeckService.php:155-157`、`deck-api/src/Service/DeckService.php:189`、`deck-api/src/Entity/DtbDeck.php:218`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-A15-10-003〜007・018・019（E2E のテストID IT-A15-10-003〜007・031・032。同じ原因のためまとめて起票）。E2E（Playwright）で開発環境にて実施（2026-11-26）。応答の状態コードと本文で判定したため、画面のキャプチャは無い
- 前の課題: ECCUBE_HARERUYA-2967（完了。所有者不一致の応答の件）は別の原因。

