/**
 * M10-04（IT-M10-04-062）: ご注文方法指定画面の「ご注文内容の確認」欄の金額の読み取り。
 * 画面の作りはアプリのテンプレート（default/Shopping/index.twig の aside.p-hareruya-checkout__aside）で確かめた。期待値はここに書かない。
 * - 手数料・送料などは「ご注文内容の確認」の行（dt の見出し → dd の金額）。
 * - 注文金額合計（税込）は、税率ごとの「◯%対象 ¥1,400」の行（span.p-hareruya-shipping__summary-price）の合計。
 */
import { expect, Locator, Page } from "@playwright/test";

const aside = (page: Page): Locator => page.locator("aside.p-hareruya-checkout__aside").first();
const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** 「ご注文内容の確認」欄の、見出しが ラベル の行の金額の欄 */
export function 確認欄の行の金額(page: Page, ラベル: string): Locator {
  return aside(page).locator("div.p-hareruya-shipping__summary-row").filter({ has: page.locator("dt.p-hareruya-shipping__summary-label", { hasText: new RegExp(`^\\s*${ラベル}\\s*$`) }) }).locator("dd.p-hareruya-shipping__summary-value");
}

/** 「ご注文内容の確認」欄の、見出しが ラベル の行の金額の文 */
export async function 確認欄の行の文(page: Page, ラベル: string): Promise<string> {
  const dd = 確認欄の行の金額(page, ラベル);
  await expect(dd, `ご注文内容の確認の「${ラベル}」の行`).toHaveCount(1, { timeout: 30_000 });
  return norm(await dd.innerText());
}

/** 注文金額合計（税込）の、税率ごとの金額の欄 */
export function 注文金額合計の欄(page: Page): Locator {
  return aside(page).locator("dl.p-hareruya-shipping__summary-total").first().locator("span.p-hareruya-shipping__summary-price");
}

/** 注文金額合計（税込）の数（税率ごとの金額の合計。桁区切りを外す） */
export async function 注文金額合計の数(page: Page): Promise<number> {
  await expect(注文金額合計の欄(page).first(), "ご注文内容の確認の注文金額合計（税込）").toBeVisible({ timeout: 30_000 });
  const xs = await 注文金額合計の欄(page).allInnerTexts();
  return xs.reduce((s, x) => s + Number(x.replace(/[^\d]/g, "") || "0"), 0);
}

/** 金額の文（「¥200」「200円」など）の数 */
export const 金額の数 = (s: string): number => Number(s.replace(/[^\d]/g, "") || "NaN");
