/**
 * M14-03 カード検索（一括削除）。正本: cases/M14-03_test_cases.tsv（002・003・004・007）
 * 補い: カード名・検索語は実行の印つきの値で読んだ（seeds/m14-03.ts）。
 */
import { test, Page } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin, withAdminSession } from "../../lib/session";
import { CardSearchPage } from "../../pages/admin/m14_card";
import { FG002語, FG003語, FG004語, FG007語, M1403FG_ADMIN } from "../../seeds/m14-03";
import { カードがあるか, 商品の公開ステータス } from "../../db/m14_03";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** 一括削除を押す。画面の確認ダイアログが出るので、受け入れる操作を返す（既存の M14-01 の一括削除と同じ作り） */
async function 一括削除を押す(page: Page) {
  const dialogP = page.waitForEvent("dialog", { timeout: 30_000 });
  const clickP = page.locator("#form_bulk button.action-submit").filter({ hasText: /^\s*一括削除\s*$/ }).click({ timeout: 30_000 });
  const dialog = await dialogP;
  note("確認ポップアップは画面の確認ダイアログ（「OK」で実行）として表示された");
  return {
    受け入れる: async () => {
      await Promise.all([page.waitForNavigation({ waitUntil: "load" }), dialog.accept()]);
      await clickP.catch(() => undefined);
    },
  };
}

caseTest("IT-M14-03-002", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1403FG_ADMIN);
  const l = new CardSearchPage(page);
  const id = notes.get("〔カードID-M1403-002〕");
  let 受 = async () => {};
  let 表示: string[] = [];
  let 通知 = "";
  await step(1, async () => { await l.open(); await l.キーワードで検索する(FG002語()); });
  await step(2, async () => { await l.カードを選択する([id]); });
  await step(3, async () => { 受 = (await 一括削除を押す(page)).受け入れる; });
  await step(4, async () => {
    await 受();
    通知 = ((await page.locator(".alert").allInnerTexts()).join(" / ")).replace(/\s+/g, " ");
    if (通知) note(`削除の後の画面の通知: ${通知}`);
  });
  await step(5, async () => { await l.キーワードで検索する(FG002語()); 表示 = await l.表示中のカードID(); });
  await expected(async () => {
    expect.soft(表示, `ID ${id} のカードが検索結果に表示されている`).toContain(id);
  });
});

caseTest("IT-M14-03-003", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1403FG_ADMIN);
  const l = new CardSearchPage(page);
  const id = notes.get("〔カードID-M1403-003〕");
  let 受 = async () => {};
  let 表示: string[] = [];
  await step(1, async () => { note(`検索語は実行の印つきの ${FG003語()}`); await l.open(); await l.キーワードで検索する(FG003語()); });
  await step(2, async () => { await l.カードを選択する([id]); });
  await step(3, async () => { 受 = (await 一括削除を押す(page)).受け入れる; });
  await step(4, async () => {
    await 受();
    const 通知 = ((await page.locator(".alert").allInnerTexts()).join(" / ")).replace(/\s+/g, " ");
    if (通知) note(`削除の後の画面の通知: ${通知}`);
    note("商品とカード詳細の紐づきは、商品登録編集のカード指定で付けた（このアプリに商品サブIDの行は無い。seeds/m14-03.ts）");
  });
  await step(5, async () => { await l.キーワードで検索する(FG003語()); 表示 = await l.表示中のカードID(); });
  await expected(async () => {
    expect.soft(表示, `ID ${id} のカードが検索結果に表示されている`).toContain(id);
  });
});

caseTest("IT-M14-03-004", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1403FG_ADMIN);
  const l = new CardSearchPage(page);
  const id = notes.get("〔カードID-M1403-004〕");
  const 商品ID = notes.get("〔商品ID-M1403-004〕");
  let 受 = async () => {};
  let 表示: string[] = [];
  await step(1, async () => { note(`検索語は実行の印つきの ${FG004語()}`); await l.open(); await l.キーワードで検索する(FG004語()); });
  await step(2, async () => { await l.カードを選択する([id]); });
  await step(3, async () => { 受 = (await 一括削除を押す(page)).受け入れる; });
  await step(4, async () => {
    await 受();
    const 通知 = ((await page.locator(".alert").allInnerTexts()).join(" / ")).replace(/\s+/g, " ");
    if (通知) note(`削除の後の画面の通知: ${通知}`);
    note(`紐づく商品〔商品ID-M1403-004〕（${商品ID}）は、シードで商品公開ステータスを「廃止」（このアプリの商品の論理削除の印）にした（seeds/m14-03.ts）`);
  });
  await step(5, async () => { await l.キーワードで検索する(FG004語()); 表示 = await l.表示中のカードID(); });
  await expected(async () => {
    expect.soft(商品の公開ステータス(商品ID), `紐づく商品 ${商品ID} が論理削除済み（廃止）のまま（前提の確かめ）`).toBe("3");
    expect.soft(表示, `ID ${id} のカードが検索結果に表示されない`).not.toContain(id);
    expect.soft(カードがあるか(id), `ID ${id} のカードが削除されている（DBで確かめた）`).toBe(false);
  });
});

caseTest("IT-M14-03-007", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M1403FG_ADMIN);
  const l = new CardSearchPage(page);
  const A = notes.get("〔カードID-M1403-007A〕");
  const B = notes.get("〔カードID-M1403-007B〕");
  let 表示A: string[] = [];
  let 受 = async () => {};
  let 状態 = 0;
  await step(1, async () => { await l.open(); await l.キーワードで検索する(FG007語()); 表示A = await l.表示中のカードID(); });
  await step(2, async () => {
    // ブラウザB（別のブラウザ。同じ管理者でログイン）で、同じ語で検索して A を削除する
    await withAdminSession(browser, M1403FG_ADMIN, async (pageB) => {
      pageB.setDefaultTimeout(60_000);
      const lb = new CardSearchPage(pageB);
      await lb.open();
      await lb.キーワードで検索する(FG007語());
      await lb.三点リーダーを押す(A);
      await lb.削除を押す(A);
      await lb.確認ポップアップで実行する();
      await lb.キーワードで検索する(FG007語());
      expect(await lb.表示中のカードID(), `ブラウザBで削除したカードID ${A} が、ブラウザBの検索結果から消えている`).not.toContain(A);
    });
  });
  await step(3, async () => { await l.カードを選択する([A]); });
  await step(4, async () => { 受 = (await 一括削除を押す(page)).受け入れる; });
  await step(5, async () => {
    const 応答 = page.waitForResponse((r) => r.request().isNavigationRequest() && r.request().method() !== "GET", { timeout: 60_000 });
    await 受();
    状態 = (await 応答).status();
    note(`一括削除の送信に対する応答のHTTPステータス: ${状態}`);
  });
  await expected(async () => {
    expect.soft(表示A, `ブラウザAの最初の検索結果に、カードID ${A}・${B} の2件が表示されていた`).toEqual(expect.arrayContaining([A, B]));
    expect.soft(状態, "ブラウザAの一括削除の応答のHTTPステータス").toBe(404);
  });
});
