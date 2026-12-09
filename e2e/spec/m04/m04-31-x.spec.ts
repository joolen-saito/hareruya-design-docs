/**
 * M04-31 棚卸計画の残りのケース（2026-12-09。前は実施不可にしていた37件）。正本: cases/M04-31_test_cases.tsv。シード: seeds/m04-31-x.ts
 *
 * 補い・読み替え（エビデンスの注記に出す）:
 * - 店舗A・店舗B は試験支店（1574）・本店（1）。一覧の店舗名の表示は、その店舗の店名。店舗TC東京2F は本店、管理者 m0431-gf-tc は試験管理者B（本店）、
 *   管理者 m0431-132-adm は試験管理者A（試験支店）に読み替える（2026-12-08 依頼者「おすすめで」）。
 * - 作業者・登録者・更新者「試験管理者A」は、試験管理者A（試験支店）（m0431_admin_t）。
 * - 試験日を 2026/10/19 に固定する前提は作れないので、作成日・在庫反映日・在庫変動履歴の日時を確かめるケースは、シードが実行日を 2026/10/19 とみなして
 *   同じ日数だけずらした日時を書き、期待結果の日付もその値で読む（seeds/m04-31-x.ts の頭）。
 * - 棚卸名・商品コード・商品名・会員のメールアドレスは実行の印つき。CSVファイル名（m0431-061-add.csv など）は正本のまま。
 */
import { Page, test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { 在庫数, 在庫変動履歴 } from "../../db/m04_31_r";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { mailIds, mailsTo, mailText } from "../../lib/mail";
import { Account, adminUrl, hideDebugToolbar, loginAdmin } from "../../lib/session";
import { expectSaved } from "../../pages/admin/common";
import {
  headings, InventoryPlanEditPage, InventoryPlanListPage, InventoryPlanNewPage, PlanRow, pressReflectExecute, topMessages,
} from "../../pages/admin/m04_31_inventory_plan";
import { 試験支店ID, 本店ID } from "../../pages/admin/test_store";
import { ADMIN_NAME, M0431_ADMIN, NOEDIT_NAME, 棚卸名, 表示名 } from "../../seeds/m04-31";
import { GF依頼者のメール, TC管理者, 正本のTC店 } from "../../seeds/m04-31-gf";
import { コード, 商品名 } from "../../seeds/m04-31-r";
import { ADM139, ADM140, CB176, OP139, OP140, X計画ID, 管理者ID, 書いた日時 } from "../../seeds/m04-31-x";
import type { Actor } from "../../seeds/m04-25";

test.use({ actionTimeout: 90_000, navigationTimeout: 180_000 });
const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const norm = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
const ERR = "エラーのため在庫反映が未完了です。再実行してください。";

type 店舗 = "店舗A" | "店舗B";
type 区分 = "EC-CUBE" | "スマレジ";

// ---------------------------------------------------------------- 一覧

async function 一覧を検索する(page: Page, 店舗: 店舗 = "店舗A", 在庫区分: 区分 = "EC-CUBE"): Promise<PlanRow[]> {
  const list = new InventoryPlanListPage(page);
  await list.search({ 店舗, 在庫区分: [在庫区分] });
  const rows = await list.rows();
  note(`棚卸計画一覧（${店舗}＝${表示名(店舗)}・${在庫区分}）: ${norm((await list.resultCount().allInnerTexts()).join(""))}・行 ${rows.length}・棚卸名 ${JSON.stringify(rows.map((r) => r.棚卸名))}`);
  return rows;
}

/** 該当件数の表示の数（「検索結果 N 件が該当しました」の N） */
async function 該当件数(page: Page): Promise<number | null> {
  const t = norm((await new InventoryPlanListPage(page).resultCount().allInnerTexts()).join(""));
  const m = /(\d+)/.exec(t);
  return m ? Number(m[1]) : null;
}

async function 一覧の計画を開く(page: Page, 番号: string, 枝: string): Promise<void> {
  const name = 棚卸名(番号, 枝);
  const id = X計画ID(番号, 枝);
  const hit = (await new InventoryPlanListPage(page).rows()).filter((r) => r.棚卸名 === name);
  expect(hit, `棚卸計画一覧に「${name}」の行が1件`).toHaveLength(1);
  await Promise.all([
    page.waitForURL(new RegExp(`/product/stock/inventory_plan/${id}(\\?.*)?$`), { waitUntil: "load", timeout: 60_000 }),
    page.locator(`#inventory_plan_list_main__item--${id} a`).first().click(),
  ]);
  note(`棚卸名「${name}」（棚卸計画ID ${id}）のリンクを押して棚卸計画編集画面を開いた`);
}

/** 手順1〜3: 棚卸計画一覧を開き、店舗・在庫区分で検索し、棚卸名のリンクから棚卸計画編集画面を開く */
async function 計画を開く(ctx: CaseCtx, 番号: string, v: { 枝?: string; account?: Account; 店舗?: 店舗; 在庫区分?: 区分 } = {}): Promise<InventoryPlanEditPage> {
  const { page, step } = ctx;
  await loginAdmin(page, v.account ?? M0431_ADMIN);
  await step(1, () => new InventoryPlanListPage(page).open());
  await step(2, async () => { await 一覧を検索する(page, v.店舗, v.在庫区分); });
  await step(3, () => 一覧の計画を開く(page, 番号, v.枝 ?? "A"));
  return new InventoryPlanEditPage(page);
}

/** 一覧の行の「ラベル: 値」を読む（作成日・最終更新日・在庫反映日・商品数・差異あり商品数・備考） */
function 行の値(r: PlanRow | undefined, label: string): string | null {
  const m = new RegExp(`(?:^|\\s)${label}\\s*[:：]\\s*(\\S+(?: \\d{2}:\\d{2}:\\d{2})?)`).exec(r?.全文 ?? "");
  return m ? m[1] : null;
}

/** 行の棚卸名のリンクの直後の誤りの文 */
async function 行の誤り(page: Page, id: string): Promise<string[]> {
  return (await page.locator(`#inventory_plan_list_main__item--${id} a + span.text-danger`).allInnerTexts()).map(norm);
}

/** 一覧の「表示件数」の選択欄で件数を選ぶ（画面のスクリプトが1ページ目を開き直す） */
async function 一覧の表示件数を選ぶ(page: Page, label: string): Promise<void> {
  const sel = page.locator("#page_count_pulldown");
  await expect(sel, "表示件数の選択欄").toHaveCount(1);
  const value = await sel.locator("option").filter({ hasText: new RegExp(`^\\s*${label}\\s*$`) }).first().getAttribute("value");
  if (!value) throw new Error(`表示件数に「${label}」が無い`);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), sel.selectOption(value)]);
  note(`表示件数に「${label}」を選んだ（${page.url()}）`);
}

