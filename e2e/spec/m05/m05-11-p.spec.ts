/** M05-11 受注情報編集（共有の基本受注・キャンセル済み受注・未設定値・商品の追加の検索）。正本: cases/M05-11_test_cases.tsv */
import { Browser, Page, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import { rc } from "../../lib/run_marker";
import { 会員ポイント, 受注の全項目, 商品の在庫 } from "../../db/m05_11";
import { 受注のポイント履歴, 受注の日付, 週間販売数 } from "../../db/m05_11_write";
import { OrderEditPage, OrderItemsEdit, ブロック } from "../../pages/admin/m05_11_order_edit";
import "../../seeds/m05-11-n";
import { M0511_ADMIN_A, 店舗Aの店名 } from "../../seeds/m05-11";

const key = (n: string) => `〔受注番号-M0511-${n}〕`;
const onDialog = (m: string) => test.info().annotations.push({ type: "手順の注記", description: `ダイアログを受け入れた: ${m}` });
const note = (m: string) => test.info().annotations.push({ type: "手順の注記", description: m });
async function 開く(browser: Browser, page: Page, no: string): Promise<OrderEditPage> {
  const p = new OrderEditPage(page);
  await p.openByOrderNo(no, await 店舗Aの店名(browser));
  return p;
}
const 編集画面 = (page: Page) => new URL(page.url()).pathname;
const 履歴リンクの注記 = () => note("受注データ更新履歴のリンクの文言は「画面操作変更」。これを正本の「変更」として押した（別タブで履歴画面が開く）");
const 見える = (page: Page, sel: string) => page.locator(sel).first().waitFor({ state: "visible", timeout: 5_000 }).then(() => true, () => false);
const 隠れる = (page: Page, sel: string) => page.locator(sel).first().waitFor({ state: "hidden", timeout: 5_000 }).then(() => true, () => false);

caseTest("IT-M05-11-005", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const 名 = ["注文者情報", "お支払情報", "お届け先情報", "ポイント連携エラー"] as const;
  const 初期: Record<string, boolean> = {}, 開: Record<string, boolean> = {}, 閉: Record<string, boolean> = {};
  await step(1, async () => { await 開く(browser, page, notes.get(key("共有BASE"))); });
  await step(2, async () => {
    for (const n of 名) {
      const b = ブロック[n];
      初期[n] = await page.locator(b.中身).first().isVisible();
      await page.locator(b.見出し).first().click({ timeout: 20_000 });
      開[n] = await 見える(page, b.中身);
      await page.locator(b.見出し).first().click({ timeout: 20_000 });
      閉[n] = await 隠れる(page, b.中身);
    }
  });
  await expected(async () => {
    for (const n of 名) {
      expect.soft(初期[n], `${n}（初期状態ではタイトルだけで内容は閉じている）`).toBe(false);
      expect.soft(開[n], `${n}（タイトルを押すと内容が開く）`).toBe(true);
      expect.soft(閉[n], `${n}（もう一度押すと閉じる）`).toBe(true);
    }
  });
});

caseTest("IT-M05-11-030", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  let p!: OrderEditPage, h!: OrderEditPage;
  let 更新ボタン = -1, 履歴の行 = -1, リンク = -1;
  await step(1, async () => { p = await 開く(browser, page, notes.get(key("共有BASE"))); });
  await step(2, async () => { 履歴リンクの注記(); h = await p.履歴を開く(0); });
  await step(3, async () => {
    await h.status.waitFor({ state: "attached", timeout: 30_000 });
    更新ボタン = await h.page.locator('button[type="submit"][name="mode"][value="register"]').count();
    履歴の行 = await h.page.locator("#orderEditHistory tbody tr").count();
    リンク = await h.会員IDのリンク.count();
  });
  await expected(async () => {
    expect.soft(h.page.url(), "開いたタブ（履歴用の受注情報編集画面）").toMatch(/\/order\/\d+\/edit/);
    expect.soft(更新ボタン, "更新ボタンの数").toBe(0);
    expect.soft(リンク, "会員IDなどのリンクの数").toBe(0);
    expect.soft(履歴の行, "受注データ更新履歴の行の数").toBe(0);
  });
});

