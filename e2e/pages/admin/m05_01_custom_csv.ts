/**
 * M05-01 の受注一覧カスタムCSV（種別3）・受注詳細カスタムCSV（種別4）の設定を、画面で作る・消す部品。セレクタ・アドレスはここだけに書く。
 * 設定は共有の設定（全員の一覧に出る）なので、ケースが実行の印つきの名前で足し、ケースの最後に消す。既存の設定は書き換えない。
 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectSaved } from "./common";

export type カスタムCSVの種別 = 3 | 4;

const labelsOf = (page: Page, id: string) => page.locator(`#${id} option`).evaluateAll((os) => os.map((o) => ({ value: (o as HTMLOptionElement).value, label: (o.textContent ?? "").trim() })));

/** カスタムCSV出力設定を新規作成する（項目は渡した順に出力する側へ移す）。登録後のアドレスの末尾の定義IDを返す */
export async function カスタムCSV設定を作る(page: Page, 種別: カスタムCSVの種別, 定義名: string, 項目: string[], what: string): Promise<string> {
  page.setDefaultTimeout(60_000);
  const res = await page.goto(adminUrl(`/setting/shop/custom_csv/${種別}`));
  await page.waitForLoadState("load");
  expect(res?.status() ?? 0, `${what}: カスタムCSV出力設定の応答`).toBeLessThan(400);
  await expect(page.locator("#csv-form"), `${what}: カスタムCSV出力設定画面`).toBeVisible();
  await page.locator('[name="admin_custom_csv[name]"]').fill(定義名);
  const notOut = await labelsOf(page, "csv-not-output");
  const used = new Set<string>();
  const values: string[] = [];
  for (const label of 項目) {
    const hit = notOut.find((o) => o.label === label && !used.has(o.value));
    if (!hit) throw new Error(`${what}: カスタムCSV出力設定の「CSV出力しない項目」に「${label}」が無い（ある項目: ${notOut.map((o) => o.label).join("、")}）`);
    used.add(hit.value);
    values.push(hit.value);
  }
  for (const v of values) {
    await page.locator("#csv-not-output").selectOption(v);
    await page.locator("#add").click();
  }
  const out = (await labelsOf(page, "csv-output")).map((o) => o.label);
  if (JSON.stringify(out) !== JSON.stringify(項目)) throw new Error(`${what}: 「CSV出力する項目」の並びが指定と違う（画面: ${out.join("、")}）`);
  await Promise.all([page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }), page.locator('#csv-form button[type="submit"]').click({ noWaitAfter: true })]);
  await page.waitForLoadState("load");
  await expectSaved(page, `${what}: カスタムCSV出力設定の登録`);
  const m = /\/custom_csv\/\d+\/(\d+)\/?$/.exec(new URL(page.url()).pathname);
  if (!m) throw new Error(`${what}: 登録後のアドレスの末尾に定義IDが無い（${page.url()}）`);
  return m[1];
}

/** 作ったカスタムCSV出力設定を、設定の画面の「削除」で消す（確認のモーダルの「削除」を押す） */
export async function カスタムCSV設定を消す(page: Page, 種別: カスタムCSVの種別, 定義ID: string, what: string): Promise<void> {
  page.setDefaultTimeout(60_000);
  await page.goto(adminUrl(`/setting/shop/custom_csv/${種別}/${定義ID}`));
  await page.waitForLoadState("load");
  const del = page.locator('button[data-bs-target="#DeleteModal"]');
  await expect(del, `${what}: 定義 ${定義ID} の「削除」ボタン`).toBeVisible();
  await del.click();
  const modal = page.locator("#DeleteModal");
  await expect(modal, `${what}: 削除の確認`).toBeVisible();
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }),
    modal.locator('a[data-method="delete"]').click({ noWaitAfter: true }),
  ]);
  await page.waitForLoadState("load");
}
