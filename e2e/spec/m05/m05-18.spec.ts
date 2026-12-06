/**
 * M05-18 出荷指示リスト生成 の 001・003・004・012〜015・018・020〜023（2026-12-02）。正本: cases/M05-18_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/m05-18.ts（読み替えはそちらの冒頭）。
 *
 * 出荷指示リストの生成は、注文番号の範囲に入る受注を、だれの受注でも集めて「出荷指示」に変える。共有の開発環境なので、
 * 「リスト生成」を押す直前に、範囲に入る受注のうち生成の対象になる（購入処理中・キャンセル以外・出荷指示日なし・除外しない配送方法）のが
 * このケースの試験会員の受注だけであることを DB で確かめ、ほかに対象の受注があれば押さずに止める（未判定）。対象にならない受注は生成で変わらない。
 * 注文番号・注文日の片側だけを指定する 005〜008 は、ほかの方の受注も集めるので書いていない。注文タイプのマスタを退避する 016・025 も書いていない。
 */
import { Page, test } from "@playwright/test";
import { SETUP_ADMIN } from "../../config/env";
import { 範囲内のほかの受注の件数 } from "../../db/m05_20";
import { 受注の出荷指示リスト, 受注の対応状況と出荷指示日, 範囲内のほかの対象の受注の件数 } from "../../db/m05_18";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import { 受注を注文番号で検索する, 検索結果の行を読む } from "../../pages/admin/m05_20_standby";
import "../../seeds/m05-18";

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
const 時刻 = () => new Date();

caseTest("IT-M05-18-001", async (ctx: CaseCtx) => {
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
  await ctx.step(2, async () => { note(`注文番号（from）・（to）に ${番号(ctx, "001")}`); });
  await ctx.step(3, async () => { await 生成する(ctx.page, 番号(ctx, "001"), 番号(ctx, "001"), [受注(ctx, "001")], "001"); });
  await ctx.step(4, async () => { note(`受注 ${受注(ctx, "001")} を含む出荷指示リスト: ${JSON.stringify(受注の出荷指示リスト(受注(ctx, "001")))}`); });
  await ctx.expected(async () => {
    const l = 受注の出荷指示リスト(受注(ctx, "001"));
    expect.soft(l.length, "受注を含む出荷指示リストの数（新たに1件）").toBe(1);
    expect.soft(l[0]?.区分, "出荷指示リストの区分").toBe("通常");
  });
});

/** 範囲で生成して、紐づく受注・紐づかない受注を確かめるケース（003・004） */
function 範囲のケース(n: string, 文字: string[], 紐づく: string[]): (ctx: CaseCtx) => Promise<void> {
  return async (ctx) => {
    const ids = 文字.map((c) => 受注(ctx, `${n}${c}`));
    await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
    await ctx.step(2, async () => { note(`注文番号（from）${番号(ctx, `${n}${文字[0]}`)}・（to）${番号(ctx, `${n}${文字[文字.length - 1]}`)}`); });
    await ctx.step(3, async () => { await 範囲か1件ずつ生成する(ctx.page, 文字.map((c, i) => ({ 受注ID: ids[i], 注文番号: 番号(ctx, `${n}${c}`) })), n); });
    await ctx.step(4, async () => { note(文字.map((c, i) => `${c}（受注 ${ids[i]}）: 出荷指示リスト ${受注の出荷指示リスト(ids[i]).length} 件`).join("・")); });
    await ctx.expected(async () => {
      文字.forEach((c, i) => expect.soft(受注の出荷指示リスト(ids[i]).length, `注文番号 ${番号(ctx, `${n}${c}`)}（${c}）が出荷指示リストに${紐づく.includes(c) ? "紐づく" : "紐づかない"}`).toBe(紐づく.includes(c) ? 1 : 0));
    });
  };
}
caseTest("IT-M05-18-003", 範囲のケース("003", ["A", "B"], ["A"]));
caseTest("IT-M05-18-004", 範囲のケース("004", ["A", "B", "C"], ["A"]));

