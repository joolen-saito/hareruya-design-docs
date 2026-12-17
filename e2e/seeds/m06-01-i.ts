/**
 * M06-01 買取一覧のシードのうち、買取商品一覧CSVの「部分キャンセルされた明細」を使うもの（2026-11-26 に足した 045・082）。正本: cases/M06-01_seed_data.tsv
 *
 * 作り方は seeds/m06-01-more.ts の 075 と同じ（買取はフロントの店頭買取査定申込、商品は実行の印つきのサプライ品、明細はDBで実行の印つきの買取に足す）。
 * 解釈:
 * - アプリには、買取明細の一部だけをキャンセルする項目・画面が無い（買取明細に取消を表す列が無く、買取商品一覧CSVが除くのは「キャンセルした買取」だけ）。
 *   そのため「部分キャンセルされた明細」は、通常の明細として足した（部分キャンセルの状態にできない）。
 *   ケースの期待（部分キャンセルされた商品が出力されない）は、アプリにその機能が無いことで落ちる見込み（不合格の見込み）。
 * - 棚戻し済みは、045 の A・B（シード表が棚戻し済みと定める）だけDBで設定した。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 個別入力商品を足す, 棚戻し済みにする, 買取明細を足す } from "../db/m06_01";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { サプライ品を登録する } from "../pages/admin/m07_supply";
import { defineSeed } from "./current_seed";
import { ステータスを変える, 一件ずつ申込む, 試験者 } from "./m06-01";

const NEEDS = ["S-M06-01-SHOPS", "S-M06-01-ADM-ALL"];

async function 申込む(browser: Browser, 正本の姓: string): Promise<string> {
  const t = 試験者(rc(正本の姓));
  return 一件ずつ申込む(browser, "A", t.姓, t.名, t.セイ, t.メイ);
}
async function 商品を作る(browser: Browser, 商品: { コード: string; 名前: string }[], issue: (m: string) => void): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await サプライ品を登録する(page, 商品.map((p) => ({ コード: p.コード, 名前: p.名前, 基準価格: "1000", 買取価格: "500" })), issue);
  });
}
const 部分キャンセルの注記 = "アプリには買取明細の部分キャンセルの項目が無いので、「部分キャンセルされた明細」は通常の明細として足した（ケースの期待は落ちる見込み）";

defineSeed("S-M06-01-CBPRODCSV-082", { needs: NEEDS }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const id = await 申込む(browser, "買取試験M0601-CB082");
  await ステータスを変える(browser, [id], "入庫待ち");
  const 通常 = { コード: rc("M0601-CB082-A"), 名前: rc("M0601-CB082-A") };
  const 部分 = { コード: rc("M0601-CB082-B"), 名前: rc("M0601-CB082-B") };
  await 商品を作る(browser, [通常, 部分], issue);
  買取明細を足す(id, 通常.コード, 1, 500);
  買取明細を足す(id, 部分.コード, 1, 500);
  issue(`ステータスはステータス変更画面で「入庫待ち」にした。DBで通常明細（「${通常.名前}」）と、部分キャンセルされた明細のつもりの明細（「${部分.名前}」）を足した（商品は実行の印つきのサプライ品）。${部分キャンセルの注記}`);
  notes.set("〔査定ID-M0601-082〕", id);
});

defineSeed("S-M06-01-PRODUCT-CSV-045", { needs: NEEDS }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const a = await 申込む(browser, "買取試験M0601-045A");
  const b = await 申込む(browser, "買取試験M0601-045B");
  const 通常 = { コード: rc("M0601-045-N"), 名前: rc("通常商品M0601-045") };
  const 部分 = { コード: rc("M0601-045-C"), 名前: rc("部分キャンセル商品M0601-045") };
  const 非選択 = { コード: rc("M0601-045-X"), 名前: rc("非選択商品M0601-045") };
  await 商品を作る(browser, [通常, 部分, 非選択], issue);
  買取明細を足す(a, 通常.コード, 2, 500);
  個別入力商品を足す(a, rc("個別入力商品M0601-045"), 1, 300);
  買取明細を足す(a, 部分.コード, 1, 500);
  買取明細を足す(b, 非選択.コード, 1, 500);
  棚戻し済みにする(a);
  棚戻し済みにする(b);
  issue(`DBで査定ID ${a} に通常明細（「${通常.名前}」）・個別入力明細（「${rc("個別入力商品M0601-045")}」）・部分キャンセルのつもりの明細（「${部分.名前}」）を、査定ID ${b} に非選択確認用の明細（「${非選択.名前}」）を足し、AとBを棚戻し済みにした（商品は実行の印つきのサプライ品）。${部分キャンセルの注記}`);
  notes.set("〔査定ID-M0601-045A〕", a);
  notes.set("〔査定ID-M0601-045B〕", b);
});
