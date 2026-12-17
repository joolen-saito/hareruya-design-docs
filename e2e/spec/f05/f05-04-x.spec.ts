/**
 * F05-04 ネット買取商品詳細（DB での準備が要るケース）。正本: cases/F05-04_test_cases.tsv
 * 実装: 017（本店ECの1週間販売数 3 を、画面で作った印つきの商品の規格に DB で足し、ケースの終わりに消す）。
 * 2026-11-16 に書いた: 056（販促バナーはカテゴリの埋め込みHTMLで表す）。
 * 実装（2026-11-26）: 044〜046（旧商品コードの入口は移行前の実装の転送の入口。アプリに入口が無ければ不合格になる）。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { NetBuyDetailPage, カテゴリ一覧の描画を待つ } from "../../pages/front/f05_04_net_detail";
import { バナーのカテゴリ, 販促バナー } from "../../seeds/f05-04-x";
import { 商品の本店ECの1週間販売数 } from "../../db/f05_04_x";
import { FrontProductList } from "../../pages/front/f03_01_product_list";
import "../../seeds/f05-04-x";
import { BASE_URL } from "../../config/env";
import { rc } from "../../lib/run_marker";
import { 旧コードF0504 } from "../../seeds/f05-04-x";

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
// ---- 旧商品コードからの転送 ----
// 旧商品コードの入口は、移行前の実装の転送の入口（/ja/purchase/forward/旧商品コード）で開く。

async function 旧コードで開く(page: Page, コード: string): Promise<{ 応答: number; 開いた先: string }> {
  const res = await page.goto(`${BASE_URL}/ja/purchase/forward/${encodeURIComponent(コード)}`, { waitUntil: "load" });
  const u = new URL(page.url());
  test.info().annotations.push({ type: "手順の注記", description: `旧商品コード ${コード}（実行の印つき）を移行前の実装の転送の入口（/ja/purchase/forward/旧商品コード）で開いた: 応答 ${res?.status() ?? 0}・開いた先 ${u.pathname}${u.search}` });
  return { 応答: res?.status() ?? 0, 開いた先: `${u.pathname}${u.search}` };
}

caseTest("IT-F05-04-044", async ({ page, notes, step, expected }) => {
  let r = { 応答: 0, 開いた先: "" };
  await step(1, async () => { r = await 旧コードで開く(page, 旧コードF0504.成功()); });
  await expected(async () => {
    const id = notes.get("〔商品ID-F0504-044〕");
    const u = new URL(page.url());
    expect.soft(r.応答, "開いた先の画面の応答").toBe(200);
    expect.soft(u.pathname, "遷移先はネット買取商品詳細（商品IDを指定）").toMatch(new RegExp(`/purchase/detail/${id}$`));
    expect.soft(u.searchParams.get("lang"), "遷移先の言語の指定（EN）").toBe("EN");
    await expect.soft(page.locator("h1.p-hareruya-product-detail__title-text"), "ネット買取商品詳細の商品名の見出し").toHaveText(rc("F0504-CARD-001-044"));
  });
});

function トップへ(コード: () => string) {
  return async ({ page, step, expected }: import("../../lib/case").CaseCtx): Promise<void> => {
    let r = { 応答: 0, 開いた先: "" };
    await step(1, async () => { r = await 旧コードで開く(page, コード()); });
    await expected(async () => {
      expect.soft(r.応答, "開いた先の画面の応答").toBe(200);
      expect.soft(new URL(page.url()).pathname.replace(/\/+$/, ""), "開いた先はトップページ").toBe("/ja");
    });
  };
}
caseTest("IT-F05-04-045", トップへ(旧コードF0504.対応なし));
caseTest("IT-F05-04-046", トップへ(旧コードF0504.転送先なし));
