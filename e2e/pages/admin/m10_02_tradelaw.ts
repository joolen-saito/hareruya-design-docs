/**
 * M10-02 特定商取引法設定画面（メニュー「設定」→「店舗設定」→「特定商取引法設定」）。セレクタ・アドレスはここだけに書く。
 *
 * 画面の作り（アプリの TradeLawController・TradeLawMallType・tradelaw.twig で確かめた）:
 * - モールの店舗基本情報の特定商取引法の行（名称・説明の2欄）が並ぶ1つのフォーム。「登録」で全行を送る。
 * - 正本の13項目（販売業者・運営責任者・所在地・TEL の3欄・FAX の3欄・メールアドレス・URL など）の入力欄は無い。
 * - 保存できたら同じ画面へ戻り、上部に完了のメッセージが出る。
 */
import { expect, Locator, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectSaved } from "./common";

const PATH = "/setting/shop/tradelaw";
const FORM = "form:has(tr[id^='tradeLawRow_'])";

export type 特定商取引法の控え = { 名称: string; 説明: string }[];

export class TradeLawPage {
  constructor(readonly page: Page) { page.setDefaultTimeout(60_000); }
  get path(): string { return new URL(this.page.url()).pathname; }
  async 開く(): Promise<void> {
    await this.page.goto(adminUrl(PATH), { timeout: 60_000 });
    await this.page.waitForLoadState("load");
    await expect(this.行().first(), "特定商取引法設定画面の行が表示されない").toBeVisible({ timeout: 60_000 });
  }
  行(): Locator { return this.page.locator("tr[id^='tradeLawRow_']"); }
  private 名称欄(i: number): Locator { return this.page.locator(`[name='form[TradeLaws][${i}][name]']`); }
  private 説明欄(i: number): Locator { return this.page.locator(`[name='form[TradeLaws][${i}][description]']`); }
  get トークン(): Locator { return this.page.locator("[name='form[_token]']"); }
  get 登録ボタン(): Locator { return this.page.locator(`${FORM} button.btn-ec-conversion[type=submit]`).first(); }
  get 完了メッセージ(): Locator { return this.page.locator(".alert-success"); }

  /** 全行の名称・説明を読む（画面の並び順） */
  async 全部読む(): Promise<特定商取引法の控え> {
    const n = await this.行().count();
    const out: 特定商取引法の控え = [];
    for (let i = 0; i < n; i++) out.push({ 名称: await this.名称欄(i).inputValue(), 説明: await this.説明欄(i).inputValue() });
    return out;
  }
  /** 名称がその値の行の番号（画面の並びの0始まり）。無ければ止める */
  async 行の番号(名称: string): Promise<number> {
    const all = await this.全部読む();
    const i = all.findIndex((r) => r.名称 === 名称);
    if (i < 0) throw new Error(`特定商取引法設定に名称「${名称}」の行が無い（${all.map((r) => r.名称).join("、")}）`);
    return i;
  }
  async 説明を入れる(名称: string, 値: string): Promise<void> { await this.説明欄(await this.行の番号(名称)).fill(値); }
  async 説明を読む(名称: string): Promise<string> { return this.説明欄(await this.行の番号(名称)).inputValue(); }
  async トークンを書き換える(値: string): Promise<void> {
    await expect(this.トークン, "なりすまし対策の検証値の入力要素").toHaveCount(1);
    await this.トークン.evaluate((e, v) => { (e as HTMLInputElement).value = v; }, 値);
  }
  /** 「登録」を押し、送信の応答と画面の移動を待つ。応答の状態コードを返す */
  async 登録を押す(): Promise<number | null> {
    const res = this.page.waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.endsWith(PATH), { timeout: 120_000 }).catch(() => null);
    await this.登録ボタン.click({ timeout: 30_000 });
    const r = await res;
    await this.page.waitForLoadState("load");
    return r ? r.status() : null;
  }
  /** シード・戻し用: 全行を控えの値にして登録し、保存を確かめる */
  async 控えへ戻して保存する(控え: 特定商取引法の控え, what: string): Promise<void> {
    await this.開く();
    const n = await this.行().count();
    if (n !== 控え.length) throw new Error(`${what}: 行の数が控え（${控え.length}）と違う（${n}）`);
    for (let i = 0; i < n; i++) { await this.名称欄(i).fill(控え[i].名称); await this.説明欄(i).fill(控え[i].説明); }
    await this.登録を押す();
    await expectSaved(this.page, what);
  }
  /** シード用: 名称の行の説明を値にして登録し、保存を確かめる */
  async 説明を入れて保存する(名称: string, 値: string, what: string): Promise<void> {
    await this.開く();
    await this.説明を入れる(名称, 値);
    await this.登録を押す();
    await expectSaved(this.page, what);
  }
}
