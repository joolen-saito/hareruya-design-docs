/**
 * F06-24 お問い合わせ履歴詳細のうち、存在しないお問い合わせ番号の見送りケース（2026-11-16 に足した）。正本: cases/F06-24_test_cases.tsv
 * 前提は seeds/f06-24.ts。お問い合わせ番号999999が無いことは DB の参照で確かめる（削除はしない）。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { ContactDetailPage } from "../../pages/front/f06_24_contact_detail";
import { 試験会員A } from "../../seeds/f06-24";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-F06-24-009", async ({ page, notes, step, expected }) => {
  const h = new ContactDetailPage(page, "ja");
  const a = 試験会員A();
  await h.ログインする(a.メール, a.パスワード);
  expect(h.path, "試験会員Aでログインできた（ログイン画面のままでない）").not.toMatch(/\/mypage\/login/);
  let 応答 = 0;
  await step(1, async () => { await h.開く(); });
  await step(2, async () => {
    const link = h.番号のリンク(notes.get("〔お問い合わせ番号-F0624-共有A〕"));
    await expect(link, "お問い合わせ履歴画面のお問い合わせ番号の行").toHaveCount(1, { timeout: 30_000 });
    await h.押して遷移する(link);
    expect(await h.詳細画面である(), "お問い合わせ履歴詳細画面が表示された").toBe(true);
  });
  await step(3, async () => {
    const url = h.番号を置き換えたURL("999999");
    応答 = await h.URLを開く(url);
    note(`置き換えたアドレス ${new URL(url).pathname} を開いた応答は ${応答}`);
  });
  await expected(async () => {
    expect.soft(応答 > 0 && 応答 < 500, `置き換えたアドレスを開いて画面の応答があった（応答 ${応答}）`).toBe(true);
    expect.soft(await h.お問い合わせ情報.count(), "お問い合わせ情報の表示").toBe(0);
    expect.soft(await h.お問い合わせ時氏名.count(), "お問い合わせ時氏名の表示").toBe(0);
    expect.soft(await h.お問い合わせ内容.count(), "お問い合わせ内容の表示").toBe(0);
    expect.soft(await h.エラーや通知の表示(), "エラー・警告のインライン表示、フラッシュ、トーストが出ない").toEqual([]);
  });
});
