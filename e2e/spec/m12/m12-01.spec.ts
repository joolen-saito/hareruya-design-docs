/**
 * M12-01 日別・月別集計 集計一覧表示（IT-M12-01-001・006・007・033・034）。ケースの正本: integration_test/casegen/cases/M12-01_test_cases.tsv
 *
 * 実装しないケース（理由）:
 * - 008・013〜018・020・021・031・032・036〜059の全部: 正本の店舗5つ（大阪店・TC東京・休業店など）が要る。店舗は新しく作らない決まり（2026-11-11）で、
 *   共有の店舗の名前・表示順には頼れない。そのうえ集計データは、DBでの受注・買取の登録と日次集計の更新コマンド（アプリのサーバでの実行）、
 *   または他の人の集計行の削除が要り、E2E が作った行だけに絞れない。
 * - 022: 検索を実行する前は画面に CSVダウンロードのリンクが無く、押せない（直接アドレスを要求して代えない）。
 * 検索枠の表示・非表示は、画面の「検索枠表示・非表示」ボタンで検索枠全体（集計タイプ〜店舗の選択）が出入りすることで確かめる。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { SummaryPage } from "../../pages/admin/m12_01_summary";
import { M1201_ADMIN } from "../../seeds/m12-01";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M12-01-001", async ({ page, step, expected }) => {
  await loginAdmin(page, M1201_ADMIN);
  const p = new SummaryPage(page);
  let 文字 = "";
  await step(1, async () => { await p.open("daily"); });
  await step(2, async () => {
    note("集計日(From)・(To)は日付の入力欄、集計対象(通販)・全店舗のチェックは画面のチェック欄、店舗全選択/全解除は画面の「全店舗チェック」で確かめた");
    文字 = await p.検索フォームの文字();
  });
  await expected(async () => {
    expect.soft(await p.集計タイプ.count(), "集計タイプの選択肢の数（日次・月次）").toBe(2);
    expect.soft(await p.集計日From.isVisible(), "集計日(From)が表示されている").toBe(true);
    expect.soft(await p.集計日To.isVisible(), "集計日(To)が表示されている").toBe(true);
    expect.soft(await p.通販.isVisible(), "集計対象(通販)が表示されている").toBe(true);
    expect.soft(文字, "集計対象の「店舗売上」の見出し").toContain("店舗売上");
    expect.soft(await p.店舗全選択.isVisible(), "店舗全選択/全解除が表示されている").toBe(true);
    expect.soft(await p.検索ボタン.isVisible(), "検索ボタンが表示されている").toBe(true);
    expect.soft(await p.検索枠ボタン.isVisible(), "検索枠表示・非表示ボタンが表示されている").toBe(true);
    expect.soft(文字, "利用端末が表示されない").not.toContain("利用端末");
    expect.soft(文字, "表示項目が表示されない（表示項目(注文)・表示項目(詳細)）").not.toContain("表示項目");
  });
});

caseTest("IT-M12-01-006", async ({ page, step, expected }) => {
  await loginAdmin(page, M1201_ADMIN);
  const p = new SummaryPage(page);
  const 表示: boolean[] = [];
  await step(1, async () => { await p.open("daily"); });
  await step(2, async () => { await p.検索枠ボタン.click({ timeout: 20_000 }); await page.waitForTimeout(800); 表示.push(await p.検索枠.isVisible()); });
  await step(3, async () => { await p.検索枠ボタン.click({ timeout: 20_000 }); await page.waitForTimeout(800); 表示.push(await p.検索枠.isVisible()); });
  await expected(async () => {
    expect.soft(表示[0], "1回目の押下のあと、検索枠（識別ID 1〜6）が表示されている").toBe(false);
    expect.soft(表示[1], "2回目の押下のあと、検索枠（識別ID 1〜6）が表示されている").toBe(true);
  });
});

caseTest("IT-M12-01-007", async ({ page, step, expected }) => {
  await loginAdmin(page, M1201_ADMIN);
  const p = new SummaryPage(page);
  let ON: boolean[] = [];
  let OFF: boolean[] = [];
  await step(1, async () => { await p.open("daily"); });
  await step(2, async () => { await p.店舗全選択.setChecked(true, { timeout: 20_000 }); });
  await step(3, async () => { ON = await p.各店舗の状態(); });
  await step(4, async () => { await p.店舗全選択.setChecked(false, { timeout: 20_000 }); });
  await step(5, async () => { OFF = await p.各店舗の状態(); });
  await expected(async () => {
    expect.soft(ON.length, "表示されている店舗の数（1以上）").toBeGreaterThan(0);
    expect.soft(ON.every((c) => c), "チェックON後、表示されている全店舗がチェックONである").toBe(true);
    expect.soft(OFF.length, "チェックOFF後の店舗の数（ONのときと同じ）").toBe(ON.length);
    expect.soft(OFF.every((c) => !c), "チェックOFF後、表示されている全店舗がチェックOFFである").toBe(true);
  });
});

caseTest("IT-M12-01-033", async ({ page, step, expected }) => {
  await loginAdmin(page, M1201_ADMIN);
  const p = new SummaryPage(page);
  let 文字 = "";
  await step(1, async () => { await p.open("monthly"); });
  await step(2, async () => {
    note("集計月(From)・(To)は月（年-月）の入力欄で確かめた");
    文字 = await p.検索フォームの文字();
  });
  await expected(async () => {
    expect.soft(await p.集計タイプ.count(), "集計タイプの選択肢の数（日次・月次）").toBe(2);
    expect.soft(文字, "集計月の見出し").toContain("集計月");
    expect.soft(await p.集計日From.isVisible(), "集計月(From)が表示されている").toBe(true);
    expect.soft(await p.集計日To.isVisible(), "集計月(To)が表示されている").toBe(true);
    expect.soft(await p.通販.isVisible(), "集計対象(通販)が表示されている").toBe(true);
    expect.soft(文字, "集計対象の「店舗売上」の見出し").toContain("店舗売上");
    expect.soft(await p.店舗全選択.isVisible(), "店舗全選択/全解除が表示されている").toBe(true);
    expect.soft(await p.検索ボタン.isVisible(), "検索ボタンが表示されている").toBe(true);
    expect.soft(await p.検索枠ボタン.isVisible(), "検索枠表示・非表示ボタンが表示されている").toBe(true);
  });
});

caseTest("IT-M12-01-034", async ({ page, step, expected }) => {
  await loginAdmin(page, M1201_ADMIN);
  const p = new SummaryPage(page);
  let 文字 = "";
  await step(1, async () => { await p.open("monthly"); });
  await step(2, async () => { 文字 = await p.検索フォームの文字(); });
  await expected(async () => {
    expect.soft(文字, "利用端末が表示されない").not.toContain("利用端末");
    expect.soft(文字, "表示項目が表示されない（表示項目(注文)・表示項目(詳細)）").not.toContain("表示項目");
  });
});