async function ページへ(page: Page, n: number): Promise<void> {
  const link = page.locator("ul.pagination a.page-link").filter({ hasText: new RegExp(`^\\s*${n}\\s*$`) }).first();
  await expect(link, `ページングの${n}ページ目のリンク`).toBeVisible();
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), link.click()]);
  note(`ページングの${n}ページ目を開いた（${page.url()}）`);
}

/** 該当の全ページの棚卸名（ページングがあれば順に開いて読む） */
async function 全ページの棚卸名(page: Page): Promise<string[]> {
  const names = (await new InventoryPlanListPage(page).rows()).map((r) => r.棚卸名);
  const pages = (await page.locator("ul.pagination a.page-link").allInnerTexts()).map(norm).filter((t) => /^\d+$/.test(t)).map(Number);
  for (const n of [...new Set(pages)].filter((x) => x > 1).sort((a, b) => a - b)) {
    await ページへ(page, n);
    names.push(...(await new InventoryPlanListPage(page).rows()).map((r) => r.棚卸名));
  }
  return names;
}

// 005
caseTest("IT-M04-31-005", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let rows: PlanRow[] = []; let n: number | null = null;
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => { rows = await 一覧を検索する(ctx.page); n = await 該当件数(ctx.page); });
  await ctx.expected(async () => {
    expect.soft(rows.map((r) => r.棚卸名), `棚卸名「${棚卸名("005", "AE")}」の1件だけが表示される`).toEqual([棚卸名("005", "AE")]);
    expect.soft(n, "該当件数が1件").toBe(1);
  });
});

caseTest("IT-M04-31-006", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let names: string[] = [];
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => { await 一覧を検索する(ctx.page, "店舗B"); names = await 全ページの棚卸名(ctx.page); note(`全ページの棚卸名 ${names.length} 件`); });
  await ctx.expected(async () => {
    supplement(`${表示名("店舗B")}・EC-CUBE にはほかの方の棚卸計画もある（「他は0件」は作っていない）。ページングがあれば全ページを読み、この2件が無いことを確かめた`);
    expect.soft(names, `「${棚卸名("006", "AE")}」が表示されない`).not.toContain(棚卸名("006", "AE"));
    expect.soft(names, `「${棚卸名("006", "BS")}」が表示されない`).not.toContain(棚卸名("006", "BS"));
  });
});

const 並び = (番号: string, ns: number[]) => ns.map((i) => 棚卸名(番号, String(i).padStart(2, "0")));

caseTest("IT-M04-31-009", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let rows: PlanRow[] = [];
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => { await 一覧の表示件数を選ぶ(ctx.page, "10件"); rows = await 一覧を検索する(ctx.page); });
  await ctx.expected(async () => {
    supplement(`作成日は ${書いた日時("009:作成日:01").日付}〜${書いた日時("009:作成日:12").日付}（正本 2026/10/01〜2026/10/12 を、実行日を 2026/10/19 とみなしてずらした）`);
    expect.soft(rows.map((r) => r.棚卸名), "1ページ目に「M0431-009-12」から「M0431-009-03」までの10件が並ぶ").toEqual(並び("009", [12, 11, 10, 9, 8, 7, 6, 5, 4, 3]));
  });
});

caseTest("IT-M04-31-010", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let p1: string[] = []; let p2: string[] = [];
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => { await 一覧の表示件数を選ぶ(ctx.page, "10件"); await 一覧を検索する(ctx.page); });
  await ctx.step(3, async () => { p1 = (await new InventoryPlanListPage(ctx.page).rows()).map((r) => r.棚卸名); note(`1ページ目: ${JSON.stringify(p1)}`); });
  await ctx.step(4, async () => { await ページへ(ctx.page, 2); p2 = (await new InventoryPlanListPage(ctx.page).rows()).map((r) => r.棚卸名); note(`2ページ目: ${JSON.stringify(p2)}`); });
  await ctx.expected(async () => {
    supplement(`12件の作成日は、すべて同じ日時 ${書いた日時("010:作成日:01").日時}（正本 2026/10/10 を、実行日を 2026/10/19 とみなしてずらした）`);
    expect.soft(p1.length, "1ページ目は10件").toBe(10);
    expect.soft(p2.length, "2ページ目は2件").toBe(2);
    expect.soft(p1.filter((x) => p2.includes(x)), "1ページ目と2ページ目に重複が無い").toEqual([]);
    expect.soft([...p1, ...p2].sort(), "「M0431-010-01」〜「M0431-010-12」の12件が1回ずつ表示される").toEqual(並び("010", Array.from({ length: 12 }, (_, i) => i + 1)).sort());
  });
});

caseTest("IT-M04-31-011", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let p2: string[] = []; let p3: string[] = [];
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => { await 一覧の表示件数を選ぶ(ctx.page, "10件"); await 一覧を検索する(ctx.page); });
  await ctx.step(3, async () => { await ページへ(ctx.page, 2); p2 = (await new InventoryPlanListPage(ctx.page).rows()).map((r) => r.棚卸名); note(`2ページ目: ${JSON.stringify(p2)}`); });
  await ctx.step(4, async () => {
    const u = ctx.page.url();
    const next = /\/search\/2(?=[/?#]|$)/.test(u) ? u.replace(/\/search\/2(?=[/?#]|$)/, "/search/3") : u.replace(/([?&]page_no=)2\b/, "$13");
    if (next === u) throw new Error(`2ページ目のアドレスにページ番号の部分が見つからない（${u}）`);
    const res = await ctx.page.goto(next);
    await ctx.page.waitForLoadState("load");
    p3 = (await new InventoryPlanListPage(ctx.page).rows()).map((r) => r.棚卸名);
    note(`アドレスのページ番号を3に書き換えて開いた（${next}・応答 ${res?.status()}）: ${JSON.stringify(p3)}`);
  });
  await ctx.expected(async () => {
    expect.soft(p3, `2ページ目と同じく「${棚卸名("011", "01")}」の1件だけが表示される`).toEqual([棚卸名("011", "01")]);
    expect.soft(p3, "2ページ目と同じ").toEqual(p2);
  });
});

caseTest("IT-M04-31-012", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let rows: PlanRow[] = [];
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => { rows = await 一覧を検索する(ctx.page); });
  await ctx.expected(async () => {
    const r = rows.find((x) => x.棚卸名 === 棚卸名("012"));
    note(`行: ${r?.全文}`);
    const 作成 = 書いた日時("012:作成日"); const 更新 = 書いた日時("012:最終更新日");
    supplement(`作成日 2026年10月10日・最終更新日 2026年10月11日は、実行日を 2026/10/19 とみなしてずらした ${作成.日付}・${更新.日付} で読んだ（シードが DB で書いた値）。店舗名「店舗A」は「${表示名("店舗A")}」`);
    expect.soft(r, `棚卸名「${棚卸名("012")}」の行がある`).toBeDefined();
    expect.soft(norm(r?.店舗と在庫区分), "店舗名と在庫区分名").toBe(`${表示名("店舗A")} EC-CUBE`);
    expect.soft(行の値(r, "作成日")?.startsWith(作成.日付), `作成日が ${作成.日付}（${行の値(r, "作成日")}）`).toBe(true);
    expect.soft(行の値(r, "最終更新日")?.startsWith(更新.日付), `最終更新日が ${更新.日付}（${行の値(r, "最終更新日")}）`).toBe(true);
    expect.soft(行の値(r, "商品数"), "登録されている商品数").toBe("3");
    expect.soft(行の値(r, "差異あり商品数"), "理論在庫数と棚卸数に差異がある商品数").toBe("2");
    expect.soft(r?.備考, "備考").toBe("M0431-012-備考");
  });
});

