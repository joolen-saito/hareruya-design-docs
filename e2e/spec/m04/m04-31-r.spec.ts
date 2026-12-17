/**
 * M04-31 棚卸計画の見直し分（2026-12-02 依頼者「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」）。正本: cases/M04-31_test_cases.tsv。シード: seeds/m04-31-r.ts
 * 前は「シードの投入方法がDBへの直接の設定」で実施不可にしていた、棚卸計画編集・棚卸在庫確認・CSV登録・在庫反映のボタンのケース。
 *
 * 補い・読み替え（エビデンスの注記に出す）:
 * - 店舗A・店舗B は試験支店（1574）・本店（1）。一覧の店舗名の表示は、その店舗の店名。
 * - 試験環境の日付を 2026/10/19 に固定する前提（S-M04-31-BASES）は作れないので、実行日のまま流す。作成日（2026/10/10）は書き換えず、一覧の既定の作成日の範囲に入る。
 *   日時を確かめる期待結果（093 の登録日時 2026/10/19）は、実行日に読み替える。
 * - 作業者・登録者「試験管理者A」は、試験管理者A（試験支店）（m0431_admin_t。2026-11-13 に試験支店所属で作り直した名前）。
 * - 画面の文言が正本と違うもの: 「差異確認＆完了」は「差異確認完了＆更新」、「在庫数量へ最新在庫を反映」は「在庫数量へ最新数量を反映」、「一つ前の商品に戻る」は「1つ前の商品に戻る」。
 *   ボタン・リンクは画面の作り（id・アドレス）で探して押し、文言の違いは注記に残す。
 * - 数値の欄（在庫数量・棚卸数量）に「abc」を入れる手順は、M03-13 の017 などと同じく、開発者ツールで行うのと同じに欄を文字の欄に変えてから書く。
 */
import { Browser, Locator, Page, test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { Account, hideDebugToolbar, loginAdmin } from "../../lib/session";
import { 試験支店ID } from "../../pages/admin/test_store";
import { 計画の作業者と備考, 計画の在庫反映日, 在庫数, 在庫変動履歴 } from "../../db/m04_31_r";
import {
  headings, InventoryPlanEditPage, InventoryPlanListPage, PlanRow, pressReflectExecute, topMessages,
} from "../../pages/admin/m04_31_inventory_plan";
import { ADMIN_NAME, M0431_ADMIN, M0431_NOEDIT, 棚卸名, 棚卸名の接頭辞, 表示名 } from "../../seeds/m04-31";
import { コード, 商品名, 計画ID } from "../../seeds/m04-31-r";

test.use({ actionTimeout: 90_000, navigationTimeout: 180_000 });
const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------- 共通の操作

/** 手順1〜3: 棚卸計画一覧を開き、店舗A・EC-CUBE で検索し、棚卸名のリンクから棚卸計画編集画面を開く */
async function 計画を開く(ctx: CaseCtx, 番号: string, v: { 枝?: string; account?: Account; 店舗?: "店舗A" | "店舗B" } = {}): Promise<InventoryPlanEditPage> {
  const { page, step } = ctx;
  const 枝 = v.枝 ?? "A";
  await loginAdmin(page, v.account ?? M0431_ADMIN);
  const list = new InventoryPlanListPage(page);
  await step(1, () => list.open());
  await step(2, async () => { await 一覧を検索する(page, v.店舗); });
  await step(3, () => 一覧の計画を開く(page, 番号, 枝));
  return new InventoryPlanEditPage(page);
}

async function 一覧を検索する(page: Page, 店舗: "店舗A" | "店舗B" = "店舗A"): Promise<PlanRow[]> {
  const list = new InventoryPlanListPage(page);
  await list.search({ 店舗, 在庫区分: ["EC-CUBE"] });
  const rows = await list.rows();
  note(`棚卸計画一覧（${店舗}＝${表示名(店舗)}・EC-CUBE）: ${norm((await list.resultCount().allInnerTexts()).join(""))}・行 ${rows.length}`);
  return rows;
}

async function 一覧の計画を開く(page: Page, 番号: string, 枝: string): Promise<void> {
  const name = 棚卸名(番号, 枝);
  const id = 計画ID(番号, 枝);
  const hit = (await new InventoryPlanListPage(page).rows()).filter((r) => r.棚卸名 === name);
  expect(hit, `棚卸計画一覧に「${name}」の行が1件`).toHaveLength(1);
  await Promise.all([
    page.waitForURL(new RegExp(`/product/stock/inventory_plan/${id}(\\?.*)?$`), { waitUntil: "load", timeout: 60_000 }),
    page.locator(`#inventory_plan_list_main__item--${id} a`).first().click(),
  ]);
  note(`棚卸名「${name}」（棚卸計画ID ${id}）のリンクを押して棚卸計画編集画面を開いた`);
}

/** 棚卸計画編集画面の数（商品数・計上済み商品数・差異あり商品数） */
async function 数(edit: InventoryPlanEditPage): Promise<{ 商品数: string; 計上済み商品数: string; 差異あり商品数: string }> {
  const first = async (l: string) => (await edit.labeled(l)).split(" ")[0];
  return { 商品数: await first("商品数"), 計上済み商品数: await first("計上済み商品数"), 差異あり商品数: await first("差異あり商品数") };
}

/** 棚卸対象商品の一覧の行（商品コード・在庫数量・棚卸数量・差異確認） */
async function 明細の行(edit: InventoryPlanEditPage): Promise<{ 商品コード: string; 在庫数量: string; 棚卸数量: string; 差異確認: string }[]> {
  return (await edit.detailRows()).map((r) => ({ 商品コード: r["商品コード"], 在庫数量: r["在庫数量"], 棚卸数量: norm(r["棚卸数量"]), 差異確認: norm(r["差異確認"]) }));
}

/** 編集画面の「1ページあたり表示件数」のセレクトボックス */
const 表示件数 = (page: Page): Locator => page.locator(".card-body select.form-select.w-auto");

async function 表示件数を選ぶ(page: Page, label: string): Promise<void> {
  const sel = 表示件数(page);
  const value = await sel.locator("option").filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) }).first().getAttribute("value");
  if (!value) throw new Error(`1ページあたり表示件数に「${label}」が無い`);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), sel.selectOption(value)]);
}

async function ページへ(page: Page, n: number): Promise<void> {
  const link = page.locator("ul.pagination a.page-link").filter({ hasText: new RegExp(`^\\s*${n}\\s*$`) }).first();
  await expect(link, `ページングの${n}ページ目のリンク`).toBeVisible();
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), link.click()]);
}

/** いまのページングの現在のページ番号 */
async function 現在のページ(page: Page): Promise<string> {
  return norm(await page.locator("ul.pagination li.active").first().innerText().catch(() => ""));
}

/** 棚卸計画編集画面の「更新」ボタン（計画の更新） */
const 更新ボタン = (page: Page): Locator => page.locator("form#inventory_plan_form .c-conversionArea button.btn-ec-conversion[type=submit]");

/** 計画の更新を押す。ボタンが無効・ブラウザの入力チェックで止まったときは、そのことを返す */
async function 計画を更新する(page: Page): Promise<"送信" | "ブラウザが止めた" | "ボタンが無効"> {
  const b = 更新ボタン(page);
  await expect(b, "「更新」ボタン").toHaveCount(1);
  if (await b.isDisabled()) { note("「更新」ボタンは押せない（disabled）"); return "ボタンが無効"; }
  const valid = await page.locator("form#inventory_plan_form").evaluate((f) => (f as HTMLFormElement).checkValidity());
  if (!valid) {
    await b.click();
    await page.waitForTimeout(1500);
    const why = await page.locator("form#inventory_plan_form").locator("input, textarea").evaluateAll((els) => els.filter((e) => !(e as HTMLInputElement).validity.valid).map((e) => `${(e as HTMLInputElement).name}: ${(e as HTMLInputElement).validationMessage}`));
    note(`「更新」を押したが、ブラウザの入力チェックが送信を止めた（${why.join(" / ")}）`);
    return "ブラウザが止めた";
  }
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), b.click()]);
  note(`「更新」のあとの画面: ${page.url()}・上部のメッセージ ${JSON.stringify(await topMessages(page))}`);
  return "送信";
}

/** 棚卸名の直下の誤りの文 */
async function 棚卸名の誤り(page: Page): Promise<string[]> {
  return (await page.locator("#admin_stock_inventory_plan_name").locator("xpath=ancestor::div[contains(@class,'row')][1]").locator(".invalid-feedback, .form-error-message, span.text-danger").allInnerTexts()).map(norm).filter(Boolean);
}


/** 「商品登録」「数量登録」のボタンを押してモーダルを開く。ボタンが無効なら false */
async function モーダルを開く(page: Page, kind: "商品登録" | "数量登録"): Promise<boolean> {
  const modalId = kind === "商品登録" ? "#inventoryPlanProductCsvModal" : "#inventoryPlanQuantityCsvModal";
  const opener = page.locator(`button[data-bs-target="${modalId}"]`);
  await expect(opener, `「${kind}」ボタン`).toHaveCount(1);
  if (await opener.isDisabled()) { note(`「${kind}」ボタンは押せない（disabled）。モーダルは開かない`); return false; }
  await opener.click();
  await expect(page.locator(modalId), `${kind}のモーダル`).toBeVisible();
  return true;
}

/** 開いたモーダルでファイルを選び、モーダルの登録ボタンを押す。移った先の上部のメッセージを返す */
async function モーダルで送る(page: Page, kind: "商品登録" | "数量登録", file: { name: string; body: string | Buffer }): Promise<{ 成功: string[]; エラー: string[] }> {
  const modal = page.locator(kind === "商品登録" ? "#inventoryPlanProductCsvModal" : "#inventoryPlanQuantityCsvModal");
  const buffer = typeof file.body === "string" ? Buffer.from(file.body, "utf-8") : file.body;
  await modal.locator('input[type="file"]').setInputFiles({ name: file.name, mimeType: "text/csv", buffer });
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 180_000 }), modal.locator('form button[type="submit"]').click()]);
  const m = await topMessages(page);
  note(`CSVファイル「${file.name}」（${buffer.toString("utf-8").trim().split("\n").length - 1} 行）を送った。上部のメッセージ ${JSON.stringify(m)}・画面 ${page.url()}`);
  return m;
}

// ---- 棚卸在庫確認 ----

const 詳細の欄 = {
  在庫数量: (page: Page) => page.locator("#admin_stock_inventory_plan_detail_theoreticalStock"),
  棚卸数量: (page: Page) => page.locator("#admin_stock_inventory_plan_detail_actualStock"),
  メモ: (page: Page) => page.locator("#admin_stock_inventory_plan_detail_memo"),
};
/** 棚卸在庫確認の登録／更新のボタン */
const 登録ボタン = (page: Page): Locator => page.locator("form#inventory_plan_form .c-conversionArea button.px-5[type=submit]");

/** 棚卸計画編集画面の一覧の商品名のリンクから、棚卸在庫確認を開く */
async function 詳細を開く(page: Page, 商品コード: string): Promise<void> {
  const row = page.locator(".card-body table.table tbody tr").filter({ has: page.locator("td", { hasText: new RegExp(`^\\s*${商品コード}\\s*$`) }) });
  await expect(row, `棚卸対象商品の一覧に商品コード ${商品コード} の行が1件`).toHaveCount(1);
  await Promise.all([page.waitForURL(/\/inventory_plan\/detail\/\d+$/, { waitUntil: "load", timeout: 60_000 }), row.locator("td a").first().click()]);
  note(`商品コード ${商品コード} の行の商品名のリンクを押して棚卸在庫確認を開いた（${page.url()}）`);
}

/** 一覧の n 行目（1始まり）の商品コード */
async function 行の商品コード(page: Page, n: number): Promise<string> {
  return norm(await page.locator(".card-body table.table tbody tr").nth(n - 1).locator("td").nth(1).innerText());
}

/** 一覧の n 行目の商品名のリンクから棚卸在庫確認を開く */
async function 行の詳細を開く(page: Page, n: number): Promise<string> {
  const code = await 行の商品コード(page, n);
  await 詳細を開く(page, code);
  return code;
}

