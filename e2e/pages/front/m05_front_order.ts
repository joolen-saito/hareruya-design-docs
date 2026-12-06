/**
 * M05 の各機能のシードが使う、フロント（本店のサイト）での注文。
 * シード表の文:「本店のフロント画面に登録済みの試験用会員でログインする（試験用会員が無ければ、フロントの新規会員登録画面で必須項目を入れて登録する）。
 * 商品詳細画面で販売中の商品1点を「カートに追加」し、カート画面からご注文手続き画面へ進み、お支払い方法に銀行振込以外で外部の決済画面へ移らない方法を選び、
 * ご注文内容のご確認画面で「注文する」を押す。ご注文完了画面に表示されたご注文番号を控える」
 *
 * 会員の登録は、フロントの新規会員登録画面で行い、本登録のメールは手元のメールの受け口で読む（依頼者決定 2026-10-31）。
 * 商品は手元のDBにある販売中の商品を使う（商品詳細の価格・在庫の表の、数量を入れられる先頭の規格の行）。
 * 支払方法は「代金引換」（銀行振込以外で、外部の決済画面へ移らない方法）。配送方法は、必要なら出荷指示リストから除外されないものを選ぶ。
 */
import { Browser, expect, Page } from "@playwright/test";
import { BASE_URL, ENV_NAME, MAIL_URL, SETUP_ADMIN } from "../../config/env";
import { 販売中の商品ID } from "../../db/m05_front_order";
import { hideDebugToolbar, withAdminSession } from "../../lib/session";
import { withCreateOnceLock } from "../../lib/create_once_lock";
import { customerStateByEmail } from "../admin/customer";
import { clearCart, frontLogin } from "../admin/m04_19_order_shortage";
import { FrontMember, registerFrontMember } from "./member_entry";

const front = (p: string) => `${BASE_URL}/ja${p}`;
const PAYMENTS = ["代金引換", "郵便振替", "現金書留"];
/** 出荷指示リストから除外される配送方法（アプリの設定）。出荷指示リストに載る注文では選ばない */
const EXCLUDED_DELIVERIES = ["店頭受取", "スムーズ店頭受取", "晴れる屋定期便"];

/** 共有の試験用会員（無ければフロントの新規会員登録画面で登録する） */
export const M05_BUYER: FrontMember = {
  姓: "試験会員", 名: "受注管理購入", セイ: "シケンカイイン", メイ: "ジュチュウカンリコウニュウ",
  メール: "e2e-m05-buyer@example.test", パスワード: "Passw0rd!E2EM05",
};

let buyerReady = false;
/** 会員が本会員としていればそのまま使い、いなければ登録する（本登録のメールを読む） */
export async function ensureFrontMember(browser: Browser, m: FrontMember): Promise<void> {
  const state = await withAdminSession(browser, SETUP_ADMIN, (page) => customerStateByEmail(page, m.メール));
  if (state === "本会員") return;
  if (state === "仮会員") throw new Error(`試験用の会員 ${m.メール} が仮会員のまま。本登録のメールのURLを開いて本会員にしてから流す`);
  if (!MAIL_URL) throw new Error(`E2E_ENV=${ENV_NAME} では試験用の会員を登録できない（本登録のメールを読めない。E2E_MAIL_URL を与える）`);
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    await registerFrontMember(await context.newPage(), m);
  } finally {
    await context.close();
  }
  const after = await withAdminSession(browser, SETUP_ADMIN, (page) => customerStateByEmail(page, m.メール));
  if (after !== "本会員") throw new Error(`試験用の会員 ${m.メール} を登録したが、会員一覧で本会員にならない（${after ?? "見つからない"}）`);
}
export async function ensureBuyer(browser: Browser): Promise<void> {
  if (buyerReady) return;
  await ensureFrontMember(browser, M05_BUYER);
  buyerReady = true;
}

