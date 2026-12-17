/**
 * 税率設定（メニュー「設定」→「基本情報設定」→「税率設定」）。M10-07 の画面操作。セレクタはここだけに書く。
 * 画面の作り（アプリのテンプレートで確かめた）: 上に新規追加の行（form#form1）、その下に共通税率の一覧。一覧の各行は鉛筆で入力欄に切り替わり、
 * 「決定」で保存する。削除は行の×からモーダルを開き、モーダルの「削除」で行う。
 */
import { expect, Locator, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectSaved } from "./common";

const TAX = "/setting/shop/tax";
const NEW = "/setting/shop/tax/new";
const F = (n: string) => `[name="tax_rule[${n}]"]`;

export type 税率の行 = { id: string; 税率: string; 規則: string; 日時: string };
export type 税率の入力 = { 税率: string; 規則: string; 日時: string };

/** 「2032-01-01 10:00」→ 日時の入力欄の値「2032-01-01T10:00」 */
export const 入力用の日時 = (s: string): string => s.replace(" ", "T");
/**
 * 一覧の表示「2030/01/01 9:00」→「2030-01-01 09:00」。一覧は時を0で埋めない（「2020/01/01 0:00」）ので、月・日・時を2桁にそろえる。
 * 日時でない表示（「基本税率設定」）はそのまま返す。
 */
export const 日時に直す = (s: string): string => {
  const t = s.trim();
  const m = t.match(/^(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})[ T]+(\d{1,2}):(\d{2})/);
  if (!m) return t.replace(/\//g, "-");
  const z = (x: string) => x.padStart(2, "0");
  return `${m[1]}-${z(m[2])}-${z(m[3])} ${z(m[4])}:${m[5]}`;
};

export class TaxPage {
  constructor(readonly page: Page) {}
  /** 税率設定画面（一覧）を開く。パスを渡すと、そのパスを開く。HTTPステータスを返す */
  async 開く(path = TAX): Promise<number> {
    const resp = await this.page.goto(adminUrl(path), { timeout: 60_000, waitUntil: "load" });
    return resp?.status() ?? 0;
  }
  async 新規追加状態で開く(): Promise<void> {
    await this.page.goto(adminUrl(NEW), { timeout: 60_000 });
    await this.page.waitForLoadState("load");
    await expect(this.新規行.locator(F("tax_rate")), "新規追加の消費税率欄").toBeVisible({ timeout: 30_000 });
  }
  get パス(): string { return new URL(this.page.url()).pathname; }
  get 一覧の画面か(): boolean { return this.パス.endsWith(TAX); }
  get 新規追加の画面か(): boolean { return this.パス.endsWith(NEW); }

  // ---- 新規追加の行 ----
  get 新規行(): Locator { return this.page.locator("#tax_rule_item_new"); }
  /** 数値・日時の入力欄は文字を入れられない種類なので、入れる前に種類をテキストへ書き換える（全角数字などの入力確認用） */
  private async 生で入れる(l: Locator, v: string): Promise<void> {
    await l.evaluate((el) => { const i = el as HTMLInputElement; i.value = ""; i.setAttribute("type", "text"); i.type = "text"; });
    await l.fill(v, { timeout: 30_000 });
    const 入った = await l.inputValue();
    if (入った !== v) throw new Error(`E2Eの止め: 入力欄の種類を文字入力に書き換えても全角の値が入らなかった（入れた値「${v}」・欄の値「${入った}」）。アプリの判定は見ていない`);
  }
  async 新規に入れる(v: Partial<税率の入力>, 生 = false): Promise<void> {
    const r = this.新規行;
    if (v.税率 !== undefined) { if (生) await this.生で入れる(r.locator(F("tax_rate")), v.税率); else await r.locator(F("tax_rate")).fill(v.税率, { timeout: 30_000 }); }
    if (v.規則 !== undefined) await r.locator(F("rounding_type")).selectOption({ label: v.規則 }, { timeout: 30_000 });
    if (v.日時 !== undefined) { if (生) await this.生で入れる(r.locator(F("apply_date")), v.日時); else await r.locator(F("apply_date")).fill(入力用の日時(v.日時), { timeout: 30_000 }); }
  }
  async 新規の規則の選択(): Promise<string> { return ((await this.新規行.locator(`${F("rounding_type")} option:checked`).textContent()) ?? "").trim(); }
  async 新規の入力値(): Promise<税率の入力> {
    const r = this.新規行;
    return { 税率: await r.locator(F("tax_rate")).inputValue(), 規則: await this.新規の規則の選択(), 日時: (await r.locator(F("apply_date")).inputValue()).replace("T", " ") };
  }
  async 登録を押す(): Promise<void> {
    await Promise.all([this.page.waitForLoadState("load"), this.新規行.locator('button[type="submit"]').click({ timeout: 30_000 })]);
    await this.page.waitForLoadState("load");
  }
  async 登録して保存を確かめる(what: string): Promise<void> { await this.登録を押す(); await expectSaved(this.page, what); }
  async 新規追加する(v: 税率の入力, what: string): Promise<void> {
    await this.新規追加状態で開く();
    await this.新規に入れる(v);
    await this.登録して保存を確かめる(what);
  }

