/**
 * M10-02 特定商取引に関する法律。正本: integration_test/casegen/cases/M10-02_test_cases.tsv
 *
 * 実装するのは 006・007・008・009（2026-12-01）。正本の「販売業者」は、アプリの特定商取引法設定の名称「販売業者」の行の説明に読み替える（seeds/m10-02.ts）。
 * 特定商取引法の行は共有の設定なので、シードが全行を控え、ケースの終わりに画面で戻す（≪共有の設定≫。1本だけで流す）。
 * 実装しない（config/sheet_not_runnable.tsv）: 001〜005・010・011・015・016。アプリの特定商取引法設定に、正本の13項目（TEL・FAX の3欄など）の入力欄と更新日時が無く、
 * 正本の前提（13項目の保存値）と期待結果（13項目の値・全角の変換・部分入力の検証・更新日時）が成り立たない。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { TradeLawPage } from "../../pages/admin/m10_02_tradelaw";
import { 特定商取引法の説明 } from "../../db/m10_02_tradelaw";
import { M1002管理者, 販売業者, 変更前販売業者 } from "../../seeds/m10-02";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 読み替えの注記 = "正本の「販売業者」は、特定商取引法設定の名称「販売業者」の行の説明に読み替えた（アプリに正本の13項目の入力欄が無い）";

caseTest("IT-M10-02-006", async ({ page, step, expected }) => {
  await loginAdmin(page, M1002管理者("006"));
  const p = new TradeLawPage(page);
  let 応答: number | null = null;
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { await p.説明を入れる(販売業者, "遷移確認業者"); note(読み替えの注記); });
  await step(3, async () => { 応答 = await p.登録を押す(); note(`登録の応答 ${応答}・表示された画面 ${p.path}`); });
  await expected(async () => {
    expect.soft(p.path, "保存後に特定商取引法編集画面が開き直される（アドレス）").toMatch(/\/setting\/shop\/tradelaw$/);
    await expect.soft(p.行().first(), "特定商取引法の入力欄が表示されている").toBeVisible();
    expect.soft(await p.説明を読む(販売業者), "開き直した画面の「販売業者」の行の説明").toBe("遷移確認業者");
  });
});

caseTest("IT-M10-02-007", async ({ page, step, expected }) => {
  await loginAdmin(page, M1002管理者("007"));
  const p = new TradeLawPage(page);
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { await p.説明を入れる(販売業者, "完了表示確認業者"); note(読み替えの注記); });
  await step(3, async () => { await p.登録を押す(); });
  await expected(async () => {
    await expect.soft(p.完了メッセージ.first(), "管理画面上部に登録完了のメッセージが表示される").toBeVisible();
    note(`表示されたメッセージ: ${(await p.完了メッセージ.allInnerTexts()).join(" / ")}`);
  });
});

caseTest("IT-M10-02-008", async ({ page, step, expected }) => {
  await loginAdmin(page, M1002管理者("008"));
  const p = new TradeLawPage(page);
  let 値: string | null = null;
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { await p.説明を入れる(販売業者, "検証値不正更新"); note(読み替えの注記); });
  await step(3, async () => { await p.トークンを書き換える("invalid-token"); });
  await step(4, async () => { const st = await p.登録を押す(); note(`登録の応答 ${st}`); expect(st, "登録の送信が送られた").not.toBeNull(); });
  await step(5, async () => { 値 = 特定商取引法の説明(販売業者); note(`DBの名称「${販売業者}」の行の説明: ${値}`); });
  await expected(async () => {
    expect.soft(値, `販売業者が「${変更前販売業者}」から更新されない`).toBe(変更前販売業者);
  });
});

caseTest("IT-M10-02-009", async ({ page, step, expected }) => {
  await loginAdmin(page, M1002管理者("009"));
  const p = new TradeLawPage(page);
  await step(1, async () => { await p.開く(); });
  await step(2, async () => { await p.トークンを書き換える("invalid-token"); });
  await step(3, async () => { const st = await p.登録を押す(); note(`登録の応答 ${st}・表示された画面 ${p.path}`); expect(st, "登録の送信が送られた").not.toBeNull(); });
  await expected(async () => {
    expect.soft(p.path, "特定商取引法編集画面が再表示される（アドレス）").toMatch(/\/setting\/shop\/tradelaw$/);
    await expect.soft(p.行().first(), "特定商取引法の入力欄が表示されている").toBeVisible();
    await expect.soft(p.完了メッセージ, "登録完了のメッセージは出ない").toHaveCount(0);
  });
});
