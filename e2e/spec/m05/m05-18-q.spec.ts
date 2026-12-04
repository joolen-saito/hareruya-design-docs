/**
 * M05-18 出荷指示リスト生成 の 019（2026-12-04 足した）。正本: cases/M05-18_test_cases.tsv。シードは seeds/m05-18.ts（S-M05-18-QF-*）。
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。
 * 既に判定した 001〜023 の spec（m05-18.spec.ts）の指紋を変えないよう、別のファイルにした。下の部品（生成する・生成画面を開く）は m05-18.spec.ts と同じ
 * （「リスト生成」を押す直前に、範囲に入る受注のうち生成の対象になるのがこのケースの受注だけであることを DB で確かめ、ほかにあれば押さずに止める）。
 */
import { Page, test } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../../config/env";
import { 範囲内のほかの受注の件数 } from "../../db/m05_20";
import { 範囲内のほかの対象の受注の件数 } from "../../db/m05_18";
import { caseTest, expect } from "../../lib/case";
import { adminUrl, hideDebugToolbar, loginAdmin } from "../../lib/session";
import { frontLogin } from "../../pages/admin/m04_19_order_shortage";
import { HistoryListPage } from "../../pages/front/f06_06_history";
import { markedMail } from "../../seeds/f06-member";
import { QF019_会員 } from "../../seeds/m05-18";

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

/** 出荷指示リスト生成画面（出荷指示リスト検索画面の生成欄）を開く */
async function 生成画面を開く(page: Page): Promise<void> {
  await loginAdmin(page, SETUP_ADMIN);
  await page.goto(adminUrl("/standby/search"));
  await page.waitForLoadState("load");
  if (!(await page.locator("#generateList").isVisible())) await page.locator('a[href="#generateList"]').click();
  await expect(page.locator("#generateList"), "出荷指示リスト生成欄").toBeVisible();
  supplement("出荷指示リスト生成画面は、出荷指示リスト検索画面の「出荷指示リスト生成」欄（新しいアプリの作り）。操作は E2E の試験管理者で行った");
}

// ---- 019: 生成の前後で、フロントの購入履歴一覧の処理状態が「入金待ち」→「出荷準備」に変わる ----
/**
 * 処理状態の画像は、新しいアプリの画面では文字の札（地の色つき）で表示される。期待結果の画像（設計書 0304「別添資料_注文ステータスと表示画像の紐付け」）は
 * 文言と地の色の札なので、札の文言と地の色（橙）で照らす（F06-06 と同じ読み替え。画面の橙は rgb(230, 123, 0)、別添資料の橙は rgb(226, 112, 0)）。
 */
const 橙 = "rgb(230, 123, 0)";
async function 処理状態の札を読む(h: HistoryListPage, 注文番号: string): Promise<{ 文言: string; 色: string }> {
  const 行 = h.行(注文番号);
  await expect(行, `購入履歴一覧の注文番号 ${注文番号} の行`).toHaveCount(1);
  const 札 = h.処理状態の札(行);
  if ((await 札.count()) === 0) return { 文言: "（文字の札が無い）", 色: "" };
  return { 文言: ((await 札.innerText()) ?? "").trim(), 色: await 札.evaluate((e) => getComputedStyle(e).backgroundColor) };
}

caseTest("IT-M05-18-019", async ({ page, browser, notes, step, expected }) => {
  const no = () => notes.get("〔注文番号-M0518-QF001〕");
  const 受注ID = () => notes.get("〔受注ID-M0518-QF001〕");
  const メール = markedMail(QF019_会員.前半);
  supplement(`ブラウザAの会員は、シード表の qf-m0518-001@example.test に代えて、この実行の試験会員（${メール}）を使った。ブラウザBの管理者は E2E の試験管理者`);
  supplement("処理状態の画像は、画面では文字の札（地の色つき）で表示される。別添資料の画像（文言と地の色の札）の文言と地の色（橙）に照らした");
  const contextA = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(contextA);
    const pageA = await contextA.newPage();
    pageA.setDefaultTimeout(60_000);
    const h = new HistoryListPage(pageA);
    let 前!: { 文言: string; 色: string }, 後!: { 文言: string; 色: string };
    let r!: Awaited<ReturnType<typeof 生成する>>;
    await step(1, async () => { await frontLogin(pageA, { メール, パスワード: QF019_会員.パスワード }); await h.開く(); });
    await step(2, async () => { 前 = await 処理状態の札を読む(h, no()); note(`生成の前の処理状態: 「${前.文言}」（地の色 ${前.色}）`); });
    await step(3, async () => { await 生成画面を開く(page); });
    await step(4, async () => { note(`注文番号（from）・（to）に ${no()}`); });
    await step(5, async () => {
      r = await 生成する(page, no(), no(), [受注ID()], "019");
      expect.soft(r.メッセージ.some((m) => m.includes("保存しました")), `「保存しました」が表示される（表示: ${r.メッセージ.join(" / ")}）`).toBe(true);
    });
    await step(6, async () => { await h.開く(); 後 = await 処理状態の札を読む(h, no()); note(`生成の後の処理状態: 「${後.文言}」（地の色 ${後.色}）`); });
    await expected(async () => {
      expect.soft(前.文言, "手順2の処理状態が「入金待ち」の画像（別添資料の文言）").toBe("入金待ち");
      expect.soft(前.色, "手順2の処理状態の地の色が別添資料の「入金待ち」の画像と同じ橙").toBe(橙);
      expect.soft(後.文言, "手順6の処理状態が「出荷準備」の画像（別添資料の文言）").toBe("出荷準備");
      expect.soft(後.色, "手順6の処理状態の地の色が別添資料の「出荷準備」の画像と同じ橙").toBe(橙);
    });
  } finally {
    await contextA.close();
  }
});