caseTest("IT-M04-31-015", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let a: string[] = []; let b: string[] = [];
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => {
    await 一覧を検索する(ctx.page);
    a = await 行の誤り(ctx.page, X計画ID("015", "A")); b = await 行の誤り(ctx.page, X計画ID("015", "B"));
    note(`棚卸名のリンクの直後の文: 「${棚卸名("015", "A")}」${JSON.stringify(a)}・「${棚卸名("015", "B")}」${JSON.stringify(b)}`);
  });
  await ctx.expected(async () => {
    supplement("一部の棚卸詳細だけが在庫反映済みの状態は、シードが E2E の棚卸詳細に在庫反映日を DB で書いて作った（画面では反映の途中の失敗を作れない）");
    expect.soft(a, `「${棚卸名("015", "A")}」の行の棚卸名リンクの直後に表示される`).toEqual([ERR]);
    expect.soft(b, `「${棚卸名("015", "B")}」の行には表示されない`).toEqual([]);
  });
});

caseTest("IT-M04-31-017", async (ctx) => {
  const edit = await 計画を開く(ctx, "017", { 枝: "B" });
  await ctx.expected(async () => {
    expect.soft(await edit.name(), "棚卸名").toBe(棚卸名("017", "B"));
    expect.soft(await edit.memo(), "備考").toBe("M0431-017-備考B");
  });
});

caseTest("IT-M04-31-018", async (ctx) => {
  await 計画を開く(ctx, "018");
  let status: number | null = null; let formCount = -1; let h: string[] = [];
  await ctx.step(4, async () => {
    const u = ctx.page.url();
    const id = X計画ID("018");
    const next = u.replace(new RegExp(`/inventory_plan/${id}(?=[/?#]|$)`), "/inventory_plan/4319018");
    if (next === u) throw new Error(`棚卸計画編集画面のアドレスに棚卸計画ID ${id} が見つからない（${u}）`);
    const res = await ctx.page.goto(next);
    await ctx.page.waitForLoadState("load");
    status = res?.status() ?? null;
    formCount = await ctx.page.locator("#admin_stock_inventory_plan_name").count();
    h = await headings(ctx.page);
    note(`アドレスの棚卸計画IDを 4319018 に書き換えて開いた（${next}）: 応答 ${status}・見出し ${JSON.stringify(h)}・棚卸名の欄 ${formCount}`);
  });
  await ctx.expected(async () => {
    expect.soft(status, "ページが見つからない扱い（応答 404）").toBe(404);
    expect.soft(formCount, "棚卸計画編集画面が表示されない（棚卸名の欄が無い）").toBe(0);
  });
});

caseTest("IT-M04-31-030", async (ctx) => {
  const { page } = ctx;
  await loginAdmin(page, M0431_ADMIN);
  const list = new InventoryPlanListPage(page);
  let url = ""; let msgs = { 成功: [] as string[], エラー: [] as string[] }; let 誤り: string[] = []; let h: string[] = []; let n: number | null = null;
  await ctx.step(1, () => list.open());
  await ctx.step(2, async () => { await list.pressNew(); });
  await ctx.step(3, async () => {
    const form = new InventoryPlanNewPage(page);
    await form.fill({ 棚卸名: 棚卸名("030"), 店舗: "店舗A", 在庫区分: "EC-CUBE" });
    const r = await form.submit();
    url = page.url(); msgs = await topMessages(page); h = await headings(page);
    誤り = (await page.locator("#admin_stock_inventory_plan_name").locator("xpath=ancestor::div[contains(@class,'row')][1]").locator(".invalid-feedback, .form-error-message, span.text-danger").allInnerTexts()).map(norm).filter(Boolean);
    note(`「登録」の結果 ${r}・移った先 ${url}・見出し ${JSON.stringify(h)}・上部 ${JSON.stringify(msgs)}・棚卸名の直下 ${JSON.stringify(誤り)}`);
  });
  await ctx.step(4, () => list.open());
  await ctx.step(5, async () => { await 一覧を検索する(page); n = await 該当件数(page); });
  await ctx.expected(async () => {
    expect.soft(誤り, "棚卸名の直下に「この棚卸名は既に使用されています。」").toContain("この棚卸名は既に使用されています。");
    expect.soft(msgs.エラー, "画面上部に「棚卸計画を登録できませんでした。」").toContain("棚卸計画を登録できませんでした。");
    // 登録の送り先（…/inventory_plan）のまま新規作成画面をエラーつきで出し直す作りなので、URL でなく見出しで見る（m04-31.spec.ts の 028・029 と同じ。12/09 に URL で見て誤って落とした）
    expect.soft(h, `棚卸計画新規作成画面に留まる（${url}）`).toContain("棚卸計画新規作成");
    expect.soft(n, "棚卸計画一覧の該当件数が1件のまま").toBe(1);
  });
});

caseTest("IT-M04-31-157", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let rows: PlanRow[] = [];
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => { rows = await 一覧を検索する(ctx.page); });
  await ctx.expected(async () => {
    const a = rows.find((x) => x.棚卸名 === 棚卸名("157", "A")); const b = rows.find((x) => x.棚卸名 === 棚卸名("157", "B"));
    note(`行A: ${a?.全文}／行B: ${b?.全文}`);
    const d = 書いた日時("157:在庫反映日");
    supplement(`在庫反映日 2026年10月12日は、実行日を 2026/10/19 とみなしてずらした ${d.日付} で読んだ（シードが DB で書いた値）。更新者名「試験管理者A」は「${ADMIN_NAME}」`);
    expect.soft(行の値(a, "在庫反映日")?.startsWith(d.日付), `「${棚卸名("157", "A")}」の在庫反映日が ${d.日付}（${行の値(a, "在庫反映日")}）`).toBe(true);
    expect.soft((a?.全文 ?? "").includes(`（${ADMIN_NAME}）`), `「${棚卸名("157", "A")}」の在庫反映実行時の更新者名が「${ADMIN_NAME}」`).toBe(true);
    expect.soft(b, `「${棚卸名("157", "B")}」の行がある`).toBeDefined();
    expect.soft(/在庫反映日\s*[:：]/.test(b?.全文 ?? ""), `「${棚卸名("157", "B")}」の行の在庫反映日と更新者名には何も表示されない`).toBe(false);
  });
});

