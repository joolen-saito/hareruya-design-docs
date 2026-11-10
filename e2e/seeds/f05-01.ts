/**
 * F05-01 ネット買取トップページ（フロント）の画面シード。正本: cases/F05-01_seed_data.tsv
 *
 * 作るシード（シード表の投入方法の順）:
 * - BULK-SETTING（共有可）: 追加システム設定にまとめて買取商品IDの欄があることを画面で確かめる。値はケースの開始時に設定する（シード表の用途）。
 * - CATEGORY-ROOTS（共有可）: 「最新セット」「スタンダード」の第一階層があれば使い、無ければカテゴリ登録CSVで作る。IDはカテゴリ登録画面の一覧から控える。
 * - BULK-004: グッズ商品CSV登録で1商品を作り、商品マスターで商品IDを、商品規格一覧で商品規格IDを控える。
 * - CATEGORY-019・020、CATLINK-044・CATSORT-045・BANNER-046: カテゴリ登録画面で親を選び「子カテゴリ作成」で作る。
 * - CART-EMPTY（共有可）は、使うケース（031〜035）を実装しないので作らない。
 *
 * 作らないシード（理由は PM への報告に書く）:
 * - TAGS（タグID 1000・5・633〜638 のタグそのものを DB へ直接設定する。手元の DB にこれらのタグは無い）と、TAGS を使うケースだけが使うシード。
 *
 * 決め打ちの識別の値（カテゴリ名・商品コード・商品名）には実行ごとの印を付ける（rc。依頼者決定 2026-10-28）。
 * 第一階層の「最新セット」「スタンダード」は、アプリが ID で最新セット・フォーマットの枠に振り分ける既存のカテゴリなので、印を付けずに既存を使う。
 * シード表が値を定めないもので、ここで決めたこと（各シードの報告にも出す）:
 * - カテゴリ名(英)は、半角英字・数字・空白・ハイフンだけの英語名。
 * - BULK-004 の商品カテゴリ(ID)は、管理画面の最上位カテゴリ「サプライ・グッズ」のID（F05-04 と同じ）。原価単価・サイズ・重量・購入グループ名称はグッズ商品CSVの共通の値。
 * - 「商品検索インデックスを更新する」は、外部の商品検索サービスへの送信で手元に無いので行わない（ケース004は商品詳細を開くだけで、検索を使わない）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { CategoryPage, uploadCategoryRows } from "../pages/admin/category";
import { まとめて買取商品IDを読む } from "../pages/admin/f05_01_setup";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { classRowsFromProductEdit, openProductEditByCode, readGoodsRootCategoryId } from "../pages/admin/m03_23_seed_products";

/** BULK-004 の商品（ケースで商品名を確かめる） */
export const F0501_まとめて買取商品 = { 商品コード: "BULK-F0501-004", 商品名: "まとめて買取商品F0501-004" };

defineSeed("S-F05-01-BULK-SETTING", async ({ browser }) => {
  const seedId = "S-F05-01-BULK-SETTING";
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const now = await まとめて買取商品IDを読む(page);
    reportSeedIssue(seedId, `追加システム設定にまとめて買取商品IDの欄がある（いまの値「${now}」）。値は使うケースの開始時に設定する`);
  });
});

defineSeed("S-F05-01-CATEGORY-ROOTS", async ({ browser, notes }) => {
  const seedId = "S-F05-01-CATEGORY-ROOTS";
  const issue = (m: string) => reportSeedIssue(seedId, m);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const category = new CategoryPage(page);
    await category.openTop();
    const has = async (name: string) => (await category.rowValues()).filter((r) => r.nameJp === name).length;
    const missing = [];
    for (const name of ["最新セット", "スタンダード"]) {
      const n = await has(name);
      if (n > 1) throw new Error(`${seedId}: 最上位の一覧に「${name}」が ${n} 件ある（1件のはず）`);
      if (n === 0) missing.push(name);
    }
    if (missing.length > 0) {
      await uploadCategoryRows(page, missing.map((name) => ({
        nameJp: name, nameEn: name === "最新セット" ? "Latest Set" : "Standard", parentId: "0", frontHide: "0", branchHide: "0",
      })), `${seedId}.csv`, `${seedId} のカテゴリ登録CSV`, issue);
      await category.openTop();
      issue(`最上位に無かった「${missing.join("」「")}」をカテゴリ登録CSVで作った`);
    }
    const ids: Record<string, string> = {};
    for (const name of ["最新セット", "スタンダード"]) {
      ids[name] = await category.idOf(name);
      // 共有の第一階層を使うときは、シード表どおり公開（フロント非表示でない）かを編集画面で確かめる
      await category.openEdit(ids[name]);
      if (await category.frontHide.isChecked()) throw new Error(`${seedId}: 「${name}」（ID ${ids[name]}）がフロント非表示になっている`);
      await category.openTop();
    }
    if (missing.length === 0) issue(`最上位の既存の「最新セット」（ID ${ids["最新セット"]}）・「スタンダード」（ID ${ids["スタンダード"]}）を使った（どちらも公開）`);
    notes.set("〔カテゴリID-F0501-共有A〕", ids["最新セット"]);
    notes.set("〔カテゴリID-F0501-共有B〕", ids["スタンダード"]);
  });
});

