/** M14-09 フォーマット一覧の 002（12件がページ送りなしで1画面に出る。2026-11-16 追加）。正本: cases/M14-09_test_cases.tsv */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { FormatListPage } from "../../pages/admin/m14_09_format_list";
import { M1409_ADMIN } from "../../seeds/m14-09";
import { 十二件 } from "../../seeds/m14-09-c";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M14-09-002", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1409_ADMIN);
  notes.get("〔フォーマットID-M1409-002A〕"); notes.get("〔フォーマットID-M1409-002L〕");
  const L = new FormatListPage(page);
  let 名: string[] = [], ページ送り = -1;
  await step(1, async () => { await L.open(); });
  await step(2, async () => {
    note("一覧には共有のほかのフォーマットも並ぶ（「この12件だけ」は読み替え）。試験の12件は実行の印つきの名前で探した");
    名 = (await L.行()).map((r) => r.フォーマット名);
    ページ送り = await page.locator(".c-primaryCol .pagination, .c-primaryCol #pagination_wrap").count();
  });
  await expected(async () => {
    const 見つかった = 十二件.filter((n) => 名.includes(`${n.日} / ${n.英}`));
    expect.soft(見つかった.length, "1画面に表示された試験の12件のフォーマットの数").toBe(12);
    expect.soft(ページ送り, "ページ送りの操作部の数").toBe(0);
  });
});
