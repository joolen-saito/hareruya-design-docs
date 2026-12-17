/**
 * B05-03 の受注一覧から受注情報編集画面を開く部品。セレクタはここだけに書く。
 * pages/admin/m05_11_order_edit.ts の OrderEditPage.openByOrderNo は本店（店舗ID 1）の受注だけを引く作りなので、支店の受注は開けない。
 * ここでは、受注一覧の店舗の欄でその店舗だけを選び、注文番号で検索して、受注IDの行の編集を押す（画面の流れどおり。直接アドレスは開かない）。
 */
import { Locator, Page, expect } from "@playwright/test";
import { adminUrl } from "../../lib/session";

async function 詳細検索を開く(page: Page, l: Locator): Promise<void> {
  if (await l.isVisible()) return;
  await page.locator('button[data-bs-target="#searchDetail"]').first().click({ timeout: 20_000 });
  await expect(l, "詳細検索条件の欄").toBeVisible();
}

/** 受注ステータスの検索条件を全部選ぶ（既定ではキャンセル・引渡し済みの受注が一覧に出ない） */
async function 全ステータスを選ぶ(page: Page): Promise<void> {
  const box = page.locator("#admin_search_order_status");
  if ((await box.count()) === 0) return;
  await 詳細検索を開く(page, box);
  const boxes = box.locator('input[type="checkbox"]');
  for (let i = 0; i < (await boxes.count()); i++) {
    const cb = boxes.nth(i);
    if (await cb.isChecked()) continue;
    try {
      await cb.check({ timeout: 10_000 });
    } catch {
      const id = await cb.getAttribute("id");
      if (id) await box.locator(`label[for="${id}"]`).click({ timeout: 10_000 });
    }
    await expect(cb, "受注ステータスの検索条件の選択肢を選んだ").toBeChecked();
  }
}

/**
 * 受注一覧で、店舗の欄をその店舗だけにし、注文番号で検索して、受注IDの行の編集を押して受注情報編集画面を開く。
 * 一覧に出るまで間をあけて最大4回検索し直す（注文の直後は一覧に出るのが遅れることがある）。出なければ止める
 */
export async function 受注編集を受注IDで開く(page: Page, v: { 受注ID: string; 注文番号: string; 店名: string; what: string }): Promise<void> {
  const link = () => page.locator(`a.action-edit[href$="/order/${v.受注ID}/edit"]`);
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await page.waitForTimeout(15_000);
    await page.goto(adminUrl("/order"));
    await page.waitForLoadState("load");
    const form = page.locator("form#search_form");
    await expect(form, `${v.what}: 受注一覧の検索欄`).toBeVisible();
    const tenants = form.locator("#admin_search_order_tenants");
    if ((await tenants.count()) > 0) {
      const 選べた = await tenants.evaluate((node, shop) => {
        const s = node as HTMLSelectElement;
        const hit = Array.from(s.options).find((o) => (o.textContent ?? "").trim() === shop);
        if (!hit) return Array.from(s.options).map((o) => (o.textContent ?? "").trim()).join("、");
        for (const o of Array.from(s.options)) o.selected = o === hit;
        const w = window as unknown as { jQuery?: (e: Element) => { trigger: (ev: string) => void } };
        if (w.jQuery) w.jQuery(s).trigger("change"); else s.dispatchEvent(new Event("change", { bubbles: true }));
        return "";
      }, v.店名);
      if (選べた) throw new Error(`${v.what}: 受注一覧の店舗の欄に「${v.店名}」が無い（ある店舗: ${選べた}）`);
    }
    const noBox = form.locator("#admin_search_order_order_number");
    await 詳細検索を開く(page, noBox);
    await noBox.fill(v.注文番号);
    await 全ステータスを選ぶ(page);
    await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }), form.locator("#search_submit").click({ noWaitAfter: true })]);
    await page.waitForLoadState("load");
    if ((await link().count()) > 0) break;
  }
  await expect(link().first(), `${v.what}: 受注一覧に注文番号「${v.注文番号}」・受注ID ${v.受注ID} の行がある`).toBeVisible({ timeout: 10_000 });
  await Promise.all([page.waitForURL(new RegExp(`/order/${v.受注ID}/edit`), { timeout: 120_000 }), link().first().click({ noWaitAfter: true })]);
  await page.waitForLoadState("load");
  await expect(page.locator("a.order-history-order-no-link").first(), `${v.what}: 受注情報編集画面の注文番号`).toHaveText(new RegExp(`^\\s*${v.注文番号}\\s*$`), { timeout: 30_000 });
}
