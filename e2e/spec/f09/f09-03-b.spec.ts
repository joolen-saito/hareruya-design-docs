/**
 * F09-03 メタゲーム一覧のうち、アーキタイプ未設定のデッキの見送りケース（2026-11-16 に足した）。正本: cases/F09-03_test_cases.tsv
 * 前提は seeds/f09-03.ts（末尾）。アーキタイプ未設定のデッキは、画面で登録したあと DB でアーキタイプを外した E2E のデッキ。
 */
import { Page, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { MetagamePage } from "../../pages/front/f09_03_metagame";
import { N } from "../../seeds/f09-03";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

async function 開く(page: Page, 識別子: string): Promise<MetagamePage> {
  const mg = new MetagamePage(page);
  const status = await mg.開く(識別子);
  if (status !== 200) throw new Error(`メタゲーム一覧を開けない（応答 ${status}）`);
  await mg.読み込みを待つ();
  return mg;
}
const 補い = () => note("アーキタイプ未設定のデッキは、画面ではアーキタイプが必須なので、登録したあと DB でアーキタイプを外した（E2E のデッキの行だけ）。名前は実行の印つき");

caseTest("IT-F09-03-009", async ({ page, notes, step, expected }) => {
  let mg!: MetagamePage;
  await step(1, async () => { mg = await 開く(page, notes.get("〔フォーマット識別子-F0903-009〕")); });
  補い();
  await expected(async () => {
    const rows = await mg.行();
    expect.soft(rows.map((r) => r.名前), "一覧の行（F0903-009-A の1行だけ）").toEqual([N("009", "A")]);
    expect.soft(rows[0]?.デッキ数, "F0903-009-A の行のデッキ数").toBe("2");
  });
});

caseTest("IT-F09-03-010", async ({ page, notes, step, expected }) => {
  let mg!: MetagamePage;
  await step(1, async () => { mg = await 開く(page, notes.get("〔フォーマット識別子-F0903-010〕")); });
  補い();
  await expected(async () => {
    const rows = await mg.行();
    expect.soft(rows.find((r) => r.名前 === N("010", "A"))?.使用率 ?? "（行が無い）", "F0903-010-A の行の使用率").toBe("66.67%");
    expect.soft(rows.find((r) => r.名前 === N("010", "B"))?.使用率 ?? "（行が無い）", "F0903-010-B の行の使用率").toBe("33.33%");
  });
});

caseTest("IT-F09-03-015", async ({ page, notes, step, expected }) => {
  let mg!: MetagamePage;
  await step(1, async () => { mg = await 開く(page, notes.get("〔フォーマット識別子-F0903-015〕")); });
  補い();
  await expected(async () => {
    const 本文 = await page.locator("body").innerText();
    expect.soft(本文.includes("デッキ数："), "「デッキ数：」が画面に表示されない").toBe(false);
    expect.soft(本文.includes("使用率："), "「使用率：」が画面に表示されない").toBe(false);
  });
});
