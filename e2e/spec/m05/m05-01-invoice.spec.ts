/**
 * M05-01 受注情報検索 一覧 — 納品書印刷（英語）の印刷対象（2026-12-02 に足した 035）。正本: cases/M05-01_test_cases.tsv
 *
 * シードは seeds/m05-01-invoice.ts（画面で作った基の受注を DB で写した2受注。注文番号は実行ごとの接頭辞つきの値に読み替え、
 * 配送先の配送方法を、国外配送の区分が無いもの・あるものの既存の配送方法に DB で結びつけた）。
 * 納品書印刷（英語）は、選んだ受注の配送先を新しい窓（別の窓）へ送り、サーバーが描いた納品書の画面（HTML。PDF のファイルではない）を開く作り
 * （src/Eccube/Controller/Admin/Order/OrderController.php の bulkPrintDeliverySlip）。印刷対象は、開いた窓の納品書に載った注文番号で確かめる。
 */
import type { Page } from "@playwright/test";
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { OrderSearchPage } from "../../pages/admin/m05_01_order_search_k";
import { M0501_ADMIN, 注文番号の読み替え } from "../../seeds/m05-01";
import "../../seeds/m05-01-invoice";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** 正本の決め打ちの注文番号を、シードが作った値に読み替える（同じ値の注記は1回だけ） */
function 読み替える(): (正本: string) => string {
  const seen = new Set<string>();
  return (正本) => {
    const v = 注文番号の読み替え(正本);
    if (!seen.has(正本)) { seen.add(正本); note(`「${正本}」は、シードが作った値「${v}」に読み替えた（注文番号は11文字までなので、実行ごとの接頭辞つきの値にしている）`); }
    return v;
  };
}

caseTest("IT-M05-01-035", async ({ page, step, expected, 撮る画面を替える }) => {
  await loginAdmin(page, M0501_ADMIN);
  const p = new OrderSearchPage(page);
  const 号 = 読み替える();
  const jp = 号("M0501-INVOICE-035-JP");
  const en = 号("M0501-INVOICE-035-EN");
  let opened: Page | null = null;
  let 載った注文番号: string[] = [];
  await step(1, async () => { await p.open(); await p.orderNumber.fill(号("M0501-INVOICE-035")); });
  await step(2, async () => { await p.clickSearch(); });
  await step(3, async () => { await p.checkRow(jp); await p.checkRow(en); });
  await step(4, async () => {
    const w = page.waitForEvent("popup", { timeout: 60_000 });
    await p.bulkButton("納品書印刷（英語）").click({ noWaitAfter: true });
    opened = await w;
    // 画面のスクリプトは空の窓を開いてから、その窓へ選んだ受注を送る。送った先の納品書の画面になるまで待つ
    await opened.waitForURL(/\/order\/print\/delivery_slips\/en/, { waitUntil: "load", timeout: 120_000 });
    撮る画面を替える(opened); // 期待結果は開いた窓（納品書の画面）に赤枠・帯を付ける
    const 本文 = (await opened.locator("body").innerText({ timeout: 60_000 })) ?? "";
    載った注文番号 = [jp, en].filter((n) => 本文.includes(n));
    note(`開いた窓のアドレス: ${new URL(opened.url()).pathname}。納品書に載った注文番号: ${載った注文番号.join("、") || "なし"}`);
  });
  await expected(async () => {
    const w = opened as Page | null;
    expect(w !== null, "納品書印刷（英語）で別の窓が開いた").toBe(true);
    if (!w) return;
    await expect.soft(w, "開いた窓のアドレス（納品書印刷（英語））").toHaveURL(/\/order\/print\/delivery_slips\/en$/);
    await expect.soft(w.locator("body"), `国外配送の M0501-INVOICE-035-EN（${en}）が印刷対象として載る`).toContainText(en);
    expect.soft(載った注文番号, `国内配送の M0501-INVOICE-035-JP（${jp}）は印刷対象に載らない`).not.toContain(jp);
    expect.soft(載った注文番号, "印刷対象の注文番号（国外配送の EN だけ）").toEqual([en]);
  });
});
