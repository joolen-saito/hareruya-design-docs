/**
 * F01-01 本店ECTOP（2026-11-16 に書いた、見送っていたケース: アイテムを探す欄のカテゴリ・カードセットのリンク 045・046、
 * カテゴリ一覧のツリー 047、神話レア・レアの検索パラメータ 048）。正本: cases/F01-01_test_cases.tsv
 * 前提は seeds/f01-01-z.ts（カテゴリ・カードセット・商品）・seeds/f01-01-x.ts（本店TOPの静的コンテンツ）。
 * 045・046 は本店TOPのレイアウト（共有）にリンクのブロックを置くので、ケースの終わりに必ず元へ戻す（lib/shared_restore.ts）。1本だけで流す（config/solo_cases.tsv）。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { FrontCategoryListMore } from "../../pages/front/f03_04_category_more";
import { 入口 } from "../../pages/front/f03_04_category_list";
import { FrontProductList } from "../../pages/front/f03_01_product_list";
import { カテゴリリンクのブロックを置く, リンクの枠, レアリティの値, 作ったID, 名前 } from "../../seeds/f01-01-z";
import "../../seeds/f01-01-x";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 読みやすいURL = (u: string) => decodeURIComponent(u);

// ===========================================================================
// 045・046 アイテムを探す欄のカテゴリ・カードセットのリンク
// ===========================================================================

function リンクを押す(link: "#f0101-e2e-link-cate" | "#f0101-e2e-link-set", 表示: string, 期待のURL: () => string) {
  return async ({ page, browser, step, expected }: CaseCtx): Promise<void> => {
    const notes: string[] = [];
    await カテゴリリンクのブロックを置く(browser, "アイテムを探す欄のリンクの配置", (m) => notes.push(m));
    note(`${notes.join("。")}。シード表の③「商品を登録する」「リンクを配置する」の画面操作は、グッズ商品CSVの取込とレイアウト管理のブロックの配置で行った`);
    const list = new FrontCategoryListMore(page);
    const plist = new FrontProductList(page);
    let 遷移後 = "";
    let 一覧が出た = false;
    let パンくず = "";
    await step(1, async () => { expect(await list.ECTOPを開く(入口.本店), "本店ECTOPの応答").toBeLessThan(400); });
    await step(2, async () => {
      const a = page.locator(`#${リンクの枠} ${link}`);
      await a.scrollIntoViewIfNeeded();
      await expect(a, `アイテムを探す欄の「${表示}」のリンク`).toHaveCount(1);
      await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), a.click({ timeout: 30_000, noWaitAfter: true })]);
      await page.waitForLoadState("load");
      await plist.結果を待つ().catch(() => undefined);
      遷移後 = 読みやすいURL(page.url());
      一覧が出た = (await plist.結果領域.count()) > 0;
      パンくず = await plist.パンくずの文();
    });
    note("商品一覧の商品は検索サービスの索引から出るので、遷移先の画面（商品一覧）と、アドレスの絞り込みの条件で確かめた（正本の期待結果も、絞り込まれた商品一覧画面へ遷移することだけ）");
    await expected(async () => {
      expect.soft(一覧が出た, "商品一覧画面へ遷移した").toBe(true);
      expect.soft(遷移後, `${表示}で絞り込む条件がアドレスにある`).toContain(期待のURL());
      if (link === "#f0101-e2e-link-cate") expect.soft(パンくず, "パンくずにテストカテゴリAが出る").toContain(名前.テストカテゴリA);
    });
  };
}

caseTest("IT-F01-01-045", リンクを押す("#f0101-e2e-link-cate", "テストカテゴリA", () => `/products/search/cate/${作ったID.テストカテゴリA}`));
caseTest("IT-F01-01-046", リンクを押す("#f0101-e2e-link-set", "テストセットA", () => `cardset=${作ったID.テストセットA}`));

// ===========================================================================
// 047 カテゴリ一覧のツリー
// ===========================================================================

caseTest("IT-F01-01-047", async ({ page, step, expected }) => {
  const list = new FrontCategoryListMore(page);
  let 最新セット枠: string[] = [];
  let その他枠: string[] = [];
  let 子: string[] = [];
  await step(1, async () => { expect(await list.ECTOPを開く(入口.本店), "本店ECTOPの応答").toBeLessThan(400); });
  await step(2, async () => {
    最新セット枠 = await list.枠の名称("latest-set");
    その他枠 = await list.枠の名称("others");
    await list.展開する(名前.その他);
    子 = await list.子の名称Of(list.第一階層の子の枠(名前.その他));
  });
  note("カテゴリ一覧は「最新セット」「フォーマット別」「その他」の3つの枠。第一階層が「最新セット」のカテゴリは枠の見出しで、その子カテゴリが「最新セット」の枠に並ぶ。第一階層が「最新セット」でないカテゴリ（E2E が作った「その他」）は「その他」の枠に並び、押すと子カテゴリが展開する");
  await expected(async () => {
    expect.soft(最新セット枠, "第一階層が「最新セット」のカテゴリの子が「最新セット」の枠に表示される").toContain(名前.最新子);
    expect.soft(最新セット枠, "第一階層が「最新セット」以外のカテゴリは「最新セット」の枠に並ばない").not.toContain(名前.その他);
    expect.soft(その他枠, "第一階層が「最新セット」以外のカテゴリは「その他」の枠に並ぶ").toContain(名前.その他);
    expect.soft(その他枠, "「最新セット」のカテゴリの子は「その他」の枠に並ばない").not.toContain(名前.最新子);
    expect.soft(子, "「その他」の下に登録した親子関係の子カテゴリがツリーで表示される").toEqual(expect.arrayContaining([名前.テストカテゴリA, 名前.神話レア, 名前.レア]));
  });
});

// ===========================================================================
// 048 神話レア・レアの検索パラメータ
// ===========================================================================

caseTest("IT-F01-01-048", async ({ page, step, expected }) => {
  const list = new FrontCategoryListMore(page);
  const plist = new FrontProductList(page);
  let 遷移後 = "";
  let 変更後 = "";
  const レアリティ = (u: string): string[] => [...new URL(u).searchParams.entries()].filter(([k]) => k.startsWith("rarity")).map(([, v]) => v);
  await step(1, async () => {
    expect(await list.ECTOPを開く(入口.本店), "本店ECTOPの応答").toBeLessThan(400);
    await list.展開する(名前.その他);
    await list.子のリンクを押す(list.第一階層の子の枠(名前.その他), 名前.神話レア);
  });
  await step(2, async () => { await plist.結果を待つ(); 遷移後 = page.url(); });
  await step(3, async () => {
    await plist.絞り込みを押す(plist.絞り込みボタン("rarity", "レア"));
    変更後 = page.url();
  });
  note(`シード表の検索値「MR」「R」は、画面の検索の値（レアリティの番号。神話レア=${レアリティの値.神話レア}・レア=${レアリティの値.レア}）に読み替えた。手順1のカテゴリ一覧は、「その他」を展開して子の「神話レア」を押した。商品一覧画面の「レア」はレアリティの絞り込みのボタン`);
  await expected(async () => {
    expect.soft(読みやすいURL(遷移後), "商品一覧画面のアドレスが、神話レアのカテゴリの親のカテゴリを含む").toContain(`/products/search/cate/${作ったID.その他}`);
    expect.soft(レアリティ(遷移後), "神話レアに設定された検索パラメータ（レアリティ）を含む商品一覧画面へ遷移した").toEqual([レアリティの値.神話レア]);
    expect.soft(レアリティ(変更後), "遷移後にレアリティを「レア」へ変更できた").toEqual([レアリティの値.レア]);
  });
});
