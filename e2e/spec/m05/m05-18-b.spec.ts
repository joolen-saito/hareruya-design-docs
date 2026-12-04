/**
 * M05-18 出荷指示リスト生成 の 002・010（2026-12-04 足した）。正本: cases/M05-18_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/m05-18-b.ts（読み替えはそちらの冒頭）。
 * 判定済みのケースの spec（m05-18.spec.ts）の指紋を変えないよう、別のファイルにした。生成の部品（範囲に入るほかの方の受注を DB で確かめてから押す）は m05-18.spec.ts の写し。
 */
import { Page, test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { 範囲内のほかの受注の件数 } from "../../db/m05_20";
import { 受注の出荷指示リスト, 範囲内のほかの対象の受注の件数 } from "../../db/m05_18";
import { 受注の配送先と除外, 受注の取引と店舗 } from "../../db/m05_18_b";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import "../../seeds/m05-18";
import "../../seeds/m05-18-b";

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

const 番号 = (ctx: CaseCtx, l: string) => ctx.notes.get(`〔注文番号-M0518-${l}〕`);
const 受注 = (ctx: CaseCtx, l: string) => ctx.notes.get(`〔受注ID-M0518-${l}〕`);
const 配送の様子 = (受注ID: string) => 受注の配送先と除外(受注ID).map((s) => `配送先 ${s.配送先ID}: ${s.配送方法}（${s.除外 ? "除外する" : "除外しない"}・店舗 ${s.店舗ID}）`).join("、");

caseTest("IT-M05-18-002", async (ctx: CaseCtx) => {
  const 文字 = ["A", "B", "C"], 元 = ["518101", "518102", "518103"];
  const ids = 文字.map((c) => 受注(ctx, `002${c}`));
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
  await ctx.step(2, async () => {
    supplement(`注文番号 518101・518102・518103 は、画面が振った ${文字.map((c) => 番号(ctx, `002${c}`)).join("・")} に読み替えた`);
    note(`注文番号（from）${番号(ctx, "002A")}・（to）${番号(ctx, "002C")}`);
    文字.forEach((c, i) => { const t = 受注の取引と店舗(ids[i]); note(`${元[i]} の読み替え ${番号(ctx, `002${c}`)}（受注 ${ids[i]}・受注の店舗 ${t.店舗ID}・スマレジ取引ID ${t.スマレジ取引ID || "なし"}）: ${配送の様子(ids[i])}`); });
  });
  await ctx.step(3, async () => { await 範囲か1件ずつ生成する(ctx.page, 文字.map((c, i) => ({ 受注ID: ids[i], 注文番号: 番号(ctx, `002${c}`) })), "002"); });
  await ctx.step(4, async () => { note(文字.map((c, i) => `${元[i]}（${番号(ctx, `002${c}`)}・受注 ${ids[i]}）: 出荷指示リスト ${JSON.stringify(受注の出荷指示リスト(ids[i]))}`).join("／")); });
  await ctx.expected(async () => {
    expect.soft(受注の出荷指示リスト(ids[0]).length, `除外フラグがオフの配送方法の通常受注 ${番号(ctx, "002A")}（518101）が出荷指示リストに紐づく`).toBe(1);
    expect.soft(受注の出荷指示リスト(ids[1]).length, `店頭受取で除外フラグがオンの支店受注 ${番号(ctx, "002B")}（518102）は紐づかない`).toBe(0);
    expect.soft(受注の出荷指示リスト(ids[2]).length, `店頭受取で除外フラグがオンのスマレジ取引 ${番号(ctx, "002C")}（518103）は紐づかない`).toBe(0);
  });
});

caseTest("IT-M05-18-010", async (ctx: CaseCtx) => {
  const id = 受注(ctx, "010");
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
  await ctx.step(2, async () => {
    note(`注文番号（from）・（to）に ${番号(ctx, "010")}`);
    note(`受注 ${id} の配送先: ${配送の様子(id)}（〔配送先ID-M0518-010A〕=${ctx.notes.get("〔配送先ID-M0518-010A〕")}・〔配送先ID-M0518-010B〕=${ctx.notes.get("〔配送先ID-M0518-010B〕")}）`);
  });
  await ctx.step(3, async () => { await 生成する(ctx.page, 番号(ctx, "010"), 番号(ctx, "010"), [id], "010"); });
  await ctx.step(4, async () => { note(`受注 ${id} を含む出荷指示リスト: ${JSON.stringify(受注の出荷指示リスト(id))}`); });
  await ctx.expected(async () => {
    const s = 受注の配送先と除外(id);
    expect.soft(s.map((x) => x.除外), "前提: 配送先2件のうち1件目は除外する配送方法、2件目は除外しない配送方法").toEqual([true, false]);
    expect.soft(受注の出荷指示リスト(id).length, `除外対象でない配送方法の配送先を持つ注文番号 ${番号(ctx, "010")} が出荷指示リストに紐づく`).toBe(1);
  });
});