caseTest("IT-M05-11-031", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  let p!: OrderEditPage, h!: OrderEditPage;
  let 編集できる: string[] = [];
  await step(1, async () => { p = await 開く(browser, page, notes.get(key("共有BASE"))); });
  await step(2, async () => { 履歴リンクの注記(); h = await p.履歴を開く(0); await h.status.waitFor({ state: "attached", timeout: 30_000 }); });
  await step(3, async () => {
    for (const n of ["注文者情報", "お支払情報", "お届け先情報"] as const) {
      const b = ブロック[n];
      if (!(await h.page.locator(b.中身).first().isVisible())) await h.page.locator(b.見出し).first().click({ timeout: 20_000 });
      await 見える(h.page, b.中身);
      const ids = await h.page.locator(`${b.中身} input:not([type=hidden]), ${b.中身} select, ${b.中身} textarea`).evaluateAll((els) =>
        els.filter((e) => !(e as HTMLInputElement).disabled && !(e as HTMLInputElement).readOnly).map((e) => (e as HTMLElement).id || (e as HTMLInputElement).name));
      編集できる.push(...ids.map((i) => `${n}:${i}`));
    }
  });
  await expected(async () => { expect.soft(編集できる, "履歴画面で編集できる入力欄（無い）").toEqual([]); });
});

caseTest("IT-M05-11-057", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const no = notes.get(key("共有BASE"));
  let p!: OrderEditPage;
  let 前: Record<string, string | null> = {}, 後: Record<string, string | null> = {};
  const 空にする = ["#order_name_name01", "#order_name_name02", "#order_address_addr01", "#order_address_addr02", "#order_email", "#order_tel_tel01", "#order_tel_tel02", "#order_tel_tel03",
    "#order_discount", "#order_delivery_fee_total", "#order_charge", "#order_pointPercentage", "#order_gainedPoints", "#order_spendedPoints",
    "#order_Shipping_name_name01", "#order_Shipping_name_name02", "#order_Shipping_address_addr01", "#order_Shipping_address_addr02"];
  const 選択を空にする = ["#order_address_pref", "#order_Payment", "#order_Shipping_address_pref", "#order_Shipping_Delivery"];
  await step(1, async () => { p = await 開く(browser, page, no); 前 = 受注の全項目(no); });
  await step(2, async () => { await page.locator("tr.item_box button.btn-stockout").first().click({ timeout: 20_000 }); });
  await step(3, async () => {
    await p.注文者情報を開く(); await p.お支払情報を開く(); await p.お届け先情報を開く();
    await page.locator('#table-form-field tr.item_box input[name$="[quantity]"], #table-form-field tr.item_box input[name$="[stockout]"], #table-form-field tr.item_box input[name$="[price]"]').evaluateAll((els) => els.forEach((e) => { (e as HTMLInputElement).value = ""; }));
    const 触れなかった: string[] = [];
    for (const s of 空にする) {
      const f = page.locator(s).first();
      if ((await f.count()) === 0 || !(await f.isEditable())) { 触れなかった.push(s); continue; }
      await f.fill("", { timeout: 10_000 });
    }
    for (const s of 選択を空にする) {
      const f = page.locator(s).first();
      if ((await f.count()) === 0) { 触れなかった.push(s); continue; }
      await f.selectOption("").catch(() => 触れなかった.push(s));
    }
    if (触れなかった.length > 0) note(`空にできなかった欄（画面に無い・入力できない・空の選択肢が無い）: ${触れなかった.join("、")}`);
  });
  await step(4, async () => { await p.登録を押す(onDialog); });
  await step(5, async () => { 後 = 受注の全項目(no); });
  await expected(async () => { expect.soft(Object.keys(前).filter((k) => 前[k] !== 後[k]), "操作前から値が変わった受注の項目（無い）").toEqual([]); });
});

