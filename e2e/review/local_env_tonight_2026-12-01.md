# 手元の専用環境で7行を流す手順（2026-12-01 夜。依頼者「ｃは夜やろう。あとで教えて」）

対象（cases の ID）：A15-06 004・009・020、B16-09 019・049・050、M03-40 039。

## 人の作業（依頼者）
1. Docker Desktop を起動する（スタートメニュー → Docker Desktop）。左下が緑（Engine running）になるまで待つ。
2. 右上の歯車（Settings）→ Resources → WSL integration で「Ubuntu」をオンにして「Apply & restart」を押す。
3. 終わったら「Docker を起動した」と知らせる（確かめの目安：このセッションで `! docker ps` を打って、エラーにならない）。
4. 注意：C ドライブの空きが 29GB しかない（435GB 使用・94%）。Docker のデータは C に置かれるので、足りなくなりそうなら先に空ける。ほかの重いアプリは閉じる（メモリ 15GB）。

## こちらの作業（Docker が使えるようになってから）
1. `docker ps`・`docker volume ls`・`docker system df` で、以前の手元の環境のボリュームが残っているかと、使っている容量を見る（消さない）。
2. 専用の作業ツリー（hareruya-design-docs-local。いまは 11/24 のコミット）を、いまの main に合わせる（`git -C … checkout --detach main`）。流しはこの作業ツリーから行い、本体の e2e/ のエビデンス・判定・列には触れない。
3. ec-cube-enterprise を docker compose で起こす（develop の最新。docker-compose.yml＋docker-compose.pgsql.yml・docker-compose.dev.yml のどれを使うかは、前の手元の環境の記録で確かめる）。本体のフォルダを書き換えない。
4. DB：残っているボリュームを使う。無ければ ec-cube-enterprise-backup-20261109/eccube_db_20260907.sql.gz を戻し、マイグレーションを当てる。
5. 7行のテストを E2E_ENV=local で1件ずつ流す（E2E のエビデンスは作業ツリーの evidence/ に出る）。B16-09 はサイトマップの件数と画像の配信の基点、M03-40 は CSV の区切り文字を、アプリの設定で変えて流し、終わったら戻す。A15-06 はフォーマットの「デッキビルダーで利用」を全部外した状態で流す。
6. 判定は、備考に「手元の専用環境で実施」と書く。項目表への書き戻しは、了承をもらってから。
7. 終わったら、コンテナを止める（ボリュームは残す）。

## まだ確かめていないこと
- 前の手元の環境のボリュームが残っているか。
- B16-09 の画像の配信の基点が、アプリのどの設定で決まるか。
- 開発環境と手元の環境の違い（初期データ・検索サービス・画像の配信）で、ケースの前提がそろうか。

## テストの準備（2026-12-01 昼に済み。まだ流していない）
- 7件とも書けた。置き場所は e2e/.runs/af/work_local7/e2e/（git の外）。本体の e2e/ には置かない。夜に、専用の作業ツリー（hareruya-design-docs-local）の e2e/ へ写す（patches/ と tools/ は写さない）。型の検査は無エラー。
- 共有の開発環境で流れない守り：ファイルの先頭・ケースの先頭・シードの先頭の3か所で、E2E_ENV が local でなければ飛ばす／止める（コードを読んで確かめた）。
- M03-40 039 は、既存のシード（S-M03-40-CONFIG）の区切り文字の前提がカンマ固定のため、patches/m03-40-config-separator.diff を作業ツリーだけに当て、M0340_CSV_EXPORT_SEPARATOR=";" を付けて流す。

## 流す前に変える設定（アプリ側。終わったら戻す）
- どれも packages/dev/eccube.yaml の parameters に足し、`cache:clear` で反映する。ec-cube-enterprise の本体のフォルダは書き換えない（compose の override で、別に作ったファイルを /var/ec-cube/app/config/eccube/packages/dev/eccube.yaml に重ねる）。
- 1回目（設定の変更なし）：A15-06 004・009・020。
- 2回目（B16-09 019・049・050）：`eccube_sitemap_products_per_page: 3`、`env(CLOUD_FRONT_BASE_URL): ''`、`env(CDN_BASE_URL): 'https://replace-dev.hareruyamtg.com:8443/cdn-b1609'`。
  - 画像の配信の基点は cdn_base_url（eccube.yaml の 333 行付近）で決まり、CLOUD_FRONT_BASE_URL が空のときだけ CDN_BASE_URL を使う。既定では CloudFront の URL が入っているので、CDN_BASE_URL だけ変えても効かない（コードで確かめた）。
- 3回目（M03-40 039）：`eccube_csv_export_separator: ';'`。2回目と別の回にする。

## 商品を登録する回（B16-09）の前に必ず確かめること
- アプリの .env にはスマレジ・検索サービスの接続先と鍵が書かれている（値は見ていない）。手元で商品を登録すると、外の環境（スマレジの試験環境・検索サービス）へ送られるおそれがある。**送り先が手元（localstack・mailcatcher など）か、送信のジョブが動いていないことを確かめるまで、B16-09 は流さない。** 確かめられなければ、A15-06 と M03-40 だけを流す。
- S3_ENDPOINT・AWS_S3_BUCKET の値が手元の localstack を指しているかも、同じように確かめる（値そのものは表示しない）。

## 落ちる見込み（書き手がアプリのコードから見たもの。流して確かめる）
- A15-06 020：マスタ検索の対象に category が無く 404（期待は200）。A15-06 004：応答に「デッキビルダー対象の区分」が無い。
- B16-09 049・050：商品CSV登録で、規格の公開状態が入らず、サイトマップに載らない可能性。
