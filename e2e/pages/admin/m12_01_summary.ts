/** 日別・月別集計 集計一覧表示（日次 /analysis/summary/daily・月次 /analysis/summary/monthly）の操作。セレクタはここだけに書く。 */
import { expect, Locator, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";

export class SummaryPage {
  readonly 検索枠: Locator;
  readonly 検索枠ボタン: Locator;
  readonly 集計タイプ: Locator;
  readonly 集計日From: Locator;
  readonly 集計日To: Locator;
  readonly 通販: Locator;
  readonly 店舗全選択: Locator;
  readonly 各店舗: Locator;
  readonly 検索ボタン: Locator;

  constructor(readonly page: Page) {
    this.検索枠 = page.locator("#summarySearchDetail");
    this.検索枠ボタン = page.locator('[data-bs-target="#summarySearchDetail"]');
    this.集計タイプ = page.locator('input[name="admin_summary[summary_type]"]');
    this.集計日From = page.locator("#admin_summary_summary_date_from");
    this.集計日To = page.locator("#admin_summary_summary_date_to");
    this.通販 = page.locator("#admin_summary_mail_order_enabled");
    this.店舗全選択 = page.locator("#admin_summary_store_sales_all");
    this.各店舗 = page.locator('input[name="admin_summary[store_sales_targets][]"]');
    this.検索ボタン = page.locator('form#search_form button[type="submit"]');
  }

  async open(種類: "daily" | "monthly"): Promise<void> {
    const res = await this.page.goto(adminUrl(`/analysis/summary/${種類}`));
    expect(res?.status() ?? 0, "日別・月別集計 集計一覧表示画面の応答").toBeLessThan(400);
    await expect(this.検索ボタン, "検索ボタン").toBeVisible({ timeout: 30_000 });
    await this.page.waitForLoadState("load");
  }

  /** 検索フォームの文字（利用端末・表示項目などの有無を調べる） */
  async 検索フォームの文字(): Promise<string> { return ((await this.page.locator("#search_form").innerText()) ?? "").replace(/\s+/g, " "); }

  /** 各店舗のチェック状態 */
  async 各店舗の状態(): Promise<boolean[]> { return this.各店舗.evaluateAll((ns) => ns.map((n) => (n as HTMLInputElement).checked)); }
}
