/**
 * B02-07 週間在庫履歴更新バッチの確かめで使う画面操作（セレクタはここにだけ書く）。
 * - 在庫リコメンドCSV（008・018）: 正本の「在庫リコメンド画面で支店選択・在庫リコメンドにチェック・移動平均集計期間を空欄で CSVダウンロード」は、
 *   新しいアプリの在庫検索一覧の「在庫リコメンドCSV出力」（直前の検索条件で出力する。M04-16 と同じ）で行う。
 * - バッチの実行の記録・DB の読み取りを、エビデンスの画面として出す（アプリの画面ではないことを見出しに書く）。
 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { StockListPage } from "./stock_edit";

/**
 * 在庫検索一覧で、店舗の欄を1店だけにし、コードに商品コードを入れて「検索」を押す（在庫区分は絞らない）。
 * 店舗の欄は select2 の候補の一覧を開かず、元の選択欄の値を変えて change を送る（2026-12-03 の回で、開いた一覧が「検索」を覆い押せなかった。
 * StockListPage.searchByProductCode・lib/required_stores.ts と同じやり方）。
 */
export async function 店舗とコードで在庫を検索する(page: Page, v: { 店名: string; 商品コード: string }): Promise<void> {
  const list = new StockListPage(page);
  const res = await page.goto(adminUrl("/product/stock"));
  expect(res?.status(), "在庫検索一覧の応答").toBe(200);
  await expect(list.form, "在庫検索一覧の検索欄").toBeVisible();
  await list.form.locator("#admin_search_stock_list_product_code").fill(v.商品コード);
  const select = list.form.locator("#admin_search_stock_list_base_info");
  const 合った = await select.evaluate((el, 店名) => {
    const s = el as HTMLSelectElement;
    const hit = [...s.options].filter((o) => (o.textContent ?? "").trim() === 店名);
    if (hit.length !== 1) return hit.length;
    for (const o of [...s.options]) o.selected = o === hit[0];
    s.dispatchEvent(new Event("change", { bubbles: true }));
    const w = window as unknown as { jQuery?: (e: Element) => { trigger: (n: string) => void } };
    w.jQuery?.(s).trigger("change");
    return 1;
  }, v.店名);
  expect(合った, `店舗の欄に「${v.店名}」の選択肢が1件`).toBe(1);
  const chosen = await select.evaluate((n) => Array.from((n as HTMLSelectElement).selectedOptions).map((o) => o.textContent?.trim() ?? ""));
  expect(chosen, "店舗の欄に選んだもの").toEqual([v.店名]);
  await expect(page.locator(".select2-container--open .select2-results"), "店舗の候補の一覧は閉じている").toHaveCount(0);
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }),
    list.form.locator('button[type="submit"]').first().click({ noWaitAfter: true }),
  ]);
  await expect(list.form, "検索後の在庫検索一覧").toBeVisible();
}

const エスケープ = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** 読み取った内容（バッチの実行の記録・DB の行）を、エビデンスの画面として出す */
export async function 読み取った内容を出す(page: Page, 題: string, 説明: string, 表: { 見出し: string[]; 行: (string | number)[][] }[], 本文 = ""): Promise<void> {
  const tables = 表.map((t) => `<table border="1" cellpadding="4" style="border-collapse:collapse;margin:8px 0;font-size:13px">
    <tr>${t.見出し.map((h) => `<th style="background:#eee">${エスケープ(h)}</th>`).join("")}</tr>
    ${t.行.map((r) => `<tr>${r.map((c) => `<td>${エスケープ(String(c))}</td>`).join("")}</tr>`).join("")}</table>`).join("");
  await page.setContent(`<!doctype html><html lang="ja"><head><meta charset="utf-8"><title>${エスケープ(題)}</title></head>
    <body style="font-family:sans-serif;padding:16px"><h2 style="color:#c00">${エスケープ(題)}（試験が読み取った内容。アプリの画面ではない）</h2>
    <p>${エスケープ(説明)}</p>${tables}${本文 ? `<pre style="white-space:pre-wrap;font-size:12px;border:1px solid #ccc;padding:8px">${エスケープ(本文)}</pre>` : ""}</body></html>`);
}
