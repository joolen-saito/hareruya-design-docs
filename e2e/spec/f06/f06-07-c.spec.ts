/**
 * F06-07 購入履歴詳細 の続き（-c。2026-11-16 に書いた、見送っていた 028・040・043）。正本: cases/F06-07_test_cases.tsv
 * 会員・注文・商品は、フロントの会員登録・注文とグッズ商品CSV登録で作る（seeds/f06-07-c.ts）。管理者は全権限の管理者（SETUP_ADMIN）で代える。
 */
import { Browser, BrowserContext, Page, test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { 明細の商品コードの並び } from "../../db/f06_07_c";
import { caseTest, expect } from "../../lib/case";
import { hideDebugToolbar, loginAdmin } from "../../lib/session";
import { ステータスを変える, 受注を開き直す } from "../../pages/admin/f06_07_order";
import { LoginPage } from "../../pages/front/f06_03_login";
import { HistoryDetailViewPage } from "../../pages/front/f06_07_history_b";
import { mailOf, passwordOf } from "../../seeds/f06-07";
import { QF注文, 三商品, 作った注文 } from "../../seeds/f06-07-c";
import { BASE_URL } from "../../config/env";
import "../../seeds/f06-07-c";

// シードの作成（会員の登録・フロントでの複数件の注文）が開発環境では1画面10秒ほどかかり、流す側の既定の600秒を超えて事前準備のうちに時間切れ（未判定）になる（2026-11-28）。
// このファイルのケースの制限時間を30分にする（ケースの中身は変えない。M05-09・M09-10 と同じ扱い）。
test.describe.configure({ timeout: 1_800_000 });
import "../../seeds/f06-07-b"; // S-F06-07-REFERENCE の作り方（二重定義ではない。f06-07.spec.ts と同じ）

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const opened: BrowserContext[] = [];
test.afterEach(async () => { for (const c of opened.splice(0)) await c.close().catch(() => undefined); });

async function 会員でログイン(page: Page, メール: string, パスワード: string): Promise<HistoryDetailViewPage> {
  const l = new LoginPage(page);
  await l.ログイン画面を開く();
  await l.ログインする(メール, パスワード);
  return new HistoryDetailViewPage(page);
}
/** 管理画面用の別のブラウザ（ブラウザB）で全権限の管理者としてログインする */
async function 管理者のブラウザ(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  opened.push(context);
  await hideDebugToolbar(context);
  const page = await context.newPage();
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(120_000);
  await loginAdmin(page, SETUP_ADMIN);
  return page;
}

// ---- 028: 購入履歴詳細の商品の並びが、管理画面の受注詳細の並びと同じ ----
caseTest("IT-F06-07-028", async ({ page, browser, step, expected }) => {
  const p = 三商品("028");
  const h = await 会員でログイン(page, mailOf("f0607-a-028"), passwordOf("028"));
  const 注文ID = 作った注文.get("028")?.注文ID ?? "";
  let 前面の並び: string[] = [];
  let 管理の並び: string[] = [];
  const 種類 = (名前: string): string => (["A", "B", "C"] as const).find((k) => 名前.includes(p[k].名前)) ?? `不明（${名前}）`;
  await step(1, async () => { await h.開く(注文ID); 前面の並び = (await h.明細()).map((x) => 種類(x.名前)); });
  let 管理 = page;
  await step(2, async () => { 管理 = await 管理者のブラウザ(browser); });
  await step(3, async () => {
    await 受注を開き直す(管理, 注文ID);
    const codes = await 管理.locator("#table-form-field tr.item_box span.product-code").allInnerTexts();
    管理の並び = codes.map((c) => (["A", "B", "C"] as const).find((k) => p[k].コード.toUpperCase() === c.trim().toUpperCase()) ?? `不明（${c.trim()}）`);
  });
  note(`シード表の「日本語商品A・English Product B・廃番商品C」は、実行の印つきの商品名・商品コードで作った。購入履歴詳細の並び: ${前面の並び.join("・")}／管理画面の受注詳細（受注情報編集）の並び: ${管理の並び.join("・")}`);
  await expected(async () => {
    expect.soft(前面の並び.length, "購入履歴詳細の商品の行の数").toBe(3);
    expect.soft(管理の並び.length, "管理画面の受注詳細の商品の行の数").toBe(3);
    expect.soft(前面の並び, "購入履歴詳細の商品順が、管理画面の受注詳細の商品順と一致する").toEqual(管理の並び);
  });
});

// ---- 040: 出荷完了にすると、購入履歴詳細の出荷日と注文ステータスが変わる ----
caseTest("IT-F06-07-040", async ({ page, browser, step, expected }) => {
  const 番号 = QF注文;
  const h = await 会員でログイン(page, mailOf("qf-f0607-001"), "Passw0rd-QF0607");
  const 状態 = async (): Promise<{ 出荷日: string | null; ステータス: string }> => ({
    出荷日: await h.項目の値("出荷日"),
    ステータス: ((await page.locator(".c-hareruya-label--status").first().innerText().catch(() => "")) ?? "").replace(/\s+/g, " ").trim(),
  });
  let 前: { 出荷日: string | null; ステータス: string } = { 出荷日: null, ステータス: "" };
  let 後 = 前;
  let 控えた出荷日 = "";
  let 管理 = page;
  await step(1, async () => { await page.goto(`${BASE_URL}/ja/mypage/history`, { timeout: 60_000 }); await page.waitForLoadState("load"); });
  await step(2, async () => { await h.開く(番号.注文ID!); 前 = await 状態(); });
  await step(3, async () => { 管理 = await 管理者のブラウザ(browser); await 受注を開き直す(管理, 番号.注文ID!); });
  await step(4, async () => { await ステータスを変える(管理, 番号.注文ID!, "出荷完了"); });
  await step(5, async () => {
    await 受注を開き直す(管理, 番号.注文ID!);
    const 文 = ((await 管理.locator('xpath=//div[contains(@class,"col-3")][contains(.,"出荷日")]/following-sibling::div[1]').first().innerText()) ?? "").trim();
    const m = /(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})/.exec(文);
    控えた出荷日 = m ? `${m[1]}年${m[2].padStart(2, "0")}月${m[3].padStart(2, "0")}日` : 文;
  });
  await step(6, async () => { await h.開く(番号.注文ID!); 後 = await 状態(); });
  note(`手順2の出荷日「${前.出荷日}」・注文ステータス「${前.ステータス}」／手順5で控えた出荷日「${控えた出荷日}」／手順6の出荷日「${後.出荷日}」・注文ステータス「${後.ステータス}」。シード表の商品名・商品コード・管理者・スマレジ連携は、手元の販売中の商品1点・全権限の管理者・環境のままで代えた。注文ステータスは、アプリでは画像でなく文字のラベルで出るので、そのラベルの文字で確かめた`);
  await expected(async () => {
    expect.soft(前.出荷日, "手順2の出荷日欄（空欄）").toBe("");
    expect.soft(前.ステータス, "手順2の注文ステータス（出荷準備）").toContain("出荷準備");
    expect.soft(後.出荷日, "手順6の出荷日欄（手順5で控えた年月日・YYYY年MM月DD日の形式）").toBe(控えた出荷日);
    expect.soft(/^\d{4}年\d{2}月\d{2}日$/.test(後.出荷日 ?? ""), "出荷日欄が YYYY年MM月DD日 の形式").toBe(true);
    expect.soft(後.ステータス, "手順6の注文ステータス（出荷完了）").toContain("出荷完了");
  });
});

