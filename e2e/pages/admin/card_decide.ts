/**
 * カード検索の結果の「決定」を押して、カード検索が閉じるのを待つ。
 * 決定の要求の応答に、開発環境のデバッグ表示のエラー画面（500）が付くことがあり、そのとき画面は応答を読めず、カード検索が閉じない（2026-11-14 と 11-19・11-25）。
 * 利用者と同じく「決定」を押し直す（3回まで）。
 */
import { expect, Locator } from "@playwright/test";

export async function 決定を押してカード検索が閉じるのを待つ(modal: Locator, 決定: Locator, what: string): Promise<void> {
  for (let i = 0; i < 3; i++) {
    await 決定.click();
    if (await modal.waitFor({ state: "hidden", timeout: 15_000 }).then(() => true, () => false)) return;
    if (!(await 決定.isVisible().catch(() => false))) break;
  }
  await expect(modal, what).toBeHidden({ timeout: 30_000 });
}