  // ---- 一覧 ----
  行(id: string): Locator { return this.page.locator(`#ex-tax_rule-${id}`); }
  /** 一覧の全行（上から表示のまま）。表示の文字を読む */
  async 一覧を読む(): Promise<税率の行[]> {
    await expect(this.page.locator("#tax_rule_item_new"), "税率設定画面").toBeVisible({ timeout: 30_000 });
    return this.page.locator("tr.tax_rule_list_item").evaluateAll((trs) => (trs as HTMLElement[]).map((tr) => {
      const spans = Array.from(tr.querySelectorAll<HTMLElement>(".list span")).map((s) => (s.textContent ?? "").trim());
      // 表示の並び: 税率の数字・「%」・課税規則・適用日時
      return { id: tr.id.replace("ex-tax_rule-", ""), 税率: spans[0] ?? "", 規則: spans[2] ?? "", 日時: spans[3] ?? "" };
    }));
  }
  /** 商品別税率設定（個別税率設定）の入力欄・登録ボタンの数と、共通税率設定の各欄・登録ボタンが見えるか（IT-M10-07-044） */
  async 税率の入力欄を読む(): Promise<{ 商品別の欄: number; 商品別の見出し: number; 共通: Record<"消費税率" | "課税規則" | "適用日時" | "登録", boolean> }> {
    await expect(this.新規行, "税率設定画面").toBeVisible({ timeout: 30_000 });
    // 商品別税率の欄: 商品・商品規格を選ぶ欄や、名前に product を含む税率の欄。見出し: 「商品別税率」「個別税率」の文字
    const 商品別の欄 = await this.page.locator('form [name*="product" i], form [name*="tax_rule_product" i], form [id*="product_tax" i]').count();
    const 商品別の見出し = await this.page.getByText(/商品別税率|個別税率/).count();
    const 見える = async (l: Locator) => (await l.count()) > 0 && (await l.first().isVisible());
    return {
      商品別の欄, 商品別の見出し,
      共通: {
        消費税率: await 見える(this.新規行.locator(F("tax_rate"))), 課税規則: await 見える(this.新規行.locator(F("rounding_type"))),
        適用日時: await 見える(this.新規行.locator(F("apply_date"))), 登録: await 見える(this.新規行.locator('button[type="submit"]')),
      },
    };
  }
  async 日時でIDを探す(日時: string): Promise<string | null> {
    const 行 = (await this.一覧を読む()).filter((r) => 日時に直す(r.日時) === 日時);
    return 行.length ? 行[0].id : null;
  }
  async 編集にする(id: string): Promise<void> {
    await this.行(id).locator("a.edit-button").click({ timeout: 30_000 });
    await expect(this.行(id).locator(F("tax_rate")), "行の入力欄").toBeVisible({ timeout: 30_000 });
  }
  async 行の入力値(id: string): Promise<税率の入力> {
    const r = this.行(id);
    return {
      税率: await r.locator(F("tax_rate")).inputValue(),
      規則: ((await r.locator(`${F("rounding_type")} option:checked`).textContent()) ?? "").trim(),
      日時: (await r.locator(F("apply_date")).inputValue()).replace("T", " "),
    };
  }
  async 行に入れる(id: string, v: Partial<税率の入力>): Promise<void> {
    const r = this.行(id);
    if (v.税率 !== undefined) await r.locator(F("tax_rate")).fill(v.税率, { timeout: 30_000 });
    if (v.規則 !== undefined) await r.locator(F("rounding_type")).selectOption({ label: v.規則 }, { timeout: 30_000 });
    if (v.日時 !== undefined) await r.locator(F("apply_date")).fill(入力用の日時(v.日時), { timeout: 30_000 });
  }
  async 決定を押す(id: string): Promise<void> {
    await Promise.all([this.page.waitForLoadState("load"), this.行(id).locator(".edit button[type=submit]").click({ timeout: 30_000 })]);
    await this.page.waitForLoadState("load");
  }
  async 決定して保存を確かめる(id: string, what: string): Promise<void> { await this.決定を押す(id); await expectSaved(this.page, what); }

