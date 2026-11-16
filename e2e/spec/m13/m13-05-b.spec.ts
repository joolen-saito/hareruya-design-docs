/** M13-05 イベント複製（2026-11-16 追加）。正本: cases/M13-05_test_cases.tsv */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import { M1305_ADMIN } from "../../seeds/m13-05";
import "../../seeds/m13-05-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M13-05-011", async ({ page, step, expected }) => {
  await loginAdmin(page, M1305_ADMIN);
  let 応答 = 0;
  await step(1, async () => {
    note("イベントID 1305 の複製新規画面のアドレス（/event/1305/copy）のイベントIDを 999999 に置き換えたアドレスを開いた");
    const res = await page.goto(adminUrl("/event/999999/copy"));
    await page.waitForLoadState("load");
    応答 = res?.status() ?? 0;
  });
  await expected(async () => {
    expect.soft(応答, "HTTPステータス").toBe(404);
  });
});