caseTest("IT-M04-31-176", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let rows: PlanRow[] = []; let err: string[] = [];
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => { rows = await 一覧を検索する(ctx.page); err = await 行の誤り(ctx.page, X計画ID("CB176")); });
  await ctx.expected(async () => {
    const r = rows.find((x) => x.棚卸名 === 棚卸名("CB176"));
    note(`行: ${r?.全文}・棚卸名リンクの直後 ${JSON.stringify(err)}`);
    const d = 書いた日時("CB176:在庫反映日");
    supplement(`在庫反映日 2026年10月12日は、実行日を 2026/10/19 とみなしてずらした ${d.日付} で読んだ。更新者名「M0431更新者CB176」は決まった印つきの「${CB176.名前}」`);
    expect.soft(r, `棚卸名「${棚卸名("CB176")}」の行が表示される`).toBeDefined();
    expect.soft(行の値(r, "在庫反映日")?.startsWith(d.日付), `在庫反映日が ${d.日付}（${行の値(r, "在庫反映日")}）`).toBe(true);
    expect.soft((r?.全文 ?? "").includes(`（${CB176.名前}）`), `在庫反映実行時の更新者名が「${CB176.名前}」`).toBe(true);
    expect.soft(err, `棚卸名リンクの直後に「${ERR}」が表示されない`).toEqual([]);
  });
});

caseTest("IT-M04-31-177", async (ctx) => {
  await loginAdmin(ctx.page, M0431_ADMIN);
  let a: string[] = []; let b: string[] = [];
  await ctx.step(1, () => new InventoryPlanListPage(ctx.page).open());
  await ctx.step(2, async () => {
    await 一覧を検索する(ctx.page);
    a = await 行の誤り(ctx.page, X計画ID("CB177", "A")); b = await 行の誤り(ctx.page, X計画ID("CB177", "B"));
    note(`棚卸名のリンクの直後の文: 「${棚卸名("CB177", "A")}」${JSON.stringify(a)}・「${棚卸名("CB177", "B")}」${JSON.stringify(b)}`);
  });
  await ctx.expected(async () => {
    supplement("在庫反映の処理が実行中の状態（在庫反映中の印）と、一部の棚卸詳細だけが在庫反映済みの状態は、シードが E2E の行に DB で書いて作った");
    expect.soft(a, `「${棚卸名("CB177", "A")}」の行には表示されない`).toEqual([]);
    expect.soft(b, `「${棚卸名("CB177", "B")}」の行の棚卸名リンクの直後にだけ表示される`).toEqual([ERR]);
  });
});

// ---------------------------------------------------------------- 棚卸計画編集画面・CSV

/** 棚卸計画編集画面の商品数 */
async function 商品数(edit: InventoryPlanEditPage): Promise<string> { return (await edit.labeled("商品数")).split(" ")[0]; }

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
  note(`CSV出力: ファイル名「${dl.suggestedFilename()}」・行 ${行.length}（見出しを含む）・中身 ${JSON.stringify(行)}`);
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

/** CSVの値の数（3桁区切り・小数の0を外して数で比べる） */
const 数として = (s: string | undefined): number | null => (s === undefined || s.trim() === "" ? null : Number(s.replace(/,/g, "")));

function CSVの行を確かめる(行: string[][], code: string, w: { 商品名: string; 言語: string; 状態: string; 販売価格: number; 在庫数量: number; 棚卸数量: number; 最終更新日: string }): void {
  const r = 行.slice(1).find((x) => x[1] === code);
  expect.soft(r, `商品コード ${code} の行がある`).toBeDefined();
  expect.soft(r?.[0], `${code}: 商品名`).toBe(w.商品名);
  expect.soft(r?.[2], `${code}: 言語`).toBe(w.言語);
  expect.soft(r?.[3], `${code}: 状態コード`).toBe(w.状態);
  expect.soft(数として(r?.[4]), `${code}: 販売価格（${r?.[4]}）`).toBe(w.販売価格);
  expect.soft(数として(r?.[5]), `${code}: 在庫数量（${r?.[5]}）`).toBe(w.在庫数量);
  expect.soft(数として(r?.[6]), `${code}: 棚卸数量（${r?.[6]}）`).toBe(w.棚卸数量);
  expect.soft(r?.[8], `${code}: 最終更新日`).toBe(w.最終更新日);
  expect.soft(r?.[9], `${code}: 作業者（試験管理者A → ${ADMIN_NAME}）`).toBe(ADMIN_NAME);
}

caseTest("IT-M04-31-054", async (ctx) => {
  await 計画を開く(ctx, "054");
  let csv: { ファイル名: string; 行: string[][] } = { ファイル名: "", 行: [] };
  await ctx.step(4, async () => { csv = await CSVを出力する(ctx.page); });
  await ctx.expected(async () => {
    const code = コード("054", "P1");
    supplement(`作業者「試験管理者A」は「${ADMIN_NAME}」`);
    expect.soft(csv.行[0], "見出しの10列").toEqual(["商品名", "商品コード", "言語", "状態コード", "販売価格", "在庫数量", "棚卸数量", "在庫差異", "最終更新日", "作業者"]);
    const r = csv.行.slice(1).find((x) => x[1] === code);
    expect.soft(r?.length, "10列").toBe(10);
    CSVの行を確かめる(csv.行, code, { 商品名: 商品名("054", "P1"), 言語: "JP", 状態: "NM", 販売価格: 1200, 在庫数量: 10, 棚卸数量: 8, 最終更新日: "2026-10-12 09:30:00" });
    expect.soft(数として(r?.[7]), `8番目が在庫差異（${r?.[7]}）`).toBe(-2);
  });
});

caseTest("IT-M04-31-055", async (ctx) => {
  await 計画を開く(ctx, "055");
  let csv: { ファイル名: string; 行: string[][] } = { ファイル名: "", 行: [] };
  await ctx.step(4, async () => { csv = await CSVを出力する(ctx.page); });
  await ctx.expected(async () => {
    supplement(`作業者「試験管理者A」は「${ADMIN_NAME}」。${コード("055", "P1")} の現在庫15は、計画の登録のあとに5を入庫して作った`);
    expect.soft(csv.行.slice(1).map((x) => x[1]).sort(), "商品コードの行").toEqual([コード("055", "P1"), コード("055", "P2")].sort());
    CSVの行を確かめる(csv.行, コード("055", "P1"), { 商品名: 商品名("055", "P1"), 言語: "JP", 状態: "NM", 販売価格: 1200, 在庫数量: 10, 棚卸数量: 8, 最終更新日: "2026-10-12 09:30:00" });
    CSVの行を確かめる(csv.行, コード("055", "P2"), { 商品名: 商品名("055", "P2"), 言語: "EN", 状態: "SP", 販売価格: 3400, 在庫数量: 5, 棚卸数量: 9, 最終更新日: "2026-10-13 10:45:10" });
  });
});

