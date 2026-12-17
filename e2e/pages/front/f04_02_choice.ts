/**
 * F04-02 ご注文方法指定画面の選択の操作（配送方法・支払方法・確定・注文・使用ポイント）。セレクタはここだけに書く。
 * 配送方法・支払方法を選ぶと画面が再読み込みされる。確定のチェックのあと「注文する」を押すと完了画面へ移る。
 */
import { expect, Locator, Page } from "@playwright/test";

export const 配送方法の入力 = 'input[name="_shopping_order[Shippings][0][Delivery]"]';
export const 支払方法の入力 = 'input[name="_shopping_order[Payment]"]';

const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

/** 選択肢（ラジオ）のラベルの一覧 */
export async function 選択肢の名前(page: Page, sel: string): Promise<string[]> {
  return page.locator(sel).evaluateAll((ns) => ns.map((n) => ((n as HTMLInputElement).closest("label")?.textContent ?? "").replace(/\s+/g, " ").trim()));
}

/** 選択中のラジオのラベル（無ければ空） */
export async function 選択中の名前(page: Page, sel: string): Promise<string> {
  return (await page.locator(`${sel}:checked`).evaluateAll((ns) => ns.map((n) => ((n as HTMLInputElement).closest("label")?.textContent ?? "").replace(/\s+/g, " ").trim())))[0] ?? "";
}

/** ラベルで選ぶ（選ぶと画面が再読み込みされるので、読み込みを待つ。すでに選ばれていれば何もしない） */
export async function ラベルで選ぶ(page: Page, sel: string, ラベル: string): Promise<void> {
  const row = page.locator(sel).locator("xpath=ancestor::label[1]").filter({ hasText: new RegExp(`^\\s*${ラベル.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) });
  await expect(row, `「${ラベル}」の選択肢`).toHaveCount(1, { timeout: 30_000 });
  const radio = row.locator(sel);
  if (await radio.isChecked()) return;
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }), radio.check({ force: true, timeout: 30_000 })]);
  await page.waitForLoadState("load");
}

export const 配送方法を選ぶ = (page: Page, ラベル: string) => ラベルで選ぶ(page, 配送方法の入力, ラベル);
export const 支払方法を選ぶ = (page: Page, ラベル: string) => ラベルで選ぶ(page, 支払方法の入力, ラベル);

export async function 再読み込みする(page: Page): Promise<void> {
  await page.reload();
  await page.waitForLoadState("load");
}

/** 「この内容で注文を確定します。」のチェックを入れる */
export async function 確定チェックを選ぶ(page: Page): Promise<void> {
  const accept = page.locator('input[name="_shopping_order[accept_order]"]');
  await expect(accept, "「この内容で注文を確定します。」のチェック").toHaveCount(1, { timeout: 30_000 });
  await accept.check({ force: true, timeout: 30_000 });
}

/** 「注文する」を押して、次の画面の読み込みまで待つ */
export async function 注文するを押す(page: Page): Promise<void> {
  const submit = page.locator("button[data-js-payment-submit]");
  await expect(submit, "確定のチェックで「注文する」が押せる").toBeEnabled({ timeout: 30_000 });
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }), submit.click({ timeout: 30_000, noWaitAfter: true })]);
  await page.waitForLoadState("load");
}

/** ご注文方法指定画面の使用ポイントの欄を「使う」にして値を入れ、変更の知らせを送って画面の再読み込みを待つ */
export async function 使用ポイントを入れる(page: Page, 値: number): Promise<void> {
  const area = page.locator("[data-js-point-interaction]").first();
  const use = area.locator("[data-js-point-use]").first();
  const id = await use.getAttribute("id");
  const label = id ? page.locator(`label[for="${id}"]`) : null;
  if (label && (await label.count()) > 0 && (await label.first().isVisible())) await label.first().click();
  else await use.check({ force: true });
  const input: Locator = area.locator("[data-js-point-input]").first();
  await expect(input, "使用ポイントの入力欄が入力できる").toBeEnabled({ timeout: 20_000 });
  await input.fill(String(値), { timeout: 20_000 });
  const nav = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }).catch(() => undefined);
  await input.dispatchEvent("change");
  await nav;
  await page.waitForLoadState("load");
}

export async function 使用ポイントの値(page: Page): Promise<string> {
  return page.locator("[data-js-point-interaction] [data-js-point-input]").first().inputValue();
}

/** ご注文内容の確認欄（右の欄）の文 */
export async function 確認欄の文(page: Page): Promise<string> {
  return norm(await page.locator("aside.p-hareruya-checkout__aside").first().innerText({ timeout: 20_000 }));
}
