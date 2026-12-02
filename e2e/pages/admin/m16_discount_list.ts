/**
 * M16-05 販売割引率一覧・M16-08 買取減額率一覧（メニュー「データ管理」。参照だけの一覧の表）。セレクタはここだけに書く。
 * 表は「名称」の列と、カード状態のコードごとの列。組の率が無いセルは「未定義」。
 */
import { expect, Locator, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";

export type 一覧の種類 = "販売割引率" | "買取減額率";
const パス = (k: 一覧の種類) => (k === "販売割引率" ? "/data/discount" : "/data/buy_discount");

export class DiscountListPage {
  constructor(readonly page: Page, readonly 種類: 一覧の種類) {}

  get 表(): Locator { return this.page.locator(".c-contentsArea table").first(); }
  get 本文(): Locator { return this.page.locator(".c-contentsArea__primaryCol").first(); }

  async 開く(): Promise<number> {
    const res = await this.page.goto(adminUrl(パス(this.種類)));
    await this.page.waitForLoadState("load");
    return res?.status() ?? 0;
  }
  いまの画面か(): boolean { return new URL(this.page.url()).pathname.replace(/\/$/, "").endsWith(パス(this.種類)); }

  async 見出し(): Promise<string[]> { return (await this.表.locator("thead th").allInnerTexts()).map((t) => t.trim()); }
  async データ行の数(): Promise<number> { return this.表.locator("tbody tr").count(); }

  /** 名称の列が一致する行の、見出しごとのセルの文字（見出し→値）。無ければ null。同じ名称が2行以上あれば止める */
  async 行の値(名称: string): Promise<Record<string, string> | null> {
    const 見出し = await this.見出し();
    const 全行 = this.表.locator("tbody tr");
    const 番号 = await 全行.evaluateAll((trs, n) => trs
      .map((tr, i) => ((tr.querySelector("td")?.textContent ?? "").replace(/\s+/g, " ").trim() === n ? i : -1))
      .filter((i) => i >= 0), 名称);
    if (番号.length > 1) throw new Error(`名称「${名称}」の行が ${番号.length} 行ある`);
    if (!番号.length) return null;
    // 読むのは対象の1行だけ（画像の赤枠もその行だけに付く）
    const 値 = (await 全行.nth(番号[0]).locator("td").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
    return Object.fromEntries(見出し.map((h, i) => [h, 値[i] ?? ""]));
  }

  /** データ行の名称の列（表示の順） */
  async 名称の並び(): Promise<string[]> {
    return this.表.locator("tbody tr").evaluateAll((trs) => trs.map((tr) => (tr.querySelector("td")?.textContent ?? "").replace(/\s+/g, " ").trim()));
  }

  /** 本文の中の入力欄・ボタン（保存・絞り込みなどの操作部）・ページ送りの数 */
  async 操作部品(): Promise<{ 入力欄: number; ボタン: number; ページ送り: number; フォーム: number }> {
    const b = this.本文;
    return {
      入力欄: await b.locator('input:not([type="hidden"]), select, textarea').count(),
      ボタン: await b.locator('button, input[type="submit"], input[type="button"]').count(),
      ページ送り: await b.locator(".pagination, nav[aria-label*='page' i]").count(),
      フォーム: await b.locator("form").count(),
    };
  }

  /** メニュー「データ管理」→「買取価格対応表」を押して開く */
  async メニューから買取価格対応表を開く(): Promise<void> {
    const link = this.page.locator('#nav-data_management a[href$="/data/buy_price_list"]').first();
    if (!(await link.isVisible().catch(() => false))) await this.page.locator('a[href="#nav-data_management"]').first().click();
    await expect(link, "メニューの「データ管理」→「買取価格対応表」").toBeVisible();
    await Promise.all([this.page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), link.click({ noWaitAfter: true })]);
  }
}
