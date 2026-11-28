/**
 * M04-31 棚卸計画の群QE（棚卸結果の在庫反映が本店の商品詳細へ届くこと。152）のシード。正本: cases/M04-31_seed_data.tsv の S-M04-31-QE-ENV・S-M04-31-QE-DETAIL-152
 *
 * - QE-ENV: 公開側のブラウザ（日本語・PC・ログアウト）は、ケースの中で新しく開く。ユニサーチ試験環境への接続は共有の設定で、書き換えない。
 *   本店（/ja/）のキーワード検索の画面が開けること（検索サービスへの問い合わせができること）を確かめる。
 * - QE-DETAIL-152: 棚卸の在庫反映を確かめる M04-31 の RC-*（seeds/m04-31.ts の defineRcPlan）と同じ部品で作る。違いはシード表のとおり:
 *   管理者は「QE0431-001申請者」（qe0431-001-ap）・「QE0431-001承認者」（qe0431-001-ar）、店舗は本店（店舗ID 1）、商品は基準価格・販売価格100・買取価格1・原価単価1、
 *   入庫は5（仕入単価100）、棚卸計画は申請者が登録し、棚卸数量は8。
 *   権限は「システム管理者」（在庫管理を操作でき、承認もできる。M04-31 の RC-* と同じ読み）。所属は M04-02 の部品の既定（2人とも同じ）。
 * - 商品コード・商品名・棚卸名には実行の印（rc）を付ける（依頼者決定 2026-10-28「案A」）。管理者のログインIDは正本のまま（あれば使う）。
 */
import { Browser, expect, Page } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { planCountByName } from "../db/m04_31_inventory_plan";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { Account, hideDebugToolbar, withAdminSession as withAdminSessionRaw } from "../lib/session";
import { approveOne, fillStockEdit, searchApprovals, searchStockByCode, stockInRow, submitStockEdit } from "../pages/admin/m04_02_rc_stock";
import { expectNoProductCodes } from "../pages/admin/m04_17_seed_ops";
import { ensureMemberByStoreIds } from "../pages/admin/m04_24_member";
import { InventoryPlanEditPage, InventoryPlanListPage, InventoryPlanNewPage, pressDiffConfirm, topMessages } from "../pages/admin/m04_31_inventory_plan";
import { createGoodsProduct } from "../pages/admin/m04_31_seed_ops";
import { FrontProductList } from "../pages/front/f03_01_product_list";
import { mainShopName, rcOrg } from "./m04-02";

/** 待ちの上限（操作120秒・画面の移動180秒）を付けた管理画面のセッション（seeds/m04-31.ts と同じ） */
function withAdminSession<T>(browser: Browser, account: Account, fn: (page: Page) => Promise<T>): Promise<T> {
  return withAdminSessionRaw(browser, account, async (page) => {
    page.setDefaultTimeout(120_000);
    page.setDefaultNavigationTimeout(180_000);
    return fn(page);
  });
}

const 本店ID = "1";

export const QE152 = rcOrg("qe0431-001", "QE0431-001", "Passw0rd-QE0431001");
export const QE152_PLAN = {
  商品コード: rc("QE0431-001-CODE"), 商品名: rc("QE0431-001-NAME"), 商品名英: rc("QE0431-001-NAME-EN"), 棚卸名: rc("QE0431-001-PLAN"),
  入庫: "5", 棚卸数量: "8", 呼び名: "〔商品ID-M0431-001〕",
};

defineSeed("S-M04-31-QE-ENV", async ({ browser, seed }) => {
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  try {
    await hideDebugToolbar(ctx);
    const list = new FrontProductList(await ctx.newPage());
    expect(await list.openKeyword("/ja", "QE0431"), `${seed.シードID}: 本店（/ja/）のキーワード検索の応答`).toBeLessThan(400);
  } finally { await ctx.close(); }
  reportSeedIssue(seed.シードID, "公開側のブラウザは、ケースの中で日本語・PC（1280×900）・ログアウトの状態で新しく開く。ユニサーチの接続先（共有の設定）は書き換えず、本店（/ja/）のキーワード検索の画面が開けることを確かめた");
});

