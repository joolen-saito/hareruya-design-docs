/** F06-23 お問い合わせ履歴（フロントのマイページ）の操作。セレクタ・アドレスはここだけに書く。正本: cases/F06-23_test_cases.tsv */
import { expect, Locator, Page, test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { 押して移るのを待つ } from "./nav_click";

const T = 30_000;
export type 言語 = "ja" | "en";

/** お問い合わせ画面の件名の選択肢（種別ID＝選択肢の値と、表示の名前）。シードが使う種別を決めるのに使う */
export async function 件名の種別一覧(page: Page, 言: 言語): Promise<{ 種別ID: string; 名称: string }[]> {
  await page.goto(`${BASE_URL}/${言}/contact`, { timeout: 60_000 });
  await page.waitForLoadState("load");
  return page.locator("#contact_subject option").evaluateAll((os) => os
    .map((o) => ({ 種別ID: (o as HTMLOptionElement).value, 名称: (o.textContent ?? "").trim() })).filter((o) => o.種別ID !== "" && o.名称 !== ""));
}

export class ContactHistoryPage {
  constructor(readonly page: Page, readonly 言語: 言語 = "ja") { page.setDefaultTimeout(T); }
  get path(): string { return new URL(this.page.url()).pathname; }
  private url(p: string): string { return `${BASE_URL}/${this.言語}${p}`; }

  async ログインする(メール: string, パスワード: string): Promise<void> {
    await this.page.goto(this.url("/mypage/login"), { timeout: 60_000 });
    await this.page.waitForLoadState("load");
    const form = this.page.locator("form#login_mypage");
    await form.locator("#login_email").fill(メール, { timeout: T });
    await form.locator("#login_pass").fill(パスワード, { timeout: T });
    await Promise.all([this.page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }), form.locator("button[type=submit]").click({ timeout: T, noWaitAfter: true })]);
    await this.page.waitForLoadState("load");
  }
  async 開く(): Promise<void> {
    await this.page.goto(this.url("/contact/history"), { timeout: 60_000 });
    await this.page.waitForLoadState("load");
  }
  /**
   * ヘッダーの商品詳細検索のパネルが開いていたら閉じる（開いたままだと画面の撮影で履歴の一覧を覆う）。
   * 開くアニメーションの途中で撮ると半透明のパネルが写るので、少し待ってから見て、閉じたことを確かめる。
   */
  async 商品詳細検索のパネルを閉じる(): Promise<void> {
    await this.page.waitForTimeout(1_500);
    const パネル = this.page.locator("#product-detailed-search-modal");
    if ((await パネル.count()) === 0 || !(await パネル.isVisible())) return;
    await パネル.locator('[data-modal-close="search"]').first().click({ timeout: 10_000 }).catch(async () => { await this.page.keyboard.press("Escape"); });
    await expect(パネル, "商品詳細検索のパネルが閉じる").toBeHidden({ timeout: 10_000 });
    await this.page.waitForTimeout(1_000);
  }
  async 履歴画面である(): Promise<boolean> { return (await this.page.locator(".p-hareruya-history-list").count()) > 0 && /contact\/history/.test(this.path); }
  get パンくず(): Locator { return this.page.locator("nav.p-hareruya-breadcrumb"); }
  get パンくず現在地(): Locator { return this.page.locator(".p-hareruya-breadcrumb__current").first(); }
  async 現在地がリンクか(): Promise<boolean> {
    const cur = this.パンくず現在地;
    return (await cur.locator("a").count()) > 0 || (await cur.evaluate((e) => !!e.closest("a")));
  }
  get パンくずホーム(): Locator { return this.page.locator("a.p-hareruya-breadcrumb__link").first(); }
  get マイページへ戻る(): Locator { return this.page.locator(".p-hareruya-history-list__btn a").first(); }
  async 件数の表示(): Promise<string> {
    const c = this.page.locator(".p-hareruya-toolbar__count");
    return (await c.count()) === 0 ? "" : ((await c.first().innerText()) ?? "").replace(/\s+/g, " ").trim();
  }
  // ---- 一覧の行 ----
  get 一覧の行(): Locator { return this.page.locator(".p-hareruya-contact-list__item"); }
  /** 一覧の行（上から順）の問い合わせ日時・お問い合わせ種別・お問い合わせ番号 */
  async 行の内容(): Promise<{ 日時: string; 種別: string; 番号: string }[]> {
    const rows = this.一覧の行;
    const out: { 日時: string; 種別: string; 番号: string }[] = [];
    for (let i = 0; i < (await rows.count()); i++) {
      const r = rows.nth(i);
      const t = async (sel: string) => ((await r.locator(sel).first().innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").trim();
      out.push({ 日時: await t(".p-hareruya-contact-list__date"), 種別: await t(".p-hareruya-contact-list__subject"), 番号: /(\d+)/.exec(await t(".p-hareruya-contact-list__number"))?.[1] ?? "" });
    }
    return out;
  }
  /** 一覧のうち、問い合わせ日時の表示が一致する行（無ければ undefined） */
  async 日時の行(日時: string): Promise<{ 日時: string; 種別: string; 番号: string } | undefined> {
    return (await this.行の内容()).find((r) => r.日時 === 日時);
  }
  /**
   * 一覧のうち、問い合わせ日時の数字の並び（年・月・日・時・分）が一致する行（無ければ undefined）。
   * 日本語表示の一覧の日時の書式（設計は「Y年m月d日 H:i」）の違いを問わずに、送信日時で行を探すのに使う。書式そのものは呼び出し側で確かめる
   */
  async 日時の数字が合う行(日時: string): Promise<{ 日時: string; 種別: string; 番号: string } | undefined> {
    const 数字 = (t: string) => t.replace(/\D/g, "");
    return (await this.行の内容()).find((r) => 数字(r.日時) === 数字(日時));
  }
  /** 番号の行の、押す対象（種別・番号） */
  番号の行(番号: string): Locator {
    return this.一覧の行.filter({ has: this.page.locator(".p-hareruya-contact-list__number", { hasText: new RegExp(`[：:]\\s*${番号}\\s*[）)]`) }) });
  }
  get 行の種別(): string { return ".p-hareruya-contact-list__subject"; }
  get 行の番号(): string { return ".p-hareruya-contact-list__number"; }

  async 履歴なしの案内(): Promise<string> {
    const m = this.page.locator(".p-hareruya-history-list__title .p-hareruya-message-box--info");
    return (await m.count()) === 0 ? "" : ((await m.first().innerText()) ?? "").replace(/\s+/g, " ").trim();
  }
  /** 画面上部（見出しまわり）の文 */
  async 画面上部の文(): Promise<string> {
    const c = this.page.locator(".p-hareruya-history-list__container");
    return (await c.count()) === 0 ? "" : ((await c.first().innerText()) ?? "").replace(/\s+/g, " ").trim();
  }
  async 押して遷移する(l: Locator): Promise<void> {
    // 押す操作だけを行い、移るのを待つ（押せているのに click の待ちが時間切れになり、移った先で押し直してしまうのを防ぐ。pages/front/nav_click.ts）
    await 押して移るのを待つ(this.page, l, { 直接送るときの注記: "正本の外の補い" });
  }
}
