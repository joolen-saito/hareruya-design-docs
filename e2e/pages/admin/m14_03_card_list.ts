/**
 * M14-03 カード一覧の削除（一括削除・行の削除）。セレクタはここだけに書く。
 * 画面の作り: 一括削除は、選択欄（cardIds[]）にチェックを付けて「一括削除」を押すと、ブラウザの確認（confirm）が出て、OK で削除の要求（DELETE）を送る。
 * 行の削除は、3点リーダーの「削除」で確認ポップアップ（#DeleteModal）が開き、「削除」で削除の要求を送る。
 */
import { expect, Locator, Page, Response } from "@playwright/test";
import { adminUrl } from "../../lib/session";

export class CardListPage {
  constructor(readonly page: Page) {}

  get 検索欄(): Locator { return this.page.locator('#admin_search_form [name$="[multi]"]').first(); }
  get 検索ボタン(): Locator { return this.page.locator("#admin_search_form button[type=submit]").first(); }
  get 一括削除ボタン(): Locator { return this.page.locator('#form_bulk button.action-submit[data-action*="/card/bulk_delete"]'); }
  行(カードID: string): Locator { return this.page.locator("#form_bulk tbody tr").filter({ has: this.page.locator(`input[name="cardIds[]"][value="${カードID}"]`) }); }

  async 開く(): Promise<void> {
    await this.page.goto(adminUrl("/card"));
    await this.page.waitForLoadState("load");
    await expect(this.検索ボタン, "カード一覧の検索ボタン").toBeVisible();
  }
  /** カード名・テキストに語を入れて検索する */
  async 検索する(語: string): Promise<void> {
    await this.検索欄.fill(語);
    await Promise.all([this.page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), this.検索ボタン.click({ noWaitAfter: true })]);
  }
  async 結果のカードID(): Promise<string[]> {
    return this.page.locator('#form_bulk input[name="cardIds[]"]').evaluateAll((es) => es.map((e) => (e as HTMLInputElement).value));
  }
  async 選ぶ(カードID: string): Promise<void> {
    await this.行(カードID).locator('input[name="cardIds[]"]').check();
  }
  async 一括削除を押す(): Promise<{ 確認の文: string }> {
    const d = this.page.waitForEvent("dialog", { timeout: 20_000 });
    const click = this.一括削除ボタン.click({ noWaitAfter: true });
    const dialog = await d;
    this.保留の確認 = dialog;
    await click.catch(() => undefined);
    return { 確認の文: dialog.message() };
  }
  private 保留の確認: import("@playwright/test").Dialog | null = null;
  /** 一括削除の確認（ブラウザの確認）で OK（正本の「削除」）を押し、削除の要求の応答を返す */
  async 確認で削除する(): Promise<Response | null> {
    if (!this.保留の確認) throw new Error("一括削除の確認が開いていない");
    const res = this.page.waitForResponse((r) => r.url().includes("/card/bulk_delete") && r.request().method() === "POST", { timeout: 60_000 }).catch(() => null);
    await this.保留の確認.accept();
    this.保留の確認 = null;
    const r = await res;
    await this.page.waitForLoadState("load").catch(() => undefined);
    return r;
  }
  /** 行の3点リーダー →「削除」→ 確認ポップアップの「削除」 */
  async 行から削除する(カードID: string): Promise<void> {
    const row = this.行(カードID);
    await row.locator("button.dropdown-menu-toggle, [data-bs-toggle=dropdown]").first().click();
    await row.locator('[data-bs-target="#DeleteModal"]').first().click();
    const modal = this.page.locator("#DeleteModal");
    await expect(modal, "削除の確認ポップアップ").toBeVisible();
    await Promise.all([this.page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), modal.locator('a[data-method="delete"], .btn-ec-delete').first().click({ noWaitAfter: true })]);
  }
}
