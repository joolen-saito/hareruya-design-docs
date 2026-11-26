/**
 * M15-05 デッキ編集の続き（2026-11-26。一度見送ったケースの見直しで実装した分）。正本: cases/M15-05_test_cases.tsv
 * 124: プレイヤー検索のポップアップ（200件・1ページ10件）を最終ページまで順に開き、プレイヤーIDに重複も欠落もないこと。前提は seeds/m15-05-big.ts。
 * 125（店舗のイベント200件）は実装しない: 検索結果をその店舗の全イベントに絞るため専用の店舗が要り、店舗は作れない（依頼者 2026-11-15）。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { デッキ一覧 } from "../../pages/admin/m15_deck";
import { M1505_ADMIN } from "../../seeds/m15-05";
import { 足したプレイヤーID, プレイヤー名124 } from "../../seeds/m15-05-big";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M15-05-124", async ({ page, step, expected }) => {
  test.setTimeout(1_800_000);
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(90_000);
  await loginAdmin(page, M1505_ADMIN);
  const l = new デッキ一覧(page);
  const modal = page.locator("#searchPlayerModal");
  const 結果 = modal.locator("#player_search_results");
  const 表示したID: string[] = [];
  let ページ数 = 0;
  await step(1, async () => { await l.開く(); });
  await step(2, async () => { await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), l.新規登録.click({ noWaitAfter: true })]); });
  await step(3, async () => {
    await page.locator('[data-bs-target="#searchPlayerModal"]').click();
    await expect(modal, "プレイヤー検索のポップアップ").toBeVisible();
  });
  await step(4, async () => {
    await modal.locator("#player_search_word").fill(プレイヤー名124());
    await modal.locator("#btn_search_player").click();
    await expect(結果.locator("tbody tr").first(), "検索結果の最初の行").toBeVisible({ timeout: 60_000 });
    note(`検索語は、実行の印つきの「${プレイヤー名124()}」`);
  });
  await step(5, async () => {
    const 現在 = async () => (await 結果.locator(".pagination .page-item.active").innerText().catch(() => "1")).trim();
    for (let guard = 0; guard < 100; guard++) {
      const ids = (await 結果.locator("tbody tr td:first-child").allInnerTexts()).map((t) => t.trim());
      表示したID.push(...ids);
      ページ数++;
      const 次 = 結果.locator(".pagination .page-item:not(.disabled) a.player-page", { hasText: /^次へ$/ });
      if ((await 次.count()) === 0) break;
      const 前のページ = await 現在();
      await 次.click();
      await expect.poll(async () => 現在(), { message: `${前のページ}ページ目の次のページへ移る`, timeout: 30_000 }).not.toBe(前のページ);
    }
    note(`1ページ目から最終ページまで ${ページ数} ページ開いた。表示された行 ${表示したID.length} 件`);
  });
  await expected(async () => {
    const 期待 = 足したプレイヤーID();
    expect.soft(ページ数, "開いたページの数（1ページ10件で20ページ）").toBe(20);
    expect.soft(表示したID.length, "表示されたプレイヤーIDの数").toBe(200);
    expect.soft(new Set(表示したID).size, "表示されたプレイヤーIDの数（重複を除く）").toBe(200);
    expect.soft(期待.filter((id) => !表示したID.includes(id)).length, "足したプレイヤーIDのうち、表示されなかった番号の数（欠落）").toBe(0);
    expect.soft(表示したID.filter((id) => !期待.includes(id)).length, "足していないプレイヤーIDの表示の数").toBe(0);
  });
});