/** 「商品登録」「数量登録」のボタンを押してモーダルを開く */
async function モーダルを開く(page: Page, kind: "商品登録" | "数量登録"): Promise<void> {
  const modalId = kind === "商品登録" ? "#inventoryPlanProductCsvModal" : "#inventoryPlanQuantityCsvModal";
  const opener = page.locator(`button[data-bs-target="${modalId}"]`);
  await expect(opener, `「${kind}」ボタン`).toHaveCount(1);
  await expect(opener, `「${kind}」ボタンが押せる`).toBeEnabled();
  await opener.click();
  await expect(page.locator(modalId), `${kind}のモーダル`).toBeVisible();
}

/** 開いたモーダルでファイルを選び、モーダルの登録ボタンを押す。移った先の上部のメッセージを返す */
async function モーダルで送る(page: Page, file: { name: string; body: string }): Promise<{ 成功: string[]; エラー: string[] }> {
  const modal = page.locator("#inventoryPlanProductCsvModal");
  await modal.locator('input[type="file"]').setInputFiles({ name: file.name, mimeType: "text/csv", buffer: Buffer.from(file.body, "utf-8") });
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 180_000 }), modal.locator('form button[type="submit"]').click()]);
  const m = await topMessages(page);
  note(`CSVファイル「${file.name}」（中身 ${JSON.stringify(file.body)}）を送った。上部のメッセージ ${JSON.stringify(m)}・画面 ${page.url()}`);
  return m;
}

/** 061・062・170・171・172: 棚卸商品CSV登録（1行） */
function 商品CSV(番号: string, ファイル名: string, v: { 店舗?: 店舗; 在庫区分?: 区分; 通る: boolean; 在庫数量?: string }) {
  return async (ctx: CaseCtx) => {
    const edit = await 計画を開く(ctx, 番号, { 店舗: v.店舗, 在庫区分: v.在庫区分 });
    const code = コード(番号, "P1");
    const before = await 商品数(edit);
    let m = { 成功: [] as string[], エラー: [] as string[] }; let after = ""; let rows: Record<string, string>[] = [];
    await ctx.step(4, () => モーダルを開く(ctx.page, "商品登録"));
    await ctx.step(5, async () => {
      m = await モーダルで送る(ctx.page, { name: ファイル名, body: `商品コード\n${code}\n` });
      const e = new InventoryPlanEditPage(ctx.page);
      if (!/\/product\/stock\/inventory_plan\/\d+(\?.*)?$/.test(ctx.page.url())) await e.openById(X計画ID(番号));
      after = await 商品数(e); rows = await e.detailRows();
      note(`登録の前の商品数 ${before}・後の商品数 ${after}・棚卸対象商品 ${JSON.stringify(rows.map((r) => ({ 商品コード: r["商品コード"], 在庫数量: r["在庫数量"] })))}`);
    });
    await ctx.expected(async () => {
      if (!v.通る) {
        expect.soft(m.エラー.length, `エラーが表示される（${JSON.stringify(m.エラー)}）`).toBeGreaterThan(0);
        expect.soft(after, "棚卸計画編集画面の商品数が0").toBe("0");
        return;
      }
      expect.soft(before, "登録の前の商品数が0").toBe("0");
      expect.soft(after, "商品数が0から1になる").toBe("1");
      expect.soft(rows.map((r) => r["商品コード"]), `棚卸対象商品一覧に ${code} の1行`).toEqual([code]);
      if (v.在庫数量) expect.soft(rows[0]?.["在庫数量"], "その行の在庫数量").toBe(v.在庫数量);
    });
  };
}
caseTest("IT-M04-31-061", 商品CSV("061", "m0431-061-add.csv", { 通る: false }));
caseTest("IT-M04-31-062", 商品CSV("062", "m0431-062-add.csv", { 通る: false }));
caseTest("IT-M04-31-170", 商品CSV("CB170", "m0431-cb170-add.csv", { 在庫区分: "スマレジ", 通る: true, 在庫数量: "7" }));
caseTest("IT-M04-31-171", 商品CSV("CB171", "m0431-cb171-add.csv", { 店舗: "店舗B", 通る: true }));
caseTest("IT-M04-31-172", 商品CSV("CB172", "m0431-cb172-add.csv", { 店舗: "店舗B", 在庫区分: "スマレジ", 通る: true, 在庫数量: "6" }));

caseTest("IT-M04-31-148", async (ctx) => {
  const edit = await 計画を開く(ctx, "148");
  await ctx.expected(async () => {
    const rows = await edit.detailRows();
    const r = rows.find((x) => x["商品コード"] === コード("148", "P1"));
    note(`棚卸対象商品一覧の行: ${JSON.stringify(r)}`);
    expect.soft(r?.["言語"], "言語").toBe("日本語");
    expect.soft(r?.["状態"], "状態").toBe("NM");
    expect.soft((r?.["最終更新日"] ?? "").startsWith("2026-10-11"), `最終更新日が2026年10月11日（${r?.["最終更新日"]}）`).toBe(true);
  });
});

// ---------------------------------------------------------------- 棚卸在庫確認

/** 棚卸計画編集画面の一覧の商品名のリンクから、棚卸在庫確認を開く */
async function 詳細を開く(page: Page, 商品コード: string): Promise<void> {
  const row = page.locator(".card-body table.table tbody tr").filter({ has: page.locator("td", { hasText: new RegExp(`^\\s*${商品コード}\\s*$`) }) });
  await expect(row, `棚卸対象商品の一覧に商品コード ${商品コード} の行が1件`).toHaveCount(1);
  await Promise.all([page.waitForURL(/\/inventory_plan\/detail\/\d+$/, { waitUntil: "load", timeout: 60_000 }), row.locator("td a").first().click()]);
  note(`商品コード ${商品コード} の行の商品名のリンクを押して棚卸在庫確認を開いた（${page.url()}）`);
}

/** 棚卸在庫確認の「ラベル」行の値 */
async function 詳細の表示(page: Page, label: string): Promise<string | null> {
  const row = page.locator("form#inventory_plan_form .row.mb-3").filter({ has: page.locator("label.col-form-label", { hasText: new RegExp(`^\\s*${label}\\s*$`) }) });
  if ((await row.count()) === 0) return null;
  return norm(await row.last().locator("div.col-form-label").first().innerText());
}

/** 名前のついたカード（在庫確認登録履歴・直近1週間の在庫変動履歴）の表の行 */
async function カードの行(page: Page, title: string): Promise<string[][]> {
  const card = page.locator(".card").filter({ has: page.locator(".card-title", { hasText: title }) });
  return card.locator("tbody tr").evaluateAll((trs) => trs.map((tr) => Array.from(tr.querySelectorAll("td")).map((td) => (td.textContent ?? "").replace(/\s+/g, " ").trim())));
}

