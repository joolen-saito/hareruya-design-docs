/** F07-02 大会詳細検索（フロント）のページング（検索結果の上にある1組）の操作と読み取り */
import { Locator, Page, expect } from "@playwright/test";

export type ページ項目 =
  | { 種類: "前" | "次" | "省略記号" }
  | { 種類: "番号"; 番号: number; 現在: boolean };

export class EventPagingPage {
  constructor(readonly page: Page) {}

  /** 検索結果の上のページング（下にも同じものがあるので、上の1組） */
  get ページング(): Locator { return this.page.locator(".p-hareruya-pagination__list").first(); }

  /** 並んでいる項目（左から）。前・番号（現在かどうか）・省略記号・次 */
  async 項目(): Promise<ページ項目[]> {
    await expect(this.ページング, "ページング").toBeVisible({ timeout: 30_000 });
    return this.ページング.locator("> li").evaluateAll((lis) => lis.map((li) => {
      const c = li.className;
      if (c.includes("--prev")) return { 種類: "前" as const };
      if (c.includes("--next")) return { 種類: "次" as const };
      if (c.includes("--ellipsis")) return { 種類: "省略記号" as const };
      const n = Number((li.textContent ?? "").replace(/\s+/g, ""));
      return { 種類: "番号" as const, 番号: n, 現在: c.includes("--current") };
    }));
  }

  /** 並びを「前 1 … 4 5 [6] 7 … 11 次」の形の文字にする（エビデンスの実際の状態に使う） */
  static 文字(項目: ページ項目[]): string {
    return 項目.map((x) => x.種類 === "番号" ? (x.現在 ? `[${x.番号}]` : String(x.番号)) : x.種類 === "省略記号" ? "…" : x.種類).join(" ");
  }

  /** ページ番号のリンクを押し、移動後の画面（そのページ番号が現在になる）まで待つ */
  async 番号を押す(番号: number): Promise<void> {
    await this.移動する(this.ページング.locator(`a[data-page="${番号}"]`).first(), 番号);
  }
  async 次を押す(): Promise<void> {
    const 今 = await this.現在のページ();
    await this.移動する(this.ページング.locator(".p-hareruya-pagination__item--next a").first(), 今 + 1);
  }
  /** 末尾（最後のページ番号）を押す */
  async 末尾を押す(): Promise<number> {
    const nums = (await this.項目()).filter((x): x is Extract<ページ項目, { 種類: "番号" }> => x.種類 === "番号").map((x) => x.番号);
    const last = Math.max(...nums);
    await this.番号を押す(last);
    return last;
  }
  async 現在のページ(): Promise<number> {
    const c = (await this.項目()).find((x) => x.種類 === "番号" && x.現在);
    return c && c.種類 === "番号" ? c.番号 : 1;
  }
  private async 移動する(link: Locator, 移動先: number): Promise<void> {
    await expect(link, `ページ ${移動先} へ移るリンク`).toBeVisible({ timeout: 30_000 });
    await Promise.all([
      this.page.waitForResponse((r) => r.request().isNavigationRequest() && r.url().includes("/events/list"), { timeout: 60_000 }),
      link.click({ timeout: 20_000 }),
    ]);
    await this.page.waitForLoadState("load");
    await expect.poll(async () => (await this.現在のページ()), { timeout: 30_000, message: `ページ ${移動先} が現在のページになる` }).toBe(移動先);
  }

  /** 結果のカードのイベント名（上から） */
  async 結果のイベント名(): Promise<string[]> {
    return (await this.page.locator(".p-hareruya-event-card__title").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
  }
  /** 検索を実行済みの画面（結果の画面か、上限超過の表示か）の、上限超過の文 */
  async 上限超過の文(): Promise<string> {
    const l = this.page.locator(".p-hareruya-event-list__error");
    return (await l.count()) ? ((await l.first().innerText()) ?? "").replace(/\s+/g, " ").trim() : "";
  }
}
