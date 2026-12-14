# M13-08 デッキ表示 の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-5003（処理済み）【実装乖離】イベント管理_デッキ表示_ページの分割がメイン40枚ごとでなく、見出し・サイドボードの行を含めた行数で行われ、メイン40枚のデッキが2ページに、41枚のデッキが28行・13行などで分かれる
- 結んだ不合格: IT-M13-08-012（cases/ IT-M13-08-012）、IT-M13-08-013（cases/ IT-M13-08-013）、IT-M13-08-015（cases/ IT-M13-08-019）
- 作成日: 2026-12-02・更新日: 2026-12-07

# 基本情報【必須】
分類：イベント管理
機能：デッキ表示（M13-08）
課題カテゴリ：不具合_イベント管理
課題：【実装乖離】イベント管理_デッキ表示_ページの分割がメイン40枚ごとでなく、見出し・サイドボードの行を含めた行数で行われ、メイン40枚のデッキが2ページに、41枚のデッキが28行・13行などで分かれる
設計書：0214_基本設計仕様書(イベント管理).xlsx

# 再現手順【必須】
1. 開発環境で、メインに異なるカード40枚（各1枚）・サイド1枚のデッキを登録した申込済みのイベントを用意する（41枚のデッキも同様に用意する）
2. 管理画面のイベント申込一覧でそのイベントを検索し、「デッキ表示」を押す
3. デッキのページ構成を確認する

# 期待される挙動【必須】
- 項目表 IT-M13-08-012（E2E のテストID IT-M13-08-012）: メイン40枚のデッキが1ページで表示され、現在ページ番号1・総ページ数1となること。
- 項目表 IT-M13-08-013（E2E のテストID IT-M13-08-013）: メイン41枚のデッキがメイン40枚と1枚の2ページに分割されること。
- 項目表 IT-M13-08-015（E2E のテストID IT-M13-08-019）: サイドなしのメイン41枚のデッキがメイン40枚と1枚の2ページに分割されること。
- 設計（現行仕様 業務ロジック ページの分割）は「メインのカード一覧を1ページ40枚で分割し、デッキ単位でページを構成する。サイドボードは先頭ページにだけ載せる」と定める。

# 現在の挙動【必須】
- メイン40枚・サイド1枚のデッキは2ページ（1ページ目 メイン29行、2ページ目 11行）になる（2026-11-29 開発環境）。
- メイン41枚・サイド2枚のデッキは1ページ目 28行・2ページ目 13行、サイドなし41枚のデッキは31行・10行に分かれる（2026-11-29 開発環境）。
- アプリは1列40行を上限に、区分の見出し・サイドボードの行も含めて詰めており、メインのカード40枚ごとの分割になっていない。
- 抜き書き（新アプリ）

```php
// src/Eccube/Service/Admin/Event/EntryDeckListDisplayBuilder.php:36-39・101-110
    private const MAX_ROWS_PER_COLUMN = 40;
    private const MAINBOARD_HEADING_ROWS = 1;
    ...
        $leftPages = $this->paginateSections(
            $leftSections,
            self::MAX_ROWS_PER_COLUMN - self::MAINBOARD_HEADING_ROWS - $this->countRows($commander),
            self::MAX_ROWS_PER_COLUMN - self::MAINBOARD_HEADING_ROWS,
        );
        $rightPages = $this->paginateSections(
            $rightSections,
            self::MAX_ROWS_PER_COLUMN - $this->countRows($sideboard),
            self::MAX_ROWS_PER_COLUMN,
        );
```

- 抜き書き（ベース実装）: メインのカード一覧を40件ずつに分け、サイドは先頭ページだけに載せる

```php
// app/Plugin/HareruyaEc/Controller/Admin/EntryController.php:784-798
            $chunks = array_chunk($deckText['main'], 40);
            ...
            foreach ($chunks as $chunk) {
                if ($j === 0 && 0 < count($deckText['side'])) {
                    $dispDecks[$i][$j]['deck']['side'] = $deckText['side'];
                } else {
                    $dispDecks[$i][$j]['deck']['side'] = [];
                }
                $dispDecks[$i][$j]['deck']['main'] = $chunk;
```


キャプチャ:
![IT-M13-08-012_14.png][IT-M13-08-012_14.png]