// ---- 043: 商品名のリンク（日本語の商品・英語の商品は商品詳細へ、廃番の商品はリンクにならない） ----
caseTest("IT-F06-07-043", async ({ page, step, expected }) => {
  const p = 三商品("043");
  const o = () => 作った注文.get("043")!;
  const h = await 会員でログイン(page, mailOf("dpf0607-043"), passwordOf("043"));
  type 結果 = { リンクあり: boolean; 別タブ: boolean; 行き先: string; 言語: string };
  const 見る: Record<"A" | "B" | "C", 結果> = { A: { リンクあり: false, 別タブ: false, 行き先: "", 言語: "" }, B: { リンクあり: false, 別タブ: false, 行き先: "", 言語: "" }, C: { リンクあり: false, 別タブ: false, 行き先: "", 言語: "" } };
  async function 押す(k: "A" | "B" | "C"): Promise<void> {
    const 行 = h.明細の行.filter({ hasText: p[k].名前 }).first();
    const リンク = 行.locator("a.p-hareruya-order-list__link");
    見る[k].リンクあり = (await リンク.count()) > 0;
    if (!見る[k].リンクあり) return;
    const 新タブ = page.context().waitForEvent("page", { timeout: 8_000 }).catch(() => null);
    await リンク.first().click({ timeout: 20_000 });
    const t = await 新タブ;
    const 先 = t ?? page;
    await 先.waitForLoadState("load", { timeout: 60_000 }).catch(() => undefined);
    見る[k].別タブ = t !== null;
    見る[k].行き先 = new URL(先.url()).pathname;
    見る[k].言語 = (await 先.locator("html").getAttribute("lang").catch(() => "")) ?? "";
    if (t) await t.close();
    else { await page.goBack({ waitUntil: "load" }).catch(() => undefined); await h.開く(o().注文ID); }
  }
  await step(1, async () => { await h.開く(o().注文ID); });
  await step(2, async () => { await 押す("A"); });
  await step(3, async () => { await 押す("B"); });
  await step(4, async () => { await 押す("C"); });
  note(`日本語商品A: ${JSON.stringify(見る.A)}／English Product B: ${JSON.stringify(見る.B)}／廃番商品C: ${JSON.stringify(見る.C)}。明細の並び（商品コード）: ${明細の商品コードの並び(o().注文ID).join("、")}`);
  await expected(async () => {
    expect.soft(見る.A.リンクあり, "日本語商品Aの商品名がリンク").toBe(true);
    expect.soft(見る.A.別タブ, "日本語商品Aのリンクが別タブで開く").toBe(true);
    expect.soft(見る.A.行き先, "日本語商品Aのリンクの行き先（商品詳細）").toContain(`/products/detail/${o().商品IDs.A}`);
    expect.soft(見る.A.言語, "日本語商品Aの商品詳細は日本語").toMatch(/^ja/);
    expect.soft(見る.B.リンクあり, "English Product Bの商品名がリンク").toBe(true);
    expect.soft(見る.B.別タブ, "English Product Bのリンクが別タブで開く").toBe(true);
    expect.soft(見る.B.行き先, "English Product Bのリンクの行き先（商品詳細）").toContain(`/products/detail/${o().商品IDs.B}`);
    expect.soft(見る.B.言語, "English Product Bの商品詳細は英語").toMatch(/^en/);
    expect.soft(見る.C.リンクあり, "廃番商品Cの商品名はリンクにならず表示される").toBe(false);
    expect.soft(await h.明細の行.filter({ hasText: p.C.名前 }).count(), "廃番商品Cの商品名が表示されている").toBeGreaterThan(0);
  });
});
