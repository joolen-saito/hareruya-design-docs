/**
 * B05-01 のケースの手順で、会員がフロント（本店）のご注文方法指定画面で店頭受取の注文を確定する操作。
 * 画面の作りは pages/front/m05_11_order.ts・f04_order_flow.ts と同じ（配送方法・支払方法を選ぶと画面が再読み込みされる。
 * 「この内容で注文を確定します。」のチェックのあと「注文する」を押すと、ご注文完了画面へ移る）。期待値はここに書かない。
 */
import { expect, Page } from "@playwright/test";

const DELIVERY = 'input[name="_shopping_order[Shippings][0][Delivery]"]';
const PAYMENT = 'input[name="_shopping_order[Payment]"]';

type 選択肢 = { value: string; checked: boolean; label: string };
const 読む = (page: Page, sel: string): Promise<選択肢[]> => page.locator(sel).evaluateAll((nodes) => nodes.map((n) => ({
  value: (n as HTMLInputElement).value, checked: (n as HTMLInputElement).checked,
  label: ((n as HTMLInputElement).closest("label")?.textContent ?? "").replace(/\s+/g, " ").trim(),
})));

async function 選ぶ(page: Page, sel: string, 名前: string, 何の: string, what: string): Promise<void> {
  const cs = await 読む(page, sel);
  const pick = cs.find((c) => c.label === 名前);
  if (!pick) throw new Error(`${what}: ${何の}に「${名前}」が無い（ある選択肢: ${cs.map((c) => c.label).join("、") || "なし"}）`);
  for (let i = 0; i < 3 && !(await page.locator(`${sel}[value="${pick.value}"]`).isChecked()); i++) {
    await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }), page.locator(`${sel}[value="${pick.value}"]`).check({ force: true, timeout: 30_000 })]);
    await page.waitForLoadState("load");
  }
  await expect(page.locator(`${sel}[value="${pick.value}"]`), `${what}: ${何の}「${名前}」が選ばれた`).toBeChecked({ timeout: 30_000 });
}

/** ご注文方法指定画面で配送方法と支払方法を選び、「この内容で注文を確定します。」にチェックを入れる（注文はまだ確定しない） */
export async function 配送と支払を選ぶ(page: Page, v: { 配送方法: string; 支払方法: string }, what: string): Promise<void> {
  await 選ぶ(page, DELIVERY, v.配送方法, "配送方法", what);
  await 選ぶ(page, PAYMENT, v.支払方法, "支払方法", what);
  const accept = page.locator('input[name="_shopping_order[accept_order]"]');
  await expect(accept, `${what}: 「この内容で注文を確定します。」`).toHaveCount(1, { timeout: 30_000 });
  await accept.check({ force: true, timeout: 30_000 });
  await expect(page.locator("button[data-js-payment-submit]"), `${what}: 注文のボタンが押せる`).toBeEnabled({ timeout: 30_000 });
}

/** 「注文する」を押してご注文完了画面へ移り、表示されたご注文番号を返す */
export async function 注文するを押す(page: Page, what: string): Promise<string> {
  const submit = page.locator("button[data-js-payment-submit]");
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }), submit.click({ timeout: 30_000, noWaitAfter: true })]);
  await page.waitForLoadState("load");
  if (!/\/shopping\/complete/.test(page.url())) {
    const errors = (await page.locator(".p-hareruya-message-box--error, .ec-alert-warning, .error, .c-hareruya-form-input__field-error--server").allTextContents())
      .map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
    throw new Error(`${what}: 注文が確定しない（${page.url()}）: ${errors.join(" / ") || "画面にエラーの表示なし"}`);
  }
  const heading = page.getByText(/ご注文番号\s*\S+/).first();
  await expect(heading, `${what}: ご注文完了の画面のご注文番号`).toBeVisible({ timeout: 30_000 });
  const m = /ご注文番号\s*(\S+)/.exec((await heading.textContent()) ?? "");
  if (!m) throw new Error(`${what}: ご注文番号を読めない`);
  return m[1];
}