# 根拠
- 設計：ページの分割: `integration_test/casegen/datapattern/units/M13-08/design.txt` L0072〜L0073
- ケース: `integration_test/casegen/cases/M13-08_test_cases.tsv:13`・`:14`・`:16`
- ec-cube-enterprise: `src/Eccube/Service/Admin/Event/EntryDeckListDisplayBuilder.php:36-39`・`96-140`・`216-256`（paginateSections）
- ベース実装：`pf-eccube3/app/Plugin/HareruyaEc/Controller/Admin/EntryController.php:754-803`（deckList）

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-M13-08-012・IT-M13-08-013・IT-M13-08-015（E2E のテストID IT-M13-08-012・IT-M13-08-013・IT-M13-08-019）。E2E（Playwright）で開発環境にて実施（2026-11-29）。
- 似た課題（完了）: ECCUBE_HARERUYA-2846（40枚を超えても分割しない件の対応）


---

## ECCUBE_HARERUYA-5005（処理済み）【実装乖離】イベント管理_デッキ表示_サイドボードが0枚のデッキでは、サイドボードの見出しと枚数（サイドボード(0)）が表示されない
- 結んだ不合格: IT-M13-08-014（cases/ IT-M13-08-018）、IT-M13-08-015（cases/ IT-M13-08-019）
- 作成日: 2026-12-02・更新日: 2026-12-11

# 基本情報【必須】
分類：イベント管理
機能：デッキ表示（M13-08）
課題カテゴリ：不具合_イベント管理
課題：【実装乖離】イベント管理_デッキ表示_サイドボードが0枚のデッキでは、サイドボードの見出しと枚数（サイドボード(0)）が表示されない
設計書：0214_基本設計仕様書(イベント管理).xlsx

# 再現手順【必須】
1. 開発環境で、メイン24枚・サイド0枚のデッキを登録した申込済みのイベントを用意する
2. 管理画面のイベント申込一覧でそのイベントを検索し、「デッキ表示」を押す
3. デッキのサイドボードの見出しと枚数を確認する

# 期待される挙動【必須】
- 項目表 IT-M13-08-014（E2E のテストID IT-M13-08-018）の期待結果: 1ページで表示され、サイド枚数が0となり、サイドボードにカードが表示されないこと。
- 項目表 IT-M13-08-015（E2E のテストID IT-M13-08-019）: サイドなしの2ページのデッキで、各ページにサイド枚数0が表示されること。
- 設計（ページの分割）は「ページごとにプレイヤー名・日程・メインカード・メイン枚数・サイド枚数を並べる」、（カードリストの組み立て）は「メインとサイドそれぞれの枚数を合計し、各見出しに枚数を表示する」と定める。

# 現在の挙動【必須】
- サイドボードの見出し（サイドボード(0)）が無く、サイド枚数が表示されない（メインボード(24)・区分 土地(20)・呪文(4) は表示される。2026-11-29 開発環境）。
- アプリはサイドのカードが無いとサイドボードの区分を作らないため、見出しも出ない。
- 抜き書き（新アプリ）

```php
// src/Eccube/Service/Admin/Event/EntryDeckListDisplayBuilder.php:90-94・136
        $sideCards = $this->resolveCards($deck, $deck->getTextSide() ?? '', MtbBoard::BOARD_ID_SIDE);
        ...
        $sideboard = $this->buildSection(self::SIDEBOARD_LABEL, $sideCards, $cardsById, $cardsByName);
        ...
                'sideboard' => $pageIndex === 0 ? $sideboard : null,
```

- 抜き書き（ベース実装）: サイドの枚数はページごとに必ず持つ

```php
// app/Plugin/HareruyaEc/Controller/Admin/EntryController.php:781・798
            $sideCount = array_sum(array_column($deckText['side'], 'count'));
            ...
                $dispDecks[$i][$j++]['count']['side'] = $sideCount;
```


キャプチャ:
![IT-M13-08-014_14.png][IT-M13-08-014_14.png]

# 根拠
- 設計：カードリストの組み立て・ページの分割: `integration_test/casegen/datapattern/units/M13-08/design.txt` L0070〜L0073
- ケース: `integration_test/casegen/cases/M13-08_test_cases.tsv:15`・`:16`
- ec-cube-enterprise: `src/Eccube/Service/Admin/Event/EntryDeckListDisplayBuilder.php:86-136`
- ベース実装：`pf-eccube3/app/Plugin/HareruyaEc/Controller/Admin/EntryController.php:754-803`（deckList）

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-M13-08-014・IT-M13-08-015（E2E のテストID IT-M13-08-018・IT-M13-08-019）。E2E（Playwright）で開発環境にて実施（2026-11-29）。
- 似た課題（完了）: ECCUBE_HARERUYA-2845（サイドボードのカードと合計枚数が出ない件の対応）