/** 生成の前後の時刻の間に出荷指示日が入り、対応状況が出荷指示になったか */
function 出荷指示になった(受注ID: string, 前: Date, 後: Date, 名: string): void {
  const s = 受注の対応状況と出荷指示日(受注ID);
  expect.soft(s.対応状況, `${名}の対応状況`).toBe("出荷指示");
  const t = s.出荷指示日 ? new Date(s.出荷指示日).getTime() : NaN;
  expect.soft(t >= 前.getTime() - 5_000 && t <= 後.getTime() + 5_000, `${名}の出荷指示日（${s.出荷指示日}）がリスト生成の時刻（${前.toISOString()}〜${後.toISOString()}）`).toBe(true);
}

caseTest("IT-M05-18-012", async (ctx: CaseCtx) => {
  let 前!: Date, 後!: Date;
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
  await ctx.step(2, async () => { note(`注文番号（from）・（to）に ${番号(ctx, "012")}`); });
  await ctx.step(3, async () => { 前 = 時刻(); note(`リスト生成ボタンを押す直前の時刻 ${前.toISOString()}`); });
  await ctx.step(4, async () => { await 生成する(ctx.page, 番号(ctx, "012"), 番号(ctx, "012"), [受注(ctx, "012")], "012"); 後 = 時刻(); });
  await ctx.step(5, async () => { note(`受注 ${受注(ctx, "012")}: ${JSON.stringify(受注の対応状況と出荷指示日(受注(ctx, "012")))}`); });
  await ctx.expected(async () => {
    const s = 受注の対応状況と出荷指示日(受注(ctx, "012"));
    expect.soft(s.対応状況, "注文番号の受注の対応状況").toBe("出荷指示");
    出荷指示になった(受注(ctx, "012"), 前, 後, "受注");
  });
});

caseTest("IT-M05-18-013", async (ctx: CaseCtx) => {
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
  await ctx.step(2, async () => { note(`注文番号（from）・（to）に ${番号(ctx, "013")}`); });
  await ctx.step(3, async () => { await 生成する(ctx.page, 番号(ctx, "013"), 番号(ctx, "013"), [受注(ctx, "013")], "013"); });
  await ctx.step(4, async () => { note(`出荷指示リスト: ${JSON.stringify(受注の出荷指示リスト(受注(ctx, "013")))}`); });
  await ctx.expected(async () => {
    const l = 受注の出荷指示リスト(受注(ctx, "013"));
    supplement("「M05-18試験管理者」は E2E の試験管理者に読み替え、その管理者の番号で確かめた");
    expect.soft(l.length, "新たに作成された出荷指示リストの数").toBe(1);
    expect.soft(l[0]?.担当者, "出荷指示リストの担当者（リスト生成を実行した管理者の番号）").toBe(ctx.notes.get("〔管理者ID-M0518-共有〕"));
  });
});

caseTest("IT-M05-18-014", async (ctx: CaseCtx) => {
  let r!: Awaited<ReturnType<typeof 生成する>>;
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
  await ctx.step(2, async () => { note(`注文番号（from）・（to）に ${番号(ctx, "014")}`); });
  await ctx.step(3, async () => { r = await 生成する(ctx.page, 番号(ctx, "014"), 番号(ctx, "014"), [受注(ctx, "014")], "014"); });
  await ctx.expected(async () => {
    expect.soft(new URL(r.URL).pathname.endsWith("/standby/search"), `作成完了後に出荷指示リスト検索画面へ遷移（${r.URL}）`).toBe(true);
    expect.soft(受注の出荷指示リスト(受注(ctx, "014")).length, "出荷指示リストが作成された").toBe(1);
  });
});

caseTest("IT-M05-18-020", async (ctx: CaseCtx) => {
  let 前!: Date, 後!: Date;
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
  await ctx.step(2, async () => { note(`注文番号（from）${番号(ctx, "020A")}・（to）${番号(ctx, "020B")}`); });
  await ctx.step(3, async () => { 前 = 時刻(); note(`リスト生成ボタンを押す直前の時刻 ${前.toISOString()}`); });
  await ctx.step(4, async () => { await 範囲か1件ずつ生成する(ctx.page, [{ 受注ID: 受注(ctx, "020A"), 注文番号: 番号(ctx, "020A") }, { 受注ID: 受注(ctx, "020B"), 注文番号: 番号(ctx, "020B") }], "020"); 後 = 時刻(); });
  await ctx.step(5, async () => { note(["020A", "020B"].map((l) => `${l}: ${JSON.stringify(受注の対応状況と出荷指示日(受注(ctx, l)))}`).join("・")); });
  await ctx.expected(async () => {
    expect.soft(["020A", "020B"].map((l) => 受注の対応状況と出荷指示日(受注(ctx, l)).対応状況), "2件の対応状況").toEqual(["出荷指示", "出荷指示"]);
    出荷指示になった(受注(ctx, "020A"), 前, 後, "注文番号 A"); 出荷指示になった(受注(ctx, "020B"), 前, 後, "注文番号 B");
  });
});

