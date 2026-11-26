/**
 * F05-04 ネット買取商品詳細（DB での準備が要るケース）。正本: cases/F05-04_test_cases.tsv
 * 実装: 017（本店ECの1週間販売数 3 を、画面で作った印つきの商品の規格に DB で足し、ケースの終わりに消す）。
 * 実装（2026-11-26）: 044〜046（旧商品コードの入口は移行前の実装の転送の入口。アプリに入口が無ければ不合格になる）。
 * 見送り: 056（販促バナーの中身と置き場が正本・アプリから決まらない）。
 */
import { Page } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { NetBuyDetailPage } from "../../pages/front/f05_04_net_detail";
import "../../seeds/f05-04-x";
import { BASE_URL } from "../../config/env";
import { rc } from "../../lib/run_marker";
import { 旧コードF0504 } from "../../seeds/f05-04-x";
import { test } from "@playwright/test";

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
    expect(await d.文の数("週間販売数"), "「週間販売数」の表示の数").toBe(0);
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
