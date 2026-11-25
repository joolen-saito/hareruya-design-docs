/** M12-01 日別・月別集計（2026-11-16 追加）。正本: cases/M12-01_test_cases.tsv */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import { SummaryPage } from "../../pages/admin/m12_01_summary";
import { M1201_ADMIN } from "../../seeds/m12-01";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M12-01-022", async ({ page, step, expected }) => {
  await loginAdmin(page, M1201_ADMIN);
  const s = new SummaryPage(page);
  let リンク = -1, ダウンロード = 0, 応答 = 0;
  page.on("download", () => { ダウンロード += 1; });
  await step(1, async () => { await s.open("daily"); });
  await step(2, async () => {
    リンク = await page.locator("#result_list_main__csv_menu").count();
    note(`検索をしていない一覧には「CSVダウンロード」のリンクが表示されない（${リンク}件）。リンクを押す代わりに、リンクの行き先（CSVダウンロードのアドレス）を直接開いた`);
    const res = await page.goto(adminUrl("/analysis/summary/export")).catch(() => null);
    await page.waitForLoadState("load").catch(() => undefined);
    await page.waitForTimeout(1500);
    応答 = res?.status() ?? 0;
  });
  await expected(async () => {
    expect.soft(ダウンロード, "出力されたCSVファイルの数").toBe(0);
    expect.soft(new URL(page.url()).pathname.replace(/\/$/, ""), "遷移先（日別/月別集計 集計一覧表示画面）").toMatch(/\/analysis\/summary\/(daily|monthly)$/);
    await expect.soft(s.検索ボタン, "集計一覧表示画面の検索ボタン").toBeVisible();
    expect.soft(応答, "画面の応答").toBe(200);
  });
});
