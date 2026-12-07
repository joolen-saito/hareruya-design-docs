/**
 * M03-45 カテゴリ一覧の、キャッシュ削除を含むケース（039・040）と、フロントのカテゴリページの子カテゴリの表示（046〜050）。正本: cases/M03-45_test_cases.tsv
 * 2026-12-07 判断待ち10番の依頼者決定「3-aはおすすめ」: キャッシュ管理の「キャッシュ削除」は、1本だけで流す回で押してよい。
 * - カテゴリ名には実行の印が付く（seeds/m03-45-r.ts）。管理者 m0345qd-admin は M03-45試験管理者で読み替えた。
 * - 「親カテゴリIDのカテゴリページ」は、フロントの商品一覧（/products/search/cate/{カテゴリID}）の左メニューのカテゴリのリンクで確かめた。
 * - 支店（支店URL m0345cb047・m0345cb048）は、試験支店に読み替えた（店舗は作らない）。
 */
import { Browser, Page, test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { CaseBody, caseTest, expect } from "../../lib/case";
import { hideDebugToolbar, loginAdmin } from "../../lib/session";
import { CategoryPage } from "../../pages/admin/category";
import { キャッシュを削除する } from "../../pages/admin/f03_04_category";
import { CategoryListPage } from "../../pages/admin/m03_45_category_list";
import { FrontCategoryList } from "../../pages/front/f03_04_category_list";
import { FrontProductList } from "../../pages/front/f03_01_product_list";
import { M0345_ADMIN } from "../../seeds/m03-45";
import { 名, 子の表示の名前, 試験支店のページ } from "../../seeds/m03-45-r";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 読み替え = "カテゴリ名には実行の印が付く（開発環境に手動テストの準備で同じ名前のカテゴリがあるため）。管理者 m0345qd-admin は M03-45試験管理者で読み替えた。キャッシュ削除は判断待ち10番の依頼者決定（2026-12-07「3-aはおすすめ」）により1本だけで流す回で押した";

/** PC版の日本語版本店ECTOP（ログアウト・新しいブラウザ）を開き、カテゴリ一覧の 親 を押して、子カテゴリの並びを読む */
async function TOPの子の並び(browser: Browser, 親: string, when: string): Promise<string[]> {
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  try {
    await hideDebugToolbar(ctx);
    const top = new FrontCategoryList(await ctx.newPage());
    const st = await top.ECTOPを開く("/ja");
    const 数 = await top.項目(親).count();
    if (数 !== 1) { note(`${when}: 本店TOP（応答 ${st}）のカテゴリ一覧に「${親}」が ${数} 件`); return [`（「${親}」がカテゴリ一覧に ${数} 件）`]; }
    await top.展開する(親);
    const 子 = await top.子の名称(親);
    await test.info().attach(`${when}の本店TOP`, { body: await top.page.screenshot({ fullPage: false }), contentType: "image/png" });
    note(`${when}: 「${親}」の子カテゴリの並び ${JSON.stringify(子)}`);
    return 子;
  } finally { await ctx.close(); }
}

// ---- 039: 子カテゴリ作成のあと、キャッシュ削除で本店TOPに出る ----
caseTest("IT-M03-45-039", async ({ page, browser, notes, step, expected }) => {
  supplement(読み替え);
  const 親 = 名("QD親001"), 新 = 名("QD新規子001"), 既存 = 名("QD既存子001");
  const 親ID = notes.get("〔カテゴリID-M0345-QD001〕");
  let 前: string[] = [], 後: string[] = [];
  await step(1, async () => { 前 = await TOPの子の並び(browser, 親, "手順1"); });
  await step(2, async () => { await loginAdmin(page, M0345_ADMIN); });
  await step(3, async () => {
    const list = new CategoryListPage(page);
    await list.openTop();
    await list.clickName(親ID);
    const c = new CategoryPage(page);
    await c.fill({ nameJp: 新, nameEn: 名("QDNewChild001") });
    await c.submitAndWait();
    note(`子カテゴリ作成のあとの直下の一覧: ${JSON.stringify((await c.rowValues()).map((r) => r.nameJp))}`);
  });
  await step(4, async () => { await キャッシュを削除する(page, "IT-M03-45-039 手順4", note); });
  await step(5, async () => { 後 = await TOPの子の並び(browser, 親, "手順5"); });
  await expected(async () => {
    expect.soft(前, `手順1では「${親}」の子カテゴリが「${既存}」だけ`).toEqual([既存]);
    expect.soft(後, `手順5では「${親}」の子カテゴリが「${新}」「${既存}」の順`).toEqual([新, 既存]);
  });
});

// ---- 040: 上移動のあと、キャッシュ削除で本店TOPの並びが逆になる ----
caseTest("IT-M03-45-040", async ({ page, browser, notes, step, expected }) => {
  supplement(読み替え);
  const 親 = 名("QD親002"), A = 名("QD子QDA002"), B = 名("QD子QDB002");
  const 親ID = notes.get("〔カテゴリID-M0345-QD002〕");
  let 前: string[] = [], 後: string[] = [];
  await step(1, async () => { 前 = await TOPの子の並び(browser, 親, "手順1"); });
  await step(2, async () => { await loginAdmin(page, M0345_ADMIN); });
  let list!: CategoryListPage;
  let pending!: Awaited<ReturnType<CategoryListPage["pressMove"]>>;
  await step(3, async () => {
    list = new CategoryListPage(page);
    await list.openTop();
    await list.clickName(親ID);
    const ids = await list.listIds();
    note(`直下の一覧の行（上から）: ${JSON.stringify((await list.rowValues()).map((r) => `${r.id}:${r.nameJp}`))}`);
    if (ids.length < 2) throw new Error(`直下の一覧の行が ${ids.length} 件で、2行目が無い`);
    pending = await list.pressMove(ids[1], "up");
    note(`2行目（カテゴリID ${ids[1]}）の上移動を押した。ポップアップの文言: 「${pending.dialog.message()}」`);
  });
  await step(4, async () => { note(`「OK」を押した。並べ替えの保存の応答: ${await list.acceptMove(pending.dialog, pending.pressed)}`); });
  await step(5, async () => { await キャッシュを削除する(page, "IT-M03-45-040 手順5", note); });
  await step(6, async () => { 後 = await TOPの子の並び(browser, 親, "手順6"); });
  await expected(async () => {
    expect.soft([...前].sort(), `手順1で「${親}」の子カテゴリ「${A}」「${B}」が表示される`).toEqual([A, B].sort());
    expect.soft(後, `手順6では手順1の並び（${JSON.stringify(前)}）の逆順`).toEqual([...前].reverse());
  });
});

// ---- 046〜050: フロントのカテゴリページの子カテゴリ ----
async function カテゴリページの名称(page: Page, shop: string, 親ID: string, step: (n: number, f: () => Promise<void>) => Promise<unknown>): Promise<string[]> {
  const list = new FrontProductList(page);
  let names: string[] = [];
  await step(1, async () => { const s = await list.open(shop, ""); note(`入口 ${shop}（応答 ${s}）`); });
  await step(2, async () => {
    const s = await list.openCategory(shop, 親ID);
    // 左メニューは、閉じた階層の中の子カテゴリを開くまで画面に作らない（開閉のボタンを押すと作る）。親カテゴリの開閉のボタンを押して開いてから読む
    await list.左メニューのカテゴリ(false);
    const toggle = page.locator(`.p-hareruya-category-sidebar [data-category-toggle][data-category-id="${親ID}"]`).filter({ visible: true }).first();
    const あった = (await toggle.count()) > 0;
    if (あった && (await toggle.getAttribute("aria-expanded")) !== "true") {
      await toggle.scrollIntoViewIfNeeded();
      await toggle.click();
      await expect(toggle, "親カテゴリの開閉のボタンが開いた").toHaveAttribute("aria-expanded", "true");
      await page.waitForTimeout(1_000);
    }
    names = (await list.左メニューのカテゴリ(false)).map((c) => c.name);
    note(`親カテゴリ ${親ID} のカテゴリページ（応答 ${s}）・左メニューの親カテゴリの開閉のボタン: ${あった ? "押して開いた" : "無い"}・左メニューのカテゴリ ${names.length} 件`);
  });
  return names;
}
function 表示のケース(番号: string, 支店: boolean, 見えるはず: boolean): CaseBody {
  return async ({ page, notes, step, expected }) => {
    supplement(読み替え.replace("管理者 m0345qd-admin は M03-45試験管理者で読み替えた。", ""));
    if (支店) supplement(`支店（支店URL m0345cb${番号}）は、店舗を作らない決まりのため試験支店（${試験支店のページ()}）に読み替えた`);
    supplement("「親カテゴリIDのカテゴリページ」は、フロントの商品一覧（カテゴリ指定）の左メニューで確かめた。左メニューは閉じた階層の中の子カテゴリを開くまで作らないので、親カテゴリの開閉のボタンを押して開き、その中のカテゴリのリンクの名称を読んだ");
    const 子 = 子の表示の名前(番号).子;
    const 親ID = notes.get(`〔カテゴリID-M0345-${番号}P〕`);
    const names = await カテゴリページの名称(page, 支店 ? 試験支店のページ() : "/ja", 親ID, step);
    let found = false;
    await step(3, async () => { found = names.includes(子); note(`「${子}」の表示: ${found ? "あり" : "なし"}`); });
    await expected(async () => {
      expect.soft(found, `${支店 ? "支店サイト" : "本店"}のフロントで、親カテゴリID ${親ID} のカテゴリページに「${子}」が${見えるはず ? "表示される" : "表示されない"}`).toBe(見えるはず);
    });
  };
}
caseTest("IT-M03-45-046", 表示のケース("046", false, true));
caseTest("IT-M03-45-047", 表示のケース("047", true, true));
caseTest("IT-M03-45-048", 表示のケース("048", true, false));
caseTest("IT-M03-45-049", 表示のケース("049", false, false));
caseTest("IT-M03-45-050", 表示のケース("050", false, false));
