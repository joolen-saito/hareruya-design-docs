/**
 * 在庫編集承認一覧の共通の補助（承認の前の入力チェックの回避・全件を1ページに出す）。
 *
 * 2026-11-25 の調べ:
 * - 「承認の確認」のモーダルが出ない: 一括承認・行のリンクは、モーダルを開く前に検索欄（店舗が必須）の入力チェックを通す。
 *   検索欄の店舗が空のままだとチェックで止まり、モーダルは開かない（承認する行の番号だけがモーダルの属性に入る）。
 * - 今回の行が一覧に出ない: 一覧は「未承認が上・登録日の古い順」で、開発環境の本店には未承認の行が千件を超えて溜まっている。
 *   1ページの件数は、アプリのマスタにある値（10・50・100・300・500・1000・2000・10000・12000）以外は無視され、前の件数のまま開く。
 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";

/**
 * 承認のモーダルを開く前に、検索欄の入力チェックを通る状態にする。検索欄の店舗が空なら、選択肢の先頭を画面上で選ぶだけにする
 * （検索はしない。行の選択・一覧の表示は変わらない）。直したときはその旨の文を返す。直せない入力エラーは投げる。
 */
export async function ensureApprovalSearchFormValid(page: Page): Promise<string | null> {
  const r = await page.evaluate(() => {
    const form = document.querySelector("form#form_search_stock_approval_list") as HTMLFormElement | null;
    if (!form || form.checkValidity()) return { ok: true, fixed: false, rest: 0 };
    let fixed = false;
    const shop = document.querySelector("#admin_search_stock_approval_list_base_info") as HTMLSelectElement | null;
    if (shop && !shop.disabled && shop.selectedOptions.length === 0) {
      const first = Array.from(shop.options).find((o) => o.value);
      if (first) {
        first.selected = true;
        shop.dispatchEvent(new Event("change", { bubbles: true }));
        fixed = true;
      }
    }
    const rest = Array.from(form.elements).filter((e) => (e as HTMLInputElement).willValidate && !(e as HTMLInputElement).checkValidity()).length;
    return { ok: rest === 0, fixed, rest };
  });
  if (!r.ok) throw new Error(`在庫編集承認一覧の検索欄に入力チェックで通らない欄が ${r.rest} 件あり、承認の確認のモーダルが開かない`);
  return r.fixed ? "在庫編集承認一覧の検索欄の店舗が空で承認の確認のモーダルが開かないため、店舗の先頭の候補を画面上で選んでから承認した（検索はしていない）" : null;
}

/**
 * 検索結果の全行を1ページに出す。1ページの件数のプルダウンから、該当件数以上で最小の件数（無ければ最大の件数）を選んで開き直す。
 * 最大でも収まらないときは、登録日の古い順の最後のページ（今回の行がある側）を開く。
 */
export async function showAllRows(page: Page): Promise<void> {
  const text = (await page.locator("form#form_search_stock_approval_list").innerText()).replace(/\s+/g, " ");
  const m = text.match(/検索結果：\s*([\d,]+)\s*件が該当しました/);
  if (!m) throw new Error("在庫編集承認一覧の検索結果の件数を読めない");
  const total = Number(m[1].replace(/,/g, ""));
  const values = await page.locator("#page_count_pulldown option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
  const choices = values.map((v) => ({ url: v, n: Number(v.match(/\/count\/(\d+)/)?.[1] ?? 0) })).filter((c) => c.n > 0).sort((a, b) => a.n - b.n);
  if (choices.length === 0) throw new Error("在庫編集承認一覧の1ページの件数の選択肢を読めない");
  const pick = choices.find((c) => c.n >= total) ?? choices[choices.length - 1];
  const lastPage = Math.max(1, Math.ceil(total / pick.n));
  const url = pick.url.replace(/\/page\/\d+\//, `/page/${lastPage}/`);
  const res = await page.goto(new URL(url, adminUrl("/")).toString(), { timeout: 180_000 });
  if (!res || !res.ok()) throw new Error(`在庫編集承認一覧を1ページ ${pick.n} 件で開けない（応答 ${res?.status() ?? "なし"}）`);
  await expect(page.locator("#form_search_stock_approval_list_update"), `在庫編集承認一覧の結果（1ページ ${pick.n} 件・全 ${total} 件）`).toBeVisible();
  await page.waitForLoadState("load");
}
