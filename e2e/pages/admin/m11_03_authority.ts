/**
 * M11-03 権限管理の画面の読み取り。セレクタはここだけに書く。正本: cases/M11-03_test_cases.tsv
 * 権限管理画面は管理画面の設定 > システム設定の下にあり、権限（行）と権限URL（列）の表を持つ。
 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";

export type 開いた結果 = { 応答: number; パス: string; ログイン画面か: boolean; 権限管理の表があるか: boolean };

/** 権限管理画面のURLをアドレス欄から直接開き、表示された画面を読む（ログインしていないときはログイン画面へ移る作り） */
export async function 権限管理画面のURLを開く(page: Page): Promise<開いた結果> {
  const res = await page.goto(adminUrl("/setting/system/authority"), { timeout: 60_000 });
  await page.waitForLoadState("load");
  return {
    応答: res?.status() ?? 0,
    パス: new URL(page.url()).pathname,
    ログイン画面か: (await page.locator("#login_id").count()) > 0 && (await page.locator("#password").count()) > 0,
    権限管理の表があるか: (await page.locator("#table-authority").count()) > 0,
  };
}

/** 管理画面の左ナビゲーションの第1階層（ホーム以外の見出し）の表示名 */
export async function 左ナビの第1階層(page: Page): Promise<string[]> {
  const titles = await page.locator(".c-mainNavArea__navItemTitle span").allInnerTexts();
  return titles.map((t) => t.trim()).filter((t) => t.length > 0);
}

export type アドレスを開いた結果 = { 応答: number; パス: string; ログイン画面か: boolean };

/** 管理画面のパスをアドレス欄から直接開き、応答の状態と移った先を読む（画面の表示の有無は呼ぶ側が決める） */
export async function 管理画面のパスを開く(page: Page, パス: string): Promise<アドレスを開いた結果> {
  const res = await page.goto(adminUrl(パス), { timeout: 60_000 });
  await page.waitForLoadState("load");
  return {
    応答: res?.status() ?? 0,
    パス: new URL(page.url()).pathname,
    ログイン画面か: (await page.locator("#login_id").count()) > 0 && (await page.locator("#password").count()) > 0,
  };
}

export type 会員詳細の結果 = { 応答: number; パス: string; ログイン画面か: boolean; 詳細画面か: boolean };

/** 会員詳細画面（会員編集画面）をアドレス欄から直接開く */
export async function 会員詳細を開く(page: Page, 会員ID: string): Promise<会員詳細の結果> {
  const res = await page.goto(adminUrl(`/customer/${会員ID}/edit`), { timeout: 60_000 });
  await page.waitForLoadState("load");
  return {
    応答: res?.status() ?? 0,
    パス: new URL(page.url()).pathname,
    ログイン画面か: (await page.locator("#login_id").count()) > 0 && (await page.locator("#password").count()) > 0,
    詳細画面か: (await page.locator("#customer_form").count()) > 0,
  };
}

export type 身分証画像の欄 = { 枠の数: number; 画像の数: number; 閲覧不可の数: number; 登録データなしの数: number; 画像のURL: string[] };

/** 会員詳細画面の「オンライン本人確認」のポップアップを開き、身分証画像の欄（顔・オモテ・ウラ・斜め）を読む */
export async function 身分証画像の欄を読む(page: Page): Promise<身分証画像の欄> {
  await page.locator('a[data-bs-target="#online_identification_detail"]').click({ timeout: 30_000 });
  const pop = page.locator("#online_identification_detail");
  await pop.waitFor({ state: "visible", timeout: 30_000 });
  await page.waitForTimeout(3_000);
  const imgs = pop.locator("img.expand-image");
  const text = (await pop.textContent()) ?? "";
  return {
    枠の数: 4,
    画像の数: await imgs.count(),
    閲覧不可の数: (text.match(/閲覧不可/g) ?? []).length,
    登録データなしの数: (text.match(/登録データなし/g) ?? []).length,
    画像のURL: await imgs.evaluateAll((els) => els.map((e) => (e as HTMLImageElement).getAttribute("src") ?? "")),
  };
}

/** 身分証画像のアドレス（記録したもの）を直接開き、応答の状態を読む */
export async function 身分証画像のURLを開く(page: Page, src: string): Promise<{ 応答: number; 種別: string }> {
  const res = await page.goto(new URL(src, page.url()).toString(), { timeout: 60_000 });
  return { 応答: res?.status() ?? 0, 種別: res?.headers()["content-type"] ?? "" };
}

/** 管理画面からログアウトする（ログアウトのアドレスを開く） */
export async function 管理画面からログアウトする(page: Page): Promise<void> {
  await page.goto(adminUrl("/logout"), { timeout: 60_000 });
  await page.waitForLoadState("load");
}

/**
 * 権限管理の表で、分析・集計管理（権限グループ10）のチェックがどれも付いていない権限の名前（無ければ null）。
 * メンバー登録で選べる権限の名前と同じ。共有の権限の設定は読むだけで書き換えない。
 */
export async function 分析を許可していない権限(page: Page): Promise<string | null> {
  await page.goto(adminUrl("/setting/system/authority"));
  await page.waitForLoadState("load");
  return page.locator("#table-authority tbody tr").evaluateAll((rows) => {
    for (const r of rows) {
      const name = (r.querySelector("th:first-child")?.textContent ?? "").replace(/\s+/g, " ").trim();
      const boxes = Array.from(r.querySelectorAll('input.permission-checkbox[data-group-id="10"]')) as HTMLInputElement[];
      if (name && boxes.length > 0 && boxes.every((b) => !b.checked)) return name;
    }
    return null;
  });
}

/**
 * 分析・集計管理（権限グループ10）を許可していない権限が権限管理の表に無いとき、試験用の権限（決まった名前）を権限のマスターに新しく足し、
 * 権限管理の表でその権限の分析・集計管理のチェックをすべて外して保存する。既存の権限・その設定は書き換えない（M04-09・M06-04 の試験権限と同じ作り方）。
 * 済んでいれば何もしない。権限の名前を返す。
 */
export async function 分析を許可しない試験権限を用意する(page: Page, 権限名: string): Promise<string> {
  const { ensureAuthorityMasterRow } = await import("./m04_22_move_transfer_csv");
  await ensureAuthorityMasterRow(page, 権限名);
  await page.goto(adminUrl("/setting/system/authority"));
  await page.waitForLoadState("load");
  const row = page.locator("#table-authority tbody tr").filter({ has: page.locator("th:first-child", { hasText: 権限名 }) });
  await expect(row, `権限管理に権限「${権限名}」の行が1つ`).toHaveCount(1);
  const 付いている = await row.evaluate((tr) => Array.from(tr.querySelectorAll('input.permission-checkbox[data-group-id="10"]')).filter((b) => (b as HTMLInputElement).checked).length);
  if (付いている === 0) return 権限名;
  // 画面は同じ大分類の先頭にチェックが付いていると下位を「操作不可」にしたままにする。操作不可の印だけ外してチェックを外す
  await row.evaluate((tr) => {
    tr.querySelectorAll('input.permission-checkbox[data-group-id="10"]').forEach((b) => { const el = b as HTMLInputElement; el.classList.remove("locked"); el.checked = false; });
  });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }),
    page.locator('button[type="submit"][form="form1"]').click({ noWaitAfter: true }),
  ]);
  const 残り = await 分析を許可していない権限(page);
  if (!残り) throw new Error(`権限「${権限名}」の分析・集計管理のチェックを外して登録したが、権限管理の表に反映されていない`);
  return 権限名;
}
