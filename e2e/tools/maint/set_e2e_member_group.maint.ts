/**
 * E2E が作った試験会員（@example.test・実行の印つき）の顧客グループを、会員登録/編集画面で選び直す（DB は書き換えない。グループ自体は変えない）。
 * E2E_FIX_CUSTOMER_ID に会員ID、E2E_FIX_CUSTOMER_MAIL_HEAD にメールアドレスの先頭（取り違え防止）、E2E_FIX_GROUP_ID に顧客グループIDを与える。
 * 2026-12-03: B02-05 の準備の回で、試験会員 1人をほかの方の顧客グループ（「test」）に入れてしまったのを通常会員へ戻すために作った。
 *   npx playwright test -c tools/maint/playwright.config.ts tools/maint/set_e2e_member_group.maint.ts
 */
import { expect, test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { withAdminSession } from "../../lib/session";
import { M08CustomerEditPage } from "../../pages/admin/m08_customer_edit";

const id = process.env.E2E_FIX_CUSTOMER_ID ?? "";
const head = process.env.E2E_FIX_CUSTOMER_MAIL_HEAD ?? "";
const group = process.env.E2E_FIX_GROUP_ID ?? "";

test("試験会員の顧客グループを選び直す", async ({ browser }) => {
  if (!id || !head || !group) throw new Error("E2E_FIX_CUSTOMER_ID・E2E_FIX_CUSTOMER_MAIL_HEAD・E2E_FIX_GROUP_ID を与える");
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    const ed = new M08CustomerEditPage(page);
    const s = await ed.open(id);
    if (s !== 200) throw new Error(`会員ID ${id} の会員登録/編集画面が開けない（応答 ${s}）`);
    const mail = await ed.get("email");
    expect(mail.startsWith(head) && mail.endsWith("@example.test"), `会員ID ${id} のメールアドレスが「${head}…@example.test」でない（取り違え）`).toBe(true);
    const before = await ed.選択中("Player][CustomerGroup");
    await ed.値で選ぶ("Player][CustomerGroup", group);
    await ed.登録する();
    const ok = await ed.成功メッセージ();
    if (!ok) throw new Error(`会員ID ${id} の顧客グループの保存が成功の表示にならない（${(await ed.エラー文()).join(" / ")}）`);
    const after = await ed.選択中("Player][CustomerGroup");
    console.log(`直した\t${id}\t${before} → ${after}`);
  });
});
