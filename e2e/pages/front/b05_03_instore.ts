/**
 * B05-03 の店内注文（店内注文専用アカウント・支店店内注文専用アカウントの会員がフロントで注文する）。セレクタはここだけに書く。
 * 画面の作りは pages/front/f04_order_flow.ts と同じ（配送方法・支払方法を選ぶと画面が再読み込みされる。確定のチェックのあと「注文する」で完了画面へ移る）。
 * 違いは、配送方法・支払方法を「使ってよい候補」の名前の並びで選び、候補に無いものは選ばずに止めること
 * （本店の「店頭受取」はスマレジ連携の cron が外部へ送り、クレジットカードなどは外部の決済へ移るので、候補に入れない）。
 */
import { expect, Page } from "@playwright/test";
import { ShoppingPage, カートに入れる } from "./f04_shopping";

const DELIVERY = 'input[name="_shopping_order[Shippings][0][Delivery]"]';
const PAYMENT = 'input[name="_shopping_order[Payment]"]';

type 選択肢 = { value: string; label: string; checked: boolean };
async function 選択肢を読む(page: Page, sel: string): Promise<選択肢[]> {
  return page.locator(sel).evaluateAll((ns) => ns.map((n) => ({
    value: (n as HTMLInputElement).value,
    label: ((n as HTMLInputElement).closest("label")?.textContent ?? "").replace(/\s+/g, " ").trim(),
    checked: (n as HTMLInputElement).checked,
  })));
}

/** 候補の名前の順に、画面にある最初のものを選ぶ（選ぶと画面が再読み込みされる）。選んだ名前を返す */
async function 候補から選ぶ(page: Page, sel: string, 候補: string[], 名: string, what: string): Promise<string> {
  const cs = await 選択肢を読む(page, sel);
  const pick = 候補.map((k) => cs.find((c) => c.label === k)).find((c): c is 選択肢 => c !== undefined);
  if (!pick) throw new Error(`${what}: ${名}に使ってよい候補（${候補.join("・")}）が無い（ある選択肢: ${cs.map((c) => c.label).join("、") || "なし"}）。選ばずに止める`);
  const input = page.locator(`${sel}[value="${pick.value}"]`);
  for (let i = 0; i < 3 && !(await input.isChecked()); i++) {
    await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 }), input.check({ force: true, timeout: 30_000 })]);
    await page.waitForLoadState("load");
  }
  await expect(page.locator(`${sel}[value="${pick.value}"]`), `${what}: ${名}「${pick.label}」が選ばれた`).toBeChecked({ timeout: 30_000 });
  return pick.label;
}

/**
 * ログイン済みの会員で、店舗ページ（base。本店は空・支店は "/<支店URL>"）の商品をカートに入れ、ご注文方法指定画面で配送方法・支払方法を
 * 候補から選んで注文を確定する。カートは呼ぶ側で空にしておく。完了画面のご注文番号またはTC注文番号と、選んだ配送方法・支払方法を返す
 */
export async function 店内注文を確定する(page: Page, v: {
  base: string; 商品ID: string; 数量: number; 配送方法の候補: string[]; 支払方法の候補: string[]; what: string;
}): Promise<{ 注文番号: string | null; TC注文番号: string | null; 配送方法: string; 支払方法: string }> {
  await カートに入れる(page, v.base, v.商品ID, v.数量, `${v.what}: カートに入れる`);
  await new ShoppingPage(page).買い物かごから開く(v.base);
  const 配送方法 = await 候補から選ぶ(page, DELIVERY, v.配送方法の候補, "配送方法", v.what);
  const 支払方法 = await 候補から選ぶ(page, PAYMENT, v.支払方法の候補, "支払方法", v.what);
  // 支払方法を選んだ再読み込みで配送方法が戻っていないか
  const 配送の今 = (await 選択肢を読む(page, DELIVERY)).find((c) => c.checked)?.label ?? "";
  if (配送の今 !== 配送方法) throw new Error(`${v.what}: 支払方法を選んだあと、配送方法が「${配送の今}」になった（「${配送方法}」のはず）。確定せずに止める`);
  const accept = page.locator('input[name="_shopping_order[accept_order]"]');
  await expect(accept, `${v.what}: 「この内容で注文を確定します。」`).toHaveCount(1, { timeout: 30_000 });
  await accept.check({ force: true, timeout: 30_000 });
  const submit = page.locator("button[data-js-payment-submit]");
  await expect(submit, `${v.what}: 確定のチェックで注文のボタンが押せる`).toBeEnabled({ timeout: 30_000 });
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }), submit.click({ timeout: 30_000, noWaitAfter: true })]);
  await page.waitForLoadState("load");
  if (!/\/shopping\/complete/.test(page.url())) {
    const errors = (await page.locator(".p-hareruya-message-box--error, .ec-alert-warning, .error, .c-hareruya-form-input__field-error--server").allTextContents()).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
    throw new Error(`${v.what}: 注文が確定しない（${page.url()}）: ${errors.join(" / ") || "画面にエラーの表示なし"}`);
  }
  // 店内注文の会員の完了画面は「ご注文番号」でなく「TC注文番号」（店頭注文番号）を出す（2026-12-03 開発環境で確かめた）
  const heading = page.getByText(/(ご注文番号|TC注文番号)\s*\S+/).first();
  await expect(heading, `${v.what}: ご注文完了の画面のご注文番号またはTC注文番号`).toBeVisible({ timeout: 30_000 });
  const t = (await heading.textContent()) ?? "";
  const 注文 = /ご注文番号\s*(\S+)/.exec(t)?.[1] ?? null;
  const tc = /TC注文番号\s*(\S+)/.exec(t)?.[1] ?? null;
  if (!注文 && !tc) throw new Error(`${v.what}: ご注文番号もTC注文番号も読めない（${t}）`);
  return { 注文番号: 注文, TC注文番号: tc, 配送方法, 支払方法 };
}