defineSeed("S-F05-01-BULK-004", async ({ browser, notes }) => {
  const seedId = "S-F05-01-BULK-004";
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const code = rc(F0501_まとめて買取商品.商品コード);
  const name = rc(F0501_まとめて買取商品.商品名);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const categoryId = await readGoodsRootCategoryId(page);
    await registerGoodsCsv(page, {
      what: `${seedId}: グッズ商品CSV登録`, fileName: `${seedId}-goods.csv`, categoryId,
      lines: [{ code, nameJp: name, nameEn: code, values: { "基準価格": "500", "販売価格": "500", "買取価格": "500" } }],
      onWarning: (w) => issue(`グッズ商品CSV登録の警告「${w}」`),
      uploadWaitMs: 120_000,
    });
    const productId = await openProductEditByCode(page, code);
    const rows = await classRowsFromProductEdit(page, productId);
    if (rows.length !== 1) throw new Error(`${seedId}: 商品ID ${productId} の商品規格一覧の行が ${rows.length} 件（1件のはず）`);
    notes.set("〔商品ID-F0501-004〕", productId);
    notes.set("〔規格ID-F0501-004〕", rows[0].商品規格ID);
    issue(`商品コード ${code}・商品名「${name}」で作った（言語は日本語・公開・基準価格・販売価格・買取価格 500円）。商品規格IDは商品規格一覧の行（${rows[0].言語}・${rows[0].状態}）から読んだ`);
  });
  issue("商品カテゴリ(ID)は最上位カテゴリ「サプライ・グッズ」のID。商品検索インデックスの更新は外部の検索サービスへの送信で手元に無いので行わない（ケースは商品詳細を開くだけ）");
});

/** 親（控えたカテゴリID）を選んだカテゴリ登録画面で「子カテゴリ作成」を押し、振られたIDを返す */
async function 子カテゴリを作る(browser: Browser, seedId: string, defs: { 親: string | "前の行"; 名称: string; 英名: string; 検索パラメータ?: string }[]): Promise<string[]> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const ids: string[] = [];
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const category = new CategoryPage(page);
    for (const d of defs) {
      const parentId = d.親 === "前の行" ? ids[ids.length - 1] : d.親;
      ids.push(await category.createChild(parentId, {
        nameJp: rc(d.名称), nameEn: d.英名, frontHide: false,
        ...(d.検索パラメータ !== undefined ? { searchParameters: d.検索パラメータ } : {}),
      }, issue));
    }
  });
  issue(`作ったカテゴリ: ${defs.map((d, i) => `「${rc(d.名称)}」ID ${ids[i]}`).join("・")}（カテゴリ名(英)は英語名）`);
  return ids;
}

defineSeed("S-F05-01-CATEGORY-019", { needs: ["S-F05-01-CATEGORY-ROOTS"] }, async ({ browser, notes }) => {
  const [a, b] = await 子カテゴリを作る(browser, "S-F05-01-CATEGORY-019", [
    { 親: notes.get("〔カテゴリID-F0501-共有A〕"), 名称: "タルキール：龍嵐録-019", 英名: "Tarkir Dragonstorm 019" },
    { 親: notes.get("〔カテゴリID-F0501-共有B〕"), 名称: "エルドレインの森-019", 英名: "Wilds of Eldraine 019" },
  ]);
  notes.set("〔カテゴリID-F0501-019A〕", a);
  notes.set("〔カテゴリID-F0501-019B〕", b);
});

defineSeed("S-F05-01-CATEGORY-020", { needs: ["S-F05-01-CATEGORY-ROOTS"] }, async ({ browser, notes }) => {
  const [a, b] = await 子カテゴリを作る(browser, "S-F05-01-CATEGORY-020", [
    { 親: notes.get("〔カテゴリID-F0501-共有A〕"), 名称: "タルキール：龍嵐録 ブースター・ファン-020", 英名: "Tarkir Dragonstorm Booster Fun 020" },
    { 親: "前の行", 名称: "神話レア＆レア-020", 英名: "Mythic and Rare 020", 検索パラメータ: "rarity[0]=4&rarity[1]=3" },
  ]);
  notes.set("〔カテゴリID-F0501-020A〕", a);
  notes.set("〔カテゴリID-F0501-020B〕", b);
});

/** 044〜046: 「セットF0501-0NN-A」を最新セットの下に、「レアリティF0501-0NN-B」をその下に（検索条件 rarity[0]=4） */
async function セットとレアリティ(browser: Browser, seedId: string, latestSetId: string, no: string): Promise<void> {
  await 子カテゴリを作る(browser, seedId, [
    { 親: latestSetId, 名称: `セットF0501-${no}-A`, 英名: `Set F0501 ${no} A` },
    { 親: "前の行", 名称: `レアリティF0501-${no}-B`, 英名: `Rarity F0501 ${no} B`, 検索パラメータ: "rarity[0]=4" },
  ]);
}
defineSeed("S-F05-01-CATLINK-044", { needs: ["S-F05-01-CATEGORY-ROOTS"] },
  ({ browser, notes }) => セットとレアリティ(browser, "S-F05-01-CATLINK-044", notes.get("〔カテゴリID-F0501-共有A〕"), "044"));
defineSeed("S-F05-01-CATSORT-045", { needs: ["S-F05-01-CATEGORY-ROOTS"] },
  ({ browser, notes }) => セットとレアリティ(browser, "S-F05-01-CATSORT-045", notes.get("〔カテゴリID-F0501-共有A〕"), "045"));
defineSeed("S-F05-01-BANNER-046", { needs: ["S-F05-01-CATEGORY-ROOTS"] },
  ({ browser, notes }) => セットとレアリティ(browser, "S-F05-01-BANNER-046", notes.get("〔カテゴリID-F0501-共有A〕"), "046"));
