/**
 * M11-03 010・011（権限のマスターデータ画面・権限管理画面）の画面操作（-s。2026-12-01）。セレクタはここだけに書く。
 * 権限管理画面の「登録」は押さない部品しか置かない。ほかの方の権限の拒否設定が作り直されるのを防ぐため、
 * 権限管理画面への POST（登録の送信）は 権限管理の登録を止める() で必ず止める。
 */
import { BrowserContext, expect, Locator, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { chooseByLabel, expectSaved } from "./common";

export type 止めた登録 = { 回数: () => number };

/** 権限管理画面への POST（登録の送信）を、送る前に中断する。ケースの中でログインの前に呼ぶ（コンテキスト全体に効く） */
export async function 権限管理の登録を止める(context: BrowserContext): Promise<止めた登録> {
  let n = 0;
  await context.route((u) => u.pathname.replace(/\/+$/, "").endsWith("/setting/system/authority"), async (route) => {
    if (route.request().method().toUpperCase() === "POST") { n++; await route.abort("blockedbyclient"); return; }
    await route.continue();
  });
  return { 回数: () => n };
}

async function マスター行(rows: Locator): Promise<{ id: string; name: string; row: Locator }[]> {
  const out: { id: string; name: string; row: Locator }[] = [];
  for (const row of await rows.all()) {
    const inputs = row.locator("input[type=text], input:not([type])");
    if ((await inputs.count()) < 2) continue;
    out.push({ id: (await inputs.nth(0).inputValue()).trim(), name: (await inputs.nth(1).inputValue()).trim(), row });
  }
  return out;
}

/** マスタデータ管理で、権限のマスターを選んで開く（行は「ID」「名称」の2つの入力欄と、追加用の空の行） */
export async function 権限のマスターを開く(page: Page): Promise<{ 行数: number; 空の行がある: boolean }> {
  await page.goto(adminUrl("/setting/system/masterdata"));
  const select = page.locator("form#form1 select").first();
  await expect(select, "マスタデータ管理のマスタの選択欄").toBeVisible();
  await chooseByLabel(select, "mtb_authority");
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), page.locator("form#form1 button[type=submit]").click({ noWaitAfter: true })]);
  const rows = page.locator("form#form2 tbody tr");
  await expect(rows.first(), "権限のマスターの行").toBeVisible();
  const all = await マスター行(rows);
  return { 行数: all.length, 空の行がある: all.some((r) => r.id === "" && r.name === "") };
}

/** 権限のマスターの空の行に、いまの最大のID＋1と名称を入れて保存し、振った権限のIDを返す。権限のマスターを開いてから呼ぶ */
export async function 権限のマスターに足す(page: Page, 名称: string): Promise<string> {
  const rows = page.locator("form#form2 tbody tr");
  const all = await マスター行(rows);
  if (all.some((r) => r.name === 名称)) throw new Error(`権限のマスターに名称「${名称}」の行が既にある（足す前は無いはず）`);
  const empty = all.filter((r) => r.id === "" && r.name === "");
  if (empty.length !== 1) throw new Error(`権限のマスターに、追加用の空の行が1行ではない（${empty.length}行）`);
  const next = String(Math.max(0, ...all.map((r) => Number(r.id)).filter((n) => Number.isInteger(n) && n > 0)) + 1);
  const inputs = empty[0].row.locator("input[type=text], input:not([type])");
  await inputs.nth(0).fill(next);
  await inputs.nth(1).fill(名称);
  await page.locator("form#form2 button[type=submit]").click();
  await expectSaved(page, `権限のマスターへの「${名称}」の登録`);
  return next;
}

/** 権限管理画面を開く（開くだけ。登録は押さない） */
export async function 権限管理を開く(page: Page): Promise<void> {
  const res = await page.goto(adminUrl("/setting/system/authority"));
  expect(res?.status(), "権限管理画面の応答").toBe(200);
  await expect(page.locator("#table-authority"), "権限管理の表").toBeVisible();
  await page.waitForLoadState("load");
}

const 行 = (page: Page, 権限名: string): Locator =>
  page.locator("#table-authority tbody tr").filter({ has: page.locator("th:first-child", { hasText: new RegExp(`^\\s*${権限名.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }) });

/** 権限管理の表の行の名前（名前の欄が入力欄の複製行は含めない） */
export async function 権限の行の名前一覧(page: Page): Promise<string[]> {
  return (await page.locator("#table-authority tbody tr th:first-child").allInnerTexts()).map((t) => t.trim()).filter((t) => t.length > 0);
}

/** 権限の名前の行があるか */
export async function 権限の行がある(page: Page, 権限名: string): Promise<boolean> {
  return (await 行(page, 権限名).count()) === 1;
}

/** 権限の名前の行のチェック状態（列の順） */
export async function チェック状態(page: Page, 権限名: string): Promise<boolean[]> {
  return 行(page, 権限名).first().locator("input.permission-checkbox").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).checked));
}

export type 複製の結果 = { 行数の前: number; 行数の後: number; 複製行がある: boolean; 名前の欄がある: boolean; 名前の欄が空: boolean; 名前の欄が入力できる: boolean; チェック状態: boolean[] };

/** 権限の名前の行の「複製」リンクを押し、増えた行を読む（権限管理の「登録」は押さない） */
export async function 複製を押す(page: Page, 権限名: string): Promise<複製の結果> {
  const 前 = await page.locator("#table-authority tbody tr").count();
  const 元 = 行(page, 権限名).first();
  await expect(元, `権限「${権限名}」の行`).toBeVisible();
  await 元.locator("button.btn-copy").click();
  const 後 = await page.locator("#table-authority tbody tr").count();
  const 複製 = page.locator("#table-authority tbody tr").filter({ has: page.locator("input.authority-name-input") });
  const 名前欄 = 複製.first().locator("input.authority-name-input");
  return {
    行数の前: 前, 行数の後: 後, 複製行がある: (await 複製.count()) >= 1, 名前の欄がある: (await 名前欄.count()) >= 1,
    名前の欄が空: (await 名前欄.count()) >= 1 ? (await 名前欄.first().inputValue()) === "" : false,
    名前の欄が入力できる: (await 名前欄.count()) >= 1 ? await 名前欄.first().isEditable() : false,
    チェック状態: (await 複製.count()) >= 1 ? await 複製.first().locator("input.permission-checkbox").evaluateAll((els) => els.map((e) => (e as HTMLInputElement).checked)) : [],
  };
}
