/** M13-12 イベント新規申込登録（011・021。2026-11-16 追加）。正本: cases/M13-12_test_cases.tsv */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { EntryNewPage } from "../../pages/admin/m13_12_entry_new";
import { M1312_ADMIN } from "../../seeds/m13-12";
import "../../seeds/m13-12-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M13-12-011", async ({ page, notes, step, expected }) => {
  notes.get("〔プレイヤーID-M1312-011〕");
  await loginAdmin(page, M1312_ADMIN);
  const f = new EntryNewPage(page);
  await f.開く(notes.get("〔イベント日程ID-M1312-011〕"));
  await f.読み込みを待つ();
  await step(1, async () => { await f.ポップアップを開く(); });
  await step(2, async () => {
    note("ほかのデータから検索語を取り除く作業（DB）はしていない。共有のデータに「存在しない検索語ZZZ」を含むものが無いことは、この検索の結果で見る");
    await f.プレイヤーを検索する("存在しない検索語ZZZ");
  });
  await expected(async () => {
    expect.soft(await f.結果の行.count(), "検索結果一覧の行の数").toBe(0);
    await expect.soft(f.結果の一覧, "検索結果一覧").toBeHidden();
    await expect.soft(f.該当なしの案内, "該当データが無い旨の案内").toBeVisible();
  });
});

caseTest("IT-M13-12-021", async ({ page, step, expected }) => {
  await loginAdmin(page, M1312_ADMIN);
  const f = new EntryNewPage(page);
  let 応答 = 0, メッセージ: string[] = [];
  await step(1, async () => {
    const res = await f.開く("1399999");
    応答 = res?.status() ?? 0;
    メッセージ = (await page.locator(".alert-danger, .alert-warning, .alert-success").filter({ hasNotText: "デバッグモードが有効" }).allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  });
  await expected(async () => {
    expect.soft(応答, "HTTPステータス").toBe(404);
    expect.soft(メッセージ, "画面上のメッセージ").toEqual([]);
  });
});
