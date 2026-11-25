/**
 * A17-02 関連記事取得 API のシード（記事）。正本: cases/A17-02_seed_data.tsv
 *
 * シードでの解釈（正本の外の補い）:
 * - ENV（取得件数初期値を 20 件に設定）は共有の設定なので書き換えず、設定済みの値をそのまま使う。
 * - 記事は画面から登録できないため、DB へ足す（lib/db_write.ts の insertMarkedRows。url の列に印を入れ、E2E の記事と分かるようにする）。
 *   WP投稿IDは固定の値なので、足す前に DB で空きを読む。E2E の印つきの記事が前の実行で残っていれば、それを使う。
 *   別の方の記事があれば止める（書き換えない・消さない）。
 */
import { WP投稿IDの記事, 記事の関連の数, 記事を足す } from "../db/a17_02";
import { defineSeed, reportSeedIssue } from "../lib/seeds";

defineSeed("S-A17-02-ENV", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "共有の開発環境では、関連記事の取得件数初期値（アプリケーション設定）を書き換えず、設定済みの値をそのまま使った");
});

defineSeed("S-A17-02-NONE", async ({ seed }) => {
  for (const wp of [1300, 1301]) {
    const 既存 = WP投稿IDの記事(wp);
    if (既存.length === 0) {
      const id = 記事を足す(`${seed.シードID} WP投稿ID ${wp}`, wp, 1);
      reportSeedIssue(seed.シードID, `WP投稿ID ${wp}・WP種別ID 1 の記事（番号 ${id}）を、DB へ実行の印つきで足した（関連付けは足さない）`);
      continue;
    }
    if (既存.length !== 1 || !既存[0].E2Eの記事 || 既存[0].種別 !== "1") throw new Error(`${seed.シードID}: WP投稿ID ${wp} の記事が既にあり、E2E が足した記事ではない（または種別が違う）。書き換えず、消さずに止める`);
    if (記事の関連の数(既存[0].番号) !== 0) throw new Error(`${seed.シードID}: WP投稿ID ${wp} の E2E の記事に関連付けがある（0件のはず）。書き換えずに止める`);
    reportSeedIssue(seed.シードID, `WP投稿ID ${wp} の E2E の記事（番号 ${既存[0].番号}）が前の実行から残っていて、種別 1・関連付け 0 件であることを DB で読んで確かめ、そのまま使った`);
  }
});