caseTest("IT-M04-31-101", async (ctx) => {
  const edit = await 計画を開く(ctx, "101");
  const code = コード("101", "P1");
  let before: string[][] = []; let rows: string[][] = [];
  await ctx.step(4, async () => { await 詳細を開く(ctx.page, code); before = await カードの行(ctx.page, "在庫確認登録履歴"); note(`更新の前の在庫確認登録履歴: ${JSON.stringify(before)}`); });
  await ctx.step(5, async () => {
    await ctx.page.locator("#admin_stock_inventory_plan_detail_actualStock").fill("9");
    const b = ctx.page.locator("form#inventory_plan_form .c-conversionArea button.px-5[type=submit]");
    await expect(b, "更新ボタン").toHaveCount(1);
    const label = norm(await b.innerText());
    await Promise.all([ctx.page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), b.click()]);
    note(`棚卸数量に9を入れて「${label}」を押した。移った先 ${ctx.page.url()}・上部のメッセージ ${JSON.stringify(await topMessages(ctx.page))}`);
  });
  await ctx.step(6, async () => {
    if (!/\/product\/stock\/inventory_plan\/\d+(\?.*)?$/.test(ctx.page.url())) await edit.openById(X計画ID("101"));
    await 詳細を開く(ctx.page, code);
    rows = await カードの行(ctx.page, "在庫確認登録履歴");
    note(`在庫確認登録履歴: ${JSON.stringify(rows)}`);
  });
  await ctx.expected(async () => {
    const real = (xs: string[][]) => xs.filter((r) => r.length > 1);
    supplement(`登録者「試験管理者A」は「${ADMIN_NAME}」。前からある1行（理論在庫数10・実在庫数8）は、シードが棚卸在庫確認で登録して作った（登録日時は実行日時）`);
    expect.soft(real(rows).length, "在庫確認登録履歴が2行").toBe(2);
    const r = real(rows)[0] ?? [];
    expect.soft(r[1], "追加された行の登録者").toBe(ADMIN_NAME);
    expect.soft([r[2], r[3]], "追加された行の理論在庫数・実在庫数").toEqual(["10", "9"]);
  });
});

const ALERT = "計画後に変動履歴の更新がありました。";
function アラート(番号: string, 出る: boolean) {
  return async (ctx: CaseCtx) => {
    await 計画を開く(ctx, 番号);
    let m = { 成功: [] as string[], エラー: [] as string[] };
    await ctx.step(4, async () => { await 詳細を開く(ctx.page, コード(番号, "P1")); m = await topMessages(ctx.page); note(`画面上部の表示: ${JSON.stringify(m)}`); });
    await ctx.expected(async () => {
      supplement("在庫変動履歴と棚卸計画の作成の前後は、シードが実際の順（入庫→計画の作成→入庫）で作った（日時は書き換えていない）");
      const all = [...m.成功, ...m.エラー];
      if (出る) expect.soft(all, `画面上部に「${ALERT}」のアラートが表示される`).toContain(ALERT);
      else expect.soft(all, "画面上部に在庫履歴変動の更新アラートが表示されない").not.toContain(ALERT);
    });
  };
}
caseTest("IT-M04-31-108", アラート("108", true));
caseTest("IT-M04-31-109", アラート("109", false));

caseTest("IT-M04-31-110", async (ctx) => {
  await 計画を開く(ctx, "110");
  let rows: string[][] = [];
  await ctx.step(4, async () => { await 詳細を開く(ctx.page, コード("110", "P1")); rows = await カードの行(ctx.page, "直近1週間の在庫変動履歴"); note(`直近1週間の在庫変動履歴: ${JSON.stringify(rows)}`); });
  await ctx.expected(async () => {
    const d1 = 書いた日時("110:履歴:M0431-110-理由1"); const d2 = 書いた日時("110:履歴:M0431-110-理由2");
    supplement(`登録日 2026/10/14・2026/10/17 は、実行日を 2026/10/19 とみなしてずらした ${d1.日付}・${d2.日付} で読んだ。登録者「試験管理者A」は「${ADMIN_NAME}」。`
      + "在庫変動理由区分「M0431-110-区分」は在庫変動区分のマスタに無く足せないので、シードが使った入庫/その他の区分（「その他」）で読んだ");
    const real = rows.filter((r) => r.length >= 6);
    const 理由 = real.map((r) => r[2]);
    expect.soft(理由.filter((t) => t.includes("M0431-110-理由1") || t.includes("M0431-110-理由2")).length, "「M0431-110-理由1」「M0431-110-理由2」の2行").toBe(2);
    expect.soft(real.length, "2行だけ").toBe(2);
    expect.soft(理由.some((t) => t.includes("M0431-110-理由3") || t.includes("M0431-110-理由4")), "「M0431-110-理由3」「M0431-110-理由4」は表示されない").toBe(false);
    for (const [label, 前, 後, d] of [["M0431-110-理由1", "8", "10", d1], ["M0431-110-理由2", "10", "12", d2]] as const) {
      const r = real.find((x) => x[2].includes(label));
      expect.soft([r?.[0], r?.[1]], `${label}: 変更前・変更後`).toEqual([前, 後]);
      expect.soft((r?.[4] ?? "").startsWith(d.日付), `${label}: 登録日が ${d.日付}（${r?.[4]}）`).toBe(true);
      expect.soft(r?.[5], `${label}: 登録者`).toBe(ADMIN_NAME);
      expect.soft(r?.[3], `${label}: 在庫変動理由区分（読み替え「その他」）`).toBe("その他");
    }
  });
});

caseTest("IT-M04-31-150", async (ctx) => {
  await 計画を開く(ctx, "150");
  let v: Record<string, string | null> = {}; let img: { src: string; 幅: number }[] = [];
  await ctx.step(4, async () => {
    await 詳細を開く(ctx.page, コード("150", "P1"));
    v = { 言語: await 詳細の表示(ctx.page, "言語"), 状態: await 詳細の表示(ctx.page, "状態"), 作成日: await 詳細の表示(ctx.page, "作成日") };
    img = await ctx.page.locator("img").evaluateAll((xs) => xs.map((x) => ({ src: (x as HTMLImageElement).getAttribute("src") ?? "", 幅: (x as HTMLImageElement).naturalWidth })).filter((x) => x.src.includes("m0431-150-img")));
    note(`棚卸在庫確認の表示: ${JSON.stringify(v)}・商品画像 ${JSON.stringify(img)}`);
  });
  await ctx.expected(async () => {
    supplement("商品画像は、いまのアプリの画面で画像ファイルを足せない（2026-11-19 の判断待ち6）ので、シードが E2E の商品に画像の行（ファイル名「m0431-150-img.png」）を DB で足した。画像ファイルそのものはサーバーに置けないので、表示の確かめは画像の要素がそのファイルを指していることまで");
    expect.soft(v.言語, "言語").toBe("日本語");
    expect.soft(v.状態, "状態").toBe("NM");
    expect.soft((v.作成日 ?? "").startsWith("2026/10/10 09:30"), `作成時間が2026年10月10日9時30分（${v.作成日}）`).toBe(true);
    expect.soft(img.length, "商品画像として画像ファイル「m0431-150-img.png」の画像の要素がある").toBe(1);
  });
});