/** 棚卸在庫確認の入力欄に入れて、登録／更新のボタンを押す。ボタンが無ければ、ブラウザが止めたら、そのことを返す */
async function 詳細を登録する(page: Page, v: { 在庫数量?: string; 棚卸数量?: string; メモ?: string; 文字の欄?: ("在庫数量" | "棚卸数量")[] }): Promise<"送信" | "ブラウザが止めた" | "ボタンが無い"> {
  for (const k of v.文字の欄 ?? []) {
    await 詳細の欄[k](page).evaluate((el) => { (el as HTMLInputElement).type = "text"; });
    note(`${k}は数値の欄で、画面からは文字が入らない。M03-13 の017 などと同じく、開発者ツールで行うのと同じに欄を文字の欄に変えてから書いた`);
  }
  if (v.在庫数量 !== undefined) await 詳細の欄.在庫数量(page).fill(v.在庫数量);
  if (v.棚卸数量 !== undefined) await 詳細の欄.棚卸数量(page).fill(v.棚卸数量);
  if (v.メモ !== undefined) await 詳細の欄.メモ(page).fill(v.メモ);
  const b = 登録ボタン(page);
  if ((await b.count()) === 0) { note("棚卸在庫確認に登録／更新のボタンが無い（表示されない）"); return "ボタンが無い"; }
  const valid = await page.locator("form#inventory_plan_form").evaluate((f) => (f as HTMLFormElement).checkValidity());
  if (!valid) {
    await b.click();
    await page.waitForTimeout(1500);
    const why = await page.locator("form#inventory_plan_form").locator("input, textarea").evaluateAll((els) => els.filter((e) => !(e as HTMLInputElement).validity.valid).map((e) => `${(e as HTMLInputElement).name}: ${(e as HTMLInputElement).validationMessage}`));
    note(`「${norm(await b.innerText())}」を押したが、ブラウザの入力チェックが送信を止めた（${why.join(" / ")}）`);
    return "ブラウザが止めた";
  }
  const label = norm(await b.innerText());
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), b.click()]);
  note(`「${label}」を押した。移った先 ${page.url()}・上部のメッセージ ${JSON.stringify(await topMessages(page))}`);
  return "送信";
}

/** 棚卸在庫確認の「ラベル」行の値（商品名・商品コード・店舗・作成時在庫数・在庫差異など） */
async function 詳細の表示(page: Page, label: string): Promise<string | null> {
  const row = page.locator("form#inventory_plan_form .row.mb-3").filter({ has: page.locator("label.col-form-label", { hasText: new RegExp(`^\\s*${label}\\s*$`) }) });
  if ((await row.count()) === 0) return null;
  return norm(await row.last().locator("div.col-form-label").first().innerText());
}

/** 棚卸在庫確認の画面の商品コード（開いている商品） */
const 詳細の商品コード = (page: Page) => 詳細の表示(page, "商品コード");

/** 「詳細へ戻る」リンクを押す */
async function 詳細へ戻る(page: Page): Promise<void> {
  const link = page.locator(".c-conversionArea a.c-baseLink").filter({ hasText: "詳細へ戻る" });
  await expect(link, "「詳細へ戻る」リンク").toHaveCount(1);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), link.click()]);
  note(`「詳細へ戻る」を押した（${page.url()}）`);
}

/** 「1つ前の商品に戻る」リンク */
const 前の商品へ = (page: Page): Locator => page.locator(".c-conversionArea a.c-baseLink[href*='/inventory_plan/detail/']");

/** 在庫確認登録履歴の行 */
async function 確認履歴(page: Page): Promise<string[][]> {
  const card = page.locator(".card").filter({ has: page.locator(".card-title", { hasText: "在庫確認登録履歴" }) });
  return card.locator("tbody tr").evaluateAll((trs) => trs.map((tr) => Array.from(tr.querySelectorAll("td")).map((td) => (td.textContent ?? "").replace(/\s+/g, " ").trim())));
}

/** 編集画面の CSV 出力を押してダウンロードしたファイル（名前と中身の行） */
async function CSVを出力する(page: Page): Promise<{ ファイル名: string; 行: string[][] }> {
  const link = page.locator("a[href*='/inventory_plan/'][href*='export']").first();
  await expect(link, "CSV出力のボタン").toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 120_000 }), link.click()]);
  const p = await dl.path();
  const buf = p ? (await import("node:fs")).readFileSync(p) : Buffer.alloc(0);
  let text = buf.toString("utf-8");
  if (text.includes("�")) text = new TextDecoder("shift_jis").decode(buf);
  const 行 = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim()).map((l) => parseCsvLine(l));
  note(`CSV出力: ファイル名「${dl.suggestedFilename()}」・行 ${行.length}（見出しを含む）・先頭 ${JSON.stringify(行.slice(0, 3))}`);
  return { ファイル名: dl.suggestedFilename(), 行 };
}

function parseCsvLine(line: string): string[] {
  const out: string[] = []; let cur = ""; let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) { if (ch === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ",") { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** 「差異ありのみ表示」にチェックを付ける（画面のスクリプトが絞り込んだ一覧を開き直す） */
async function 差異ありのみ(page: Page): Promise<void> {
  const box = page.locator("#checkbox-show-only-stock-diff");
  await expect(box, "「差異ありのみ表示」のチェック").toHaveCount(1);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => undefined), box.check()]);
  await page.waitForLoadState("load");
  note(`「差異ありのみ表示」にチェックを付けた（${page.url()}）`);
}

// ---------------------------------------------------------------- 編集画面の表示

caseTest("IT-M04-31-032", async (ctx) => {
  const edit = await 計画を開く(ctx, "032");
  await ctx.expected(async () => {
    expect.soft(await edit.name(), "棚卸名").toBe(棚卸名("032"));
    expect.soft(await edit.memo(), "備考").toBe("M0431-032-備考");
    expect.soft(await edit.labeled("店舗"), `店舗名（店舗A＝${表示名("店舗A")}）`).toBe(表示名("店舗A"));
    expect.soft(await edit.labeled("在庫区分"), "在庫区分名").toBe("EC-CUBE");
    expect.soft(norm(await 表示件数(ctx.page).locator("option:checked").innerText()), "1ページあたり表示件数").toBe("100件");
  });
});

caseTest("IT-M04-31-033", async (ctx) => {
  await 計画を開く(ctx, "033");
  let opts: string[] = [];
  await ctx.step(4, async () => { opts = (await 表示件数(ctx.page).locator("option").allInnerTexts()).map(norm); note(`選択肢: ${opts.join("・")}`); });
  await ctx.expected(async () => {
    expect(opts, "1ページあたり表示件数の選択肢").toEqual(["10件", "50件", "100件", "300件", "500件", "1000件", "2000件", "10000件", "12000件"]);
  });
});

caseTest("IT-M04-31-034", async (ctx) => {
  const edit = await 計画を開く(ctx, "034");
  await ctx.expected(async () => {
    expect(await 数(edit), "商品数・計上済み商品数・差異あり商品数").toEqual({ 商品数: "5", 計上済み商品数: "3", 差異あり商品数: "2" });
  });
});

caseTest("IT-M04-31-035", async (ctx) => {
  const edit = await 計画を開く(ctx, "035");
  await ctx.expected(async () => {
    expect(await 明細の行(edit), "棚卸対象商品の一覧（3行）").toEqual([
      { 商品コード: コード("035", "P1"), 在庫数量: "10", 棚卸数量: "8", 差異確認: "済" },
      { 商品コード: コード("035", "P2"), 在庫数量: "5", 棚卸数量: "5", 差異確認: "" },
      { 商品コード: コード("035", "P3"), 在庫数量: "3", 棚卸数量: "6", 差異確認: "" },
    ]);
  });
});

caseTest("IT-M04-31-036", async (ctx) => {
  const edit = await 計画を開く(ctx, "036");
  await ctx.step(4, () => 差異ありのみ(ctx.page));
  await ctx.expected(async () => {
    expect((await 明細の行(edit)).map((r) => r.商品コード), "表示される行").toEqual([コード("036", "P1"), コード("036", "P3")]);
  });
});

caseTest("IT-M04-31-037", async (ctx) => {
  await 計画を開く(ctx, "037");
  const codes = async () => (await ctx.page.locator(".card-body table.table tbody tr td:nth-child(2)").allInnerTexts()).map(norm);
  let p1: string[] = []; let p2: string[] = [];
  await ctx.step(4, () => 表示件数を選ぶ(ctx.page, "10件"));
  await ctx.step(5, async () => { p1 = await codes(); note(`1ページ目: ${p1.join("・")}`); });
  await ctx.step(6, async () => { await ページへ(ctx.page, 2); p2 = await codes(); note(`2ページ目: ${p2.join("・")}`); });
  await ctx.expected(async () => {
    expect.soft(p1.length, "1ページ目は10行").toBe(10);
    expect.soft(p2.length, "2ページ目は2行").toBe(2);
    expect.soft(p1.filter((c) => p2.includes(c)), "重複が無い").toEqual([]);
    expect.soft([...p1, ...p2].sort(), "12商品が1回ずつ").toEqual(Array.from({ length: 12 }, (_, i) => コード("037", `P${i + 1}`)).sort());
  });
});

// ---------------------------------------------------------------- 編集画面の更新

caseTest("IT-M04-31-038", async (ctx) => {
  const { page, step } = ctx;
  const edit = await 計画を開く(ctx, "038");
  let rows: PlanRow[] = [];
  await step(4, async () => {
    await page.locator("#admin_stock_inventory_plan_name").fill(棚卸名("038", "B"));
    await page.locator("#admin_stock_inventory_plan_memo").fill("M0431-038-備考B");
    await 計画を更新する(page);
    void edit;
  });
  await step(5, () => new InventoryPlanListPage(page).open());
  await step(6, async () => { rows = await 一覧を検索する(page); });
  await ctx.expected(async () => {
    const b = rows.filter((r) => r.棚卸名 === 棚卸名("038", "B"));
    expect.soft(b, `「${棚卸名("038", "B")}」の行が1件`).toHaveLength(1);
    expect.soft(b[0]?.備考, "備考").toBe("M0431-038-備考B");
    expect.soft(rows.filter((r) => r.棚卸名 === 棚卸名("038", "A")), `「${棚卸名("038", "A")}」は表示されない`).toHaveLength(0);
  });
});

/** 039・040: 棚卸名を誤った値にして更新し、誤りが出て一覧の棚卸名が元のまま */
function 誤った棚卸名(番号: string, 値: () => string, 説明: string) {
  return async (ctx: CaseCtx) => {
    const { page, step } = ctx;
    await 計画を開く(ctx, 番号);
    let r: string = ""; let m = { 成功: [] as string[], エラー: [] as string[] }; let 見出し: string[] = []; let rows: PlanRow[] = [];
    await step(4, async () => {
      const v = 値();
      note(`棚卸名を${説明}（${v.length}文字）にした`);
      await page.locator("#admin_stock_inventory_plan_name").fill(v);
      r = await 計画を更新する(page);
      m = await topMessages(page); 見出し = await headings(page);
    });
    await step(5, () => new InventoryPlanListPage(page).open());
    await step(6, async () => { rows = await 一覧を検索する(page); });
    await ctx.expected(async () => {
      expect.soft(r, "「更新」が送信される").toBe("送信");
      expect.soft(m.エラー, "「棚卸計画を登録できませんでした。」が表示される").toContain("棚卸計画を登録できませんでした。");
      expect.soft(見出し.some((h) => h.includes("棚卸計画編集")), `棚卸計画編集画面に遷移する（見出し ${見出し.join("・")}）`).toBe(true);
      expect.soft(rows.filter((x) => x.棚卸名 === 棚卸名(番号, "A")), `一覧の棚卸名が「${棚卸名(番号, "A")}」のまま`).toHaveLength(1);
    });
  };
}
caseTest("IT-M04-31-039", 誤った棚卸名("039", () => "", "空欄"));
caseTest("IT-M04-31-040", 誤った棚卸名("040", () => `M0431-040-${"あ".repeat(246)}`, "「M0431-040-」＋全角の「あ」246文字の合計256文字（文字数を確かめるので実行の印は付けない）"));

