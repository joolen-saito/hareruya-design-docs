/**
 * M14-03 カード削除（2026-11-16 追加）。正本: cases/M14-03_test_cases.tsv
 * 実装: 007（別のブラウザで先に消されたカードの一括削除）。
 * 実装しない: 002（デッキ・フォーマット・アーキタイプを共有に足す）・003・004（カード詳細に紐づく商品・論理削除済みの商品を作る部品が要る）。後回し。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { BASE_URL } from "../../config/env";
import { hideDebugToolbar, loginAdmin } from "../../lib/session";
import { CardListPage } from "../../pages/admin/m14_03_card_list";
import { M1403FG_ADMIN, 検索語 } from "../../seeds/m14-03";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M14-03-007", async ({ page, browser, notes, step, expected, capture }) => {
  const a = notes.get("〔カードID-M1403-007A〕"); notes.get("〔カードID-M1403-007B〕");
  await loginAdmin(page, M1403FG_ADMIN);
  const A = new CardListPage(page);
  let 件数A = 0, 応答 = 0;
  await step(1, async () => {
    note(`検索語は「M1403-FG007」に実行の印を付けた値（${検索語("007")}）。ブラウザAはケースの画面、ブラウザBは別のブラウザの文脈で同じ管理者がログインした画面`);
    await A.開く();
    await A.検索する(検索語("007"));
    件数A = (await A.結果のカードID()).length;
    expect(件数A, "ブラウザAの検索結果の件数").toBe(2);
  });
  await step(2, async () => {
    const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
    try {
      await hideDebugToolbar(ctx);
      const pb = await ctx.newPage();
      await loginAdmin(pb, M1403FG_ADMIN);
      const B = new CardListPage(pb);
      await B.開く();
      await B.検索する(検索語("007"));
      await B.行から削除する(a);
      await B.検索する(検索語("007"));
      expect(await B.結果のカードID(), "ブラウザBで削除したあとの検索結果").not.toContain(a);
    } finally { await ctx.close(); }
  });
  await step(3, async () => { await A.選ぶ(a); });
  await step(4, async () => { await A.一括削除を押す(); await capture("一括削除の確認"); });
  await step(5, async () => { const r = await A.確認で削除する(); 応答 = r?.status() ?? 0; });
  await expected(async () => {
    expect.soft(応答, "ブラウザAの一括削除の応答のHTTPステータス").toBe(404);
  });
});
