/** M05-11 受注情報編集の「商品の追加」（商品検索ダイアログ）の操作。セレクタはここだけに書く */
import { Locator, Page, expect } from "@playwright/test";

export class ProductSearchDialog {
  constructor(readonly page: Page) {}
  get modal(): Locator { return this.page.locator("#addProduct"); }
  get 検索語(): Locator { return this.modal.locator('input[type="text"]').first(); }
  get カテゴリ(): Locator { return this.page.locator("#admin_search_product_category_id"); }
  get 結果(): Locator { return this.page.locator("#searchProductModalList"); }
  get 結果の行(): Locator { return this.結果.locator("table tbody tr"); }

  /** 「商品の追加」を押してダイアログを開く */
  async 開く(): Promise<void> {
    await this.page.locator('a[data-bs-target="#addProduct"]').first().click({ timeout: 20_000 });
    await expect(this.検索語, "商品名・ID・コードの入力欄").toBeVisible();
  }

  /** カテゴリーの選択肢から、表示名（前後の空白・階層の字下げを除く）が name の1つを選ぶ */
  async カテゴリを選ぶ(name: string): Promise<void> {
    const opts = await this.カテゴリ.locator("option").evaluateAll((os) => os.map((o) => ({ v: (o as HTMLOptionElement).value, t: (o.textContent ?? "").replace(/[\s　]+/g, " ").trim() })));
    const hit = opts.filter((o) => o.t === name || o.t.endsWith(` ${name}`) || o.t.endsWith(`>${name}`) || o.t.endsWith(`> ${name}`));
    if (hit.length !== 1) throw new Error(`カテゴリーの選択肢に「${name}」が ${hit.length} 件（選択肢 ${opts.length} 件）`);
    await this.カテゴリ.selectOption(hit[0].v);
  }

  /** 「検索」を押し、検索結果の応答が描かれるのを待つ */
  async 検索する(): Promise<void> {
    const res = this.page.waitForResponse((r) => new URL(r.url()).pathname.endsWith("/search/product") && r.request().method() === "POST", { timeout: 120_000 });
    await this.page.locator("#searchProductModalButton").click({ timeout: 20_000 });
    await res;
    await expect(this.結果.locator("table"), "商品検索の結果の表").toBeAttached({ timeout: 60_000 });
  }

  /** 検索結果の行の商品ID（1列目）の一覧 */
  async 結果の商品ID(): Promise<string[]> {
    return (await this.結果の行.locator("td:first-child").allTextContents()).map((t) => t.trim()).filter((t) => t !== "");
  }

  /** 検索結果の行に出た商品コード（規格の選択肢の属性）の一覧 */
  async 結果の商品コード(): Promise<string[]> {
    return this.結果.locator("option[data-product-code]").evaluateAll((os) => os.map((o) => o.getAttribute("data-product-code") ?? ""));
  }

  /** ページ送りの、番号 n のリンク */
  ページ番号(n: number): Locator { return this.結果.locator("#product_pagination a.page-link").filter({ hasText: new RegExp(`^\\s*${n}\\s*$`) }); }

  /** ページ送りの番号 n を押し、そのページの結果が描かれるのを待つ */
  async ページへ(n: number): Promise<void> {
    const link = this.ページ番号(n).first();
    await expect(link, `検索結果のページ送りの「${n}」`).toBeVisible({ timeout: 30_000 });
    const res = this.page.waitForResponse((r) => new URL(r.url()).pathname.includes(`/search/product/page/${n}`) && r.request().method() === "GET", { timeout: 120_000 });
    await link.click();
    await res;
    await expect(this.結果.locator("#product_pagination li.active"), `ページ送りの「${n}」が今のページ`).toHaveText(new RegExp(`^\\s*${n}\\s*$`), { timeout: 60_000 });
  }

  /** いまのページ番号（ページ送りの active の番号。ページ送りが無ければ null） */
  async 今のページ(): Promise<string | null> {
    const a = this.結果.locator("#product_pagination li.active");
    return (await a.count()) ? ((await a.first().textContent()) ?? "").trim() : null;
  }

  /** ダイアログの中の、表示件数を変える操作項目（表示件数の選択・「件」の切り替え）の数 */
  async 表示件数の操作項目の数(): Promise<number> {
    const sel = this.modal.locator('select[name*="page_count" i], select[id*="page_count" i], select[name*="pageCount" i], [data-page-count], .page-count');
    const 文言 = this.modal.getByText(/表示件数/);
    return (await sel.count()) + (await 文言.count());
  }
}
