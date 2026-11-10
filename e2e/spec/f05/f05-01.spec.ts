/**
 * F05-01 ネット買取トップページ（フロント）。正本: cases/F05-01_test_cases.tsv
 *
 * 実装したのは、画面だけで準備できる 001・002・003・004・019・020・021・044・045・046 だけ。
 * ほかのケースは、使用シード S-F05-01-TAGS がタグID 1000・5・633〜638 のタグそのものを DB へ直接設定する作り方なので実装しない
 * （手元の DB にこれらのタグは無い）。028・053 は、手順でも DB の商品名を書き換える。
 */
import { test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { expect, caseTest } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { withAdminSession } from "../../lib/session";
import { まとめて買取商品IDを設定する } from "../../pages/admin/f05_01_setup";
import { BranchTopPage } from "../../pages/front/f01_02_branch";
import { 入口 } from "../../pages/front/f03_04_category_list";
import { PurchaseTopPage, ツリーの項目 } from "../../pages/front/f05_01_purchase_top";
import { F0501_まとめて買取商品 } from "../../seeds/f05-01";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** ネット買取トップページのアドレス（/ja/purchase。末尾の / は問わない） */
const ネット買取トップ = /^\/ja\/purchase\/?$/;

caseTest("IT-F05-01-001", async ({ page, step, expected }) => {
  const top = new BranchTopPage(page);
  const purchase = new PurchaseTopPage(page);
  note("事前準備の支店は、手元に既にある公開の支店「トーナメントセンター 大阪」（支店URL osaka）を使った（正本は支店を定めない）");
  let 数 = 0;
  await step(1, async () => {
    expect(await top.open("osaka"), "支店ECTOPの応答").toBeLessThan(400);
    await top.開いている();
    数 = await top.link("高額買取はこちら").count();
  });
  await step(2, async () => {
    if (数 === 0) note("支店ECTOPに「高額買取はこちら」のリンクが無い");
    await purchase.押して移る(top.link("高額買取はこちら").first());
  });
  await expected(async () => {
    const u = new URL(page.url());
    expect.soft(u.pathname, "移った先のアドレス（ネット買取トップページ）").toMatch(ネット買取トップ);
    expect.soft(u.search, "移った先のアドレスに検索条件・絞り込み条件が付いていない").toBe("");
    await expect.soft(purchase.画面の印, "ネット買取トップページの画面").toHaveCount(1);
  });
});

caseTest("IT-F05-01-002", async ({ page, step, expected }) => {
  const purchase = new PurchaseTopPage(page);
  note("設計書の画面項目「買取方法・流れ」は、画面の先頭の買取トップバナー（ネット買取・店頭買取の2枚のリンク）と読んだ");
  await step(1, async () => {
    expect(await purchase.開く(), "ネット買取トップページの応答").toBeLessThan(400);
    await expect(purchase.画面の印, "ネット買取トップページの画面").toHaveCount(1);
  });
  await step(2, async () => { await purchase.押して移る(purchase.買取方法流れのネット買取リンク.first()); });
  await expected(async () => {
    expect(page.url(), "ブラウザのアドレス").toContain("user_data/purchase_net");
  });
});

caseTest("IT-F05-01-003", async ({ page, step, expected }) => {
  const purchase = new PurchaseTopPage(page);
  await step(1, async () => {
    expect(await purchase.開く(), "ネット買取トップページの応答").toBeLessThan(400);
    await expect(purchase.画面の印, "ネット買取トップページの画面").toHaveCount(1);
  });
  await step(2, async () => { await purchase.押して移る(purchase.買取スタイルの店頭買取リンク.first()); });
  await expected(async () => {
    expect(page.url(), "ブラウザのアドレス").toContain("user_data/purchase_store");
  });
});

caseTest("IT-F05-01-004", async ({ page, browser, notes, step, expected }) => {
  const purchase = new PurchaseTopPage(page);
  const 商品ID = notes.get("〔商品ID-F0501-004〕");
  // 事前準備②: 開始時にまとめて買取商品IDを設定する（S-F05-01-BULK-SETTING）
  await withAdminSession(browser, SETUP_ADMIN, async (admin) => {
    for (const w of await まとめて買取商品IDを設定する(admin, 商品ID)) note(`まとめて買取商品IDの登録の警告「${w}」`);
  });
  note(`事前準備: 追加システム設定のまとめて買取商品IDを ${商品ID} にした（元に戻さない。シード表に戻す操作が無い）`);
  await step(1, async () => {
    expect(await purchase.開く(), "ネット買取トップページの応答").toBeLessThan(400);
    await expect(purchase.画面の印, "ネット買取トップページの画面").toHaveCount(1);
  });
  await step(2, async () => { await purchase.押して移る(purchase.まとめて買取リンク.first()); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "移った先のアドレス（まとめて買取商品の買取商品詳細）").toBe(`/ja/purchase/detail/${商品ID}`);
    await expect.soft(purchase.買取商品詳細の商品名, "買取商品詳細の商品名").toHaveText(rc(F0501_まとめて買取商品.商品名));
  });
});

