/**
 * フロントの会員ログイン（ログインの送信の応答で成否を見る。ログイン後に移るトップの画面の表示を待たない）。
 *
 * 開発環境では、フロントのトップ（/ja/）だけが60秒を超えても返らない時間帯がある（2026-11-11 4〜5時・14〜17時、2026-11-12 4時半〜）。
 * ログインの送信（302）は1〜2秒で返り、ログイン状態のクッキーもその応答で付くのに、シードがトップの表示を待って落ちていた
 * （M05-01-002・003、M07-03-101・102・110・111・113・124）。ログインの成否は送信の応答（転送先がログイン画面でないこと）で確かめ、
 * トップの表示は待たずに、呼び出し側が次の画面を開く（開けば、表示途中のトップへの移動は取り消される）。
 */
import { expect, Page } from "@playwright/test";
import { BASE_URL } from "../../config/env";

export async function フロントにログインする(page: Page, m: { メール: string; パスワード: string }, 言語 = "ja"): Promise<void> {
  await page.goto(`${BASE_URL}/${言語}/mypage/login`, { timeout: 60_000 });
  await page.waitForLoadState("domcontentloaded");
  const form = page.locator("form#login_mypage");
  await expect(form, "フロントのログイン画面").toBeVisible({ timeout: 30_000 });
  await form.locator('input[name="login_email"]').fill(m.メール);
  await form.locator('input[name="login_pass"]').fill(m.パスワード);
  // ログインのボタンは動きのある表示で位置が定まらないことがあるので、押す操作をボタンに直接送る
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && /\/mypage\/login$/.test(new URL(r.url()).pathname), { timeout: 60_000 }),
    form.locator('button[type="submit"]').dispatchEvent("click"),
  ]);
  const location = res.headers()["location"] ?? "";
  if (res.status() !== 302 || /\/mypage\/login/.test(location)) {
    throw new Error(`フロントにログインできない（${m.メール}）: ログインの送信の応答 ${res.status()}・転送先「${location || "なし"}」`);
  }
}
