# バッチサーバーでのバッチの実施の計画（2026-12-02 夜）

依頼者（12/02 19時台）「バッチは踏み台サーバー（ec2-user@52.194.113.163、鍵 ~/.ssh/hareruya_stg）から、バッチサーバ（ec2-user@172.31.61.184、踏み台の .ssh/replace-stg-keypair-ec2.pem）にアクセスできます。バッチサーバにてバッチ実行できますが慎重に作業を進めてください。」
11/20 の「バッチはスキップ」を置き換える。まだ1つも流していない（読むだけの確かめだけ）。

## 確かめたこと（読むだけ）
- 踏み台・バッチサーバーとも ssh で入れる。
- バッチサーバーのアプリは /var/www/vhosts/ec-cube_dev（APP_ENV=prod、コミット 0c9ca2b4c3・2026-12-02 08:30 の配置）。
- **DB は E2E の開発環境と同じ**（接続先の名前は違うが、今日 E2E が作った注文番号 00021496・00021497 が同じ受注ID・作成日時で見えた）。
- ほとんどのバッチは、すでに cron で毎日・毎時に動いている（ec2-user の crontab）。手で動かすのは「いま1回余分に動かす」ことに当たる。
- メールの送り先: .env は null だが、/etc/environment の MAILER_DSN（smtp・社内のアドレス・1025番）が効く。1025番はメールの受け口（Mailpit など）の決まった番号で、配らない見込み。ただし未確定（通知系を初めて流すとき、E2E の受け口に届くかで確かめる）。

## バッチの行（齋藤の実施不可・群「バッチ」417行）と、危なさの分け方
| 区分 | 機能（行） | コマンド | cron | 気をつけること |
| --- | --- | --- | --- | --- |
| A 集計・状態の更新（毎日 cron で動いているもの） | B02-01（28）・B02-03（18）・B02-07（8）・B06-02（24）・B02-02（12）・B06-01（28） | aggregate-sales・aggregate-stock-up・update-weekly-stock-history・otc-buy-order:aggregate-summary・cancel-product-request・buy-order:auto-stock | 毎日 | 全員の行に効く（毎日の cron と同じ）。ケースの「対象日のデータが0件」などの前提は、E2E の行で読み替える要がある |
| B 通知メール | B02-04（16）・B05-06（10）・B05-07（8）・B08-03（17）・B08-04（14）・B08-05（21）・B08-07（36）・B02-05（18）・B13-01（9） | check-no-section-product・check-duplicate-point・check-not-reflected-point-usage・point-expire-notification・check-blank-required-item・adjust-point-variance・id-expire-notification・favorite-sale-notification・payment-status-check | 多くは毎日 | メールの送り先が受け口だと確かめてから |
| C 全員の状態を大きく変える | B08-02 ポイント失効（5） | customer:lost-points | 毎日 | 毎日の cron と同じだが、全会員のポイントが失効する |
| D 流さない方がよい（判断が要る） | B05-03 店頭注文番号初期化（7）・B02-06 在庫初期化（7）・B08-01 リニューアル時パスワードリセットメール（15） | order:truncate-waiting-number・initial-stock-registration・（B08-01 は一覧にコマンドが見当たらない） | 0時・無し・無し | 昼に全店舗の店頭注文番号を初期化すると、ほかの方の試験（A05-03 など）が崩れる。在庫初期化・全会員へのメールは影響が大きい |
| E 外部（スマレジ試験環境）へ送る | B05-01（10）・B05-05（5）・B05-08（10）・B08-06（8） | order:otc-smaregi-post・smaregi:otc:delete・smaregi:transaction:backfill など・smaregi:update-point | 一部 | スマレジ試験環境の使用は 11/24 に了承済み。E2E 側のスマレジ API の資格情報は通らない（確かめに使えない） |
| 調べる | B16-11 S3画像サイズチェック（61） | 一覧に名前で見当たらない | — | コマンドと、S3 の画像を動かす・消すかを確かめる |
| バッチでない | B16-09（22） | — | — | サイトマップの件数・画像の配信の基点の設定の書き換え（バッチではない。流せないまま） |

## 進め方の案
1. E2E からバッチサーバーのコマンドを呼ぶ部品を作る（許したコマンドだけ・打った命令と出力を .runs に記録・同時に1本だけ）。
2. A から、1機能ずつ。ケースのデータは E2E の行で作り、バッチを1回流し、E2E の行だけを確かめる。流すのは単独（SOLO）。
3. B は、最初の1機能でメールが E2E の受け口に届くことを確かめてから。
4. C・D・E は、流す前に依頼者に確かめる。

