/**
 * 買取の手動メール通知（入力画面）。
 * 画面の作り（アプリのテンプレートで確かめた）:
 * - 買取番号は7桁に0埋めした表示。テンプレ選択は必須のプルダウン（先頭は「選択してください」）。
 * - 「買取編集画面に戻る」は買取情報編集画面へのリンク。「確認」は送信ボタン。
 */
import { expect, Locator, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { 買取番号の表示 } from "./m07_buy";

const OPEN = 30_000;

export class ManualMailPage {
  constructor(private readonly page: Page) {}

  /** 直近に開いた画面のHTTPステータス（Networkで見る値） */
  直近のステータス = 0;

  get テンプレ選択(): Locator { return this.page.locator("#template-change"); }
  get 件名(): Locator { return this.page.locator('#purchase-mail-form input[name$="[subject]"]'); }
  get 本文(): Locator { return this.page.locator('#purchase-mail-form textarea[name$="[body]"]'); }

  /** 買取番号の手動メール通知（入力画面）を開き、HTTPステータスを返す */
  async 開く(番号: string): Promise<number> {
    return this.URLを開く(`/purchase/${Number(番号)}/mail`);
  }

  /** 管理画面のパスを開き、HTTPステータスを返す */
  async URLを開く(path: string): Promise<number> {
    const resp = await this.page.goto(adminUrl(path), { waitUntil: "load" });
    this.直近のステータス = resp?.status() ?? 0;
    return this.直近のステータス;
  }

  /** 画面に出ている買取番号（7桁表示） */
  async 買取番号を読む(): Promise<string> {
    const row = this.page.locator("#purchase-mail-form .row").filter({ has: this.page.locator("span", { hasText: /^買取番号$/ }) }).first();
    await expect(row, "買取番号の行").toBeVisible({ timeout: OPEN });
    return ((await row.locator(".col span").first().textContent()) ?? "").trim();
  }

  期待の買取番号(番号: string): string { return 買取番号の表示(番号); }

  async テンプレートの選択状態(): Promise<{ 値: string; 表示: string }> {
    const 値 = await this.テンプレ選択.inputValue();
    const 表示 = ((await this.テンプレ選択.locator("option:checked").textContent()) ?? "").trim();
    return { 値, 表示 };
  }

  async 件名と本文を読む(): Promise<{ 件名: string; 本文: string }> {
    return { 件名: await this.件名.inputValue(), 本文: await this.本文.inputValue() };
  }

  async 件名と本文を入れる(件名: string, 本文: string): Promise<void> {
    await this.件名.fill(件名);
    await this.本文.fill(本文);
  }

  /** 開発者ツールで、テンプレ選択のrequired属性を削除する */
  async テンプレのrequiredを外す(): Promise<void> {
    await this.テンプレ選択.evaluate((el) => el.removeAttribute("required"));
  }

  async 確認を押す(): Promise<void> {
    await Promise.all([
      this.page.waitForLoadState("load"),
      this.page.locator('#purchase-mail-form button[name="mode"][value="confirm"]').click({ timeout: OPEN }),
    ]);
    await this.page.waitForLoadState("load");
  }

  /** 入力画面の項目ごとのエラー表示の文（無ければ空） */
  async 項目のエラー(): Promise<string[]> {
    const t = await this.page.locator("#purchase-mail-form .invalid-feedback, #purchase-mail-form .form-error-message, #purchase-mail-form .text-danger").allInnerTexts();
    return t.map((s) => s.trim()).filter((s) => s);
  }

  async 買取編集画面へ戻る(): Promise<void> {
    await Promise.all([
      this.page.waitForLoadState("load"),
      this.page.locator("a.c-baseLink").filter({ hasText: /買取編集画面.*戻る/ }).click({ timeout: OPEN }),
    ]);
    await this.page.waitForLoadState("load");
  }
}
