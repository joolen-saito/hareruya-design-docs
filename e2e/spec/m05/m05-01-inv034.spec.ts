/**
 * M05-01 受注情報検索 一覧(検索結果) の 034（納品書印刷（日本語）は国外配送の受注を対象にしない）。正本: cases/M05-01_test_cases.tsv
 *
 * 2026-12-02 に足した（依頼者の方針「E2E の印つきの行への DB の直接の書き込みは実装してよい」）。受注の組は seeds/m05-01-inv034.ts が DB で写して作る。
 * 注文番号の「M0501-INVOICE-034」は、シードが作った実行ごとの接頭辞（11文字までの列に入る値）に読み替える（m05-01-db.spec.ts と同じ）。
 * 納品書は新しい窓の HTML（@admin/ShippingStandby/delivery_slips.ja.twig）で、M05-09 の部品（pages/admin/m05_09_delivery_slips.ts）で読む。
 */
import type { Page } from "@playwright/test";
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { SlipOrderListPage, 納品書のページ, 納品書を読む } from "../../pages/admin/m05_09_delivery_slips";
import { 受注ID } from "../../db/m05_01_order_write";
import { 受注の国外配送区分 } from "../../db/m05_01_inv034";
import { M0501_ADMIN, 注文番号の読み替え } from "../../seeds/m05-01";
import "../../seeds/m05-01-db";
import "../../seeds/m05-01-x";
import "../../seeds/m05-01-inv034";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M05-01-034", async ({ page, step, expected }) => {
  await loginAdmin(page, M0501_ADMIN);
  const l = new SlipOrderListPage(page);
  const 先頭 = 注文番号の読み替え("M0501-INVOICE-034");
  const JP = 注文番号の読み替え("M0501-INVOICE-034-JP");
  const EN = 注文番号の読み替え("M0501-INVOICE-034-EN");
  note(`注文番号「M0501-INVOICE-034」は、シードが作った値「${先頭}」に読み替えた（注文番号は11文字までなので、実行ごとの接頭辞つきの値にしている）。` +
    `M0501-INVOICE-034-JP は「${JP}」、M0501-INVOICE-034-EN は「${EN}」`);
  const 区分 = { JP: 受注の国外配送区分(受注ID(JP)), EN: 受注の国外配送区分(受注ID(EN)) };
  note(`配送先の配送方法の国外配送区分（DBで確かめた）: ${JP} → ${区分.JP.map((a) => (a ? "あり" : "なし")).join("・") || "配送先なし"}、${EN} → ${区分.EN.map((a) => (a ? "あり" : "なし")).join("・") || "配送先なし"}`);
  let popup!: Page;
  let pages: 納品書のページ[] = [];
  await step(1, async () => { await l.open(); await l.orderNumber.fill(先頭); });
  await step(2, async () => {
    await l.clickSearch();
    note(`検索結果の注文番号: ${(await l.結果の注文番号()).join("・") || "なし"}`);
  });
  await step(3, async () => { await l.受注を選ぶ(JP); await l.受注を選ぶ(EN); });
  await step(4, async () => {
    popup = await l.納品書印刷を押す();
    pages = await 納品書を読む(popup);
    note(`納品書の注文番号（ページごと）: ${pages.map((p) => `${p.注文番号}(${p.ページ})`).join("・") || "なし"}`);
  });
  await expected(async () => {
    expect.soft(popup.url(), "納品書印刷（日本語）の窓が開いた").toMatch(/\/order\/print\/delivery_slips\/ja/);
    expect.soft([...new Set(pages.map((p) => p.注文番号))], `納品書の対象の注文番号（国外配送でない ${JP} だけ）`).toEqual([JP]);
    expect.soft(pages.some((p) => p.注文番号 === EN), `国外配送の ${EN} は印刷の対象にならない`).toBe(false);
  });
});
