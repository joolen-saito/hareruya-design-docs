/**
 * B05-06 のシードで使う、管理画面の会員のポイント履歴追加（キャンペーン、特別対応）。注文番号・備考・ポイント発行日を指定して増減する。
 * セレクタはここだけに書く（注文番号を指定しない付与は pages/admin/f06_05_point.ts・m05_11_order_edit.ts）。
 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectSaved } from "./common";

const T = 20_000;

/** ポイント履歴追加（キャンペーン、特別対応）で、注文番号（空でもよい）・増減量・備考・ポイント発行日（YYYY-MM-DD）を入れて保存する。備考の選択肢に無いときは先頭の選択肢を選び、選んだ文字を返す */
export async function ポイント履歴を追加する(page: Page, 会員ID: string, v: { 注文番号: string; 増減量: number; 備考: string; 発行日: string }): Promise<{ 選んだ備考: string }> {
  await page.goto(adminUrl(`/customer/point/${会員ID}/select`));
  await page.waitForLoadState("load");
  const 付与 = page.locator("a.point-type-select").filter({ hasText: /キャンペーン/ }).first();
  await expect(付与, "「ポイント履歴追加（キャンペーン、特別対応）」の選択").toHaveCount(1, { timeout: T });
  await Promise.all([page.waitForURL(/\/customer\/point\/\d+\/granted/, { timeout: 120_000 }), 付与.click({ timeout: T, noWaitAfter: true })]);
  await page.waitForLoadState("load");
  if (v.注文番号) await page.locator("#admin_customer_point_orderNumber").fill(v.注文番号, { timeout: T });
  await page.locator("#admin_customer_point_pointChange").fill(String(v.増減量), { timeout: T });
  const note = page.locator("#admin_customer_point_note");
  const 選択肢 = (await note.locator("option").allTextContents()).map((s) => s.trim()).filter(Boolean);
  const 選ぶ = 選択肢.includes(v.備考) ? v.備考 : (選択肢.find((s) => !/選択/.test(s)) ?? 選択肢[0]);
  await note.selectOption({ label: 選ぶ }, { timeout: T });
  const d = page.locator("#admin_customer_point_issueDate");
  await d.fill(v.発行日, { timeout: T });
  await d.press("Escape").catch(() => undefined); // 日付の選び窓を閉じる
  await expect(d, "ポイント発行日").toHaveValue(v.発行日);
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 180_000 }),
    page.locator("form[name=customer_point_form] button[type=submit]").click({ timeout: T, noWaitAfter: true }),
  ]);
  await page.waitForLoadState("load");
  await expectSaved(page, "ポイント履歴の保存");
  return { 選んだ備考: 選ぶ };
}