caseTest("IT-M05-11-058", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const a = rc("BASE-A-READ"), b = rc("BASE-B-READ");
  let p!: OrderEditPage;
  let 前 = "";
  await step(1, async () => { p = await 開く(browser, page, notes.get(key("共有BASE"))); 前 = 編集画面(page); });
  await step(2, async () => {
    await p.注文者情報を開く();
    await page.locator("#order_Country").selectOption({ label: "日本" }, { timeout: 20_000 }).catch(() => note("注文者の国は既に日本のため選び直さなかった"));
    await page.locator("#order_postalCode_postalCode01").fill("", { timeout: 20_000 });
    await page.locator("#order_postalCode_postalCode02").fill("", { timeout: 20_000 });
  });
  await step(3, async () => { const items = new OrderItemsEdit(page); for (const c of [a, b]) { await items.削除を押す(c); await items.削除を確定する(c); } });
  await step(4, async () => { await p.登録を押す(onDialog); });
  await expected(async () => {
    expect.soft(編集画面(page), "遷移先（受注情報編集画面に留まる）").toBe(前);
    expect.soft(編集画面(page), "受注情報編集画面").toMatch(/\/order\/\d+\/edit$/);
  });
});

caseTest("IT-M05-11-077", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  let p!: OrderEditPage;
  let 前: string[] = [], 後: string[] = [];
  const 時間 = async () => (await page.locator("#order_Shipping_DeliveryTime option").allInnerTexts()).map((t) => t.trim());
  await step(1, async () => { p = await 開く(browser, page, notes.get(key("共有BASE"))); });
  await step(2, async () => { await p.お届け先情報を開く(); 前 = await 時間(); });
  await step(3, async () => {
    note("変更前の配送方法は、手元に「宅配便」が無いため注文時に選べた先頭の配送方法");
    await page.locator("#order_Shipping_Delivery").selectOption({ label: "店頭受取" }, { timeout: 20_000 });
  });
  await step(4, async () => { await page.waitForTimeout(1_000); 後 = await 時間(); });
  await expected(async () => { expect.soft(後, `変更後お届け時間の選択肢（変更前の${前.join("・")}から切り替わる）`).not.toEqual(前); });
});

caseTest("IT-M05-11-095", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  let 登録ボタン = -1, 状態 = 0;
  await step(1, async () => { await 開く(browser, page, notes.get(key("共有BASE"))); });
  await step(2, async () => {
    const res = await page.goto(adminUrl("/order/999999/edit"));
    状態 = res?.status() ?? 0;
    await page.waitForLoadState("load");
    登録ボタン = await page.locator('button[type="submit"][name="mode"][value="register"]').count();
  });
  await expected(async () => {
    expect.soft(登録ボタン, "受注ID999999の受注情報編集画面の「受注情報を登録」の数（表示されない）").toBe(0);
    expect.soft(状態 >= 400 || 登録ボタン === 0, "存在しない受注の画面（エラー、または受注情報編集画面ではない）").toBe(true);
  });
});

// ---- キャンセル済みの受注 ----
caseTest("IT-M05-11-097", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const no = notes.get(key("共有CANCELLED"));
  let p!: OrderEditPage;
  let 日: string | null = "";
  await step(1, async () => { p = await 開く(browser, page, no); });
  await step(2, async () => { await p.ステータスを選ぶ("キャンセル"); });
  await step(3, async () => { await p.ステータスを変更する(onDialog); });
  await step(4, async () => { 日 = 受注の日付(no, "キャンセル日"); });
  await expected(async () => { expect.soft(日, "キャンセル日（2026-08-01のまま。上書きされない）").toBe("2026-08-01"); });
});
caseTest("IT-M05-11-098", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const no = notes.get(key("共有CANCELLED")), code = rc("M0511-CANCELLED-ITM");
  let p!: OrderEditPage;
  const 読む = () => ({ 在庫: 商品の在庫(code).在庫, 週: 週間販売数(code), 点: 会員ポイント(no), 履歴: 受注のポイント履歴(no) });
  let 前 = 読む(), 後 = 前;
  await step(1, async () => { p = await 開く(browser, page, no); 前 = 読む(); });
  await step(2, async () => { await p.ステータスを選ぶ("キャンセル"); });
  await step(3, async () => { await p.ステータスを変更する(onDialog); });
  await step(4, async () => { 後 = 読む(); });
  await expected(async () => {
    expect.soft(後.在庫, `商品の在庫（操作前の${前.在庫}のまま）`).toBe(前.在庫);
    expect.soft(後.週, "週間販売数の各比較欄（操作前のまま）").toEqual(前.週);
    expect.soft(後.点, `会員ポイント（操作前の${前.点}のまま）`).toBe(前.点);
    expect.soft(後.履歴, "ポイント履歴（操作前のまま）").toEqual(前.履歴);
  });
});