/** 041 の棚卸名（合計255文字。実行の印つきの接頭辞＋「あ」。棚卸名は全体で一意なので印を付ける。M04-31 027 と同じ） */
const 棚卸名255_041 = (): string => { const p = 棚卸名の接頭辞("041"); return `${p}${"あ".repeat(255 - p.length)}`; };
caseTest("IT-M04-31-041", async (ctx) => {
  const { page, step } = ctx;
  const edit = await 計画を開く(ctx, "041");
  const name = 棚卸名255_041(); const memo = "あ".repeat(1024);
  await step(4, async () => {
    supplement(`棚卸名の合計255文字は、実行の印つきの接頭辞「${棚卸名の接頭辞("041")}」のあとを全角の「あ」で埋めた（棚卸名は全体で一意で、前の実行の同じ名前に当たるため。正本は「M0431-041-」＋「あ」245文字）`);
    await page.locator("#admin_stock_inventory_plan_name").fill(name);
    await page.locator("#admin_stock_inventory_plan_memo").fill(memo);
    await 計画を更新する(page);
  });
  await ctx.expected(async () => {
    expect.soft((await edit.name()).length, "棚卸名の文字数").toBe(255);
    expect.soft(await edit.name(), "棚卸名が入力した255文字").toBe(name);
    expect.soft(await edit.memo(), "備考が入力した1024文字").toBe(memo);
  });
});

caseTest("IT-M04-31-042", async (ctx) => {
  const { page, step } = ctx;
  const edit = await 計画を開く(ctx, "042");
  let m = { 成功: [] as string[], エラー: [] as string[] }; let 見出し: string[] = []; let r = "";
  await step(4, async () => {
    await page.locator("#admin_stock_inventory_plan_memo").fill("あ".repeat(1025));
    r = await 計画を更新する(page);
    m = await topMessages(page); 見出し = await headings(page);
  });
  await step(5, () => edit.openById(計画ID("042")));
  await ctx.expected(async () => {
    expect.soft(r, "「更新」が送信される").toBe("送信");
    expect.soft(m.エラー, "「棚卸計画を登録できませんでした。」が表示される").toContain("棚卸計画を登録できませんでした。");
    expect.soft(見出し.some((h) => h.includes("棚卸計画編集")), `棚卸計画編集画面に遷移する（見出し ${見出し.join("・")}）`).toBe(true);
    expect.soft(await edit.memo(), "開き直した画面の備考").toBe("M0431-042-備考");
  });
});

caseTest("IT-M04-31-043", async (ctx) => {
  const { page, step } = ctx;
  await 計画を開く(ctx, "043", { 枝: "B" });
  let m = { 成功: [] as string[], エラー: [] as string[] }; let 誤り: string[] = []; let rows: PlanRow[] = [];
  await step(4, async () => {
    await page.locator("#admin_stock_inventory_plan_name").fill(棚卸名("043", "A"));
    await 計画を更新する(page);
    m = await topMessages(page); 誤り = await 棚卸名の誤り(page);
    note(`棚卸名の欄の下の文: ${JSON.stringify(誤り)}`);
  });
  await step(5, () => new InventoryPlanListPage(page).open());
  await step(6, async () => { rows = await 一覧を検索する(page); });
  await ctx.expected(async () => {
    expect.soft(誤り, "棚卸名の直下に「この棚卸名は既に使用されています。」").toContain("この棚卸名は既に使用されています。");
    expect.soft(m.エラー, "画面上部に「棚卸計画を登録できませんでした。」").toContain("棚卸計画を登録できませんでした。");
    expect.soft(rows.filter((r) => r.棚卸名 === 棚卸名("043", "A")).length, `「${棚卸名("043", "A")}」が1件`).toBe(1);
    expect.soft(rows.filter((r) => r.棚卸名 === 棚卸名("043", "B")).length, `「${棚卸名("043", "B")}」が1件`).toBe(1);
  });
});

/** 044・045: 棚卸名を書き換えて更新すると誤り、開き直した画面の棚卸名は元のまま */
function 更新できない(番号: string, account: Account, 文: string) {
  return async (ctx: CaseCtx) => {
    const { page, step } = ctx;
    const edit = await 計画を開く(ctx, 番号, { account });
    let m = { 成功: [] as string[], エラー: [] as string[] }; let 見出し: string[] = []; let r = "";
    await step(4, async () => {
      await page.locator("#admin_stock_inventory_plan_name").fill(棚卸名(番号, "B"));
      r = await 計画を更新する(page);
      m = await topMessages(page); 見出し = await headings(page);
    });
    await step(5, () => edit.openById(計画ID(番号)));
    await ctx.expected(async () => {
      expect.soft(r, "「更新」が送信される").toBe("送信");
      expect.soft(m.エラー, `「${文}」が表示される`).toContain(文);
      expect.soft(見出し.some((h) => h.includes("棚卸計画編集")), `棚卸計画編集画面に遷移する（見出し ${見出し.join("・")}）`).toBe(true);
      expect.soft(await edit.name(), "開き直した画面の棚卸名").toBe(棚卸名(番号, "A"));
    });
  };
}
caseTest("IT-M04-31-044", 更新できない("044", M0431_NOEDIT, "この店舗の棚卸を編集する権限がありません。"));
caseTest("IT-M04-31-045", 更新できない("045", M0431_ADMIN, "在庫反映済みのため、更新できません。"));

caseTest("IT-M04-31-046", async (ctx) => {
  const { page, step } = ctx;
  await 計画を開く(ctx, "046");
  await step(4, async () => {
    const link = page.locator(".c-conversionArea a.c-baseLink[href*='/inventory_plan/search']");
    await expect(link, "一覧に戻るリンク").toHaveCount(1);
    note(`一覧に戻るリンクの文言: 「${norm(await link.innerText())}」`);
    await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), link.click()]);
  });
  await ctx.expected(async () => {
    await expect(new InventoryPlanListPage(page).form, "棚卸計画一覧画面（検索欄）が表示される").toBeVisible();
    expect.soft(page.url(), "アドレスが棚卸計画一覧").toMatch(/\/product\/stock\/inventory_plan\/search/);
  });
});

caseTest("IT-M04-31-047", async (ctx) => {
  await 計画を開く(ctx, "047");
  await ctx.step(4, async () => {
    const row = ctx.page.locator(".card-body table.table tbody tr").filter({ has: ctx.page.locator("a", { hasText: new RegExp(`^\\s*${商品名("047", "P2")}\\s*$`) }) });
    await expect(row, `商品名「${商品名("047", "P2")}」のリンクの行が1件`).toHaveCount(1);
    await Promise.all([ctx.page.waitForURL(/\/inventory_plan\/detail\/\d+$/, { waitUntil: "load", timeout: 60_000 }), row.locator("a").first().click()]);
  });
  await ctx.expected(async () => {
    expect.soft(await headings(ctx.page), "棚卸在庫確認画面").toContain("棚卸在庫確認");
    expect.soft(await 詳細の商品コード(ctx.page), "商品コード").toBe(コード("047", "P2"));
  });
});

// ---------------------------------------------------------------- 在庫反映のボタン

caseTest("IT-M04-31-048", async (ctx) => {
  const edit = await 計画を開く(ctx, "048");
  await ctx.step(4, () => edit.pressReflect());
  await ctx.expected(async () => {
    expect.soft(ctx.page.url(), "棚卸在庫反映画面のアドレス").toMatch(/\/inventory_plan\/stock_reflect_confirm\/\d+$/);
    expect.soft((await headings(ctx.page)).some((h) => h.includes("棚卸在庫反映")), "棚卸在庫反映画面が表示される").toBe(true);
  });
});

function 反映できない(番号: string) {
  return async (ctx: CaseCtx) => {
    const edit = await 計画を開く(ctx, 番号);
    let disabled = false;
    await ctx.step(4, async () => {
      disabled = await edit.reflectButton().isDisabled();
      note(`「棚卸結果の在庫反映」ボタンの disabled: ${disabled}。商品数・計上済み商品数・差異あり商品数 ${JSON.stringify(await 数(edit))}`);
      await edit.reflectButton().click({ force: true, timeout: 5_000 }).catch(() => undefined);
      await ctx.page.waitForTimeout(2000);
    });
    await ctx.expected(async () => {
      expect.soft(disabled, "ボタンが押下できない").toBe(true);
      expect.soft(ctx.page.url(), "棚卸計画編集画面に留まる").toMatch(new RegExp(`/product/stock/inventory_plan/${計画ID(番号)}(\\?.*)?$`));
    });
  };
}
caseTest("IT-M04-31-049", 反映できない("049"));
caseTest("IT-M04-31-050", 反映できない("050"));
caseTest("IT-M04-31-051", 反映できない("051"));
caseTest("IT-M04-31-052", 反映できない("052"));

// ---------------------------------------------------------------- CSV出力

caseTest("IT-M04-31-053", async (ctx) => {
  await 計画を開く(ctx, "053");
  let f = { ファイル名: "", 行: [] as string[][] };
  await ctx.step(4, async () => { f = await CSVを出力する(ctx.page); });
  await ctx.expected(async () => { expect(f.ファイル名, "ダウンロードされるファイル名").toBe(`${棚卸名("053")}.csv`); });
});

caseTest("IT-M04-31-056", async (ctx) => {
  await 計画を開く(ctx, "056");
  let f = { ファイル名: "", 行: [] as string[][] };
  await ctx.step(4, async () => { f = await CSVを出力する(ctx.page); });
  await ctx.expected(async () => {
    const codes = f.行.slice(1).map((r) => r[1]);
    for (let i = 1; i <= 5; i++) expect.soft(codes.filter((c) => c === コード("056", `P${i}`)).length, `商品コード ${コード("056", `P${i}`)} の行が1行`).toBe(1);
    expect.soft(codes.length, "データ行は5行").toBe(5);
  });
});

caseTest("IT-M04-31-058", async (ctx) => {
  await 計画を開く(ctx, "058");
  let f = { ファイル名: "", 行: [] as string[][] };
  await ctx.step(4, () => 差異ありのみ(ctx.page));
  await ctx.step(5, async () => { f = await CSVを出力する(ctx.page); });
  await ctx.expected(async () => {
    expect(f.行.slice(1).map((r) => r[1]), "データ行の商品コード").toEqual([コード("058", "P1"), コード("058", "P3")]);
  });
});

// ---------------------------------------------------------------- 棚卸商品CSV登録

