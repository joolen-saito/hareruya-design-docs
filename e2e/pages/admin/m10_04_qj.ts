/**
 * M10-04 支払方法設定の連携（IT-M10-04-062）で使う、共有の設定の読み書き（支払方法の手数料・利用条件・表示、配送方法の表示・支払方法・東京都の送料）。
 * 画面の作りはアプリのテンプレート（admin/Setting/Shop/payment_edit.twig・delivery_edit.twig）で確かめた。期待値はここに書かない。
 * 既存の部品（m10_04_payment.ts の PaymentPage・m10_06_delivery.ts の DeliveryPage）は変えず、使うだけ。
 */
import { expect, Page } from "@playwright/test";
import { expectSaved } from "./common";
import { PaymentPage } from "./m10_04_payment";
import { DeliveryPage } from "./m10_06_delivery";

const pay = (n: string) => `[name="payment_register[${n}]"]`;
const dlv = (n: string) => `[name="delivery[${n}]"]`;
const 数 = (s: string) => String(s ?? "").replace(/[,，¥円\s]/g, "");

export type 支払方法の値 = { 手数料: string; 下限: string; 上限: string; 表示: string };

/** 支払方法一覧で名称の行を1件だけ探して、編集画面を開く */
export async function 支払方法の編集を開く(page: Page, 名称: string): Promise<void> {
  const p = new PaymentPage(page);
  await p.openList();
  const 行 = p.行(名称);
  await expect(行, `支払方法一覧の「${名称}」の行（1件）`).toHaveCount(1, { timeout: 30_000 });
  await Promise.all([page.waitForLoadState("load"), 行.locator("div.col-2 a").first().click({ timeout: 30_000 })]);
  await expect(page.locator(pay("charge")), `支払方法「${名称}」の編集画面の手数料欄`).toBeVisible({ timeout: 30_000 });
}

/** 開いている支払方法の編集画面の値（手数料・利用条件の下限と上限・表示）。金額は桁区切りを外す */
export async function 支払方法の値を読む(page: Page): Promise<支払方法の値> {
  return {
    手数料: 数(await page.locator(pay("charge")).inputValue()),
    下限: 数(await page.locator(pay("rule_min")).inputValue()),
    上限: 数(await page.locator(pay("rule_max")).inputValue()),
    表示: await page.locator(pay("visible")).inputValue(),
  };
}

/** 支払方法を名称で開いて値を入れ、「登録」して「保存しました」を確かめる（ほかの欄は表示されている値のまま） */
export async function 支払方法の値を入れて登録する(page: Page, 名称: string, v: Partial<支払方法の値>, what: string): Promise<void> {
  await 支払方法の編集を開く(page, 名称);
  if (v.手数料 !== undefined) await page.locator(pay("charge")).fill(v.手数料, { timeout: 30_000 });
  if (v.下限 !== undefined) await page.locator(pay("rule_min")).fill(v.下限, { timeout: 30_000 });
  if (v.上限 !== undefined) await page.locator(pay("rule_max")).fill(v.上限, { timeout: 30_000 });
  if (v.表示 !== undefined) await page.locator(pay("visible")).selectOption(v.表示, { timeout: 30_000 });
  await new PaymentPage(page).登録を押す();
  await expectSaved(page, what);
}

/** 支払方法を名称で開いて値を読む */
export async function 支払方法を名称で読む(page: Page, 名称: string): Promise<支払方法の値> {
  await 支払方法の編集を開く(page, 名称);
  return 支払方法の値を読む(page);
}

export type 配送方法の値 = { 表示: string; 支払方法: Record<string, boolean>; 送料: { 行: number; 地域: string; 送料: string }[] };

/** 配送方法（配送業者名）の編集画面で、表示・指定の支払方法のチェック・指定の都道府県の送料の行を読む */
export async function 配送方法の値を読む(page: Page, 配送業者名: string, 支払方法: string[], 都道府県: string): Promise<配送方法の値> {
  const d = new DeliveryPage(page);
  await d.編集を開く(配送業者名);
  const 選択 = await d.選ばれた支払方法();
  const 全部 = await d.全部の支払方法();
  for (const n of 支払方法) if (!全部.includes(n)) throw new Error(`配送方法「${配送業者名}」の支払方法の選択肢に「${n}」が無い（${全部.join("、")}）`);
  const rows = await d.送料の行の値();
  return {
    表示: await page.locator(dlv("visible")).inputValue(),
    支払方法: Object.fromEntries(支払方法.map((n) => [n, 選択.includes(n)])),
    送料: rows.map((r, i) => ({ 行: i, 地域: r.地域, 送料: 数(r.送料) })).filter((r) => r.地域 === 都道府県),
  };
}

/** 配送方法の表示・支払方法のチェック・送料の行（画面の並びの番号）を値にして「設定」を押す。どれも変わらなければ押さない */
export async function 配送方法の値を入れて登録する(page: Page, 配送業者名: string, v: 配送方法の値, what: string): Promise<void> {
  const d = new DeliveryPage(page);
  await d.編集を開く(配送業者名);
  let changed = false;
  if ((await page.locator(dlv("visible")).inputValue()) !== v.表示) { await page.locator(dlv("visible")).selectOption(v.表示, { timeout: 30_000 }); changed = true; }
  const 選択 = await d.選ばれた支払方法();
  for (const [n, on] of Object.entries(v.支払方法)) if (選択.includes(n) !== on) { await d.支払方法を選ぶ(n, on); changed = true; }
  const rows = await d.送料の行の値();
  for (const r of v.送料) {
    if (!rows[r.行] || rows[r.行].地域 !== r.地域) throw new Error(`${what}: 配送方法「${配送業者名}」の送料の ${r.行 + 1} 行目が「${r.地域}」でない（書き換える前と行が違う）`);
    if (数(rows[r.行].送料) !== r.送料) { await d.送料を書き換える(r.行, r.送料); changed = true; }
  }
  if (!changed) return;
  const st = await d.登録を押して応答を待つ();
  if (st === null) throw new Error(`${what}: 「設定」がブラウザの入力チェックで送信されなかった`);
  await expectSaved(page, what);
}