// ---------------------------------------------------------------- 在庫反映

async function 反映を実行する(ctx: CaseCtx, edit: InventoryPlanEditPage, 押す手順: number, 実行の手順: number): Promise<{ 成功: string[]; エラー: string[] }> {
  let m = { 成功: [] as string[], エラー: [] as string[] };
  await ctx.step(押す手順, () => edit.pressReflect());
  await ctx.step(実行の手順, async () => { m = await pressReflectExecute(ctx.page); note(`実行のあと: ${ctx.page.url()}・上部のメッセージ ${JSON.stringify(m)}`); });
  return m;
}

caseTest("IT-M04-31-120", async (ctx) => {
  const edit = await 計画を開く(ctx, "120");
  await 反映を実行する(ctx, edit, 4, 5);
  const p1 = コード("120", "P1"); const p2 = コード("120", "P2");
  let s: Record<string, number | null> = {};
  await ctx.step(6, async () => {
    s = { AS: 在庫数(p1, 試験支店ID, 2), BE: 在庫数(p1, 本店ID, 1), P2: 在庫数(p2, 試験支店ID, 1) };
    note(`DB: ${p1} の店舗A・スマレジ ${s.AS}・店舗B・EC-CUBE ${s.BE}・${p2} の店舗A・EC-CUBE ${s.P2}`);
  });
  await ctx.expected(async () => {
    expect.soft(s.AS, `${p1} の店舗A・スマレジの在庫数が7のまま`).toBe(7);
    expect.soft(s.BE, `${p1} の店舗B・EC-CUBE の在庫数が99のまま`).toBe(99);
    expect.soft(s.P2, `${p2} の店舗A・EC-CUBE の在庫数が20のまま`).toBe(20);
  });
});

function スマレジの反映(番号: string, 増減: number, 現在庫: number, 仕入総価格を見る: boolean) {
  return async (ctx: CaseCtx) => {
    const edit = await 計画を開く(ctx, 番号, { 在庫区分: "スマレジ" });
    const code = コード(番号, "P1");
    const before = 在庫変動履歴(code, 試験支店ID, 2);
    await 反映を実行する(ctx, edit, 4, 5);
    let after: ReturnType<typeof 在庫変動履歴> = []; let st: number | null = null;
    await ctx.step(6, async () => {
      after = 在庫変動履歴(code, 試験支店ID, 2); st = 在庫数(code, 試験支店ID, 2);
      note(`DB: ${code} の店舗A・スマレジの在庫変動履歴（反映の前 ${before.length} 件・後 ${after.length} 件）。増えた行 ${JSON.stringify(after.slice(before.length))}・現在庫 ${st}`);
    });
    await ctx.expected(async () => {
      supplement("「在庫変動履歴が1件登録され」は、反映の前後の件数の差で確かめた（シードの入庫の履歴が先にある）");
      const added = after.slice(before.length);
      const r = added[0];
      expect.soft(added.length, "在庫変動履歴が1件登録される").toBe(1);
      expect.soft(r?.増減数, "増減数").toBe(増減);
      expect.soft(r?.在庫区分, "在庫区分").toBe("スマレジ");
      expect.soft(r?.在庫変動区分 === "棚卸結果の反映" || r?.登録元 === "棚卸結果の反映", `在庫変動区分が「棚卸結果の反映」（区分 ${r?.在庫変動区分}・登録元 ${r?.登録元}）`).toBe(true);
      if (仕入総価格を見る) expect.soft(r?.仕入総価格, "仕入総価格（総原価の増減）").toBe(0);
      expect.soft(st, `店舗A・スマレジの現在庫が${現在庫}`).toBe(現在庫);
    });
  };
}
caseTest("IT-M04-31-166", スマレジの反映("CB166", 3, 15, true));
caseTest("IT-M04-31-167", スマレジの反映("CB167", -2, 8, false));

/** 139・140: ブラウザAで在庫反映画面を開いたまま、ブラウザBでメンバー管理から編集可能店舗を店舗Bだけにし、Aで実行する */
function 権限が変わる(番号: "139" | "140", adm: Actor, op: Actor) {
  return async (ctx: CaseCtx) => {
    const { page } = ctx;
    await loginAdmin(page, adm.account);
    const edit = new InventoryPlanEditPage(page);
    let m = { 成功: [] as string[], エラー: [] as string[] }; let st: number | null = null;
    await ctx.step(1, async () => {
      await new InventoryPlanListPage(page).open();
      await 一覧を検索する(page);
      await 一覧の計画を開く(page, 番号, "A");
      await edit.pressReflect();
      note(`ブラウザA（${adm.名前}）で棚卸在庫反映画面を開いた（${page.url()}）`);
    });
    const ctxB = await ctx.browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
    try {
      await hideDebugToolbar(ctxB);
      const b = await ctxB.newPage();
      b.setDefaultTimeout(90_000);
      await ctx.step(2, async () => {
        await loginAdmin(b, op.account);
        await b.goto(adminUrl(`/setting/system/member/${管理者ID(adm)}/edit`));
        await b.waitForLoadState("load");
        const sel = b.locator('[name="admin_member[editableBaseInfos][]"]');
        await expect(sel, "メンバー登録/編集の編集可能店舗の欄").toHaveCount(1);
        await sel.selectOption([本店ID]);
        await b.getByRole("button", { name: "登録", exact: true }).click();
        const w = await expectSaved(b, `ブラウザB: ${adm.名前} の編集可能店舗の変更`);
        const now = await sel.evaluate((s) => Array.from((s as HTMLSelectElement).selectedOptions).map((o) => o.value));
        note(`ブラウザB（${op.名前}）でメンバー管理から ${adm.名前} の編集可能店舗を店舗B（${表示名("店舗B")}・店舗ID ${本店ID}）だけにして保存した。保存後の編集可能店舗 ${JSON.stringify(now)}${w.length ? `・警告 ${JSON.stringify(w)}` : ""}`);
      });
    } finally { await ctxB.close(); }
    await ctx.step(3, async () => { m = await pressReflectExecute(page); note(`ブラウザA: 実行のあと ${page.url()}・上部のメッセージ ${JSON.stringify(m)}`); });
    if (番号 === "139") await ctx.step(4, async () => { st = 在庫数(コード(番号, "P1"), 試験支店ID, 1); note(`DB: ${コード(番号, "P1")} の店舗A・EC-CUBE の在庫数 ${st}`); });
    await ctx.expected(async () => {
      supplement(`管理者 m0431-${番号}-adm・m0431-${番号}-op は、決まった印つきの「${adm.名前}」「${op.名前}」（どちらもシステム管理者）`);
      if (番号 === "139") { expect.soft(st, `${コード(番号, "P1")} の店舗A・EC-CUBE の在庫数が10のまま`).toBe(10); return; }
      expect.soft(m.エラー, "「この店舗の棚卸を編集する権限がありません。」").toContain("この店舗の棚卸を編集する権限がありません。");
      expect.soft(page.url(), "棚卸計画編集画面に遷移する").toMatch(new RegExp(`/product/stock/inventory_plan/${X計画ID(番号)}(\\?.*)?$`));
    });
  };
}
caseTest("IT-M04-31-139", 権限が変わる("139", ADM139, OP139));
caseTest("IT-M04-31-140", 権限が変わる("140", ADM140, OP140));