/** 059〜070: 商品登録のモーダルで CSV を送り、誤り・商品数を見る */
function 商品CSV(番号: string, file: () => { name: string; body: string }, 期待: { 文?: string; 商品数: string; 誤り?: boolean }, account: Account = M0431_ADMIN) {
  return async (ctx: CaseCtx) => {
    const edit = await 計画を開く(ctx, 番号, { account });
    let opened = false; let m = { 成功: [] as string[], エラー: [] as string[] }; let n = { 商品数: "", 計上済み商品数: "", 差異あり商品数: "" }; let 見出し: string[] = [];
    await ctx.step(4, async () => { opened = await モーダルを開く(ctx.page, "商品登録"); });
    await ctx.step(5, async () => {
      if (!opened) { note("モーダルが開かないので、ファイルを選んで送る操作はできない"); return; }
      m = await モーダルで送る(ctx.page, "商品登録", file());
      見出し = await headings(ctx.page);
    });
    await edit.openById(計画ID(番号));
    n = await 数(edit);
    note(`登録のあとの棚卸計画編集画面: ${JSON.stringify(n)}`);
    await ctx.expected(async () => {
      if (期待.誤り !== false) expect.soft(m.エラー.length, `エラーが表示される（${m.エラー.join(" / ") || "なし"}）`).toBeGreaterThan(0);
      if (期待.文) expect.soft(m.エラー.some((e) => e.includes(期待.文!)), `「${期待.文}」が表示される（${m.エラー.join(" / ") || "なし"}）`).toBe(true);
      expect.soft(見出し.some((h) => h.includes("棚卸計画編集")), `棚卸計画編集画面に遷移する（見出し ${見出し.join("・") || "なし"}）`).toBe(true);
      expect.soft(n.商品数, "棚卸計画編集画面の商品数").toBe(期待.商品数);
    });
  };
}
const 商品コードのCSV = (name: string, codes: string[]) => ({ name, body: ["商品コード", ...codes].join("\n") + "\n" });
caseTest("IT-M04-31-059", 商品CSV("059", () => 商品コードのCSV("m0431-059-dup.csv", [コード("059", "P1"), コード("059", "P2"), コード("059", "P1")]), { 商品数: "0" }));
caseTest("IT-M04-31-060", 商品CSV("060", () => 商品コードのCSV("m0431-060-dup.csv", [コード("060", "P2"), コード("060", "P1")]), { 商品数: "1" }));
caseTest("IT-M04-31-063", 商品CSV("063", () => ({ name: "m0431-063-blank.csv", body: `商品コード\n${コード("063", "P1")}\n""\n` }), { 商品数: "0" }));
caseTest("IT-M04-31-064", 商品CSV("064", () => 商品コードのCSV("m0431-064-full.csv", [toZenkaku(コード("064", "P1"))]), { 商品数: "0", 誤り: false }));
caseTest("IT-M04-31-069", 商品CSV("069", () => 商品コードのCSV("m0431-069-add.csv", [コード("069", "P2")]), { 文: "在庫反映済みのため、更新できません。", 商品数: "1" }));
caseTest("IT-M04-31-070", 商品CSV("070", () => 商品コードのCSV("m0431-070-add.csv", [コード("070", "P1")]), { 文: "この店舗の棚卸を編集する権限がありません。", 商品数: "0" }, M0431_NOEDIT));
caseTest("IT-M04-31-071", 商品CSV("071", () => 商品コードのCSV("m0431-071-over.csv", Array.from({ length: 20001 }, (_, i) => `M0431071N${String(i + 1).padStart(5, "0")}`)), { 文: "20000 行を超えるCSVファイルは登録できません。", 商品数: "0" }));

/** 英数と記号を全角にする（064 の「商品コードを全角にしたもの」） */
function toZenkaku(s: string): string {
  return s.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0));
}

// ---------------------------------------------------------------- 棚卸商品数量CSV登録

function 数量CSV(番号: string, file: () => { name: string; body: string }, 期待: { 文?: string; 確かめ: (edit: InventoryPlanEditPage) => Promise<void> }, account: Account = M0431_ADMIN) {
  return async (ctx: CaseCtx) => {
    const edit = await 計画を開く(ctx, 番号, { account });
    let opened = false; let m = { 成功: [] as string[], エラー: [] as string[] }; let 見出し: string[] = [];
    await ctx.step(4, async () => { opened = await モーダルを開く(ctx.page, "数量登録"); });
    await ctx.step(5, async () => {
      if (!opened) { note("モーダルが開かないので、ファイルを選んで送る操作はできない"); return; }
      m = await モーダルで送る(ctx.page, "数量登録", file());
      見出し = await headings(ctx.page);
    });
    await edit.openById(計画ID(番号));
    await ctx.expected(async () => {
      expect.soft(m.エラー.length, `エラーが表示される（${m.エラー.join(" / ") || "なし"}）`).toBeGreaterThan(0);
      if (期待.文) expect.soft(m.エラー.some((e) => e.includes(期待.文!)), `「${期待.文}」が表示される`).toBe(true);
      expect.soft(見出し.some((h) => h.includes("棚卸計画編集")), `棚卸計画編集画面に遷移する（見出し ${見出し.join("・") || "なし"}）`).toBe(true);
      await 期待.確かめ(edit);
    });
  };
}
const 計上済み0 = async (edit: InventoryPlanEditPage) => { expect.soft((await 数(edit)).計上済み商品数, "計上済み商品数").toBe("0"); };
caseTest("IT-M04-31-072", 数量CSV("072", () => ({ name: "m0431-072-dup.csv", body: `商品コード,棚卸数量\n${コード("072", "P1")},5\n${コード("072", "P2")},6\n${コード("072", "P1")},7\n` }), { 確かめ: 計上済み0 }));
caseTest("IT-M04-31-073", 数量CSV("073", () => ({ name: "m0431-073-qty.csv", body: `商品コード,棚卸数量\n${コード("073", "P1")},5\n${コード("073", "P9")},3\n` }), { 確かめ: 計上済み0 }));
caseTest("IT-M04-31-080", 数量CSV("080", () => ({ name: "m0431-080-qty.csv", body: `商品コード,棚卸数量\n${コード("080", "P1")},5\n` }), {
  文: "在庫反映済みのため、更新できません。",
  確かめ: async (edit) => { expect.soft((await 明細の行(edit)).find((r) => r.商品コード === コード("080", "P1"))?.棚卸数量, `${コード("080", "P1")} の棚卸数量`).toBe("8"); },
}));
caseTest("IT-M04-31-081", 数量CSV("081", () => ({ name: "m0431-081-qty.csv", body: `商品コード,棚卸数量\n${コード("081", "P1")},5\n` }), { 文: "この店舗の棚卸を編集する権限がありません。", 確かめ: 計上済み0 }, M0431_NOEDIT));

// ---------------------------------------------------------------- モーダル

function モーダル(番号: string, kind: "商品登録" | "数量登録") {
  return async (ctx: CaseCtx) => {
    await 計画を開く(ctx, 番号);
    let opened = false;
    await ctx.step(4, async () => { opened = await モーダルを開く(ctx.page, kind); });
    await ctx.expected(async () => {
      const modal = ctx.page.locator(kind === "商品登録" ? "#inventoryPlanProductCsvModal" : "#inventoryPlanQuantityCsvModal");
      expect.soft(opened, `「${kind}」ボタンでモーダルが開く`).toBe(true);
      await expect.soft(modal, `${kind === "商品登録" ? "棚卸商品CSV登録" : "棚卸商品数量CSV登録"}モーダルが表示される`).toBeVisible();
      const table = modal.locator("table");
      note(`モーダルの表（CSVフォーマット）: ${norm((await table.allInnerTexts()).join(" | ")).slice(0, 300)}`);
      await expect.soft(table.first(), "CSVフォーマットの表示領域が表示される").toBeVisible();
    });
  };
}
// 083（商品登録）は棚卸詳細0件の計画でも「商品登録」は押せる。084（数量登録）は詳細0件だと押せない（画面の作り）
caseTest("IT-M04-31-083", モーダル("083", "商品登録"));
caseTest("IT-M04-31-084", モーダル("084", "数量登録"));

// ---------------------------------------------------------------- 棚卸在庫確認

caseTest("IT-M04-31-085", async (ctx) => {
  await 計画を開く(ctx, "085");
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("085", "P1")));
  await ctx.expected(async () => {
    expect.soft(await 詳細の欄.在庫数量(ctx.page).inputValue(), "在庫数量の入力欄").toBe("12");
    expect.soft(await 詳細の欄.棚卸数量(ctx.page).inputValue(), "棚卸数量の入力欄").toBe("0");
    expect.soft(norm(await 登録ボタン(ctx.page).innerText()), "登録/更新ボタンの文言").toBe("登録");
  });
});

caseTest("IT-M04-31-086", async (ctx) => {
  await 計画を開く(ctx, "086");
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("086", "P1")));
  await ctx.expected(async () => {
    expect.soft(await 詳細の表示(ctx.page, "商品名"), "商品名").toBe(商品名("086", "P1"));
    expect.soft(await 詳細の表示(ctx.page, "商品コード"), "商品コード").toBe(コード("086", "P1"));
    const store = await 詳細の表示(ctx.page, "店舗");
    note(`店舗の欄: ${store}`);
    expect.soft(store?.includes(表示名("店舗A")) && store?.includes("EC-CUBE"), `店舗名「${表示名("店舗A")}」と在庫区分名「EC-CUBE」`).toBe(true);
    expect.soft(await 詳細の表示(ctx.page, "作成時在庫数"), "作成時在庫数").toBe("12");
  });
});

caseTest("IT-M04-31-087", async (ctx) => {
  await 計画を開く(ctx, "087");
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("087", "P1")));
  await ctx.expected(async () => { expect(await 詳細の表示(ctx.page, "在庫差異"), "在庫差異の項目が表示されない").toBeNull(); });
});

/** 「在庫数量へ最新数量を反映」のリンク（正本は「在庫数量へ最新在庫を反映」） */
const 同期のリンク = (page: Page): Locator => page.locator("a[href*='/inventory_plan/detail/'][href*='sync']");
async function 同期を押す(page: Page): Promise<boolean> {
  const link = 同期のリンク(page);
  if ((await link.count()) === 0) { note("「在庫数量へ最新数量を反映」（正本は「在庫数量へ最新在庫を反映」）のボタンが画面に無い（表示されない）"); return false; }
  note(`同期のボタンの文言: 「${norm(await link.innerText())}」（正本は「在庫数量へ最新在庫を反映」）`);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), link.click()]);
  note(`押したあと: ${page.url()}・上部のメッセージ ${JSON.stringify(await topMessages(page))}`);
  return true;
}

caseTest("IT-M04-31-088", async (ctx) => {
  const edit = await 計画を開く(ctx, "088");
  let m = { 成功: [] as string[], エラー: [] as string[] }; let v = ""; let n = { 商品数: "", 計上済み商品数: "", 差異あり商品数: "" };
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("088", "P1")));
  await ctx.step(5, async () => { await 同期を押す(ctx.page); m = await topMessages(ctx.page); v = await 詳細の欄.在庫数量(ctx.page).inputValue(); });
  await ctx.step(6, async () => { await 詳細へ戻る(ctx.page); n = await 数(edit); note(JSON.stringify(n)); });
  await ctx.expected(async () => {
    expect.soft(m.成功, "「最新の在庫数量を反映しました。」").toContain("最新の在庫数量を反映しました。");
    expect.soft(v, "在庫数量の入力欄").toBe("15");
    expect.soft(n.計上済み商品数, "計上済み商品数").toBe("0");
  });
});

caseTest("IT-M04-31-089", async (ctx) => {
  let m = { 成功: [] as string[], エラー: [] as string[] }; let v = ""; let pressed = false;
  await 計画を開く(ctx, "089");
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("089", "P1")));
  await ctx.step(5, async () => { pressed = await 同期を押す(ctx.page); m = await topMessages(ctx.page); v = await 詳細の欄.在庫数量(ctx.page).inputValue(); });
  await ctx.expected(async () => {
    expect.soft(pressed, "「在庫数量へ最新在庫を反映」ボタンを押せる").toBe(true);
    expect.soft(m.エラー, "「差異確認済みのため、在庫数量を同期できません。」").toContain("差異確認済みのため、在庫数量を同期できません。");
    expect.soft(ctx.page.url(), "棚卸在庫確認画面").toMatch(/\/inventory_plan\/detail\/\d+$/);
    expect.soft(v, "在庫数量").toBe("10");
  });
});

caseTest("IT-M04-31-090", async (ctx) => {
  await 計画を開く(ctx, "090");
  let m = { 成功: [] as string[], エラー: [] as string[] }; let name = "";
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("090", "P1")));
  await ctx.step(5, async () => { await 詳細を登録する(ctx.page, { 在庫数量: "10", 棚卸数量: "8" }); m = await topMessages(ctx.page); name = await new InventoryPlanEditPage(ctx.page).name().catch(() => ""); });
  await ctx.expected(async () => {
    expect.soft(m.成功, "「棚卸計画詳細を登録しました。」").toContain("棚卸計画詳細を登録しました。");
    expect.soft(ctx.page.url(), "棚卸計画編集画面へ遷移する").toMatch(new RegExp(`/product/stock/inventory_plan/${計画ID("090")}(/\\d+)?(\\?.*)?$`));
    expect.soft(name, "棚卸名").toBe(棚卸名("090"));
  });
});

