/** 商品登録編集画面の「削除」（完全に削除の確認モーダル）。商品を削除済みにするシードの部品 */
import { Page, expect } from "@playwright/test";
import { adminUrl } from "../../lib/session";

export async function 商品を削除する(page: Page, 商品ID: string, what: string): Promise<void> {
  await page.goto(adminUrl(`/product/product/${商品ID}/edit`));
  await page.waitForLoadState("load");
  await page.locator('[data-bs-target="#deleteModal"]').first().click();
  const modal = page.locator("#deleteModal");
  await expect(modal, `${what}: 削除の確認`).toBeVisible();
  await modal.locator("#delete").click();
  await expect(modal.locator("#deleteDone"), `${what}: 削除の完了`).toBeVisible({ timeout: 60_000 });
}
