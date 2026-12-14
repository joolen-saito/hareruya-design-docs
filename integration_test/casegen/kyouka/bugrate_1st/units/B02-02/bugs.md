# B02-02 入荷通知キャンセル の実装バグの課題
1週目に不合格の行を結んだ課題のうち、不具合解析結果が「実装バグ」のもの。本文は Backlog の課題の全文（2026-12-14 読み取り）。
課題の本文は、どこで不具合が出たかの手がかりとして読む。期待結果の根拠は設計書（design.txt）に限る。

---

## ECCUBE_HARERUYA-5047（未対応）【実装乖離】バッチ_商品管理_入荷通知キャンセル_キャンセルした入荷通知リクエストの削除日時が、実行した時刻より9時間先の日時で登録される
- 結んだ不合格: IT-B02-02-001（cases/ IT-B02-02-001）、IT-B02-02-002（cases/ IT-B02-02-002）、IT-B02-02-004（cases/ IT-B02-02-004）
- 作成日: 2026-12-03・更新日: 2026-12-07

# 基本情報【必須】
分類：バッチ_商品管理
機能：入荷通知キャンセル（B02-02）
課題カテゴリ：不具合_バッチ_商品管理
課題：【実装乖離】バッチ_商品管理_入荷通知キャンセル_キャンセルした入荷通知リクエストの削除日時が、実行した時刻より9時間先の日時で登録される
設計書：0404_基本設計仕様書(バッチ_商品管理).xlsx（入荷通知キャンセル）
要件元：カスタマイズ

# 再現手順【必須】
1. 開発環境で、会員がフロントの商品詳細から入荷通知を依頼する（商品単位と商品規格単位）
2. 管理画面で、その商品（または商品規格）の公開ステータスを非公開または廃止にする
3. 入荷通知キャンセルバッチを流す（毎日 3:00 の定時の実行のあとでもよい）
4. 1 の入荷通知リクエストの削除日時を確認する

# 期待される挙動【必須】
- 結合試験項目表 IT-B02-02-001（E2E のテストID IT-B02-02-001）の期待結果は「商品に紐づく商品単位の入荷通知リクエストの削除日時に、それぞれ当該実行の開始日時から終了日時までの日時が設定され、論理削除されること」。
- 同じ原因のケース：IT-B02-02-002（商品規格が非公開または廃止の入荷通知リクエスト4件の削除日時が、当該実行の開始日時から終了日時までの日時になること）。
- 設計書 0404 入荷通知キャンセルの処理概要は「対象する入荷通知リクエストデータの削除日時に実行日時を追加し、削除済み扱いとする(論理削除)」。

# 現在の挙動【必須】
- バッチの実行は 2026-12-04 03:00:01〜03:00:06（日本時間。バッチサーバーの cron の記録）だが、IT-B02-02-001 の2件・IT-B02-02-002 の4件の削除日時は、どれも日本時間で 2026-12-04 12:00:05（9時間先）。DB には「2026-12-04 03:00:05+00」（協定世界時の 3:00:05）と入っている。
- 新しいアプリは、実行日時を日本時間の「年-月-日 時:分:秒」の文字列（時差の情報なし）にして渡している。DB の接続は協定世界時なので、日本時間の 3:00:05 が協定世界時の 3:00:05（日本時間の 12:00:05）として保存される。
- ベース実装（本店）は、同じ書き方でも、時差を持たない日時の列（MySQL）に日本時間のまま入るのでずれない。
- この回のバッチは、E2E のケースの分を含め13件の入荷通知リクエストに、日本時間 12:00 の削除日時を入れた（開発環境）。

ec-cube-enterprise 入荷通知キャンセル（実行日時を時差なしの文字列で渡す）: `ec-cube-enterprise/src/Eccube/Repository/DtbProductRequestRepository.php:569-598`
```php
    public function cancelRequestByProductStatus(): int
    {
        $sql = <<<SQL
            UPDATE dtb_product_request
            SET deleted_at = :now
            WHERE deleted_at IS NULL
            ...
            SQL;

        return $this->getEntityManager()->getConnection()->executeStatement($sql, [
            'now' => (new \DateTime())->format(self::MYSQL_DATE_FORMAT),
            'hide' => ProductStatus::DISPLAY_HIDE,
            'abolished' => ProductStatus::DISPLAY_ABOLISHED,
        ]);
```

ec-cube-enterprise 日時の書式: `ec-cube-enterprise/src/Eccube/Repository/DtbProductRequestRepository.php:39`
```php
    public const MYSQL_DATE_FORMAT = 'Y-m-d H:i:s';
```

ベース実装 本店の入荷通知の削除（MySQL の日時の列へ同じ書式で入れる）: `pf-eccube3/app/Plugin/HareruyaEc/Repository/DtbProductRequestRepository.php:250-276`
```php
    public function deleteRequestByNonProduct()
    {
        $time = new \DateTime();
        $sql = <<<EOT
UPDATE
    dtb_product_request pr
...
SET
    pr.deleted_at = ?
...
EOT;

        $connection = $this->getEntityManager()->getConnection();
        $connection->executeUpdate(
            $sql,
            [
                $time->format(self::MYSQL_DATE_FORMAT),
            ]
        );
```


キャプチャ:
![IT-B02-02-001_DB.png][IT-B02-02-001_DB.png]
![IT-B02-02-002_DB.png][IT-B02-02-002_DB.png]

# 根拠
- 設計：
  - 入荷通知キャンセル 処理概要（削除日時に実行日時を追加し、削除済み扱いとする。0404:入荷通知キャンセル!C43）: `hareruya-design-docs/excel_to_html/output/0404_基本設計仕様書(バッチ_商品管理).html:1138`
- ec-cube-enterprise：
  - 入荷通知キャンセル: `ec-cube-enterprise/src/Eccube/Repository/DtbProductRequestRepository.php:569-598`
  - 日時の書式: `ec-cube-enterprise/src/Eccube/Repository/DtbProductRequestRepository.php:39`
- ベース実装：
  - 本店の入荷通知の削除: `pf-eccube3/app/Plugin/HareruyaEc/Repository/DtbProductRequestRepository.php:250-277`

# 関連
- 結合テスト：結合試験項目表「テストケース」シート IT-B02-02-001・002・004（E2E のテストID IT-B02-02-001・002・004）。E2E（Playwright）で開発環境にて実施（2026-12-04。004 は2回目の定時の実行（2026-12-05 3:00）のあとにも確かめた。2回目で削除日時は書き換えられなかったが、1回目で付いた削除日時が9時間先だった）。バッチは手で流さず、バッチサーバーの毎日 3:00 の定時の実行のあとに確かめた。会員・商品・入荷通知の依頼・公開ステータスの変更は画面で作った。
- キャプチャは試験が DB から読み取った内容（アプリの画面ではない）。削除日時は日本時間に直して表示している。
- 同じ種類の不具合（時差の情報なしの日時を渡して9時間先になる）：ECCUBE_HARERUYA-3528（出荷指示リスト生成の出荷指示日）・ECCUBE_HARERUYA-3862（欠品履歴の最終更新日）