// ---------------------------------------------------------------- 入荷通知メール

type 届いたメール = { id: number; subject: string; text: string };
/** 控えた番号より後に宛先へ届いたメール。届くはずなら60秒まで待ち、届かないはずなら30秒待ってから数える（seeds/m04-31-gf.ts の135と同じ） */
async function 届いたメールを読む(page: Page, address: string, before: Set<number>, 届くはず: boolean): Promise<届いたメール[]> {
  for (let i = 0; i < (届くはず ? 12 : 6); i++) {
    await page.waitForTimeout(5_000);
    if (届くはず && (await mailsTo(address, before)).length > 0) break;
  }
  const out: 届いたメール[] = [];
  for (const m of await mailsTo(address, before)) out.push({ ...m, text: await mailText(m.id) });
  note(`試験用メール受信環境の ${address} 宛の受信メール（在庫反映のあと）: ${JSON.stringify(out.map((m) => m.subject))}`);
  return out;
}

const メールの補い = () => {
  supplement(`${正本のTC店} は本店（${表示名("店舗B")}・店舗ID 1。入荷通知メールを送る店舗）、管理者 m0431-gf-tc は ${NOEDIT_NAME} で読み替えた（2026-12-08 依頼者「おすすめで」）`);
  supplement("試験用メール受信環境のメールは消さず、在庫反映の操作の前に控えたメールの番号より後に届いたメールだけを数えた（「受信メールを0件にする」の代わり）");
};

/** 133・134・156・165・168: TC東京2F（本店）の計画を在庫反映し、宛先ごとのメールを確かめる */
function TCの反映(番号: string, 届く: string[], 届かない: string[], 通数?: number) {
  return async (ctx: CaseCtx) => {
    const edit = await 計画を開く(ctx, 番号, { account: TC管理者, 店舗: "店舗B" });
    let before!: Set<number>;
    await ctx.step(4, async () => { before = await mailIds(); note(`在庫反映の操作の前に、試験用メール受信環境のメールの番号を控えた（${before.size} 件）`); await edit.pressReflect(); });
    await ctx.step(5, async () => { const m = await pressReflectExecute(ctx.page); note(`「実行」を押したあとの画面上部: ${JSON.stringify(m)}`); });
    const got: Record<string, 届いたメール[]> = {};
    await ctx.step(6, async () => {
      for (const e of 届く) got[e] = await 届いたメールを読む(ctx.page, GF依頼者のメール(番号, e), before, true);
      for (const e of 届かない) got[e] = await 届いたメールを読む(ctx.page, GF依頼者のメール(番号, e), before, false);
    });
    await ctx.expected(async () => {
      メールの補い();
      for (const e of 届く) {
        const n = got[e].filter((m) => m.subject.includes("入荷")).length;
        if (通数 !== undefined) expect.soft(n, `${GF依頼者のメール(番号, e)} 宛に入荷通知メールが${通数}通届く`).toBe(通数);
        else expect.soft(n, `${GF依頼者のメール(番号, e)} 宛に入荷通知メールが届く`).toBeGreaterThanOrEqual(1);
      }
      for (const e of 届かない) expect.soft(got[e].length, `${GF依頼者のメール(番号, e)} 宛の受信メールは0件のまま`).toBe(0);
    });
  };
}
caseTest("IT-M04-31-133", TCの反映("133", ["b"], ["a"]));
caseTest("IT-M04-31-134", TCの反映("134", ["c"], ["a", "b"]));
caseTest("IT-M04-31-156", TCの反映("156", ["a", "b"], [], 1));
caseTest("IT-M04-31-165", TCの反映("CB165", ["a"], [], 1));
caseTest("IT-M04-31-168", TCの反映("CB168", ["a"], [], 1));

caseTest("IT-M04-31-132", async (ctx) => {
  const { page, step } = ctx;
  await loginAdmin(page, M0431_ADMIN);
  const list = new InventoryPlanListPage(page);
  const edit = new InventoryPlanEditPage(page);
  let before!: Set<number>;
  await step(1, () => list.open());
  await step(2, async () => { await 一覧を検索する(page); });
  await step(3, () => 一覧の計画を開く(page, "132", "A"));
  await step(4, async () => { before = await mailIds(); note(`在庫反映の操作の前に、試験用メール受信環境のメールの番号を控えた（${before.size} 件）`); await edit.pressReflect(); });
  await step(5, async () => { const m = await pressReflectExecute(page); note(`「${棚卸名("132", "A")}」の「実行」のあと: ${JSON.stringify(m)}`); });
  await step(6, async () => { await list.open(); await 一覧を検索する(page, "店舗B"); });
  await step(7, () => 一覧の計画を開く(page, "132", "B"));
  await step(8, () => edit.pressReflect());
  await step(9, async () => { const m = await pressReflectExecute(page); note(`「${棚卸名("132", "B")}」の「実行」のあと: ${JSON.stringify(m)}`); });
  let a: 届いたメール[] = []; let b: 届いたメール[] = [];
  await step(10, async () => {
    b = await 届いたメールを読む(page, GF依頼者のメール("132", "b"), before, true);
    a = await 届いたメールを読む(page, GF依頼者のメール("132", "a"), before, false);
  });
  await ctx.expected(async () => {
    メールの補い();
    supplement(`管理者 m0431-132-adm（編集可能店舗は店舗Aと店舗TC東京2F）は、同じ条件の ${ADMIN_NAME}（編集可能店舗は試験支店と本店）で読み替えた`);
    expect.soft(b.filter((m) => m.subject.includes("入荷")).length, `${GF依頼者のメール("132", "b")} 宛にだけ入荷通知メールが届く`).toBeGreaterThanOrEqual(1);
    expect.soft(a.length, `${GF依頼者のメール("132", "a")} 宛の受信メールは0件のまま`).toBe(0);
  });
});

