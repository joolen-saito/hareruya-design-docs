/** M14-01 カード名リスト（ユーザーデータの公開パス配下の /list/*.json）の読み取りと、作成の実行・反映待ち。シードが使う（2026-11-16 足した） */
import { Page, expect } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { adminUrl } from "../../lib/session";
import { expectSaved } from "./common";
import { CardSearchPage } from "./m14_card";

export type リストファイル = { 状態: number; 配列: string[] | null };

/** /user_data/list/<名前> を読む（JSON の配列として読めれば配列を返す） */
export async function カード名リストを読む(page: Page, 名前: string): Promise<リストファイル> {
  const res = await page.request.get(`${BASE_URL}/user_data/list/${名前}`, { failOnStatusCode: false, timeout: 60_000 });
  let 配列: string[] | null = null;
  if (res.status() === 200) {
    try { const j = JSON.parse(await res.text()); if (Array.isArray(j)) 配列 = j.map(String); } catch { /* JSON の配列ではない */ }
  }
  return { 状態: res.status(), 配列 };
}

/** カード検索画面の「カード名リスト作成」→確認の「実行」→完了まで行い、指定のファイルに目印の名前が入るまで待つ（入らなければ止める） */
export async function カード名リストを作成して待つ(page: Page, 目印: string, ファイル: string[], what: string): Promise<void> {
  const l = new CardSearchPage(page);
  await l.open();
  const r = await l.カード名リスト作成を押す();
  await r.実行する();
  for (const f of ファイル) {
    let got: リストファイル = { 状態: 0, 配列: null };
    await expect.poll(async () => { got = await カード名リストを読む(page, f); return got.配列?.includes(目印) ?? false; }, { timeout: 120_000, message: `${what}: ${f} に「${目印}」が入るまで` }).toBe(true)
      .catch(() => { throw new Error(`${what}: カード名リストを作成したが、${f} に「${目印}」が入らない（応答 ${got.状態}）`); });
  }
}

/** カード詳細(編集)画面でカード名(日)・(英)を書き換えて「登録」を押す */
export async function カード名を書き換える(page: Page, カードID: string, v: { 日?: string; 英?: string }, what: string): Promise<void> {
  await page.goto(adminUrl(`/card/${カードID}/edit`));
  await page.waitForLoadState("load");
  const form = page.locator("form#form1");
  await expect(form, `${what}: カード詳細(編集)画面`).toBeVisible();
  if (v.日 !== undefined) await form.locator("#admin_card_nameJp").fill(v.日);
  if (v.英 !== undefined) await form.locator("#admin_card_nameEn").fill(v.英);
  await Promise.all([
    page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }),
    form.locator('button[type="submit"]').filter({ hasText: /^\s*(登録|更新)\s*$/ }).first().click({ noWaitAfter: true }),
  ]);
  await expectSaved(page, `${what}: カード名の書き換え`);
}

/** カード検索画面でカード名(英)を検索し、カードIDの行の「削除」→確認の「実行」で消す */
export async function カードを一覧から消す(page: Page, 検索語: string, カードID: string): Promise<void> {
  const l = new CardSearchPage(page);
  await l.open();
  await l.キーワードで検索する(検索語);
  await l.三点リーダーを押す(カードID);
  await l.削除を押す(カードID);
  await l.確認ポップアップで実行する();
  await expectSaved(page, `カードID ${カードID} の削除`);
}