## B02-01 期間別販売数集計の副作用（ソースで確かめた 12/02 20時）
- `BatchAggregateSalesAction::handle` は、`dtb_sales_quantity` を全件 DELETE（`DtbSalesQuantityRepository::clearSalesQuantityForAggregate`）してから、受注明細から再集計して INSERT する。
- 当日の列（sales_quantity_01）は 0 で入れる（当日の販売数は受注時の即時の加算だけが持つ）。0時の cron なら当日は始まったばかりで差が無いが、**昼に流すと、全商品の当日の販売数が 0 に戻る**。
- ほかの方の E2E が自分の商品に DB で書いた販売数の行（M03-01・M04-03・F05-04・A17-04 など）も消える（集計で作り直されない値は戻らない）。
- このため B02-01 は「区分 A（cron と同じ）」ではなく、昼に流すとほかの方の状態を変える。流す時刻（0時の cron の直前・直後など）か、流すこと自体を依頼者に確かめる。
- ほかのバッチの同じ観点の確かめは、読むだけの担当に頼んだ（結果はこの節の下に書く）。

## ほかのバッチの副作用（読むだけの担当の調べ 12/02 20時。A の B02-07・B06-02 はこちらでもソースを確かめた）
| 区分 | コマンド（機能・行） | 昼に1回流したときの副作用 |
| --- | --- | --- |
| A ほぼ cron と同じ | update-weekly-stock-history（B02-07・8） | 週間在庫履歴を TRUNCATE して作り直す（基準は今日 0時なので昼でも同じ結果）。確かめた: DtbWeeklyStockHistoryRepository.php |
| A | otc-buy-order:aggregate-summary（B06-02・24） | 引数 date（省略時は前日）の1日分を全店舗で消して作り直す。確かめた: DtbOtcBuyOrderSummaryRepository::replaceSummary。M06-04 など（栗野さんの機能）が集計の行を DB で書くので、流す日付はその方々と重ならない日にする |
| A（メールだけ） | check-no-section-product（B02-04・16）・check-duplicate-point（B05-06・10）・check-not-reflected-point-usage（B05-07・8）・customer:check-blank-required-item（B08-04・14） | DB は読むだけ。該当があれば管理者の宛先（mtb_option）にメール |
| A | cancel-product-request（B02-02・12） | 非公開・廃止の商品の入荷通知を論理削除（全員の行。毎日 3時の cron と同じ） |
| B ほかの方の状態を変える | aggregate-sales（B02-01・28） | 販売数の表を全件消して作り直し、当日の販売数を 0 に戻す |
| B | aggregate-stock-up（B02-03・18） | 入庫数の表を全件消して履歴から作り直す（DB で書いた行は消える） |
| B | buy-order:auto-stock（B06-01・28） | 全員の「入庫待ち」の買取（店頭・ネット）を入庫済みにし在庫を足す。再入荷のメールが会員に出ることがある |
| B | customer:adjust-point-variance（B08-05・21） | 会員のポイントを履歴の合計に書き戻す（DB でポイントだけ書いた会員が戻る） |
| B | order:truncate-waiting-number（B05-03・7） | 全店舗の店頭注文番号札と番号の数え直しを消す（0時の前提） |
| B | payment-status-check（B13-01・9） | 30分以上「決済処理中」のイベント申込を SP.LINKS に照会し、申込済みかキャンセル（論理削除）にする |
| C 外部・会員に効く | customer:point-expire-notification（B08-03・17）・customer:id-expire-notification（B08-07・36）・favorite-sale-notification（B02-05・18）・customer:lost-points（B08-02・5） | 会員本人にメール（流すたびに再送）。B08-07 は身分証の期限を消して未確認に戻す。B08-02 はポイントを失効させスマレジにも流す |
| C | order:otc-smaregi-post（B05-01・10）・smaregi:otc:delete（B05-05・5）・smaregi:transaction:backfill（B05-08・10）・smaregi:update-point（B08-06・8） | スマレジ試験環境に書く・消す・取り込む。B05-05 は --order-id、B05-08 は from/to、B08-06 は orderId で絞れる（B08-06 は2回流すと2回減る） |
| C | initial-stock-registration（B02-06・7） | 新しい店舗の在庫の行を作る（店舗は作らない決まりなので流さない） |
| コマンドが無い | B08-01（15）・B16-11（61） | アプリにこのバッチのコマンドが見当たらない（別の仕組みにあるかは未確認） |

## メールの送り先（12/02 20時に確かめた）
- 管理者あての通知の宛先（mtb_option の *_mail_address）は、どれも試験用でない実在のドメイン。
- バッチサーバーのメールは社内アドレスの SMTP（1025番）。受け口なら届かないが、受け口だと言い切れない（8025番の画面は応答しなかった）。
- メールを送るバッチ（A のメールだけ・C）は、送り先が受け口であることを依頼者に確かめてから流す。