/** 商品詳細の画面で、数量を入れられる先頭の規格の行に1点を入れて「カートに入れる」を押す */
async function addFirstAvailable(page: Page, 商品ID: string, what: string): Promise<void> {
  await page.goto(front(`/products/detail/${商品ID}`));
  await page.waitForLoadState("load");
  const form = page.locator(`form#productForm${商品ID}`);
  await expect(form, `${what}: 商品詳細の画面（商品ID ${商品ID}）`).toHaveCount(1);
  const table = form.locator('[id^="priceTable-"]:visible');
  await expect(table, `${what}: 商品詳細の価格・在庫の表`).toHaveCount(1);
  const qty = table.locator("tbody tr .qty-label:visible").first();
  await expect(qty, `${what}: 数量を入れられる規格の行`).toBeVisible();
  await qty.fill("1");
  await qty.blur();
  const row = qty.locator("xpath=ancestor::tr[1]");
  await expect(row.locator(".qty-input"), `${what}: 入れた数量が送信用の数量の欄へ写る`).toHaveValue("1");
  const button = form.locator("button.add-cart");
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/products/add_cart/${商品ID}`) && r.request().method() === "POST"),
    button.dispatchEvent("click"),
  ]);
  if (res.status() >= 400) throw new Error(`${what}: カートへの追加の応答が ${res.status()}`);
  const body = await res.json().catch(() => null) as { done?: boolean; messages?: string[] } | null;
  if (body && body.done === false) throw new Error(`${what}: カートに入れられない: ${(body.messages ?? []).join(" / ")}`);
}

/**
 * 支払方法に「代金引換」が無いときは、配送方法を代金引換を選べるもの（出荷指示リストから除外されないもの）に替える（呼び出し側が求めたときだけ）。
 * 支払方法の選択肢は配送方法で変わる（開発環境では、小さい商品の既定の「ゆうパケット」では代金引換が出ず、「ゆうパック」では出る）。
 * 代金引換でないと対応状況が「新規受付」にならない（郵便振替は「注文受領」）シードが使う（2026-11-13 の M10-10 の 019・020 が止まった）。
 */
async function 代金引換を選べる配送にする(page: Page, what: string): Promise<void> {
  const pays = async () => (await page.locator('input[name="_shopping_order[Payment]"]').evaluateAll((nodes) => nodes
    .map((n) => ((n as HTMLInputElement).closest("label")?.textContent ?? "").replace(/\s+/g, " ").trim())));
  if ((await pays()).includes("代金引換")) return;
  const dsel = 'input[name="_shopping_order[Shippings][0][Delivery]"]';
  const ds = await page.locator(dsel).evaluateAll((nodes) => nodes.map((n) => ({
    value: (n as HTMLInputElement).value, checked: (n as HTMLInputElement).checked,
    label: ((n as HTMLInputElement).closest("label")?.textContent ?? "").replace(/\s+/g, " ").trim(),
  })));
  const tried: string[] = [];
  for (const d of 先に選ぶ順(ds.filter((x) => !x.checked && !EXCLUDED_DELIVERIES.some((e) => x.label.includes(e))))) {
    // 前の選び直しで画面が組み直され、この配送方法の選択肢がもう無いことがある（2026-11-17 M05-26 010）。無ければ次へ進む
    if (await page.locator(`${dsel}[value="${d.value}"]`).count() === 0) continue;
    tried.push(d.label);
    if (!(await 配送方法を押す(page, d.value, what, d.label))) continue;
    if ((await pays()).includes("代金引換")) return;
  }
  throw new Error(`${what}: 支払方法に「代金引換」を出す配送方法が無い（試した配送方法: ${tried.join("、") || "なし"}。ある配送方法: ${ds.map((d) => d.label).join("、")}）`);
}

/** 先に選ぶ配送方法（もとからある配送方法）。ほかの試験が作った配送方法は、選ぶと画面が選び直しを受け付けないことがある */
const PREFERRED_DELIVERIES = ["ゆうパック", "宅配便", "ゆうパケット"];
/** 選択肢を、もとからある配送方法を先にして並べ替える（それ以外は元の順のまま後ろへ） */
function 先に選ぶ順<T extends { label: string }>(ds: T[]): T[] {
  const rank = (d: T) => { const i = PREFERRED_DELIVERIES.findIndex((p) => d.label === p || d.label.startsWith(`${p} `)); return i < 0 ? PREFERRED_DELIVERIES.length : i; };
  return ds.map((d, i) => ({ d, i })).sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i).map((x) => x.d);
}

/**
 * 配送方法の選択肢を押して、画面の組み直し（選んだときの送信）を待ち、その配送方法が選ばれたかを返す。
 * check() は「選ばれた状態になる」まで待ち続けるので、画面が選び直しを受け付けない配送方法（ほかの試験が作ったもの）で
 * 60秒の時間切れになっていた（2026-11-28〜30 の M05-01・M05-20・M05-26・M12-08）。押して、組み直し後の画面で確かめる。
 */
async function 配送方法を押す(page: Page, value: string, what: string, label: string): Promise<boolean> {
  const dsel = 'input[name="_shopping_order[Shippings][0][Delivery]"]';
  const radio = page.locator(`${dsel}[value="${value}"]`);
  if (await radio.count() === 0) return false;
  const nav = page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60_000 });
  nav.catch(() => undefined);
  await radio.click({ force: true, noWaitAfter: true, timeout: 20_000 });
  await nav.catch(() => undefined);
  await page.waitForLoadState("load");
  await 購入エラー画面なら止める(page, what, `配送方法「${label}」を選んだ`);
  return page.locator(`${dsel}[value="${value}"]`).isChecked().catch(() => false);
}

/** 配送方法を選び直した直後に、購入エラー画面（/shopping/error）へ移ったら、その旨で止める（支払方法の選択肢が空に見えて「支払方法が無い」と誤って読まれていた） */
async function 購入エラー画面なら止める(page: Page, what: string, 直前の操作: string): Promise<void> {
  if (!/\/shopping\/error/.test(page.url())) return;
  const msgs = (await page.locator(".p-hareruya-message-box, .ec-alert-warning, .alert, [role=alert], h1").allTextContents()).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
  throw new Error(`${what}: ${直前の操作}の直後に購入エラー画面（/shopping/error）へ移った（${msgs.join(" / ") || "画面にお知らせなし"}）`);
}

/** カートからご注文手続きへ進み、配送方法（除外されないもの）と支払方法を選んで注文を確定する。注文番号を返す */
async function checkout(page: Page, what: string, 除外されない配送: boolean, 代金引換で = false): Promise<string> {
  await page.goto(front("/cart"));
  await page.waitForLoadState("load");
  const toShopping = page.locator("a.p-hareruya-cart__checkout-btn");
  await expect(toShopping, `${what}: カートの「購入手続きへ」`).toHaveCount(1);
  // 「購入手続きへ」はカートのロック（/cart/buystep/…）を経てご注文手続きへ移る。購入フローの警告があるとカートへ戻される（お知らせが出ないこともある）ので、
  // その応答を読んで、戻されたら60秒待たずにその旨で止める（2026-11-13 の IT-F06-06-005・006 は waitForURL の時間切れだけが残った）
  const buystep = page.waitForResponse((r) => /\/cart\/buystep\//.test(new URL(r.url()).pathname), { timeout: 60_000 });
  const toShoppingUrl = page.waitForURL(/\/shopping(\?.*)?$/, { waitUntil: "domcontentloaded", timeout: 60_000 });
  buystep.catch(() => undefined); toShoppingUrl.catch(() => undefined);
  await toShopping.click({ noWaitAfter: true });
  const bs = await Promise.race([buystep, toShoppingUrl.then(() => null)]);
  const 戻り先 = bs?.headers()["location"] ?? "";
  if (bs && bs.status() >= 300 && bs.status() < 400 && /\/cart\/?$/.test(new URL(戻り先, page.url()).pathname)) {
    await page.waitForURL(/\/cart\/?$/, { waitUntil: "load" }).catch(() => undefined);
    const msgs = (await page.locator(".p-hareruya-message-box, .ec-alert-warning, .alert, [role=alert]").allTextContents()).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
    throw new Error(`${what}: カートの「購入手続きへ」でカートへ戻された（購入フローの警告。${msgs.join(" / ") || "画面にお知らせなし"}）`);
  }
  await toShoppingUrl;
  await page.waitForLoadState("load");

  if (除外されない配送) {
    const dsel = 'input[name="_shopping_order[Shippings][0][Delivery]"]';
    const radios = page.locator(dsel);
    if ((await radios.count()) > 0) {
      const ds = await radios.evaluateAll((nodes) => nodes.map((n) => ({
        value: (n as HTMLInputElement).value, checked: (n as HTMLInputElement).checked,
        label: ((n as HTMLInputElement).closest("label")?.textContent ?? "").replace(/\s+/g, " ").trim(),
      })));
      const okNow = ds.find((d) => d.checked && !EXCLUDED_DELIVERIES.some((e) => d.label.includes(e)));
      if (!okNow) {
        const picks = 先に選ぶ順(ds.filter((d) => !EXCLUDED_DELIVERIES.some((e) => d.label.includes(e))));
        if (picks.length === 0) throw new Error(`${what}: 出荷指示リストから除外されない配送方法が無い（ある選択肢: ${ds.map((d) => d.label).join("、")}）`);
        const tried: string[] = [];
        let ok = false;
        for (const pick of picks) {
          tried.push(pick.label);
          if (await 配送方法を押す(page, pick.value, what, pick.label)) { ok = true; break; }
        }
        if (!ok) throw new Error(`${what}: 出荷指示リストから除外されない配送方法を選べない（押しても選ばれなかった: ${tried.join("、")}）`);
      }
    }
  }

  if (代金引換で) await 代金引換を選べる配送にする(page, what);
  const radios = page.locator('input[name="_shopping_order[Payment]"]');
  await expect(radios.first(), `${what}: ご注文手続きの支払方法の選択肢`).toBeAttached();
  const readChoices = () => radios.evaluateAll((nodes) => nodes.map((n) => ({
    value: (n as HTMLInputElement).value,
    label: ((n as HTMLInputElement).closest("label")?.textContent ?? "").replace(/\s+/g, " ").trim(),
    checked: (n as HTMLInputElement).checked,
  })));
  let choices = await readChoices();
  let pick = PAYMENTS.map((p) => choices.find((c) => c.label === p)).find(Boolean);
  // 支払方法は配送方法ごとに決まる。いまの配送方法（ほかの試験が作った配送方法のことがある）に選びたい支払方法が無いときは、
  // 除外されない配送方法を、最初からあった配送方法のほう（一覧の後ろ）から順に選び直して探す
  if (!pick) {
    const dsel = 'input[name="_shopping_order[Shippings][0][Delivery]"]';
    const ds = await page.locator(dsel).evaluateAll((nodes) => nodes.map((n) => ({
      value: (n as HTMLInputElement).value, checked: (n as HTMLInputElement).checked,
      label: ((n as HTMLInputElement).closest("label")?.textContent ?? "").replace(/\s+/g, " ").trim(),
    })));
    for (const d of 先に選ぶ順(ds.filter((x) => !x.checked && !EXCLUDED_DELIVERIES.some((e) => x.label.includes(e))).reverse())) {
      if (await page.locator(`${dsel}[value="${d.value}"]`).count() === 0) continue;
      if (!(await 配送方法を押す(page, d.value, what, d.label))) continue;
      choices = await readChoices();
      pick = PAYMENTS.map((p) => choices.find((c) => c.label === p)).find(Boolean);
      if (pick) break;
    }
  }
  if (!pick) throw new Error(`${what}: 支払方法に ${PAYMENTS.join("・")} のどれも無い（ある選択肢: ${choices.map((c) => c.label).join("、")}）`);
  if (!pick.checked) {
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      page.locator(`input[name="_shopping_order[Payment]"][value="${pick.value}"]`).check({ force: true }),
    ]);
    await page.waitForLoadState("load");
  }
  const accept = page.locator('input[name="_shopping_order[accept_order]"]');
  await expect(accept, `${what}: 「この内容で注文を確定します。」`).toHaveCount(1);
  await accept.check({ force: true });
  const submit = page.locator("button[data-js-payment-submit]");
  await expect(submit, `${what}: 確定のチェックで注文のボタンが押せる`).toBeEnabled();
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }), submit.click({ noWaitAfter: true })]);
  await page.waitForLoadState("load");
  if (!/\/shopping\/complete/.test(page.url())) {
    const errors = (await page.locator(".p-hareruya-message-box--error, .ec-alert-warning, .error, .c-hareruya-form-input__field-error--server").allTextContents())
      .map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
    throw new Error(`${what}: 注文が確定しない（${page.url()}）: ${errors.join(" / ") || "画面にエラーの表示なし"}`);
  }
  const heading = page.getByText(/ご注文番号\s*\S+/).first();
  await expect(heading, `${what}: ご注文完了の画面のご注文番号`).toBeVisible();
  const m = /ご注文番号\s*(\S+)/.exec((await heading.textContent()) ?? "");
  if (!m) throw new Error(`${what}: ご注文番号を読めない`);
  return m[1];
}

/** 会員でフロントにログインして、販売中の商品1点を注文し、ご注文番号を返す */
export async function 会員が注文する(browser: Browser, m: { メール: string; パスワード: string }, what: string, opt: { 出荷指示リストに載る配送?: boolean; 商品ID?: string; 代金引換で?: boolean } = {}): Promise<string> {
  // 会員のカートは会員ごとに1つ。並べて流している回が同じ試験会員で同時に注文すると、ほかの回のカートを空にする操作と重なり、
  // ご注文手続きがシステムエラー（500）になる・支払方法の選択肢が空になる（2026-11-28 M05-19-004・2026-12-01 F06-25-001）。
  // 同じ会員の注文は、pages/admin/m05_01_orders.ts と同じ鍵の名前で、同じ機械では1回ずつにする（2026-12-02）
  return withCreateOnceLock(`front-buyer-${m.メール}`, async () => {
    const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
    try {
      await hideDebugToolbar(context);
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      await frontLogin(page, m);
      await clearCart(page, () => undefined);
      await addFirstAvailable(page, opt.商品ID ?? 販売中の商品ID(), `${what}: 商品をカートに入れる`);
      return await checkout(page, `${what}: 注文`, opt.出荷指示リストに載る配送 ?? false, opt.代金引換で ?? false);
    } finally {
      await context.close();
    }
  }, 20 * 60_000);
}

/** 商品詳細の画面で、数量を入れられる先頭の規格の行に指定の数を入れて「カートに入れる」を押す（M05-21 が足した。addFirstAvailable の数量つき） */
async function addProductQuantity(page: Page, 商品ID: string, 数量: number, what: string): Promise<void> {
  await page.goto(front(`/products/detail/${商品ID}`));
  await page.waitForLoadState("load");
  const form = page.locator(`form#productForm${商品ID}`);
  await expect(form, `${what}: 商品詳細の画面（商品ID ${商品ID}）`).toHaveCount(1);
  const table = form.locator('[id^="priceTable-"]:visible');
  await expect(table, `${what}: 商品詳細の価格・在庫の表`).toHaveCount(1);
  const qty = table.locator("tbody tr .qty-label:visible").first();
  await expect(qty, `${what}: 数量を入れられる規格の行`).toBeVisible();
  await qty.fill(String(数量));
  await qty.blur();
  const row = qty.locator("xpath=ancestor::tr[1]");
  await expect(row.locator(".qty-input"), `${what}: 入れた数量が送信用の数量の欄へ写る`).toHaveValue(String(数量));
  const [res] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(`/products/add_cart/${商品ID}`) && r.request().method() === "POST"),
    form.locator("button.add-cart").dispatchEvent("click"),
  ]);
  if (res.status() >= 400) throw new Error(`${what}: カートへの追加の応答が ${res.status()}`);
  const body = await res.json().catch(() => null) as { done?: boolean; messages?: string[] } | null;
  if (body && body.done === false) throw new Error(`${what}: カートに入れられない: ${(body.messages ?? []).join(" / ")}`);
}

/**
 * 会員でフロントにログインし、指定の商品を指定の数ずつ（並べた順に）カートに入れて注文し、ご注文番号を返す（M05-21 が足した）。
 * 配送方法は出荷指示リストから除外されないもの、支払方法は外部の決済画面へ移らないもの（checkout と同じ）。
 */
export async function 会員が商品を注文する(browser: Browser, m: { メール: string; パスワード: string }, 明細: { 商品ID: string; 数量: number }[], what: string): Promise<string> {
  // 同じ会員の注文は同じ機械では1回ずつ（会員が注文する と同じ鍵。2026-12-02）
  return withCreateOnceLock(`front-buyer-${m.メール}`, async () => {
    const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
    try {
      await hideDebugToolbar(context);
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      await frontLogin(page, m);
      await clearCart(page, () => undefined);
      for (const [i, x] of 明細.entries()) await addProductQuantity(page, x.商品ID, x.数量, `${what}: ${i + 1}件目の商品をカートに入れる`);
      return await checkout(page, `${what}: 注文`, true);
    } finally {
      await context.close();
    }
  }, 20 * 60_000);
}