caseTest("IT-F05-01-019", async ({ page, step, expected, capture }) => {
  const purchase = new PurchaseTopPage(page);
  const 最新セットの下 = rc("タルキール：龍嵐録-019");
  const スタンダードの下 = rc("エルドレインの森-019");
  let 最新セットの枠: string[] = [];
  let スタンダードの子: string[] = [];
  let フォーマットの枠: string[] = [];
  await step(1, async () => {
    expect(await purchase.開く(), "ネット買取トップページの応答").toBeLessThan(400);
    await purchase.カテゴリの描画を待つ();
  });
  await step(2, async () => {
    最新セットの枠 = await purchase.枠の第一階層の名称("latest-set");
    フォーマットの枠 = await purchase.枠の第一階層の名称("formats");
    await purchase.カテゴリ.展開する("スタンダード");
    スタンダードの子 = await purchase.カテゴリ.子の名称("スタンダード");
    await capture("「スタンダード」を展開したカテゴリ一覧");
  });
  await expected(async () => {
    expect.soft(最新セットの枠, "最新セットのツリーに「タルキール：龍嵐録-019」が表示される").toContain(最新セットの下);
    expect.soft(最新セットの枠, "最新セットのツリーに「エルドレインの森-019」が表示されない").not.toContain(スタンダードの下);
    expect.soft(フォーマットの枠, "最新セットと分けたツリー（フォーマット別）に「スタンダード」が表示される").toContain("スタンダード");
    expect.soft(スタンダードの子, "「スタンダード」の下に「エルドレインの森-019」が表示される").toContain(スタンダードの下);
  });
});

caseTest("IT-F05-01-020", async ({ page, notes, step, expected, capture }) => {
  const purchase = new PurchaseTopPage(page);
  const 親 = rc("タルキール：龍嵐録 ブースター・ファン-020");
  const 子 = rc("神話レア＆レア-020");
  const 親のID = notes.get("〔カテゴリID-F0501-020A〕");
  let 子の名称: string[] = [];
  let href = "";
  await step(1, async () => {
    expect(await purchase.開く(), "ネット買取トップページの応答").toBeLessThan(400);
    await purchase.カテゴリの描画を待つ();
  });
  await step(2, async () => {
    await purchase.カテゴリ.展開する(親);
    子の名称 = await purchase.カテゴリ.子の名称(親);
    await capture("「タルキール：龍嵐録 ブースター・ファン-020」を展開したカテゴリ一覧");
  });
  await step(3, async () => {
    const link = purchase.子カテゴリのリンク(親, 子);
    await expect(link, "「神話レア＆レア-020」のリンク").toHaveCount(1);
    href = (await link.getAttribute("href")) ?? "";
    note(`「神話レア＆レア-020」のリンク先: ${decodeURIComponent(href)}`);
  });
  await expected(async () => {
    expect.soft(子の名称, "親カテゴリの下に「神話レア＆レア-020」が表示される").toContain(子);
    const u = new URL(href || "about:blank", page.url());
    expect.soft(decodeURIComponent(u.pathname + u.search), "リンク先に親カテゴリIDが含まれる").toMatch(new RegExp(`[/=]${親のID}(?:[/&?]|$)`));
    expect.soft(u.searchParams.getAll("rarity[0]"), "リンク先の検索パラメータ rarity[0]").toEqual(["4"]);
    expect.soft(u.searchParams.getAll("rarity[1]"), "リンク先の検索パラメータ rarity[1]").toEqual(["3"]);
  });
});

caseTest("IT-F05-01-021", async ({ page, step, expected }) => {
  const purchase = new PurchaseTopPage(page);
  note("ツリーの構成と表示項目は、3つの枠（最新セット・フォーマット別・その他）ごとの第一階層の名称と画像の有無、展開した子の名称と画像の有無で比べた（リンク先は販売側と買取側で違う作りなので比べない）");
  let 販売側: Record<string, ツリーの項目[]> = {};
  let 買取側: Record<string, ツリーの項目[]> = {};
  await step(1, async () => {
    expect(await purchase.カテゴリ.ECTOPを開く(入口.本店), "本店ECTOPの応答").toBeLessThan(400);
    販売側 = await purchase.ツリーの構成();
  });
  await step(2, async () => {
    expect(await purchase.開く(), "ネット買取トップページの応答").toBeLessThan(400);
    await purchase.カテゴリの描画を待つ();
    買取側 = await purchase.ツリーの構成();
  });
  await expected(async () => {
    for (const [枠, 名] of [["latest-set", "最新セット"], ["formats", "フォーマット別"], ["others", "その他"]] as const) {
      expect.soft(販売側[枠]?.length ?? 0, `ECTOPの「${名}」の枠の第一階層の数（比べる対象がある）`).toBeGreaterThan(0);
      expect.soft(買取側[枠], `ネット買取トップページの「${名}」の枠のツリーの構成と表示項目が、ECTOPと同じ`).toEqual(販売側[枠]);
    }
  });
});