  // ---- 送信を待つ（ケースの手順用。押す系は読み込み済みの画面の load を待つだけで、画面の移動を待たない） ----
  /**
   * ボタン（リンク）を押し、税率設定への送信（POST）の応答と、応答の画面への移動を待つ。
   * 送られなかったときは 応答 が null で、ブラウザの入力チェックで止まった欄の名前を 入力チェックで止まった に返す。
   */
  async 押して送信を待つ(ボタン: Locator): Promise<{ 応答: number | null; 入力チェックで止まった: string[] }> {
    const 応答 = this.page
      .waitForResponse((r) => r.request().method() === "POST" && new URL(r.url()).pathname.includes(TAX), { timeout: 30_000 })
      .catch(() => null);
    const 移動 = this.page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => null);
    await ボタン.click({ timeout: 30_000 });
    const res = await 応答;
    if (res) await 移動;
    await this.page.waitForLoadState("load");
    const 止まった = res ? [] : await ボタン.evaluate((b) => {
      const f = (b as HTMLButtonElement).form;
      if (!f) return [];
      return Array.from(f.elements).filter((e) => !(e as HTMLInputElement).checkValidity()).map((e) => (e as HTMLInputElement).name);
    }).catch(() => [] as string[]);
    return { 応答: res ? res.status() : null, 入力チェックで止まった: 止まった };
  }
  async 登録を押して待つ() { return this.押して送信を待つ(this.新規行.locator('button[type="submit"]')); }
  async 決定を押して待つ(id: string) { return this.押して送信を待つ(this.行(id).locator(".edit button[type=submit]")); }
  async モーダルで削除して待つ(id: string) { return this.押して送信を待つ(this.page.locator(`#DeleteModal_${id} a.btn-ec-delete`)); }
  get 成功の表示(): Locator { return this.page.locator(".alert-success"); }

  // ---- 削除 ----
  async 削除のモーダルを開く(id: string): Promise<void> {
    await this.行(id).locator(`a[data-bs-target="#DeleteModal_${id}"]`).click({ timeout: 30_000 });
    await expect(this.page.locator(`#DeleteModal_${id}`), "削除確認モーダル").toBeVisible({ timeout: 30_000 });
  }
  async モーダルで削除する(id: string): Promise<void> {
    await Promise.all([this.page.waitForLoadState("load"), this.page.locator(`#DeleteModal_${id} a.btn-ec-delete`).click({ timeout: 30_000 })]);
    await this.page.waitForLoadState("load");
  }
  async モーダルでキャンセルする(id: string): Promise<void> {
    await this.page.locator(`#DeleteModal_${id} button[data-bs-dismiss="modal"]`).last().click({ timeout: 30_000 });
    await expect(this.page.locator(`#DeleteModal_${id}`), "削除確認モーダルが閉じる").toBeHidden({ timeout: 30_000 });
  }
  /** 開いて、モーダルで削除する（後始末用。行が無ければ何もしない） */
  async あれば削除する(id: string): Promise<boolean> {
    await this.開く();
    if ((await this.行(id).count()) === 0) return false;
    await this.削除のモーダルを開く(id);
    await this.モーダルで削除する(id);
    return true;
  }
}
