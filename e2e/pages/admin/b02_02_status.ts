/**
 * B02-02 入荷通知キャンセルのシードで使う、商品・商品規格の公開ステータスの変更（管理画面の商品登録編集・商品規格登録編集）。
 * 商品の公開ステータスは「公開」「非公開」「廃止」のどれでも選べる（f01_01_shared.ts の 商品の公開状態を設定する は公開・非公開だけなので、廃止も選べる形で書いた）。
 * セレクタはここだけに書く。
 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { chooseByLabel, expectSaved } from "./common";
import { 規格の高額コードと公開を直す } from "./m03_10_x";

export type 公開ステータス = "公開" | "非公開" | "廃止";

/** 商品登録編集で、商品の公開ステータスだけを変えて「商品を登録」する。登録後の画面で、選ばれている値を確かめる */
export async function 商品の公開ステータスを変える(page: Page, 商品ID: string, 状態: 公開ステータス, what: string, onIssue: (m: string) => void): Promise<void> {
  const res = await page.goto(adminUrl(`/product/product/${商品ID}/edit`), { timeout: 60_000 });
  expect(res?.status() ?? 0, `${what}: 商品ID ${商品ID} の商品登録編集画面の応答`).toBeLessThan(400);
  await page.waitForLoadState("load");
  const form = page.locator("form#form1");
  await expect(form, `${what}: 商品ID ${商品ID} の商品登録編集`).toBeVisible();
  const status = form.locator('select[name="admin_product[Status]"]');
  await chooseByLabel(status, 状態);
  const discount = form.locator('select[name="admin_product[Discount]"]');
  if ((await discount.count()) === 1 && !(await discount.inputValue())) {
    const first = await discount.locator("option").evaluateAll((ns) => ns.map((n) => (n as HTMLOptionElement).value).find((v) => v !== ""));
    if (first) {
      await discount.selectOption(first);
      onIssue(`${what}: 商品ID ${商品ID} の割引率が空で登録できないので、選択肢の先頭を選んだ`);
    }
  }
  await Promise.all([
    page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }),
    form.locator("button[type=submit]").filter({ hasText: /^\s*商品を登録\s*$/ }).click({ timeout: 20_000, noWaitAfter: true }),
  ]);
  for (const w of await expectSaved(page, `${what}: 商品ID ${商品ID} を${状態}に`)) onIssue(w);
  if (状態 === "廃止") {
    // 廃止の商品の登録編集は、公開ステータスの選択と「商品を登録」を出さない（ee Product/product.twig の DISPLAY_ABOLISHED の分かれ）。
    // 出ていないことを確かめ、値はシードが DB で確かめる
    await expect(page.locator('form#form1 select[name="admin_product[Status]"]'), `${what}: 廃止にしたあとの商品登録編集に、公開ステータスの選択が出ない`).toHaveCount(0);
    await expect(page.locator("form#form1 button[type=submit]").filter({ hasText: /^\s*商品を登録\s*$/ }), `${what}: 廃止にしたあとの商品登録編集に「商品を登録」が出ない`).toHaveCount(0);
    onIssue(`${what}: 商品ID ${商品ID} を廃止にした。廃止の商品の登録編集には公開ステータスの選択と「商品を登録」が出ない（廃止の値は DB で確かめる）`);
    return;
  }
  await expect(page.locator('form#form1 select[name="admin_product[Status]"] option:checked'), `${what}: 登録後の商品の公開ステータス`).toHaveText(new RegExp(`^\\s*${状態}\\s*$`));
}

/** 商品規格登録編集で、商品規格の公開ステータスだけを変えて「商品規格を登録」する（スマレジ連携フラグが「連携しない」であることを確かめる） */
export async function 商品規格の公開ステータスを変える(page: Page, 商品ID: string, 商品規格ID: string, 状態: 公開ステータス, what: string, onIssue: (m: string) => void): Promise<void> {
  const res = await page.goto(adminUrl(`/product/product/class/${商品ID}/edit/${商品規格ID}`), { timeout: 60_000 });
  expect(res?.status() ?? 0, `${what}: 商品規格ID ${商品規格ID} の商品規格登録編集画面の応答`).toBeLessThan(400);
  await page.waitForLoadState("load");
  await 規格の高額コードと公開を直す(page, { 高額商品コード: null, 公開ステータス: 状態 }, what, onIssue);
}
