/**
 * M05-18 出荷指示リスト生成 の 024（2026-12-04 足した。先頭の明細が予約商品で購入種類数150の受注は「予約」の出荷指示リストに入る）。正本: cases/M05-18_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/m05-18-c.ts（読み替えはそちらの冒頭）。
 * 判定済みのケースの spec の指紋を変えないよう、別のファイルにした。生成の部品は m05-18.spec.ts の写し。
 */
import { Page, test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { 範囲内のほかの受注の件数 } from "../../db/m05_20";
import { 受注の出荷指示リスト, 受注の対応状況と出荷指示日, 範囲内のほかの対象の受注の件数 } from "../../db/m05_18";
import { 受注の明細の様子 } from "../../db/m05_18_c";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import "../../seeds/m05-18";
import "../../seeds/m05-18-c";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** 出荷指示リスト検索画面の生成欄で注文番号（from・to）を入れて「リスト生成」を押す。押したあとの画面の URL・見出し・メッセージを返す */
async function 生成する(page: Page, from: string, to: string, 自分の受注ID: string[], what: string): Promise<{ URL: string; 見出し: string; メッセージ: string[] }> {
  const ほか = 範囲内のほかの受注の件数(from, to, 自分の受注ID);
  const ほかの対象 = 範囲内のほかの対象の受注の件数(from, to, 自分の受注ID);
  if (ほかの対象 > 0) throw new Error(`${what}: 注文番号 ${from}〜${to} に、このケースの受注以外で出荷指示リストの生成の対象になる受注が ${ほかの対象} 件ある。押すとほかの方の受注も出荷指示に変わるので押さずに止める`);
  note(`注文番号 ${from}〜${to} に入る受注のうち、生成の対象になるのはこのケースの受注（${自分の受注ID.join("・") || "無し"}）だけであることを DB で確かめてから押した（範囲のほかの受注 ${ほか} 件は、購入処理中・キャンセル・出荷指示済み・除外の配送方法のどれかで、生成の対象にならない）`);
  await page.locator('[name="admin_generate_shipping_standby[order_id_from]"]').fill(from);
  await page.locator('[name="admin_generate_shipping_standby[order_id_to]"]').fill(to);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 240_000 }), page.locator('#generate_form button[type="submit"]').click({ noWaitAfter: true })]);
  const メッセージ = (await page.locator(".alert").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).filter((t) => t && !/デバッグモード/.test(t));
  const 見出し = ((await page.locator(".c-pageTitle__title, h2.c-pageTitle__title, .c-pageTitle").first().innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").trim();
  note(`押したあと: ${page.url()}・見出し「${見出し}」・メッセージ「${メッセージ.join(" / ") || "無し"}」`);
  return { URL: page.url(), 見出し, メッセージ };
}

/** 出荷指示リスト検索画面の生成欄を開く（生成のあとは出荷指示リスト検索画面に戻るので、続けて生成するときに使う） */
async function 生成欄を開く(page: Page): Promise<void> {
  if (!new URL(page.url()).pathname.endsWith("/standby/search")) { await page.goto(adminUrl("/standby/search")); await page.waitForLoadState("load"); }
  if (!(await page.locator("#generateList").isVisible())) await page.locator('a[href="#generateList"]').click();
  await expect(page.locator("#generateList"), "出荷指示リスト生成欄").toBeVisible();
}

/**
 * このケースの受注（注文番号の順）の範囲で生成する。範囲に、ほかの方の受注で生成の対象になるものが入っていたら、
 * 範囲での生成はやめ、このケースの受注ごとに注文番号（from）と（to）に同じ番号を入れて1件ずつ生成する（読み替え。2026-12-02）。
 * 共有の開発環境では、ほかの方の試験がこのケースの注文のあいだにも注文し、範囲が自分の受注だけになることがほとんど無いため。
 */
async function 範囲か1件ずつ生成する(page: Page, 自分: { 受注ID: string; 注文番号: string }[], what: string): Promise<Awaited<ReturnType<typeof 生成する>>> {
  const from = 自分[0].注文番号, to = 自分[自分.length - 1].注文番号, ids = 自分.map((x) => x.受注ID);
  const ほかの対象 = 範囲内のほかの対象の受注の件数(from, to, ids);
  if (ほかの対象 === 0) return 生成する(page, from, to, ids, what);
  supplement(`注文番号 ${from}〜${to} の範囲に、ほかの方の受注で生成の対象になるものが ${ほかの対象} 件入った（共有の開発環境では、ほかの方の試験がこのケースの注文のあいだにも注文する）。押すとほかの方の受注も出荷指示に変わるので、範囲での生成をやめ、このケースの受注ごとに注文番号（from）と（to）に同じ番号を入れて1件ずつ生成した（読み替え）`);
  let r!: Awaited<ReturnType<typeof 生成する>>;
  for (const [i, x] of 自分.entries()) {
    if (i > 0) await 生成欄を開く(page);
    r = await 生成する(page, x.注文番号, x.注文番号, [x.受注ID], `${what}（注文番号 ${x.注文番号}）`);
  }
  return r;
}

/** 出荷指示リスト生成画面（出荷指示リスト検索画面の生成欄）を開く */
async function 生成画面を開く(page: Page): Promise<void> {
  await loginAdmin(page, SETUP_ADMIN);
  await page.goto(adminUrl("/standby/search"));
  await page.waitForLoadState("load");
  if (!(await page.locator("#generateList").isVisible())) await page.locator('a[href="#generateList"]').click();
  await expect(page.locator("#generateList"), "出荷指示リスト生成欄").toBeVisible();
  supplement("出荷指示リスト生成画面は、出荷指示リスト検索画面の「出荷指示リスト生成」欄（新しいアプリの作り）。操作は E2E の試験管理者で行った");
}

/** 出荷指示リスト検索画面で注文番号で検索し、一覧の行の文を返す（m05-18.spec.ts の 018 と同じ） */
async function 出荷指示リストを注文番号で検索する(page: Page, 注文番号: string): Promise<string[]> {
  await page.goto(adminUrl("/standby/search"));
  await page.waitForLoadState("load");
  await page.locator('[name="admin_shipping_standby[order_id]"]').fill(注文番号);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.locator('button[type="submit"][form="search_form"]').click({ noWaitAfter: true })]);
  return (await page.locator('tr[id^="result_list_main__item--"]').allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
}

