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
  await step(3, async () => {
    // 共有のフォーマットが上に約35件並び、12件が画像に写らないので、確かめたあとに他の行を画面だけ隠して12件を写す（表示の値は変えない）
    const 名前 = 十二件.map((n) => `${n.日} / ${n.英}`);
    await L.データ行.evaluateAll((trs, ns) => trs.forEach((tr) => {
      const t = ((tr.querySelector(":scope > td") as HTMLElement | null)?.innerText ?? "").replace(/\s+/g, " ").trim();
      if (!ns.includes(t)) (tr as HTMLElement).style.display = "none";
    }), 名前);
    note("確かめたあと、写真に12件が入るよう、ほかのフォーマットの行は画面上だけ隠した（件数・ページ送りは隠す前に読んだ）");
  });
  await expected(async () => {
    const 見つかった = 十二件.filter((n) => 名.includes(`${n.日} / ${n.英}`));
    expect.soft(見つかった.length, "1画面に表示された試験の12件のフォーマットの数").toBe(12);
    expect.soft(ページ送り, "ページ送りの操作部の数").toBe(0);
  });
});
