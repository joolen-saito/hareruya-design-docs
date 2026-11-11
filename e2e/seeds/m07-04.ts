/**
 * M07-04 手動メール通知(入力画面) の画面シード。正本: cases/M07-04_seed_data.tsv
 *
 * 作るシード: ADM（管理者）と ORDER-001・002・008・012（買取受注・会員）。
 * - 会員は、正本は新規会員登録の固定メールだが、実行の印つきのメールでフロントの会員登録で作る（依頼者決定 2026-10-31）。姓は買取ごとに別の値にして、一覧の先頭行から買取番号を控える。
 * - 申込日時・更新日時・生年月日などのDB直接設定は行わない（使うケースがこれらの値を確かめない）。
 * 作らないシード: SHOP（共有の店舗設定の書き換え）・TEMPLATES・AUTOPLAIN・SENT1・NOHISTORY・RG-*（テンプレートの登録と通知送信履歴のDB確認）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { defineSeed } from "../lib/seeds";
import { Account, adminUrl, withAdminSession } from "../lib/session";
import { 会員を作る, 申込みを行う, 試験管理者を用意する, 買取状況を設定する } from "./m07-common";

export const M0704_ADMIN: Account = { loginId: "m0704_admin", password: "Passw0rd!M0704" };

defineSeed("S-M07-04-ADM", async ({ browser }) => {
  await 試験管理者を用意する(browser, M0704_ADMIN, "M07-04試験管理者");
});

async function 会員IDを読む(browser: Browser, メール: string): Promise<string> {
  return withAdminSession(browser, SETUP_ADMIN, async (page) => {
    await page.goto(adminUrl("/customer"));
    await page.waitForLoadState("load");
    await page.locator('[name="admin_search_customer[multi]"]').fill(メール);
    await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded" }), page.locator("#search_form button[type=submit]").filter({ hasText: "検索" }).first().click()]);
    await page.waitForLoadState("load");
    const id = /ex-customer-(\d+)/.exec((await page.locator('tr[id^="ex-customer-"]').first().getAttribute("id")) ?? "")?.[1];
    if (!id) throw new Error(`会員 ${メール} が会員一覧に無い`);
    return id;
  });
}

function 注文(n: string): void {
  defineSeed(`S-M07-04-ORDER-${n}`, { needs: ["S-M07-04-ADM"] }, async ({ browser, notes }) => {
    const 姓 = `M0704-${n}-会員`;
    const 会員 = await 会員を作る(browser, 姓, `m0704${n}`);
    notes.set(`〔会員ID-M0704-${n}〕`, await 会員IDを読む(browser, 会員.メール));
    const [番号] = await 申込みを行う(browser, 会員, 1);
    await 買取状況を設定する(browser, [[番号, "査定中"]]);
    notes.set(`〔買取番号-M0704-${n}〕`, 番号);
  });
}

for (const n of ["001", "002", "008", "012"]) 注文(n);