defineSeed("S-M04-31-QE-DETAIL-152", { needs: ["S-M04-31-QE-ENV"] }, async ({ browser, seed, notes }) => {
  const seedId = seed.シードID;
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const plan = QE152_PLAN;
  if (planCountByName(plan.棚卸名) > 0) throw new Error(`${seedId}: 棚卸名 ${plan.棚卸名} の棚卸計画が既にある（印つきの名前なので、ほかの実行と重なっている）`);
  // 【管理者】【商品】【商品規格】
  const { shop, 商品ID } = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const who of [QE152.申請者, QE152.承認者]) {
      await ensureMemberByStoreIds(page, {
        名前: who.名前, ログインID: who.account.loginId, メールアドレス: who.email, パスワード: who.account.password,
        権限: "システム管理者", 所属店舗ID: 本店ID, デフォルト検索表示店舗ID: 本店ID, 編集可能店舗ID: [本店ID],
      });
    }
    await expectNoProductCodes(page, [plan.商品コード], seedId);
    const id = await createGoodsProduct(page, {
      商品コード: plan.商品コード, 商品名: plan.商品名, 商品名英: plan.商品名英, 基準価格: "100", 販売価格: "100", 買取価格: "1", 原価単価: "1",
    }, seedId, issue);
    return { shop: await mainShopName(page), 商品ID: id };
  });
  for (const who of [QE152.申請者, QE152.承認者]) await withAdminSession(browser, who.account, async () => undefined);
  issue(`管理者「${QE152.申請者.名前}」（${QE152.申請者.account.loginId}）・「${QE152.承認者.名前}」（${QE152.承認者.account.loginId}）をメンバー管理で登録した（あれば内容を確かめて使う）。権限は「システム管理者」、所属店舗・編集可能店舗は本店（店舗ID 1。在庫の画面の店名「${shop}」）`);
  notes.set(plan.呼び名, 商品ID);
  // 【在庫】申請者が入庫5を登録し、承認者が承認する
  await withAdminSession(browser, QE152.申請者.account, async (page) => {
    const list = await searchStockByCode(page, { 商品コード: plan.商品コード, 店舗: shop, 在庫区分: "EC-CUBE" });
    const row = list.row(plan.商品コード, shop, "EC-CUBE");
    expect(await stockInRow(row), `${seedId}: 入庫の前の ${shop}・EC-CUBE の在庫`).toBe(0);
    await list.openEdit(row);
    await fillStockEdit(page, { 在庫変動区分: "入庫/その他", 在庫変動理由: "試験データ", 在庫増減数: plan.入庫, 仕入単価: "100", 承認通知先: QE152.承認者.名前 });
    await submitStockEdit(page, `${seedId} の在庫編集（入庫${plan.入庫}）`, issue);
  });
  await withAdminSession(browser, QE152.承認者.account, async (page) => {
    await searchApprovals(page, { 店舗: shop, 登録者: QE152.申請者.名前 });
    await approveOne(page, "在庫編集", `${seedId} の在庫編集の承認`, issue);
    const list = await searchStockByCode(page, { 商品コード: plan.商品コード, 店舗: shop, 在庫区分: "EC-CUBE" });
    expect(await stockInRow(list.row(plan.商品コード, shop, "EC-CUBE")), `${seedId}: 承認のあとの ${shop}・EC-CUBE の在庫は${plan.入庫}`).toBe(Number(plan.入庫));
  });
  // 【棚卸計画】申請者が登録し、棚卸商品・棚卸数量を登録して差異確認を済ませる（在庫反映はしない）
  await withAdminSession(browser, QE152.申請者.account, async (page) => {
    const planList = new InventoryPlanListPage(page);
    await planList.open();
    const label = await planList.pressNew();
    if (label !== "新規登録") issue(`補い: 棚卸計画一覧の新規作成画面へのボタンの文言は「${label}」。このボタンを押した`);
    const form = new InventoryPlanNewPage(page);
    await form.fill({ 棚卸名: plan.棚卸名, 店舗: shop, 在庫区分: "EC-CUBE" });
    if ((await form.submit()) !== "送信") throw new Error(`${seedId}: 棚卸計画の登録がブラウザの入力チェックで止まった: ${(await form.invalidFields()).join(" / ")}`);
    const edit = new InventoryPlanEditPage(page);
    const id = edit.planIdInUrl();
    const m = await topMessages(page);
    if (!id || m.エラー.length) throw new Error(`${seedId}: 棚卸計画を登録できない（${page.url()}・${m.エラー.join(" / ")}）`);
    await edit.uploadCsv("商品登録", { name: "qe0431-001-items.csv", body: `商品コード\n${plan.商品コード}\n` }, `${seedId} の棚卸商品CSV登録`, issue);
    await edit.uploadCsv("数量登録", { name: "qe0431-001-qty.csv", body: `商品コード,棚卸数量\n${plan.商品コード},${plan.棚卸数量}\n` }, `${seedId} の棚卸商品数量CSV登録`, issue);
    const before = await edit.detailRows();
    expect(before.map((r) => ({ 商品コード: r["商品コード"], 在庫数量: r["在庫数量"], 棚卸数量: r["棚卸数量"] })), `${seedId}: 棚卸詳細は1件`)
      .toEqual([{ 商品コード: plan.商品コード, 在庫数量: plan.入庫, 棚卸数量: plan.棚卸数量 }]);
    await edit.openDetail(plan.商品コード);
    const buttonLabel = await pressDiffConfirm(page, `${seedId} の差異確認`);
    if (buttonLabel !== "差異確認＆完了") issue(`補い: 棚卸在庫確認の差異確認のボタンの文言は「${buttonLabel}」。このボタンを押した`);
    await edit.openById(id);
    const after = await edit.detailRows();
    expect(after.map((r) => r["差異確認"]), `${seedId}: 差異確認が「済」`).toEqual(["済"]);
    issue(`商品 ${plan.商品コード}（商品ID ${商品ID}・本店の EC-CUBE 在庫${plan.入庫}）と、棚卸計画「${plan.棚卸名}」（棚卸計画ID ${id}・本店・EC-CUBE。棚卸詳細 ${plan.商品コード}：在庫数量${plan.入庫}・棚卸数量${plan.棚卸数量}・差異確認済み）を作った。取込ファイルの名前は qe0431-001-items.csv・qe0431-001-qty.csv`);
  });
});
