/**
 * メンバー管理一覧が開くまでの時間を1回だけ測る（判断待ち28番の確かめ。2026-12-07）。画面を開いて読むだけで、何も書き換えない。
 * 一覧は全員を1ページに出す作りで、E2E のメンバー（約5,900人）は、ほかの行から参照されていてアプリの削除では消せない。
 * 時間をかければ開くなら、M11-01 のテストの待ち時間を延ばして流せる。
 * 流し方（e2e/ で）: npx playwright test -c tools/maint/playwright.config.ts tools/maint/measure_member_list.maint.ts
 */
import { test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { adminUrl, withAdminSession } from "../../lib/session";

test("メンバー管理一覧が開くまでの時間を測る", async ({ browser }) => {
  test.setTimeout(660_000);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const t0 = Date.now();
    let status = 0;
    try {
      const res = await page.goto(adminUrl("/setting/system/member"), { waitUntil: "domcontentloaded", timeout: 600_000 });
      status = res?.status() ?? 0;
      const rows = await page.locator("table tbody tr").count();
      console.log(`開いた\t応答 ${status}\t${Math.round((Date.now() - t0) / 1000)}秒\t表の行 ${rows}`);
    } catch (e) {
      console.log(`開けなかった\t${Math.round((Date.now() - t0) / 1000)}秒\t${String(e).split("\n")[0].slice(0, 200)}`);
    }
  });
});
