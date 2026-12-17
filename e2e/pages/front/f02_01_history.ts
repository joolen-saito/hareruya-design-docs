/**
 * F02-01 PC版ナビゲーションの商品検索の履歴サジェスト（フロント）の操作。セレクタはここだけに書く。正本: cases/F02-01_test_cases.tsv
 * 履歴は検索サービス（ユニサジェスト）が持ち、商品検索テキストボックスにカーソルを移す（文字を入れない）と、履歴・全て削除・個別削除が出る（Block/js/header_search_unisuggest_js.twig）。
 */
import { expect, Locator, Page } from "@playwright/test";
import { BASE_URL } from "../../config/env";

const T = 30_000;

export class 検索履歴 {
  constructor(readonly page: Page) {}

  get 検索欄(): Locator { return this.page.locator("[data-search-keyword-input]:visible").first(); }
  get 履歴の枠(): Locator { return this.page.locator("[data-search-history-dropdown]"); }
  get 履歴の語(): Locator { return this.履歴の枠.locator("[data-search-history-word]"); }
  get 全て削除(): Locator { return this.履歴の枠.locator("[data-search-history-clear-all]"); }

  async ECTOPを開く(): Promise<void> {
    await this.page.goto(`${BASE_URL}/ja`, { waitUntil: "domcontentloaded", timeout: 60_000 });
    await this.page.waitForLoadState("load");
  }

  /** 商品検索テキストボックスに語を入れて Enter で検索し、検索結果の画面へ移るのを待つ（履歴が検索サービスに残る） */
  async 検索する(語: string): Promise<void> {
    await this.ECTOPを開く();
    await this.検索欄.fill(語, { timeout: T });
    await Promise.all([this.page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }), this.検索欄.press("Enter", { noWaitAfter: true })]);
    await this.page.waitForLoadState("load");
  }

  /** 商品検索テキストボックスへカーソルを移し（文字は入れない）、履歴の枠の描画を待つ。履歴が無いときは枠が出ないので、出なければ false */
  async カーソルを移す(待つ: boolean = true): Promise<boolean> {
    await this.検索欄.click({ timeout: T });
    if (!待つ) return false;
    return this.履歴の枠.locator(".p-hareruya-header__search-history-item").first().waitFor({ state: "visible", timeout: 15_000 }).then(() => true, () => false);
  }

  async 履歴の語の一覧(): Promise<string[]> {
    return (await this.履歴の語.allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
  }

  async 全て削除を押す(): Promise<void> {
    await expect(this.全て削除, "履歴サジェストの「全て削除」").toBeVisible({ timeout: T });
    await this.全て削除.click({ timeout: T });
    await this.page.waitForTimeout(1500);
  }

  async 個別削除を押す(語: string): Promise<void> {
    const 行 = this.履歴の枠.locator(".p-hareruya-header__search-history-item").filter({ has: this.page.locator("[data-search-history-word]", { hasText: 語 }) });
    await expect(行, `履歴の「${語}」の行`).toHaveCount(1, { timeout: T });
    await 行.locator("[data-search-history-delete-one]").click({ timeout: T });
    await this.page.waitForTimeout(1500);
  }
}
