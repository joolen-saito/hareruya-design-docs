/**
 * F03-08 お気に入り商品のうち、登録上限（100件）と存在しない会員でのログインの見送りケース（2026-11-16 に足した）。正本: cases/F03-08_test_cases.tsv
 * 前提は seeds/f03-08.ts（末尾）。百件前後のお気に入りは、E2E が作った会員の選手に E2E が作った商品へのお気に入りを DB で足したもの。
 */
import { Page, test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { caseTest, expect } from "../../lib/case";
import { hideDebugToolbar } from "../../lib/session";
import { 別のブラウザの画面を撮る, scene } from "../../lib/evidence_other";
import { お気に入り件数, お気に入り総数 } from "../../db/f03_08";
import { FrontFavorite, 押した結果 } from "../../pages/front/f03_08_favorite";
import { memberOf, productOf } from "../../seeds/f03-08";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 結果の文 = (r: 押した結果): string => [r.通知の文, ...r.警告の文, ...r.開いたモーダルの文].filter(Boolean).join(" / ");
const 上限のエラー = (r: 押した結果): boolean => /100件|上限/.test(結果の文(r));
const 補い = () => note("百件前後のお気に入りは、画面で1件ずつ押す代わりに、E2E が作った会員の選手に E2E が作った商品（日本語）へのお気に入りを DB で足して用意した");

caseTest("IT-F03-08-014", async ({ page, step, expected }) => {
  const f = new FrontFavorite(page);
  const m = memberOf("f0308-limit99-014");
  let 前 = -1; let 後 = -1; let r!: 押した結果;
  await step(1, async () => { await f.login(m.mail, m.password); 前 = お気に入り総数(m.id); });
  await step(2, async () => { await f.openDetail(productOf("LIMIT-NEW-100-014").productId); });
  await step(3, async () => { r = await f.押す(); });
  await step(4, async () => { 後 = お気に入り総数(m.id); });
  補い();
  note(`押した結果: ${結果の文(r) || "表示なし"}`);
  await expected(async () => {
    expect.soft(前, "DB: 押す前の上限直前会員のお気に入りの件数").toBe(99);
    expect.soft(後, "DB: 押したあとの上限直前会員のお気に入りの件数（上限値）").toBe(100);
  });
});

caseTest("IT-F03-08-015", async ({ page, step, expected }) => {
  const f = new FrontFavorite(page);
  const m = memberOf("f0308-limit100-015");
  let r!: 押した結果;
  await step(1, async () => { await f.login(m.mail, m.password); });
  await step(2, async () => { await f.openDetail(productOf("LIMIT-NEW-101-015").productId); });
  await step(3, async () => { r = await f.押す(); });
  補い();
  note(`押した結果: ${結果の文(r) || "表示なし"}`);
  await expected(async () => {
    expect.soft(結果の文(r), "押したあとに表示された文（登録上限数超過を示すエラー）").toMatch(/100件|上限/);
  });
});

caseTest("IT-F03-08-016", async ({ page, step, expected }) => {
  const f = new FrontFavorite(page);
  const m = memberOf("f0308-limit100-016");
  const pid = productOf("LIMIT-NEW-101-016").productId;
  let 総数 = -1; let 対象 = -1;
  await step(1, async () => { await f.login(m.mail, m.password); });
  await step(2, async () => { await f.openDetail(pid); });
  await step(3, async () => { note(`押した結果: ${結果の文(await f.押す()) || "表示なし"}`); });
  await step(4, async () => { 総数 = お気に入り総数(m.id); 対象 = お気に入り件数(m.id, pid, "JP"); });
  補い();
  await expected(async () => {
    expect.soft(総数, "DB: 上限到達会員のお気に入りの件数（100件のまま）").toBe(100);
    expect.soft(対象, "DB: 商品 LIMIT-NEW-101-016 のお気に入り（保存されない）").toBe(0);
  });
});

caseTest("IT-F03-08-017", async ({ page, step, expected }) => {
  const f = new FrontFavorite(page);
  const m = memberOf("f0308-limit101-017");
  let n = -1;
  await step(1, async () => { await f.login(m.mail, m.password); });
  await step(2, async () => { await f.openFavoriteList(); });
  await step(3, async () => { n = await f.一覧のカード.count(); });
  補い();
  await expected(async () => {
    expect.soft(n, "お気に入り登録商品一覧に表示された商品の行数（最大100件）").toBe(100);
  });
});

caseTest("IT-F03-08-020", async ({ page, browser, step, expected }) => {
  const a = new FrontFavorite(page);
  const m = memberOf("f0308-limit99-020");
  const pid = productOf("LIMIT-NEW-100-020").productId;
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  let r!: 押した結果;
  try {
    await hideDebugToolbar(ctx);
    const b = new FrontFavorite(await ctx.newPage());
    await step(1, async () => { await a.login(m.mail, m.password); await a.openDetail(pid); });
    await step(2, async () => {
      await b.login(m.mail, m.password); await b.openDetail(pid);
      const rb = await b.押す();
      // 手順2はブラウザBの操作なので、ケースの画面（ブラウザA）ではなく、追加した通知が出ているブラウザBの画面を撮る
      await 別のブラウザの画面を撮る(b.page, scene.stepLabel(2, "ブラウザBの画面（お気に入りに追加した結果の通知）"));
      note(`ブラウザBで押した結果: ${結果の文(rb) || "表示なし"}`);
    });
    await step(3, async () => {
      r = await a.押す();
      // 上限超過の通知は短い間で消えるので、消える前に、期待結果の画像として撮っておく
      await 別のブラウザの画面を撮る(a.page, scene.expectedLabel("ブラウザAの画面（上限超過の通知が出ている間）"));
    });
  } finally { await ctx.close(); }
  補い();
  note(`ブラウザAで押した結果: ${結果の文(r) || "表示なし"}`);
  await expected(async () => {
    expect.soft(上限のエラー(r), `ブラウザAで押したあとに登録上限数超過のエラーが表示される（表示: ${結果の文(r) || "なし"}）`).toBe(true);
  });
});

caseTest("IT-F03-08-024", async ({ page, step, expected }) => {
  const f = new FrontFavorite(page);
  await step(1, async () => { await f.openDetail(productOf("ADD-001-024").productId); });
  await step(2, async () => { note(`押した結果: ${結果の文(await f.押す()) || "表示なし"}`); });
  const form = (p: Page) => p.locator("#favorite-login-form").first();
  await step(3, async () => {
    await expect(form(page), "ログインモーダルの入力欄").toBeVisible();
    await form(page).locator('input[name="login_email"]').fill("invalid@example.test");
    await form(page).locator('input[name="login_pass"]').fill("invalid-password");
  });
  await step(4, async () => {
    await Promise.all([page.waitForURL(/\/mypage\/login/, { timeout: 30_000 }).catch(() => undefined), form(page).locator("button[type=submit]").click()]);
    await page.waitForLoadState("load");
  });
  note("新しいプライベートウィンドウは、ケースごとの新しいブラウザ（Cookie なし）で代えた");
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "移った画面（会員ログイン画面）").toMatch(/\/mypage\/login$/);
  });
});
