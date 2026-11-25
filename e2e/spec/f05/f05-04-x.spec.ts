/**
 * F05-04 ネット買取商品詳細（DB での準備が要るケース）。正本: cases/F05-04_test_cases.tsv
 * 実装: 017（本店ECの1週間販売数 3 を、画面で作った印つきの商品の規格に DB で足し、ケースの終わりに消す）。
 * 見送り: 044〜046（アプリにネット買取商品詳細へ旧商品コードから入る入口が無い）。2026-11-16 に書いた: 056（販促バナーはカテゴリの埋め込みHTMLで表す）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { NetBuyDetailPage, カテゴリ一覧の描画を待つ } from "../../pages/front/f05_04_net_detail";
import { バナーのカテゴリ, 販促バナー } from "../../seeds/f05-04-x";
import { 商品の本店ECの1週間販売数 } from "../../db/f05_04_x";
import { FrontProductList } from "../../pages/front/f03_01_product_list";
import "../../seeds/f05-04-x";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

async function 詳細を開く(page: Page, 商品ID: string): Promise<NetBuyDetailPage> {
  const d = new NetBuyDetailPage(page);
  const status = await d.開く(商品ID);
  expect(status, `商品ID ${商品ID} のネット買取商品詳細の応答`).toBeLessThan(400);
  await expect(d.商品名, "ネット買取商品詳細の商品名の見出し").toBeVisible();
  return d;
}

caseTest("IT-F05-04-017", async ({ page, notes, step, expected }) => {
  let d!: NetBuyDetailPage;
  await step(1, async () => { d = await 詳細を開く(page, notes.get("〔商品ID-F0504-017〕")); await expect(d.カード説明, "カード説明の領域（読み込みの済んだ画面）").toBeVisible(); });
  await expected(async () => {
    // 前提（本店ECの1週間販売数=3）が満たされていたことを、シードが入れた値として記録に出す
    const 販売数 = 商品の本店ECの1週間販売数(notes.get("〔商品ID-F0504-017〕"));
    note(`前提: シードがこの商品の規格に入れた本店ECの1週間販売数は ${販売数 ?? "（行なし）"}（シード表どおり 3）。販売側の商品詳細ならこの数が「週間販売数」として出る前提で、ネット買取側の詳細には出ない`);
    expect.soft(販売数, "前提: 商品の本店ECの1週間販売数（シードが入れた値）").toBe(3);
    expect(await d.文の数("週間販売数"), "「週間販売数」の表示の数").toBe(0);
  });
});

// ---- 056（販売側の商品一覧にだけ販促バナーが出て、ネット買取商品詳細のカテゴリ一覧には出ない） ----
caseTest("IT-F05-04-056", async ({ page, notes, step, expected }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  const 一覧 = new FrontProductList(page);
  let 販売側の文 = "";
  let 買取側のカテゴリ一覧の文 = "";
  let 買取側の全体の文 = "";
  await step(1, async () => {
    expect(await 一覧.openCategory("/ja", バナーのカテゴリ.id), "販売側の商品一覧の応答").toBeLessThan(400);
    await 一覧.結果を待つ().catch(() => undefined);
    販売側の文 = ((await 一覧.パンくず下のバナー.first().innerText().catch(() => "")) ?? "").replace(/\s+/g, " ");
  });
  await step(2, async () => {
    const d = await 詳細を開く(page, notes.get("〔商品ID-F0504-056〕"));
    await カテゴリ一覧の描画を待つ(page);
    買取側のカテゴリ一覧の文 = ((await d.カテゴリ一覧.innerText().catch(() => "")) ?? "").replace(/\s+/g, " ");
    買取側の全体の文 = ((await page.locator("body").innerText()) ?? "").replace(/\s+/g, " ");
  });
  note("販促バナーは、カテゴリの埋め込みHTML（決済・受取・発送・ポイントの4つの帯）で表した。シード表の共有カテゴリ「タルキール：龍嵐録」は、実行の印つきの別のカテゴリで代えた");
  await expected(async () => {
    for (const [名, 文字] of Object.entries(販促バナー)) {
      expect.soft(販売側の文.includes(文字), `販売側の商品一覧に ${名}の販促バナーが表示される`).toBe(true);
      expect.soft(買取側のカテゴリ一覧の文.includes(文字), `ネット買取商品詳細のカテゴリ一覧に ${名}の販促バナーが表示されない`).toBe(false);
      expect.soft(買取側の全体の文.includes(文字), `ネット買取商品詳細の画面のどこにも ${名}の販促バナーが表示されない`).toBe(false);
    }
  });
});
