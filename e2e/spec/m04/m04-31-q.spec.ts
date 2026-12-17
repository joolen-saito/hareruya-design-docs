/**
 * M04-31 棚卸計画の群QE（棚卸結果の在庫反映が本店の商品詳細へ届くこと）。正本: cases/M04-31_test_cases.tsv の 152。シード: seeds/m04-31-q.ts
 *
 * - ブラウザA＝管理画面（ケースの page。申請者 qe0431-001-ap）、ブラウザB＝公開側（ケースの中で開く新しいブラウザ。日本語・PC・ログアウト）。
 * - 「在庫の項目」は、本店（/ja/）の商品詳細の価格・在庫の表の行の在庫の欄（ec-cube-enterprise src/Eccube/Resource/template/default/Product/detail.twig）。
 *   行が1行のときだけ数として読む。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { 別のブラウザの画面を撮る, scene } from "../../lib/evidence_other";
import { loginAdmin } from "../../lib/session";
import { InventoryPlanEditPage, InventoryPlanListPage, pressReflectExecute } from "../../pages/admin/m04_31_inventory_plan";
import { FrontDetail } from "../../pages/front/f03_02_detail";
import { 公開側のブラウザ } from "../../pages/front/m03_qc_front";
import { mainShopName } from "../../seeds/m04-02";
import { QE152, QE152_PLAN } from "../../seeds/m04-31-q";

test.use({ actionTimeout: 90_000, navigationTimeout: 180_000 });
const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

type 詳細の在庫 = { 応答: number; 行: string[]; 在庫: number | null };
/** 本店（/ja）の商品詳細を商品IDで開き、価格・在庫の表の行の在庫の欄を読む（行が1行のときだけ数を返す） */
async function 商品詳細の在庫(page: Page, 商品ID: string): Promise<詳細の在庫> {
  const d = new FrontDetail(page);
  const res = await d.open("/ja", 商品ID);
  const 応答 = res?.status() ?? 0;
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  const rows = 応答 < 400 ? await d.行の文() : [];
  const n = rows.length === 1 ? /^\s*([\d,]+)\s*$/.exec(rows[0].在庫) : null;
  return { 応答, 行: rows.map((r) => `${r.状態}／${r.価格}／${r.在庫}`), 在庫: n ? Number(n[1].replace(/,/g, "")) : null };
}

caseTest("IT-M04-31-152", async ({ page, browser, step, expected, notes }) => {
  const plan = QE152_PLAN;
  const 商品ID = notes.get(plan.呼び名);
  const b = await 公開側のブラウザ(browser);
  let shop = "";
  let 前: 詳細の在庫 = { 応答: 0, 行: [], 在庫: null };
  let 後: 詳細の在庫 = { 応答: 0, 行: [], 在庫: null };
  try {
    await step(1, async () => {
      前 = await 商品詳細の在庫(b.page, 商品ID);
      note(`手順1: ブラウザBの本店（/ja/）の商品詳細（商品ID ${商品ID}）の応答 ${前.応答}・価格・在庫の表の行「${前.行.join(" / ") || "なし"}」`);
      await 別のブラウザの画面を撮る(b.page, scene.stepLabel(1, "ブラウザB（公開側）の商品詳細"));
    });
    await step(2, async () => {
      await loginAdmin(page, QE152.申請者.account);
      shop = await mainShopName(page);
    });
    const list = new InventoryPlanListPage(page);
    await step(3, async () => { await list.open(); });
    let planId = "";
    await step(4, async () => {
      await list.search({ 店舗: shop, 在庫区分: ["EC-CUBE"] });
      const hit = (await list.rows()).filter((r) => r.棚卸名 === plan.棚卸名);
      note(`手順4: 店舗「${shop}」（本店・店舗ID 1）・在庫区分 EC-CUBE で検索し、棚卸名「${plan.棚卸名}」の行 ${hit.length} 件`);
      expect(hit, `棚卸計画一覧に「${plan.棚卸名}」の行が1件`).toHaveLength(1);
      planId = hit[0].id;
    });
    await step(5, async () => {
      const link = page.locator(`#inventory_plan_list_main__item--${planId} a`).first();
      await Promise.all([page.waitForURL(new RegExp(`/product/stock/inventory_plan/${planId}$`), { waitUntil: "load", timeout: 60_000 }), link.click()]);
      expect(await new InventoryPlanEditPage(page).name(), "棚卸計画編集画面の棚卸名").toBe(plan.棚卸名);
    });
    await step(6, () => new InventoryPlanEditPage(page).pressReflect());
    await step(7, async () => {
      const m = await pressReflectExecute(page);
      note(`手順7: 「実行」のあと ${page.url()}・上部のメッセージ 成功「${m.成功.join("」「") || "なし"}」・エラー「${m.エラー.join("」「") || "なし"}」`);
      if (m.エラー.length) throw new Error(`棚卸在庫反映の実行でエラー: ${m.エラー.join(" / ")}`);
    });
    await step(8, async () => {
      後 = await 商品詳細の在庫(b.page, 商品ID);
      note(`手順8: ブラウザBの商品詳細（開き直し）の応答 ${後.応答}・価格・在庫の表の行「${後.行.join(" / ") || "なし"}」`);
      await 別のブラウザの画面を撮る(b.page, scene.stepLabel(8, "ブラウザB（公開側）の商品詳細・開き直し"));
    });
    await expected(async () => {
      expect.soft(前.在庫, "手順1の在庫の項目が5").toBe(5);
      expect.soft(後.在庫, "手順8（棚卸結果の在庫反映後）の在庫の項目が8").toBe(8);
    });
  } finally { await b.context.close(); }
});