caseTest("IT-F05-01-044", async ({ page, step, expected }) => {
  const purchase = new PurchaseTopPage(page);
  const 親 = rc("セットF0501-044-A");
  const 子 = rc("レアリティF0501-044-B");
  await step(1, async () => {
    expect(await purchase.開く(), "ネット買取トップページの応答").toBeLessThan(400);
    await purchase.カテゴリの描画を待つ();
  });
  await step(2, async () => {
    await purchase.カテゴリ.展開する(親);
    await expect(purchase.子カテゴリのリンク(親, 子), "「セットF0501-044-A」の下の「レアリティF0501-044-B」").toHaveCount(1);
  });
  await step(3, async () => { await purchase.押して移る(purchase.子カテゴリのリンク(親, 子)); });
  await expected(async () => {
    const path = new URL(page.url()).pathname;
    await expect.soft(purchase.ネット買取商品一覧の印, "ネット買取商品一覧の画面").toHaveCount(1);
    expect.soft(path, "移った先のアドレスがネット買取商品一覧").toContain("/purchase/search");
    await expect.soft(purchase.販売側の商品一覧の印, "販売側の商品一覧の画面ではない").toHaveCount(0);
    expect.soft(path, "移った先のアドレスが販売側の商品一覧でない").not.toContain("/products/search");
  });
});

caseTest("IT-F05-01-045", async ({ page, step, expected }) => {
  const purchase = new PurchaseTopPage(page);
  const 親 = rc("セットF0501-045-A");
  const 子 = rc("レアリティF0501-045-B");
  let href = "";
  await step(1, async () => {
    expect(await purchase.開く(), "ネット買取トップページの応答").toBeLessThan(400);
    await purchase.カテゴリの描画を待つ();
  });
  await step(2, async () => {
    await purchase.カテゴリ.展開する(親);
    await expect(purchase.子カテゴリのリンク(親, 子), "「セットF0501-045-A」の下の「レアリティF0501-045-B」").toHaveCount(1);
  });
  await step(3, async () => {
    href = (await purchase.子カテゴリのリンク(親, 子).getAttribute("href")) ?? "";
    note(`「レアリティF0501-045-B」のリンク先: ${decodeURIComponent(href)}`);
  });
  await expected(async () => {
    const u = new URL(href || "about:blank", page.url());
    note("並び順の指定は、アドレスの中の並び順を指定する項目と読んだ");
    expect.soft([...u.searchParams.keys()].filter((k) => /orderby|sort/i.test(k)), "リンク先のアドレスにある並び順の指定").toEqual([]);
    expect.soft(u.searchParams.getAll("rarity[0]"), "リンク先の検索パラメータ rarity[0]").toEqual(["4"]);
  });
});

caseTest("IT-F05-01-046", async ({ page, step, expected, capture }) => {
  const purchase = new PurchaseTopPage(page);
  const セット = rc("セットF0501-046-A");
  let 最新セットの枠: string[] = [];
  let 販促: string[] = [];
  await step(1, async () => {
    expect(await purchase.開く(), "ネット買取トップページの応答").toBeLessThan(400);
    await purchase.カテゴリの描画を待つ();
  });
  await step(2, async () => {
    最新セットの枠 = await purchase.枠の第一階層の名称("latest-set");
    await purchase.カテゴリ一覧の区画.first().scrollIntoViewIfNeeded();
    販促 = await purchase.販促バナーらしき表示();
    await capture("カテゴリ一覧とその周辺");
  });
  await expected(async () => {
    note("販促バナーは、カテゴリ一覧の区画とその前後の区画にある、決済・受取・発送・ポイントを表す文字（文と画像の代替の文）で数えた");
    expect.soft(最新セットの枠, "カテゴリ一覧が描かれている（最新セットのツリーに「セットF0501-046-A」）").toContain(セット);
    expect.soft(販促, "カテゴリ一覧とその周辺の、決済・受取・発送・ポイントの販促バナー").toEqual([]);
  });
});
