/**
 * A15-09 016 のシード S-A15-09-NONIMPACT-016（2026-12-02 足した）。正本: cases/A15-09_seed_data.tsv
 * 作り方（シード表の①〜⑤。どれも画面の操作）:
 * - ① カードB（S-A15-09-MASTER が控えた〔カードID-A1509-共有B〕）のカード詳細: カードB には既にカード詳細が1件あるので、詳細を足さずにその詳細を使う（読み替え）。
 * - ② グッズ商品CSV登録で商品を作り（商品コード・商品名に実行の印）、商品登録編集の「カード指定」でカードB の詳細を紐付ける。
 * - ③ 商品規格の販売価格は1000（取込の値）。税率の入力はせず、基本の税率（10%）のまま（入力欄があっても、ケースは記録した値と比べるだけ）。
 * - ④ 在庫編集で本店・EC-CUBE へ30を入庫し、別の管理者が承認する（決まった印の入庫の管理者の組を使い回す）。
 * - ⑤ 会員〔顧客ID-A1509-共有〕に、会員登録編集の「ポイント付与」で200を付ける。
 */
import { SETUP_ADMIN } from "../config/env";
import { 最初のカード詳細 } from "../db/a15_09_s";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { カードを紐付ける } from "../pages/admin/a02_setup";
import { 商品を取り込む04 } from "../pages/admin/a17_04_setup";
import { 入庫して承認する, 決まった入庫の管理者 } from "../pages/admin/a17_05_setup";
import { ポイントを付ける } from "../pages/admin/f02_02_setup";
import "./a15-09";

defineSeed("S-A15-09-NONIMPACT-016", { needs: ["S-A15-09-PLAYER", "S-A15-09-MASTER"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const カードID = notes.get("〔カードID-A1509-共有B〕");
  const 詳細 = 最初のカード詳細(カードID);
  if (!詳細) throw new Error(`${seed.シードID}: カードB（${カードID}）にカード詳細が無い`);
  const 商品コード = rc("A1509-016");
  const 名日 = rc("結合試験商品A1509-016"), 名英 = rc("A1509 Test Product 016");
  const 作った = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const x = await 商品を取り込む04(page, seed.シードID, { 商品コード, 商品名日: 名日, 商品名英: 名英, 価格: "1000" }, issue);
    await カードを紐付ける(page, x.商品ID, { 商品名日: 名日, 商品名英: 名英 }, { カード詳細ID: 詳細, カード名: "結合試験カードB" }, issue);
    return x;
  });
  notes.set("〔商品ID-A1509-016〕", 作った.商品ID);
  notes.setExtra("〔商品規格ID-A1509-016〕", 作った.規格ID);
  await 入庫して承認する(browser, seed.シードID, [{ 商品コード, 数量: 30 }], issue, 決まった入庫の管理者);
  await ポイントを付ける(browser, notes.get("〔顧客ID-A1509-共有〕"), 200);
  issue(`カードB（${カードID}）の既存のカード詳細 ${詳細} を使った（シード表の①の詳細の追加はしていない）。商品 ${作った.商品ID}（規格 ${作った.規格ID}・販売価格1000・税率は基本の決まりのまま）をグッズ商品CSV登録で作りカードBの詳細を紐付け、本店・EC-CUBE に30を入庫・承認し、会員にポイント200を付与した。商品コード・商品名に実行の印を付けた`);
});