caseTest("IT-M04-31-091", async (ctx) => {
  await 計画を開く(ctx, "091");
  let r1 = ""; let r2 = ""; let m = { 成功: [] as string[], エラー: [] as string[] }; let now: string | null = "";
  await ctx.step(4, async () => { r1 = await 行の商品コード(ctx.page, 1); r2 = await 行の商品コード(ctx.page, 2); note(`1行目 ${r1}・2行目 ${r2}`); });
  await ctx.step(5, () => 詳細を開く(ctx.page, r1));
  await ctx.step(6, async () => { await 詳細を登録する(ctx.page, { 在庫数量: "10", 棚卸数量: "8" }); m = await topMessages(ctx.page); now = await 詳細の商品コード(ctx.page); });
  await ctx.expected(async () => {
    expect.soft(m.成功, "「棚卸計画詳細を登録しました。」").toContain("棚卸計画詳細を登録しました。");
    expect.soft(now, "2行目の商品の棚卸在庫確認画面へ遷移する").toBe(r2);
  });
});

caseTest("IT-M04-31-092", async (ctx) => {
  const edit = await 計画を開く(ctx, "092");
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("092", "P1")));
  await ctx.step(5, () => 詳細を登録する(ctx.page, { 在庫数量: "11", 棚卸数量: "8" }).then(() => undefined));
  await edit.openById(計画ID("092"));
  await ctx.expected(async () => {
    const row = (await 明細の行(edit)).find((r) => r.商品コード === コード("092", "P1"));
    expect.soft({ 在庫数量: row?.在庫数量, 棚卸数量: row?.棚卸数量 }, "商品の行").toEqual({ 在庫数量: "11", 棚卸数量: "8" });
    expect.soft((await 数(edit)).計上済み商品数, "計上済み商品数").toBe("1");
  });
});

caseTest("IT-M04-31-093", async (ctx) => {
  const edit = await 計画を開く(ctx, "093");
  let rows: string[][] = []; let before: string[][] = [];
  await ctx.step(4, async () => { await 詳細を開く(ctx.page, コード("093", "P1")); before = await 確認履歴(ctx.page); note(`登録前の在庫確認登録履歴: ${JSON.stringify(before)}`); });
  await ctx.step(5, () => 詳細を登録する(ctx.page, { 在庫数量: "10", 棚卸数量: "8" }).then(() => undefined));
  await ctx.step(6, async () => { await edit.openById(計画ID("093")); await 詳細を開く(ctx.page, コード("093", "P1")); rows = await 確認履歴(ctx.page); note(`在庫確認登録履歴: ${JSON.stringify(rows)}`); });
  await ctx.expected(async () => {
    const real = (xs: string[][]) => xs.filter((r) => r.length > 1);
    const today = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "/");
    supplement(`登録日時の「2026/10/19」は、試験環境の日付を固定できないので実行日（${today}）に読み替えた。登録者「試験管理者A」は「${ADMIN_NAME}」`);
    expect.soft(real(rows).length - real(before).length, "在庫確認登録履歴に1行が追加される").toBe(1);
    const r = real(rows)[0] ?? [];
    expect.soft(r[0]?.startsWith(today), `登録日時が実行日（${today}）の日時（${r[0]}）`).toBe(true);
    expect.soft(r[1], "登録者").toBe(ADMIN_NAME);
    expect.soft([r[2], r[3]], "理論在庫数・実在庫数").toEqual(["10", "8"]);
  });
});

caseTest("IT-M04-31-094", async (ctx) => {
  const edit = await 計画を開く(ctx, "094");
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("094", "P1")));
  await ctx.step(5, () => 詳細を登録する(ctx.page, { 在庫数量: "10", 棚卸数量: "8" }).then(() => undefined));
  await ctx.step(6, async () => { await edit.openById(計画ID("094")); await 詳細を開く(ctx.page, コード("094", "P1")); });
  await ctx.expected(async () => { expect(norm(await 登録ボタン(ctx.page).innerText()), "登録/更新ボタンの文言").toBe("更新"); });
});

caseTest("IT-M04-31-095", async (ctx) => {
  await 計画を開く(ctx, "095");
  let after1 = ""; let after2 = "";
  await ctx.step(4, async () => { await 表示件数を選ぶ(ctx.page, "10件"); await ページへ(ctx.page, 2); note(`2ページ目: ${ctx.page.url()}`); });
  await ctx.step(5, async () => { await 行の詳細を開く(ctx.page, 1); await 詳細を登録する(ctx.page, { 棚卸数量: "9" }); after1 = await 現在のページ(ctx.page); note(`1回目の更新のあと: ${ctx.page.url()}・ページ ${after1}`); });
  await ctx.step(6, async () => { await 行の詳細を開く(ctx.page, 2); await 詳細を登録する(ctx.page, { 棚卸数量: "9" }); after2 = await 現在のページ(ctx.page); note(`2回目の更新のあと: ${ctx.page.url()}・ページ ${after2}`); });
  await ctx.expected(async () => {
    expect.soft(after1, "1回目の更新後、棚卸計画編集画面の2ページ目").toBe("2");
    expect.soft(after2, "2回目の更新後、棚卸計画編集画面の2ページ目").toBe("2");
  });
});

/** 096〜099: 誤った入力で登録し、誤りが出て保存されない */
function 詳細の誤り(番号: string, v: { 在庫数量?: string; 棚卸数量?: string; 文字の欄?: ("在庫数量" | "棚卸数量")[] }, 文: string | RegExp) {
  return async (ctx: CaseCtx) => {
    await 計画を開く(ctx, 番号);
    let r = ""; let m = { 成功: [] as string[], エラー: [] as string[] }; let 欄の誤り: string[] = []; let url = ""; let 在庫 = ""; let 棚卸 = "";
    await ctx.step(4, () => 詳細を開く(ctx.page, コード(番号, "P1")));
    await ctx.step(5, async () => {
      r = await 詳細を登録する(ctx.page, v);
      m = await topMessages(ctx.page); url = ctx.page.url();
      欄の誤り = (await ctx.page.locator("form#inventory_plan_form .invalid-feedback, form#inventory_plan_form .form-error-message").allInnerTexts()).map(norm).filter(Boolean);
      note(`欄の下の誤り: ${JSON.stringify(欄の誤り)}`);
    });
    await ctx.step(6, async () => {
      // 入力の誤りで留まった画面の URL は登録の送信先（…/detail/<ID>/update。POST だけ）なので、棚卸在庫確認画面（…/detail/<ID>）を開き直す
      await ctx.page.goto(url.replace(/\?.*$/, "").replace(/\/update$/, ""), { waitUntil: "load" });
      在庫 = await 詳細の欄.在庫数量(ctx.page).inputValue(); 棚卸 = await 詳細の欄.棚卸数量(ctx.page).inputValue();
      note(`開き直した画面: 在庫数量 ${在庫}・棚卸数量 ${棚卸}`);
    });
    await ctx.expected(async () => {
      expect.soft(r, "登録ボタンで送信される").toBe("送信");
      const all = [...m.エラー, ...欄の誤り];
      expect.soft(all.some((e) => (typeof 文 === "string" ? e.includes(文) : 文.test(e))), `誤り（${String(文)}）が表示される（${all.join(" / ") || "なし"}）`).toBe(true);
      expect.soft(url, "棚卸在庫確認画面に留まる").toMatch(/\/inventory_plan\/detail\/\d+/);
      expect.soft({ 在庫数量: 在庫, 棚卸数量: 棚卸 }, "開き直した画面（保存されていない）").toEqual({ 在庫数量: "10", 棚卸数量: "0" });
    });
  };
}
caseTest("IT-M04-31-096", 詳細の誤り("096", { 在庫数量: "", 棚卸数量: "8" }, "棚卸計画詳細を登録できませんでした。"));
caseTest("IT-M04-31-097", 詳細の誤り("097", { 在庫数量: "10", 棚卸数量: "abc", 文字の欄: ["棚卸数量"] }, /数|整数|半角/));
caseTest("IT-M04-31-098", 詳細の誤り("098", { 在庫数量: "10", 棚卸数量: "" }, "棚卸計画詳細を登録できませんでした。"));
caseTest("IT-M04-31-099", 詳細の誤り("099", { 在庫数量: "abc", 棚卸数量: "8", 文字の欄: ["在庫数量"] }, /数|整数|半角/));

caseTest("IT-M04-31-100", async (ctx) => {
  const edit = await 計画を開く(ctx, "100");
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("100", "P1")));
  await ctx.step(5, () => 詳細を登録する(ctx.page, { 在庫数量: "10", 棚卸数量: "8", メモ: "M0431-100-メモ" }).then(() => undefined));
  await ctx.step(6, async () => { await edit.openById(計画ID("100")); await 詳細を開く(ctx.page, コード("100", "P1")); });
  await ctx.expected(async () => { expect(await 詳細の欄.メモ(ctx.page).inputValue(), "メモの入力欄").toBe("M0431-100-メモ"); });
});

/** 差異確認のボタン（正本「差異確認＆完了」・画面「差異確認完了＆更新」） */
const 差異確認ボタン = (page: Page): Locator => page.locator("#stock_difference_confirm_button");

caseTest("IT-M04-31-102", async (ctx) => {
  await 計画を開く(ctx, "102");
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("102", "P1")));
  await ctx.expected(async () => {
    await expect(差異確認ボタン(ctx.page), "「差異確認＆完了」ボタン（画面の文言は「差異確認完了＆更新」）が表示される").toBeVisible();
    note(`ボタンの文言: 「${norm(await 差異確認ボタン(ctx.page).innerText())}」`);
  });
});

caseTest("IT-M04-31-103", async (ctx) => {
  await 計画を開く(ctx, "103");
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("103", "P1")));
  await ctx.expected(async () => { await expect(差異確認ボタン(ctx.page), "「差異確認＆完了」ボタンが表示されない").toHaveCount(0); });
});

async function 差異確認を押す(page: Page): Promise<void> {
  await expect(差異確認ボタン(page), "差異確認のボタン").toBeVisible();
  note(`差異確認のボタンの文言: 「${norm(await 差異確認ボタン(page).innerText())}」（正本は「差異確認＆完了」）`);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), 差異確認ボタン(page).click()]);
  note(`押したあと: ${page.url()}・上部のメッセージ ${JSON.stringify(await topMessages(page))}`);
}

caseTest("IT-M04-31-104", async (ctx) => {
  await 計画を開く(ctx, "104");
  let r2 = ""; let now: string | null = "";
  await ctx.step(4, async () => { const r1 = await 行の商品コード(ctx.page, 1); r2 = await 行の商品コード(ctx.page, 2); note(`1行目 ${r1}・2行目 ${r2}`); });
  await ctx.step(5, () => 行の詳細を開く(ctx.page, 1).then(() => undefined));
  await ctx.step(6, async () => { await 差異確認を押す(ctx.page); now = await 詳細の商品コード(ctx.page); });
  await ctx.expected(async () => { expect(now, "2行目の商品（差異未確認）の棚卸在庫確認画面へ遷移する").toBe(r2); });
});

caseTest("IT-M04-31-105", async (ctx) => {
  const { page, step } = ctx;
  const edit = await 計画を開く(ctx, "105");
  await step(4, () => 詳細を開く(page, コード("105", "P1")));
  await step(5, () => 差異確認を押す(page));
  await step(6, () => new InventoryPlanListPage(page).open());
  await step(7, () => 一覧を検索する(page).then(() => undefined));
  await step(8, () => 一覧の計画を開く(page, "105", "A"));
  await ctx.expected(async () => {
    expect((await 明細の行(edit)).find((r) => r.商品コード === コード("105", "P1"))?.差異確認, `${コード("105", "P1")} の差異確認`).toBe("済");
  });
});