caseTest("IT-M05-18-024", async (ctx: CaseCtx) => {
  const id = ctx.notes.get("〔受注ID-M0518-CB024〕"), no = ctx.notes.get("〔注文番号-M0518-CB024〕");
  let 前!: Date, 後!: Date, 行: string[] = [];
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); const s = 受注の明細の様子(id); note(`受注 ${id}: 明細 ${s.明細} 件（うち商品 ${s.商品の明細} 件）・先頭の明細「${s.先頭の商品名}」`); });
  await ctx.step(2, async () => { note(`注文番号（from）・（to）に ${no}`); });
  await ctx.step(3, async () => { 前 = new Date(); await 生成する(ctx.page, no, no, [id], "024"); 後 = new Date(); });
  await ctx.step(4, async () => { 行 = await 出荷指示リストを注文番号で検索する(ctx.page, no); note(`出荷指示リスト検索画面で注文番号 ${no} を検索した結果: ${行.join(" | ") || "なし"}`); });
  await ctx.step(5, async () => { note(`受注 ${id}: 出荷指示リスト ${JSON.stringify(受注の出荷指示リスト(id))}・${JSON.stringify(受注の対応状況と出荷指示日(id))}`); });
  await ctx.expected(async () => {
    expect.soft(行.length, "検索結果の行の数（区分「予約」の行だけ）").toBe(1);
    expect.soft(行.some((t) => t.includes("予約")), "検索結果に区分「予約」の行がある").toBe(true);
    expect.soft(行.some((t) => t.includes("大量")), "検索結果に区分「大量」の行は無い").toBe(false);
    const l = 受注の出荷指示リスト(id);
    expect.soft(l.map((x) => x.区分), "DB でこの受注が紐づく出荷指示リストの区分（予約の1件）").toEqual(["予約"]);
    const s = 受注の対応状況と出荷指示日(id);
    expect.soft(s.対応状況, "受注の対応状況").toBe("出荷指示");
    const t = s.出荷指示日 ? new Date(s.出荷指示日).getTime() : NaN;
    expect.soft(t >= 前.getTime() - 5_000 && t <= 後.getTime() + 5_000, `出荷指示日（${s.出荷指示日}）がリスト生成を押した時刻（${前.toISOString()}〜${後.toISOString()}）`).toBe(true);
  });
});