// ---- 未設定値の初期表示 ----
caseTest("IT-M05-11-008", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  let p!: OrderEditPage;
  let v = { 発生: "", 使用: "", 付与率: "", 送り状: "", エラー: "" };
  await step(1, async () => { p = await 開く(browser, page, notes.get(key("共有NULL"))); });
  await step(2, async () => {
    await p.お支払情報を開く(); await p.お届け先情報を開く();
    await page.locator(ブロック.ポイント連携エラー.見出し).first().click({ timeout: 20_000 });
    await 見える(page, ブロック.ポイント連携エラー.中身);
    v = {
      発生: await page.locator("#order_gainedPoints").inputValue(), 使用: await page.locator("#order_spendedPoints").inputValue(), 付与率: await page.locator("#order_pointPercentage").inputValue(),
      送り状: await page.locator("#order_invoiceNumber").inputValue(), エラー: await page.locator("#pointErrorMessage textarea").first().inputValue(),
    };
  });
  await expected(async () => {
    expect.soft([v.発生, v.使用, v.付与率], "発生ポイント・使用ポイント・ポイント付与率").toEqual(["0", "0", "0"]);
    expect.soft(v.送り状, "送り状No.（空）").toBe("");
    expect.soft(v.エラー, "ポイント連携エラー（空）").toBe("");
  });
});

// ---- 商品の追加の検索 ----
async function 検索結果(page: Page, 語: string, 行: (tr: import("@playwright/test").Locator) => import("@playwright/test").Locator, 探す: string[]): Promise<boolean[]> {
  await page.locator("#addProduct input[type=text]").first().fill(語, { timeout: 20_000 });
  await page.locator("#searchProductModalButton").click({ timeout: 20_000 });
  const out: boolean[] = [];
  for (const k of 探す) out.push(await 行(page.locator("#searchProductModalList tr")).filter({ hasText: k }).first().waitFor({ timeout: 60_000 }).then(() => true, () => false));
  return out;
}
caseTest("IT-M05-11-084", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  let r: boolean[] = [];
  await step(1, async () => { await 開く(browser, page, notes.get(key("共有BASE"))); });
  await step(2, async () => { await page.locator('a[data-bs-target="#addProduct"]').first().click({ timeout: 20_000 }); });
  await step(3, async () => { await expect(page.locator("#addProduct input[type=text]").first(), "商品名・ID・コードの入力欄").toBeVisible(); });
  await step(4, async () => { r = await 検索結果(page, "検索商品", (t) => t, [rc("日本語検索商品A"), rc("日本語検索商品B")]); });
  await expected(async () => {
    expect.soft(r[0], "検索結果に「日本語検索商品A」").toBe(true);
    expect.soft(r[1], "検索結果に「日本語検索商品B」").toBe(true);
  });
});
caseTest("IT-M05-11-085", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  let r: boolean[] = [];
  await step(1, async () => { await 開く(browser, page, notes.get(key("共有BASE"))); });
  await step(2, async () => { await page.locator('a[data-bs-target="#addProduct"]').first().click({ timeout: 20_000 }); });
  await step(3, async () => { await expect(page.locator("#addProduct input[type=text]").first(), "商品名・ID・コードの入力欄").toBeVisible(); });
  await step(4, async () => {
    // 商品コードは規格の選択肢（option）の属性に出る
    await page.locator("#addProduct input[type=text]").first().fill("SRCH-A", { timeout: 20_000 });
    await page.locator("#searchProductModalButton").click({ timeout: 20_000 });
    for (const c of [rc("SRCH-A-001"), rc("SRCH-A-002")]) r.push(await page.locator("#searchProductModalList tr").filter({ has: page.locator(`option[data-product-code="${c}"]`) }).first().waitFor({ timeout: 60_000 }).then(() => true, () => false));
  });
  await expected(async () => {
    expect.soft(r[0], "検索結果に商品コードSRCH-A-001").toBe(true);
    expect.soft(r[1], "検索結果に商品コードSRCH-A-002").toBe(true);
  });
});