/** 106・107: 差異確認済みの商品は入力欄が変えられず、値がそのまま */
function 確認済みは変わらない(番号: string, 欄: "在庫数量" | "棚卸数量", 値: string, 元: string) {
  return async (ctx: CaseCtx) => {
    await 計画を開く(ctx, 番号);
    let after = ""; let url = "";
    await ctx.step(4, () => 詳細を開く(ctx.page, コード(番号, "P1")));
    await ctx.step(5, async () => {
      const f = 詳細の欄[欄](ctx.page);
      const ro = await f.evaluate((el) => ({ readOnly: (el as HTMLInputElement).readOnly, disabled: (el as HTMLInputElement).disabled }));
      note(`${欄}の入力欄: readOnly ${ro.readOnly}・disabled ${ro.disabled}`);
      await f.fill(値, { timeout: 5_000 }).catch((e) => note(`${欄}に ${値} を入れようとしたが入らない（${String(e).split("\n")[0]}）`));
      url = ctx.page.url();
      const b = 登録ボタン(ctx.page);
      if ((await b.count()) && !(await b.isDisabled())) {
        await Promise.all([ctx.page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => undefined), b.click()]);
        note(`登録/更新を押した。上部のメッセージ ${JSON.stringify(await topMessages(ctx.page))}`);
      } else note("登録/更新のボタンは押せない");
    });
    await ctx.step(6, async () => { await ctx.page.goto(url.replace(/\?.*$/, ""), { waitUntil: "load" }); after = await 詳細の欄[欄](ctx.page).inputValue(); });
    await ctx.expected(async () => { expect(after, `${欄}が${元}のまま`).toBe(元); });
  };
}
caseTest("IT-M04-31-106", 確認済みは変わらない("106", "棚卸数量", "5", "8"));
caseTest("IT-M04-31-107", 確認済みは変わらない("107", "在庫数量", "20", "10"));

caseTest("IT-M04-31-111", async (ctx) => {
  const edit = await 計画を開く(ctx, "111", { account: M0431_NOEDIT });
  let r = ""; let m = { 成功: [] as string[], エラー: [] as string[] }; let url = ""; let n = { 商品数: "", 計上済み商品数: "", 差異あり商品数: "" };
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("111", "P1")));
  await ctx.step(5, async () => { r = await 詳細を登録する(ctx.page, { 在庫数量: "10", 棚卸数量: "8" }); m = await topMessages(ctx.page); url = ctx.page.url(); });
  await ctx.step(6, async () => { await 詳細へ戻る(ctx.page); n = await 数(edit); note(JSON.stringify(n)); });
  await ctx.expected(async () => {
    expect.soft(r, "登録ボタンを押せる").toBe("送信");
    expect.soft(m.エラー, "「この店舗の棚卸を編集する権限がありません。」").toContain("この店舗の棚卸を編集する権限がありません。");
    expect.soft(url, "棚卸在庫確認画面に遷移する").toMatch(/\/inventory_plan\/detail\/\d+/);
    expect.soft(n.計上済み商品数, "計上済み商品数").toBe("0");
  });
});

/** 112・114: 同期を押すと誤り、在庫数量は10のまま */
function 同期できない(番号: string, account: Account, 文: string) {
  return async (ctx: CaseCtx) => {
    await 計画を開く(ctx, 番号, { account });
    let pressed = false; let m = { 成功: [] as string[], エラー: [] as string[] }; let v = "";
    await ctx.step(4, () => 詳細を開く(ctx.page, コード(番号, "P1")));
    await ctx.step(5, async () => { pressed = await 同期を押す(ctx.page); m = await topMessages(ctx.page); v = await 詳細の欄.在庫数量(ctx.page).inputValue(); });
    await ctx.expected(async () => {
      expect.soft(pressed, "「在庫数量へ最新在庫を反映」ボタンを押せる").toBe(true);
      expect.soft(m.エラー, `「${文}」`).toContain(文);
      expect.soft(ctx.page.url(), "棚卸在庫確認画面に遷移する").toMatch(/\/inventory_plan\/detail\/\d+$/);
      expect.soft(v, "在庫数量の入力欄").toBe("10");
    });
  };
}
caseTest("IT-M04-31-112", 同期できない("112", M0431_NOEDIT, "この店舗の棚卸を編集する権限がありません。"));
caseTest("IT-M04-31-114", 同期できない("114", M0431_ADMIN, "在庫反映済みのため、更新できません。"));

caseTest("IT-M04-31-113", async (ctx) => {
  await 計画を開く(ctx, "113");
  let r = ""; let m = { 成功: [] as string[], エラー: [] as string[] }; let url = ""; let v = "";
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("113", "P1")));
  await ctx.step(5, async () => { r = await 詳細を登録する(ctx.page, { 棚卸数量: "5" }); m = await topMessages(ctx.page); url = ctx.page.url(); });
  await ctx.step(6, async () => { await ctx.page.goto(url.replace(/\?.*$/, ""), { waitUntil: "load" }); v = await 詳細の欄.棚卸数量(ctx.page).inputValue(); });
  await ctx.expected(async () => {
    expect.soft(r, "更新ボタンを押せる").toBe("送信");
    expect.soft(m.エラー, "「在庫反映済みのため、更新できません。」").toContain("在庫反映済みのため、更新できません。");
    expect.soft(url, "棚卸在庫確認画面に遷移する").toMatch(/\/inventory_plan\/detail\/\d+/);
    expect.soft(v, "棚卸数量").toBe("8");
  });
});

caseTest("IT-M04-31-115", async (ctx) => {
  await 計画を開く(ctx, "115");
  let page = ""; let url = "";
  await ctx.step(4, async () => { await 表示件数を選ぶ(ctx.page, "10件"); await ページへ(ctx.page, 2); });
  await ctx.step(5, () => 行の詳細を開く(ctx.page, 1).then(() => undefined));
  await ctx.step(6, async () => { await 詳細へ戻る(ctx.page); page = await 現在のページ(ctx.page); url = ctx.page.url(); });
  await ctx.expected(async () => {
    expect.soft(url, "棚卸計画編集画面").toMatch(new RegExp(`/product/stock/inventory_plan/${計画ID("115")}`));
    expect.soft(page, "2ページ目が表示される").toBe("2");
  });
});

caseTest("IT-M04-31-116", async (ctx) => {
  await 計画を開く(ctx, "116");
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("116", "P2")));
  await ctx.expected(async () => { await expect(前の商品へ(ctx.page), "「一つ前の商品に戻る」リンクが表示されない").toHaveCount(0); });
});

caseTest("IT-M04-31-117", async (ctx) => {
  const edit = await 計画を開く(ctx, "117");
  let shown = 0; let now: string | null = "";
  await ctx.step(4, () => 詳細を開く(ctx.page, コード("117", "P1")));
  await ctx.step(5, () => 詳細を登録する(ctx.page, { 棚卸数量: "9" }).then(() => undefined));
  await ctx.step(6, async () => { await edit.openById(計画ID("117")); await 詳細を開く(ctx.page, コード("117", "P2")); shown = await 前の商品へ(ctx.page).count(); if (shown) note(`リンクの文言: 「${norm(await 前の商品へ(ctx.page).innerText())}」（正本は「一つ前の商品に戻る」）`); });
  await ctx.step(7, async () => {
    if (!shown) return;
    await Promise.all([ctx.page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), 前の商品へ(ctx.page).click()]);
    now = await 詳細の商品コード(ctx.page);
  });
  await ctx.expected(async () => {
    expect.soft(shown, "手順で開いた商品の画面に「一つ前の商品に戻る」リンクが表示される").toBe(1);
    expect.soft(now, `押すと ${コード("117", "P1")} の棚卸在庫確認画面が表示される`).toBe(コード("117", "P1"));
  });
});

caseTest("IT-M04-31-118", async (ctx) => {
  const edit = await 計画を開く(ctx, "118");
  const 値 = async (l: string): Promise<string> => {
    const row = ctx.page.locator(".card-body .row.mb-3").filter({ has: ctx.page.locator("div.col-3", { hasText: new RegExp(`^\\s*${l}\\s*$`) }) }).first();
    return (await row.count()) ? norm(await row.locator("div.col-9").innerText()) : "";
  };
  let v: Record<string, string> = {};
  await ctx.step(4, async () => {
    await edit.pressReflect();
    for (const l of ["棚卸名", "店舗", "商品数", "計上済み商品数", "差異あり商品数", "備考"]) v[l] = await 値(l);
    note(`棚卸在庫反映画面: ${JSON.stringify(v)}`);
  });
  await ctx.expected(async () => {
    expect.soft(v["棚卸名"], "棚卸名").toBe(棚卸名("118"));
    expect.soft(v["店舗"], `店舗名「${表示名("店舗A")}」と在庫区分名「EC-CUBE」`).toBe(`${表示名("店舗A")} EC-CUBE`);
    expect.soft([v["商品数"], v["計上済み商品数"], v["差異あり商品数"]], "商品数・計上済み商品数・差異あり商品数").toEqual(["3", "3", "1"]);
    expect.soft(v["備考"], "備考").toBe("M0431-118-備考");
  });
});


// ---------------------------------------------------------------- 在庫反映（2026-12-02 の2回目）

const 今日 = (): string => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "/");

/** 棚卸結果の在庫反映ボタン → 実行。移った先の上部のメッセージを返す */
async function 反映を実行する(ctx: CaseCtx, edit: InventoryPlanEditPage, 押す手順: number, 実行の手順: number): Promise<{ 成功: string[]; エラー: string[] }> {
  let m = { 成功: [] as string[], エラー: [] as string[] };
  await ctx.step(押す手順, () => edit.pressReflect());
  await ctx.step(実行の手順, async () => { m = await pressReflectExecute(ctx.page); note(`実行のあと: ${ctx.page.url()}・上部のメッセージ ${JSON.stringify(m)}`); });
  return m;
}

caseTest("IT-M04-31-119", async (ctx) => {
  const edit = await 計画を開く(ctx, "119");
  supplement(`${コード("119", "P1")} の現在庫12は、計画の登録のあとに2を入庫して作った（棚卸計画の登録後に変動）`);
  await 反映を実行する(ctx, edit, 4, 5);
  let s1: number | null = null; let s2: number | null = null;
  await ctx.step(6, async () => { s1 = 在庫数(コード("119", "P1"), 試験支店ID, 1); s2 = 在庫数(コード("119", "P2"), 試験支店ID, 1); note(`DB: ${コード("119", "P1")} の在庫数 ${s1}・${コード("119", "P2")} の在庫数 ${s2}`); });
  await ctx.expected(async () => {
    expect.soft(s1, `${コード("119", "P1")} の在庫数が10（現在庫12に差異-2を反映）`).toBe(10);
    expect.soft(s2, `${コード("119", "P2")} の在庫数が8（現在庫5に差異+3を反映）`).toBe(8);
  });
});

/** 121・122: 在庫反映で在庫変動履歴が1件増え、増減数・区分・理由が期待どおり */
function 反映の履歴(番号: string, 増減: number, 仕入総価格を見る: boolean) {
  return async (ctx: CaseCtx) => {
    const edit = await 計画を開く(ctx, 番号);
    const code = コード(番号, "P1");
    const before = 在庫変動履歴(code, 試験支店ID, 1);
    await 反映を実行する(ctx, edit, 4, 5);
    let after: ReturnType<typeof 在庫変動履歴> = [];
    await ctx.step(6, async () => { after = 在庫変動履歴(code, 試験支店ID, 1); note(`DB: ${code} の在庫変動履歴（反映の前 ${before.length} 件・後 ${after.length} 件）。増えた行 ${JSON.stringify(after.slice(before.length))}`); });
    await ctx.expected(async () => {
      const added = after.slice(before.length);
      supplement("「在庫変動履歴が1件登録され」は、反映の前後の件数の差で確かめた（シードの入庫の履歴が先にある）");
      expect.soft(added.length, "在庫変動履歴が1件登録される").toBe(1);
      const r = added[0];
      expect.soft(r?.増減数, "増減数").toBe(増減);
      expect.soft(r?.在庫区分, "在庫区分").toBe("EC-CUBE");
      expect.soft(r?.在庫変動区分 === "棚卸結果の反映" || r?.登録元 === "棚卸結果の反映", `在庫変動区分が「棚卸結果の反映」（区分 ${r?.在庫変動区分}・登録元 ${r?.登録元}）`).toBe(true);
      if (仕入総価格を見る) expect.soft(r?.仕入総価格, "仕入総価格（総原価の増減）").toBe(0);
      expect.soft(r?.理由.includes(計画ID(番号)) && r?.理由.includes(棚卸名(番号)), `在庫変動理由に棚卸計画ID ${計画ID(番号)} と棚卸名「${棚卸名(番号)}」が含まれる（${r?.理由}）`).toBe(true);
    });
  };
}
caseTest("IT-M04-31-121", 反映の履歴("121", 3, true));
caseTest("IT-M04-31-122", 反映の履歴("122", -2, false));

