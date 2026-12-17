/**
 * M14-04 の、削除済みの商品に紐づくカードのシード（062・068・069）。正本: cases/M14-04_seed_data.tsv
 *
 * 正本は「削除済み商品の商品サブ規格行（PS-…）がカード詳細IDを指定している」状態を DB で作る。このアプリには商品サブ規格の表が無く
 * （過去の仕様の名残の記述だけ）、行を足せない。代わりに、商品に近い状態を画面で作る:
 *  カードを画面で登録 → グッズ商品CSV登録で商品を作り「カード指定 >」でそのカード詳細を紐づける → 商品を画面で削除（商品の削除）。
 * 商品サブ規格行の確認（ケースの手順の DB確認）は、表が無いので期待どおりにならない（ケースの結果）。
 * カード名・商品コードは実行の印つき。カードID・カード詳細IDは画面が振った番号（固定の 140404062 などは画面で決められない）。
 */
import { Browser, Page } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { カード名英でカードID } from "../db/m14_04_card";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { withAdminSession } from "../lib/session";
import { 商品を削除する } from "../pages/admin/m14_04_product_delete";
import { CardSearchPage } from "../pages/admin/m14_card";
import { 画面でカードを作る } from "./m14-04";
import { 商品を作ってカードを指定する } from "./m14-04-link";

type Issue = (m: string) => void;
const 英字 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** 062・069 で控える値（シード表にこれらの呼び名が無いので、ここに持つ） */
export const 削除済み商品のカード = new Map<string, { カードID: string; 詳細ID: string; 商品ID: string }>();

async function 削除済み商品に紐づくカードを作る(page: Page, v: { 日: string; 英: string; 商品コード: string; 商品名: string }, seedId: string, issue: Issue): Promise<{ カードID: string; 詳細ID: string; 商品ID: string }> {
  const c = await 画面でカードを作る(page, { 日: v.日, 英: v.英, 詳細数: 1 }, seedId);
  if (c.詳細IDs.length !== 1) throw new Error(`${seedId}: カード詳細IDを1つに決められない（${c.詳細IDs.join("・")}）`);
  const 商品ID = await 商品を作ってカードを指定する(page, { コード: v.商品コード, 名日: v.商品名, 名英: v.商品名, カード名日: v.日, 詳細ID: c.詳細IDs[0] }, seedId, issue);
  await 商品を削除する(page, 商品ID, seedId);
  return { カードID: c.カードID, 詳細ID: c.詳細IDs[0], 商品ID };
}

const 読み替え = "シード表の「削除済み商品の商品サブ規格行がカード詳細IDを指定する」は、このアプリに商品サブ規格の表が無く DB に足せないので行わず、商品をカードに紐づけてから画面で削除した（商品の削除）。カード・商品の識別の値は実行の印つき、カードID・カード詳細IDは画面が振った番号";

for (const [id, n, 省略] of [["S-M14-04-DELETED-PRODUCT-062", "062", false], ["S-M14-04-CBDELPROD-069", "069", true]] as const) {
  void 省略;
  defineSeed(id, { needs: ["S-M14-04-MASTER"] }, async ({ browser, seed }) => {
    const issue: Issue = (m) => reportSeedIssue(seed.シードID, m);
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      const r = await 削除済み商品に紐づくカードを作る(page, { 日: rc(`削除済み商品紐づきカード-M1404-${n}`), 英: rc(`DeletedProductCard-M1404-${n}`), 商品コード: rc(`M1404-DP${n}`), 商品名: `削除済み商品-M1404-${n}` }, seed.シードID, issue);
      削除済み商品のカード.set(n, r);
    });
    issue(読み替え);
  });
}

// 068: カード検索結果12件（A が最初に登録したカード）。A は削除済みの商品に紐づく
async function 十二件を作る(browser: Browser, notes: { set(k: string, v: string): void }, seedId: string): Promise<void> {
  const issue: Issue = (m) => reportSeedIssue(seedId, m);
  const 語 = rc("CbSearchM1404-068");
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (let i = 1; i <= 12; i++) {
      const nn = String(i).padStart(2, "0");
      const 日 = `CB検索M1404-068-${nn}`, 英 = `${語}-${nn}`;
      if (i === 1) await 削除済み商品に紐づくカードを作る(page, { 日, 英, 商品コード: rc("M1404-DP068"), 商品名: "削除済み商品-M1404-068" }, seedId, issue);
      else await 画面でカードを作る(page, { 日, 英, 詳細数: 1 }, seedId);
    }
    const l = new CardSearchPage(page);
    await l.open();
    await l.キーワードで検索する(語);
    if ((await l.検索結果件数()) !== 12) throw new Error(`${seedId}: 検索語で12件出ない`);
    for (const i of [1, 2, 12]) notes.set(`〔カードID-M1404-068${英字[i - 1]}〕`, カード名英でカードID(`${語}-${String(i).padStart(2, "0")}`)[0]);
  });
  issue(読み替え);
  issue("12件は画面で1件ずつ登録した（カード名(日)は「CB検索M1404-068-01」〜「-12」、カード名(英)は実行の印つきの「CbSearchM1404-068-01」〜）。削除済みの商品に紐づけるのは1件目だけ");
}
defineSeed("S-M14-04-CBSEARCH-068", { needs: ["S-M14-04-MASTER"] }, async ({ browser, notes, seed }) => { await 十二件を作る(browser, notes, seed.シードID); });