caseTest("IT-M05-18-021", async (ctx: CaseCtx) => {
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
  await ctx.step(2, async () => { note(`注文番号（from）${番号(ctx, "021A")}・（to）${番号(ctx, "021B")}`); });
  await ctx.step(3, async () => { await 範囲か1件ずつ生成する(ctx.page, [{ 受注ID: 受注(ctx, "021A"), 注文番号: 番号(ctx, "021A") }, { 受注ID: 受注(ctx, "021B"), 注文番号: 番号(ctx, "021B") }], "021"); });
  await ctx.step(4, async () => { note(`発送日が設定済みの B（受注 ${受注(ctx, "021B")}）: ${JSON.stringify(受注の対応状況と出荷指示日(受注(ctx, "021B")))}`); });
  await ctx.expected(async () => {
    const s = 受注の対応状況と出荷指示日(受注(ctx, "021B"));
    expect.soft(s.対応状況, "発送日が設定済みの受注の対応状況（注文受領のまま）").toBe("注文受領");
    expect.soft(s.出荷指示日, "発送日が設定済みの受注の出荷指示日（未設定のまま）").toBeNull();
  });
});

caseTest("IT-M05-18-022", async (ctx: CaseCtx) => {
  let 前!: Date, 後!: Date;
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
  await ctx.step(2, async () => { note(`注文番号（from）${番号(ctx, "022A")}・（to）${番号(ctx, "022B")}`); });
  await ctx.step(3, async () => { 前 = 時刻(); note(`リスト生成ボタンを押す直前の時刻 ${前.toISOString()}`); });
  await ctx.step(4, async () => { await 範囲か1件ずつ生成する(ctx.page, [{ 受注ID: 受注(ctx, "022A"), 注文番号: 番号(ctx, "022A") }, { 受注ID: 受注(ctx, "022B"), 注文番号: 番号(ctx, "022B") }], "022"); 後 = 時刻(); });
  await ctx.step(5, async () => { note(`発送日が未設定の A（受注 ${受注(ctx, "022A")}）: ${JSON.stringify(受注の対応状況と出荷指示日(受注(ctx, "022A")))}`); });
  await ctx.expected(async () => {
    expect.soft(受注の対応状況と出荷指示日(受注(ctx, "022A")).対応状況, "発送日が未設定の受注の対応状況").toBe("出荷指示");
    出荷指示になった(受注(ctx, "022A"), 前, 後, "発送日が未設定の受注");
  });
});

caseTest("IT-M05-18-015", async (ctx: CaseCtx) => {
  let r!: Awaited<ReturnType<typeof 生成する>>;
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); });
  await ctx.step(2, async () => { note("注文番号（from）・（to）に 519900"); });
  await ctx.step(3, async () => { r = await 生成する(ctx.page, "519900", "519900", [], "015"); });
  await ctx.expected(async () => {
    expect.soft(new URL(r.URL).pathname.endsWith("/standby/search"), `対象の受注が無いとき、出荷指示リスト検索画面へ遷移（${r.URL}）`).toBe(true);
  });
});

/** 出荷指示リスト検索画面で注文番号を入れて検索し、一覧の行の文（区分を含む）を返す */
async function 出荷指示リストを注文番号で検索する(page: import("@playwright/test").Page, 注文番号: string): Promise<string[]> {
  await page.goto(adminUrl("/standby/search"));
  await page.waitForLoadState("load");
  await page.locator('[name="admin_shipping_standby[order_id]"]').fill(注文番号);
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.locator('button[type="submit"][form="search_form"]').click({ noWaitAfter: true })]);
  return (await page.locator('tr[id^="result_list_main__item--"]').allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim());
}