caseTest("IT-M04-31-123", async (ctx) => {
  const edit = await 計画を開く(ctx, "123");
  await 反映を実行する(ctx, edit, 4, 5);
  let rows: PlanRow[] = [];
  await ctx.step(6, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(7, async () => { rows = await 一覧を検索する(ctx.page); });
  await ctx.expected(async () => {
    const r = rows.find((x) => x.棚卸名 === 棚卸名("123"));
    note(`行: ${r?.全文}`);
    supplement(`在庫反映日・最終更新日の「2026年10月19日」は、試験環境の日付を固定できないので実行日（${今日()}）に読み替えた。更新者名「試験管理者A」は「${ADMIN_NAME}」`);
    expect.soft(r, `棚卸名「${棚卸名("123")}」の行がある`).toBeDefined();
    expect.soft(new RegExp(`在庫反映日\\s*[:：]\\s*${今日()}`).test(r?.全文 ?? ""), `在庫反映日が実行日（${今日()}）`).toBe(true);
    expect.soft(new RegExp(`最終更新日\\s*[:：]\\s*${今日()}`).test(r?.全文 ?? ""), `最終更新日が実行日（${今日()}）`).toBe(true);
    expect.soft((r?.全文 ?? "").includes(`（${ADMIN_NAME}）`), `在庫反映実行時の更新者名が「${ADMIN_NAME}」`).toBe(true);
  });
});

caseTest("IT-M04-31-124", async (ctx) => {
  const edit = await 計画を開く(ctx, "124");
  const m = await 反映を実行する(ctx, edit, 4, 5);
  await ctx.expected(async () => {
    expect.soft(m.成功, "「棚卸結果の在庫反映を完了しました。」").toContain("棚卸結果の在庫反映を完了しました。");
    expect.soft(await new InventoryPlanEditPage(ctx.page).name().catch(() => ""), `棚卸名「${棚卸名("124")}」の棚卸計画編集画面`).toBe(棚卸名("124"));
  });
});

/** ブラウザB（管理者 m0431_admin＝試験管理者A）を開く */
async function ブラウザB(browser: Browser): Promise<{ page: Page; close: () => Promise<void> }> {
  const ctxB = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  await hideDebugToolbar(ctxB);
  const page = await ctxB.newPage();
  page.setDefaultTimeout(90_000);
  await loginAdmin(page, M0431_ADMIN);
  return { page, close: () => ctxB.close() };
}

/** 手順1（ブラウザA）: 一覧から計画を開き（在庫反映画面まで進めるなら進める） */
async function Aで開く(ctx: CaseCtx, 番号: string, 反映画面まで: boolean): Promise<InventoryPlanEditPage> {
  const { page } = ctx;
  await loginAdmin(page, M0431_ADMIN);
  const edit = new InventoryPlanEditPage(page);
  await ctx.step(1, async () => {
    await new InventoryPlanListPage(page).open();
    await 一覧を検索する(page);
    await 一覧の計画を開く(page, 番号, "A");
    if (反映画面まで) await edit.pressReflect();
    else note(`「棚卸結果の在庫反映」ボタンが押せる: ${!(await edit.reflectButton().isDisabled())}`);
  });
  return edit;
}

/** ブラウザBで同じ計画の在庫反映を実行する */
async function Bで反映する(b: Page, 番号: string): Promise<void> {
  const eb = new InventoryPlanEditPage(b);
  await eb.openById(計画ID(番号));
  await eb.pressReflect();
  const m = await pressReflectExecute(b);
  note(`ブラウザB: 在庫反映の実行 ${JSON.stringify(m)}`);
  if (!m.成功.length) throw new Error(`ブラウザBの在庫反映が完了しない（${JSON.stringify(m)}）`);
}

caseTest("IT-M04-31-126", async (ctx) => {
  await Aで開く(ctx, "126", true);
  const b = await ブラウザB(ctx.browser);
  let m = { 成功: [] as string[], エラー: [] as string[] }; let st: number | null = null;
  try {
    await ctx.step(2, () => Bで反映する(b.page, "126"));
    await ctx.step(3, async () => { m = await pressReflectExecute(ctx.page); note(`ブラウザA: 実行のあと ${ctx.page.url()}・${JSON.stringify(m)}`); });
    await ctx.step(4, async () => { st = 在庫数(コード("126", "P1"), 試験支店ID, 1); note(`DB: 在庫数 ${st}`); });
  } finally { await b.close(); }
  await ctx.expected(async () => {
    expect.soft(m.エラー, "「在庫反映済みのため、更新できません。」").toContain("在庫反映済みのため、更新できません。");
    expect.soft(ctx.page.url(), "棚卸計画編集画面に遷移する").toMatch(new RegExp(`/product/stock/inventory_plan/${計画ID("126")}(\\?.*)?$`));
    expect.soft(st, "在庫数が8（1回分だけ反映）").toBe(8);
  });
});

caseTest("IT-M04-31-127", async (ctx) => {
  await Aで開く(ctx, "127", true);
  const b = await ブラウザB(ctx.browser);
  let m = { 成功: [] as string[], エラー: [] as string[] }; let st: number | null = null;
  try {
    await ctx.step(2, async () => {
      const eb = new InventoryPlanEditPage(b.page);
      await eb.openById(計画ID("127"));
      await 詳細を開く(b.page, コード("127", "P1"));
      await 詳細を登録する(b.page, { 棚卸数量: "7" });
    });
    await ctx.step(3, async () => { m = await pressReflectExecute(ctx.page); note(`ブラウザA: 実行のあと ${ctx.page.url()}・${JSON.stringify(m)}`); });
    await ctx.step(4, async () => { st = 在庫数(コード("127", "P2"), 試験支店ID, 1); note(`DB: ${コード("127", "P2")} の在庫数 ${st}`); });
  } finally { await b.close(); }
  await ctx.expected(async () => {
    expect.soft(m.エラー, "「差異未確認の商品があるため在庫反映できません。」").toContain("差異未確認の商品があるため在庫反映できません。");
    expect.soft(ctx.page.url(), "棚卸計画編集画面に遷移する").toMatch(new RegExp(`/product/stock/inventory_plan/${計画ID("127")}(\\?.*)?$`));
    expect.soft(st, `${コード("127", "P2")} の在庫数が5のまま`).toBe(5);
  });
});

/** 128・129: ブラウザAで編集画面を開いたまま、ブラウザBが計画を変え、Aで在庫反映のボタンを押す */
function Aの反映が断られる(番号: string, Bの操作: (b: Page) => Promise<void>, 文: string) {
  return async (ctx: CaseCtx) => {
    const edit = await Aで開く(ctx, 番号, false);
    const b = await ブラウザB(ctx.browser);
    let m = { 成功: [] as string[], エラー: [] as string[] }; let url = "";
    try {
      await ctx.step(2, () => Bの操作(b.page));
      await ctx.step(3, async () => {
        await Promise.all([ctx.page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), edit.reflectButton().click()]);
        m = await topMessages(ctx.page); url = ctx.page.url();
        note(`ブラウザA: 在庫反映のボタンのあと ${url}・${JSON.stringify(m)}`);
      });
    } finally { await b.close(); }
    await ctx.expected(async () => {
      expect.soft(m.エラー, `「${文}」`).toContain(文);
      expect.soft(url, "棚卸計画編集画面に遷移する（棚卸在庫反映画面は表示されない）").toMatch(new RegExp(`/product/stock/inventory_plan/${計画ID(番号)}(\\?.*)?$`));
    });
  };
}
caseTest("IT-M04-31-128", Aの反映が断られる("128", async (b) => {
  const eb = new InventoryPlanEditPage(b);
  await eb.openById(計画ID("128"));
  await モーダルを開く(b, "商品登録");
  await モーダルで送る(b, "商品登録", { name: "m0431-128-add.csv", body: `商品コード\n${コード("128", "P3")}\n` });
}, "商品数と計上済み商品数が一致しません。"));
caseTest("IT-M04-31-129", Aの反映が断られる("129", (b) => Bで反映する(b, "129"), "在庫反映済みのため、更新できません。"));

caseTest("IT-M04-31-130", async (ctx) => {
  const edit = await 計画を開く(ctx, "130", { account: M0431_NOEDIT });
  let disabled = false; let m = { 成功: [] as string[], エラー: [] as string[] }; let url = "";
  await ctx.step(4, async () => {
    disabled = await edit.reflectButton().isDisabled();
    note(`「棚卸結果の在庫反映」ボタンの disabled: ${disabled}`);
    if (!disabled) await Promise.all([ctx.page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), edit.reflectButton().click()]);
    m = await topMessages(ctx.page); url = ctx.page.url();
  });
  await ctx.expected(async () => {
    expect.soft(disabled, "在庫反映のボタンを押せる").toBe(false);
    expect.soft(m.エラー, "「この店舗の棚卸を編集する権限がありません。」").toContain("この店舗の棚卸を編集する権限がありません。");
    expect.soft(url, "棚卸計画編集画面（棚卸在庫反映画面は表示されない）").toMatch(new RegExp(`/product/stock/inventory_plan/${計画ID("130")}(\\?.*)?$`));
  });
});

caseTest("IT-M04-31-131", async (ctx) => {
  const edit = await 計画を開く(ctx, "131");
  await ctx.step(4, () => edit.pressReflect());
  await ctx.step(5, async () => {
    const link = ctx.page.locator(`a.c-baseLink[href$="/inventory_plan/${計画ID("131")}"]`).first();
    note(`戻るボタンの文言: 「${norm(await link.innerText())}」（正本は「詳細へ戻る」）`);
    await Promise.all([ctx.page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), link.click()]);
  });
  await ctx.expected(async () => {
    expect.soft(ctx.page.url(), "棚卸計画編集画面").toMatch(new RegExp(`/product/stock/inventory_plan/${計画ID("131")}(/\\d+)?(\\?.*)?$`));
    expect.soft(await new InventoryPlanEditPage(ctx.page).name().catch(() => ""), "棚卸名").toBe(棚卸名("131"));
  });
});

caseTest("IT-M04-31-136", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let rows: PlanRow[] = [];
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => { rows = await 一覧を検索する(ctx.page); });
  await ctx.expected(async () => {
    const r = rows.find((x) => x.棚卸名 === 棚卸名("136"));
    note(`行: ${r?.全文}`);
    expect.soft(/商品数\s*[:：]\s*3(\D|$)/.test(r?.全文 ?? ""), "登録されている商品数3").toBe(true);
    expect.soft(/計上済み商品数\s*[:：]\s*2(\D|$)/.test(r?.全文 ?? ""), "在庫確認済みの商品数2（画面の項目名は「計上済み商品数」）").toBe(true);
  });
});

caseTest("IT-M04-31-137", async (ctx) => {
  const edit = await 計画を開く(ctx, "137", { 店舗: "店舗B" });
  let db = { ログインID: null as string | null, 備考: null as string | null };
  await ctx.step(4, async () => { await ctx.page.locator("#admin_stock_inventory_plan_memo").fill("M0431-137-備考更新"); await 計画を更新する(ctx.page); void edit; });
  await ctx.step(5, async () => { db = 計画の作業者と備考(計画ID("137")); note(`DB: 作業者のログインID ${db.ログインID}・備考 ${db.備考}`); });
  await ctx.expected(async () => {
    supplement(`管理者 m0431_admin は m0431_admin_t（2026-11-13 に作り直した試験管理者A）、試験管理者B は m0431_noedit_t`);
    expect.soft(db.ログインID, "作業者が m0431_admin（m0431_admin_t）に変わる").toBe(M0431_ADMIN.loginId);
    expect.soft(db.備考, "備考").toBe("M0431-137-備考更新");
  });
});

