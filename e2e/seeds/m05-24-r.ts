/**
 * M05-24 出荷実績インポート（020）の環境のシード。正本: cases/M05-24_seed_data.tsv の S-M05-24-IMPORT-ENV
 * 2026-12-07 判断待ち3番の依頼者決定「3-aはおすすめ」: 本店の送信元・返信先のメールアドレスは、1本だけで流す回で書き換えて、ケースの終わりに戻す。
 * - 書き換える前に、本店の店舗基本設定の全項目を画面から控え（seeds/f08-05.ts の 基本設定を控えて戻す登録）、ケースの終わりに基盤
 *   （lib/shared_restore.ts）が画面で全項目を戻し、開き直して控えと同じことを確かめる。戻せなければ止めの印（STOP）が付く。
 * - 送信エラー通知メールアドレス（ReturnPath）は、決定の対象（送信元・返信先）に入っていないので書き換えない（いまの値のまま。期待結果は見ない）。
 * - 出荷完了メール日本語テンプレートの「有効」は DB で読むだけ（書き換えない）。
 * - 受注・出荷指示リスト（S-M05-24-IMPORT-020）は seeds/m05-24.ts の定めの表で作る。
 */
import { SETUP_ADMIN } from "../config/env";
import { 出荷完了メールの日本語の定型文が有効 } from "../db/m05_24_r";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { ShopBasicPage } from "../pages/admin/m10_01_shop";
import { 基本設定を控えて戻す登録 } from "./f08-05";
import { 単独の回か } from "./solo_guard";
import "./m05-24";

export const M0524_メール = { 送信元: "m0524-from@example.test", 返信先: "m0524-reply@example.test" };


defineSeed("S-M05-24-IMPORT-ENV", async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  単独の回か(`${seed.シードID}（本店の送信元・返信先のメールアドレス）`);
  await 基本設定を控えて戻す登録(browser, "本店の店舗基本設定（全項目。M05-24 020 の送信元・返信先のメールアドレスを書き換える前）");
  const v = M0524_メール;
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const p = new ShopBasicPage(page);
    await p.入れて保存する(`${seed.シードID}: 本店の送信元・返信先のメールアドレスの書き換え`, async () => {
      await p.入れる("送信元メールアドレス", v.送信元);
      await p.入れる("返信先メールアドレス", v.返信先);
    });
    await p.open();
    const 今 = [await p.値("送信元メールアドレス"), await p.値("返信先メールアドレス")];
    if (今.join("|") !== [v.送信元, v.返信先].join("|")) throw new Error(`${seed.シードID}: 書き換えたが、開き直した画面の値が違う`);
  });
  issue(`本店の店舗基本設定の送信元メールアドレスを ${v.送信元}、返信先メールアドレスを ${v.返信先} にした（共有の設定。1本だけで流す回で、全項目を画面で控え、ケースの終わりに画面で戻して確かめる。判断待ち3番・2026-12-07 依頼者「3-aはおすすめ」）`);
  issue("送信エラー通知メールアドレス（ReturnPath）は、決定の対象（送信元・返信先）に入っていないので書き換えていない（いまの値のまま。期待結果は見ない）");
  const 有効 = 出荷完了メールの日本語の定型文が有効();
  issue(`出荷完了メール日本語テンプレート（定型文 25）の自動送信は DB で${有効 === null ? "行が無かった" : 有効 ? "有効だった" : "無効だった"}（書き換えない）`);
  issue("m0524-020@example.test 宛て（実行の印つき）のメールは、開発環境のメールの受け口（mailcatcher）が受ける。出荷実績CSV取込の実行中の確かめは、ケースの取込の結果の画面で読む");
});