caseTest("IT-M05-18-018", async (ctx: CaseCtx) => {
  let r!: Awaited<ReturnType<typeof 生成する>>;
  let 行A: string[] = [], 行B: string[] = [];
  await ctx.step(1, async () => { await 生成画面を開く(ctx.page); supplement("管理者 m0518l_admin は作らず、E2E の試験管理者で操作した"); });
  await ctx.step(2, async () => { r = await 範囲か1件ずつ生成する(ctx.page, [{ 受注ID: 受注(ctx, "018A"), 注文番号: 番号(ctx, "018A") }, { 受注ID: 受注(ctx, "018B"), 注文番号: 番号(ctx, "018B") }], "018"); });
  await ctx.step(3, async () => {
    expect.soft(r.メッセージ.some((m) => m.includes("保存しました")), `画面上部に「保存しました」（${r.メッセージ.join(" / ")}）`).toBe(true);
    expect.soft(new URL(r.URL).pathname.endsWith("/standby/search"), "出荷指示リスト検索画面へ遷移").toBe(true);
  });
  await ctx.step(4, async () => { 行A = await 出荷指示リストを注文番号で検索する(ctx.page, 番号(ctx, "018A")); note(`注文番号 ${番号(ctx, "018A")} の検索結果: ${行A.join(" | ")}`); });
  await ctx.step(5, async () => { 行B = await 出荷指示リストを注文番号で検索する(ctx.page, 番号(ctx, "018B")); note(`注文番号 ${番号(ctx, "018B")} の検索結果: ${行B.join(" | ")}`); });
  await ctx.expected(async () => {
    expect.soft(行A.some((t) => t.includes("通常")), "注文番号 A の検索結果に区分「通常」の行").toBe(true);
    expect.soft(行B.some((t) => t.includes("予約")), "注文番号 B の検索結果に区分「予約」の行").toBe(true);
  });
});

caseTest("IT-M05-18-023", async (ctx: CaseCtx) => {
  const no = () => ctx.notes.get("〔注文番号-M0518-RE001〕");
  let 前!: Awaited<ReturnType<typeof 検索結果の行を読む>>, 後!: Awaited<ReturnType<typeof 検索結果の行を読む>>;
  let r!: Awaited<ReturnType<typeof 生成する>>;
  const 今日 = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, "/");
  await ctx.step(1, async () => { await loginAdmin(ctx.page, SETUP_ADMIN); supplement("管理者 m0518re_admin は作らず、E2E の試験管理者で操作した"); });
  await ctx.step(2, async () => { await 受注を注文番号で検索する(ctx.page, no()); });
  await ctx.step(3, async () => { 前 = await 検索結果の行を読む(ctx.page, no()); note(`生成の前: ${JSON.stringify(前)}`); });
  await ctx.step(4, async () => {
    await ctx.page.goto(adminUrl("/standby/search")); await ctx.page.waitForLoadState("load");
    if (!(await ctx.page.locator("#generateList").isVisible())) await ctx.page.locator('a[href="#generateList"]').click();
    r = await 生成する(ctx.page, no(), no(), [ctx.notes.get("〔受注ID-M0518-RE001〕")], "023");
  });
  await ctx.step(5, async () => {
    expect.soft(r.メッセージ.some((m) => m.includes("保存しました")), `画面上部に「保存しました」（${r.メッセージ.join(" / ")}）`).toBe(true);
    expect.soft(new URL(r.URL).pathname.endsWith("/standby/search"), "出荷指示リスト検索画面へ遷移").toBe(true);
  });
  await ctx.step(6, async () => { await 受注を注文番号で検索する(ctx.page, no()); });
  await ctx.step(7, async () => { 後 = await 検索結果の行を読む(ctx.page, no()); note(`生成の後: ${JSON.stringify(後)}（今日 ${今日}）`); });
  await ctx.expected(async () => {
    expect.soft(前.対応状況, "生成の前の対応状況").toBe("注文受領");
    expect.soft(前.出荷指示日, "生成の前の出荷指示日（空）").toBe("");
    expect.soft(後.対応状況, "生成の後の対応状況").toBe("出荷指示");
    expect.soft(後.出荷指示日.replace(/-/g, "/").startsWith(今日), `生成の後の出荷指示日（${後.出荷指示日}）が手順4を実行した日 ${今日}`).toBe(true);
  });
});