/** 142〜145・153・154・158: CSV登録が通る */
function CSVが通る(番号: string, kind: "商品登録" | "数量登録", file: () => { name: string; body: string }, 期待: (edit: InventoryPlanEditPage, m: { 成功: string[]; エラー: string[] }, 見出し: string[]) => Promise<void>) {
  return async (ctx: CaseCtx) => {
    const edit = await 計画を開く(ctx, 番号);
    let m = { 成功: [] as string[], エラー: [] as string[] }; let 見出し: string[] = [];
    note(`登録の前: ${JSON.stringify(await 数(edit))}`);
    await ctx.step(4, () => モーダルを開く(ctx.page, kind).then(() => undefined));
    await ctx.step(5, async () => { m = await モーダルで送る(ctx.page, kind, file()); 見出し = await headings(ctx.page); });
    await ctx.expected(async () => {
      expect.soft(m.エラー, "エラーが表示されない").toEqual([]);
      await 期待(edit, m, 見出し);
    });
  };
}
const 編集画面へ = (見出し: string[]) => expect.soft(見出し.some((h) => h.includes("棚卸計画編集")), `棚卸計画編集画面に遷移する（見出し ${見出し.join("・")}）`).toBe(true);
caseTest("IT-M04-31-142", CSVが通る("142", "商品登録", () => 商品コードのCSV("m0431-142-ok.csv", [コード("142", "P1"), コード("142", "P2")]), async (_e, m, h) => {
  expect.soft(m.成功, "「登録が完了しました。」").toContain("登録が完了しました。"); 編集画面へ(h);
}));
caseTest("IT-M04-31-143", CSVが通る("143", "商品登録", () => 商品コードのCSV("m0431-143-ok.csv", [コード("143", "P1"), コード("143", "P2")]), async (edit) => {
  expect.soft((await 数(edit)).商品数, "商品数が1から3").toBe("3");
  expect.soft((await 明細の行(edit)).map((r) => r.商品コード).sort(), "棚卸対象商品一覧の3行").toEqual([コード("143", "P0"), コード("143", "P1"), コード("143", "P2")].sort());
}));
caseTest("IT-M04-31-144", CSVが通る("144", "数量登録", () => ({ name: "m0431-144-ok.csv", body: `商品コード,棚卸数量\n${コード("144", "P1")},8\n${コード("144", "P2")},10\n` }), async (_e, m, h) => {
  expect.soft(m.成功, "「棚卸数量を登録しました。」").toContain("棚卸数量を登録しました。"); 編集画面へ(h);
}));
caseTest("IT-M04-31-145", CSVが通る("145", "数量登録", () => ({ name: "m0431-145-ok.csv", body: `商品コード,棚卸数量\n${コード("145", "P1")},8\n${コード("145", "P2")},10\n` }), async (edit) => {
  expect.soft((await 数(edit)).計上済み商品数, "計上済み商品数が0から2").toBe("2");
  const rows = await 明細の行(edit);
  expect.soft(rows.map((r) => [r.商品コード, r.棚卸数量]), "棚卸数量").toEqual([[コード("145", "P1"), "8"], [コード("145", "P2"), "10"]]);
}));
caseTest("IT-M04-31-153", CSVが通る("153", "商品登録", () => 商品コードのCSV("m0431-153-add.csv", [コード("153", "P1")]), async (edit) => {
  expect.soft((await 数(edit)).商品数, "商品数が0から1").toBe("1");
  expect.soft((await 明細の行(edit)).map((r) => r.商品コード), "棚卸対象商品一覧の1行").toEqual([コード("153", "P1")]);
}));
caseTest("IT-M04-31-154", CSVが通る("154", "数量登録", () => ({ name: "m0431-154-qty.csv", body: `商品コード,棚卸数量\n${コード("154", "P1")},8\n` }), async (edit) => {
  expect.soft((await 数(edit)).計上済み商品数, "計上済み商品数が0から1").toBe("1");
  expect.soft((await 明細の行(edit)).find((r) => r.商品コード === コード("154", "P1"))?.棚卸数量, "棚卸数量").toBe("8");
}));
caseTest("IT-M04-31-158", CSVが通る("158", "数量登録", () => ({ name: "m0431-158-zero.csv", body: `商品コード,棚卸数量\n${コード("158", "P1")},0\n` }), async (edit) => {
  expect.soft((await 数(edit)).計上済み商品数, "計上済み商品数が0から1").toBe("1");
  const r = (await edit.detailRows()).find((x) => x["商品コード"] === コード("158", "P1"));
  note(`行: ${JSON.stringify(r)}`);
  expect.soft({ 棚卸数量: norm(r?.["棚卸数量"]), 在庫差異: norm(r?.["在庫差異"]) }, "棚卸数量0・在庫差異-10").toEqual({ 棚卸数量: "0", 在庫差異: "-10" });
}));

caseTest("IT-M04-31-149", async (ctx) => {
  await 計画を開く(ctx, "149");
  let 控え = ""; let 他方 = ""; let now: string | null = "";
  await ctx.step(4, async () => {
    const rows = await 明細の行(new InventoryPlanEditPage(ctx.page));
    const cand = rows.filter((r) => r.在庫数量 !== r.棚卸数量 && r.棚卸数量 !== "" && r.差異確認 !== "済").map((r) => r.商品コード);
    note(`差異があり差異確認が「済」でない行: ${cand.join("・")}`);
    控え = cand[0] ?? ""; 他方 = cand[1] ?? "";
  });
  await ctx.step(5, () => 詳細を開く(ctx.page, 控え));
  await ctx.step(6, async () => { await 差異確認を押す(ctx.page); now = await 詳細の商品コード(ctx.page); });
  await ctx.expected(async () => {
    expect.soft([控え, 他方].sort(), "差異未確認の2行は P1 と P4").toEqual([コード("149", "P1"), コード("149", "P4")].sort());
    expect.soft(now, "控えなかった側の差異未確認の商品の棚卸在庫確認画面へ遷移する（P2・P3 ではない）").toBe(他方);
  });
});

caseTest("IT-M04-31-151", async (ctx) => {
  await 計画を開く(ctx, "151");
  let r1 = ""; let shown = 0; let now: string | null = "";
  await ctx.step(4, async () => { r1 = await 行の商品コード(ctx.page, 1); note(`1行目 ${r1}・2行目 ${await 行の商品コード(ctx.page, 2)}`); });
  await ctx.step(5, () => 詳細を開く(ctx.page, r1));
  await ctx.step(6, async () => { await 詳細を登録する(ctx.page, { 在庫数量: "10", 棚卸数量: "8" }); note(`遷移先: ${await 詳細の商品コード(ctx.page)}`); shown = await 前の商品へ(ctx.page).count(); });
  await ctx.step(7, async () => {
    if (!shown) { note("「一つ前の商品に戻る」リンクが無い"); return; }
    note(`リンクの文言: 「${norm(await 前の商品へ(ctx.page).innerText())}」（正本は「一つ前の商品に戻る」）`);
    await Promise.all([ctx.page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }), 前の商品へ(ctx.page).click()]);
    now = await 詳細の商品コード(ctx.page);
  });
  await ctx.expected(async () => {
    expect.soft(shown, "遷移先の棚卸在庫確認画面に「一つ前の商品に戻る」リンクが表示される").toBe(1);
    expect.soft(now, "押すと手順4で控えた1行目の商品の棚卸在庫確認画面").toBe(r1);
  });
});

caseTest("IT-M04-31-155", async (ctx) => {
  const edit = await 計画を開く(ctx, "155");
  const b1 = 在庫変動履歴(コード("155", "P1"), 試験支店ID, 1).length; const b2 = 在庫変動履歴(コード("155", "P2"), 試験支店ID, 1).length;
  await 反映を実行する(ctx, edit, 4, 5);
  let a1: ReturnType<typeof 在庫変動履歴> = []; let a2: ReturnType<typeof 在庫変動履歴> = [];
  await ctx.step(6, async () => {
    a1 = 在庫変動履歴(コード("155", "P1"), 試験支店ID, 1).slice(b1); a2 = 在庫変動履歴(コード("155", "P2"), 試験支店ID, 1).slice(b2);
    note(`DB: 反映で増えた在庫変動履歴 P1 ${JSON.stringify(a1)}・P2 ${JSON.stringify(a2)}`);
  });
  await ctx.expected(async () => {
    supplement("正本の前提「在庫変動履歴は0件」は、シードの入庫の履歴があるので、反映の前後の差で確かめた");
    expect.soft([a1.length, a2.length], "商品ごとに1件、計2件").toEqual([1, 1]);
    expect.soft([a1[0]?.増減数, a2[0]?.増減数], "増減数 P1 -2・P2 3").toEqual([-2, 3]);
  });
});

caseTest("IT-M04-31-159", async (ctx) => {
  const edit = await 計画を開く(ctx, "159");
  await 反映を実行する(ctx, edit, 4, 5);
  let st: number | null = null;
  await ctx.step(6, async () => { st = 在庫数(コード("159", "P1"), 試験支店ID, 1); note(`DB: 在庫数 ${st}`); });
  await ctx.expected(async () => { expect(st, "在庫数が0（現在庫10に差異-10を反映）").toBe(0); });
});

caseTest("IT-M04-31-169", async (ctx) => {
  const edit = await 計画を開く(ctx, "CB169");
  const code = コード("CB169", "P1");
  const before = 在庫変動履歴(code, 試験支店ID, 1).length;
  await 反映を実行する(ctx, edit, 4, 5);
  let st: number | null = null; let added = -1;
  await ctx.step(6, async () => { st = 在庫数(code, 試験支店ID, 1); added = 在庫変動履歴(code, 試験支店ID, 1).length - before; note(`DB: 在庫数 ${st}・反映で増えた在庫変動履歴 ${added} 件`); });
  await ctx.expected(async () => {
    supplement("正本の前提「在庫変動履歴は0件」は、シードの入庫の履歴があるので、反映の前後の差（0件のまま）で確かめた");
    expect.soft(st, "在庫数が10のまま").toBe(10);
    expect.soft(added, "在庫変動履歴が増えない").toBe(0);
  });
});

/** 173〜175: 棚卸在庫確認で更新すると、棚卸計画編集画面へ戻る */
function 更新して編集画面へ(番号: string, 入力: { 棚卸数量?: string }, 期待: { 棚卸数量: string; 済: boolean }) {
  return async (ctx: CaseCtx) => {
    const edit = await 計画を開く(ctx, 番号);
    let url = ""; let row: { 棚卸数量: string; 差異確認: string } | undefined;
    await ctx.step(4, () => 詳細を開く(ctx.page, コード(番号, "P1")));
    await ctx.step(5, async () => {
      if (入力.棚卸数量 === undefined) note("入力欄を変えずに更新ボタンを押した");
      await 詳細を登録する(ctx.page, 入力); url = ctx.page.url();
      row = (await 明細の行(edit).catch(() => [])).find((r) => r.商品コード === コード(番号, "P1"));
    });
    await ctx.expected(async () => {
      expect.soft(url, `棚卸名「${棚卸名(番号)}」の棚卸計画編集画面が表示される（棚卸在庫確認画面へは遷移しない）`).toMatch(new RegExp(`/product/stock/inventory_plan/${計画ID(番号)}(/\\d+)?(\\?.*)?$`));
      expect.soft(row?.棚卸数量, `${コード(番号, "P1")} の棚卸数量`).toBe(期待.棚卸数量);
      if (期待.済) expect.soft(row?.差異確認, "差異確認が「済」のまま").toBe("済");
    });
  };
}
caseTest("IT-M04-31-173", 更新して編集画面へ("CB173", { 棚卸数量: "9" }, { 棚卸数量: "9", 済: false }));
caseTest("IT-M04-31-174", 更新して編集画面へ("CB174", {}, { 棚卸数量: "8", 済: true }));
caseTest("IT-M04-31-175", 更新して編集画面へ("CB175", {}, { 棚卸数量: "8", 済: true }));
