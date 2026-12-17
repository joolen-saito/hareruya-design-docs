/**
 * M05-11 受注情報編集の、画面上部の受注情報（店舗・スマレジ取引ID・注文番号の欄のリンク）と受注データ更新履歴の表（2026-12-01）。
 * セレクタはここだけに書く。
 */
import { Locator, Page } from "@playwright/test";

/** 画面上部の受注情報の、見出し（title）の行の値の欄 */
function 欄(page: Page, 見出し: string): Locator {
  return page.locator(`div.row:has(> div.col-3[title="${見出し}"]) > div.col`).first();
}

export async function 受注情報の欄の文(page: Page, 見出し: "店舗" | "スマレジ取引ID" | "注文者"): Promise<string> {
  const c = 欄(page, 見出し);
  if ((await c.count()) === 0) return "";
  return ((await c.textContent()) ?? "").replace(/\s+/g, " ").trim();
}

/** 注文番号の欄の中のリンク（文字と href） */
export async function 注文番号の欄のリンク(page: Page): Promise<{ 文字: string; href: string }[]> {
  const cell = page.locator("div.row:has(.order-history-order-no-link, .order-history-inert) > div.col")
    .filter({ has: page.locator(".order-history-order-no-link, .order-history-inert") }).first();
  return cell.locator("a").evaluateAll((as) => as.map((a) => ({ 文字: (a.textContent ?? "").trim(), href: (a as HTMLAnchorElement).href })));
}

/** 注文番号の欄の中の、文字が 注文番号 のリンク */
export function 注文番号の欄のリンクの要素(page: Page, 注文番号: string): Locator {
  return page.locator("div.row:has(.order-history-order-no-link, .order-history-inert) > div.col a").filter({ hasText: new RegExp(`^\\s*${注文番号.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }).first();
}

/** 受注データ更新履歴の表の行（変更日時・変更のリンクの文字・更新者） */
export async function 更新履歴の表(page: Page): Promise<{ 変更日時: string; 変更: string; 更新者: string }[]> {
  return page.locator("#orderEditHistory tbody tr").evaluateAll((trs) => trs.map((tr) => {
    const td = Array.from(tr.querySelectorAll("td")).map((x) => (x.textContent ?? "").replace(/\s+/g, " ").trim());
    return { 変更日時: td[0] ?? "", 変更: td[1] ?? "", 更新者: td[2] ?? "" };
  }));
}

/** 受注データ更新履歴の欄（折りたたみ）が画面にあるか */
export function 更新履歴の欄(page: Page): Locator { return page.locator("#orderEditHistory").first(); }
