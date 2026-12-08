/**
 * M03-30 のスマレジ連携のシードで使う、商品規格登録編集画面の操作（スマレジ連携フラグ・部門・スマレジ商品コード）。
 * pages/admin/m03_30_products.ts は、スマレジ連携フラグが「連携しない」でないと止まる作りなので、連携するほうはここに置く。
 */
import { expect, Page } from "@playwright/test";
import { chooseByLabel, expectSaved } from "./common";
import { displayedClassId, Issue } from "./m03_30_products";

/** 正本の「部門=ショーケース」に当たる、開発環境の部門 */
export const ショーケースの部門 = "ショーケースシングル";

export type 新規の規格 = {
  言語: string; 状態: string; 商品コード: string; 基準価格: string; 販売価格: string; 買取価格: string;
  /** 連携するときは部門（ショーケース）を選ぶ。連携しないときは部門を選択肢の先頭にする */
  連携する: boolean;
  /** 高額商品コード（渡されたときだけ入力する。M03-32） */
  高額商品コード?: string;
};

async function 連携フラグを選ぶ(page: Page, 連携する: boolean, what: string): Promise<void> {
  const radio = page.locator(`form#form input[name="admin_product_class[smaregi_alignment_flg]"][value="${連携する ? "1" : "0"}"]`);
  await expect(radio, `${what}: スマレジ連携フラグの選択肢（${連携する ? "連携する" : "連携しない"}）`).toHaveCount(1);
  await radio.check();
}

async function 部門を選ぶ(page: Page, 連携する: boolean, what: string, onIssue: Issue): Promise<void> {
  const section = page.locator("form#form #admin_product_class_Section");
  if (連携する) {
    await chooseByLabel(section, ショーケースの部門);
    onIssue(`${what}: 部門「ショーケース」は、開発環境の部門「${ショーケースの部門}」を選んだ（開発環境に「ショーケース」だけの部門は無い）`);
    return;
  }
  if (await section.inputValue()) return;
  const first = await section.locator("option").evaluateAll((nodes) => nodes
    .map((n) => ({ value: (n as HTMLOptionElement).value, label: (n.textContent ?? "").trim() })).find((o) => o.value !== ""));
  if (!first) throw new Error(`${what}: 部門に選べる値が無い`);
  await section.selectOption(first.value);
  onIssue(`${what}: 部門は選択肢の先頭の「${first.label}」を選んだ（正本: 任意の部門）`);
}

async function 登録を押す(page: Page, what: string, onIssue: Issue): Promise<void> {
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 180_000 }), page.getByRole("button", { name: "商品規格を登録", exact: true }).click()]);
  for (const w of await expectSaved(page, `${what}: 商品規格の登録`)) onIssue(`${what}: 警告「${w}」`);
}

/** 商品規格登録編集画面（開いた状態）に表示されたスマレジ商品コード（空なら空） */
export async function 表示されたスマレジ商品コード(page: Page): Promise<string> {
  return (await page.locator("form#form #admin_product_class_smaregi_product_code").inputValue()).trim();
}

/**
 * 商品規格一覧（開いた状態）の「新規作成」で規格を登録する。連携するときは、スマレジ連携フラグに「連携する」・部門にショーケースを入れる
 * （保存のときにアプリがスマレジの試験環境へ商品を登録する）。登録後の商品規格登録編集画面に表示された商品規格IDとスマレジ商品コードを返す。
 */
export async function 規格を新規登録する(page: Page, productId: string, v: 新規の規格, what: string, onIssue: Issue): Promise<{ 商品規格ID: string; スマレジ商品コード: string }> {
  const create = page.locator('#ex-product_class-header a[href$="/new"]');
  await expect(create, `${what}: 商品規格一覧の「新規作成」`).toHaveCount(1);
  await Promise.all([page.waitForURL(new RegExp(`/product/product/class/${productId}/new$`)), create.click()]);
  await page.waitForLoadState("load");
  const form = page.locator("form#form");
  await expect(form, `${what}: 商品規格登録編集画面（新規）`).toBeVisible();
  await chooseByLabel(form.locator("#admin_product_class_Language"), v.言語);
  await chooseByLabel(form.locator("#admin_product_class_CardCondition"), v.状態);
  await form.locator("#admin_product_class_code").fill(v.商品コード);
  await form.locator("#admin_product_class_standard_price").fill(v.基準価格);
  await form.locator("#admin_product_class_price02").fill(v.販売価格);
  await form.locator("#admin_product_class_buy_price").fill(v.買取価格);
  if (v.高額商品コード !== undefined) await form.locator("#admin_product_class_high_price_code").fill(v.高額商品コード);
  if (!(await form.locator("#admin_product_class_sale_type").inputValue())) throw new Error(`${what}: 販売種別が未選択（正本に指定が無く補えない）`);
  await 部門を選ぶ(page, v.連携する, what, onIssue);
  await chooseByLabel(form.locator("#admin_product_class_Status"), "公開");
  await 連携フラグを選ぶ(page, v.連携する, what);
  await 登録を押す(page, what, onIssue);
  await expect(page, `${what}: 登録後は商品規格登録編集画面`).toHaveURL(new RegExp(`/product/product/class/${productId}/edit/\\d+$`));
  const id = await displayedClassId(page);
  await expect(form.locator("#admin_product_class_code"), `${what}: 登録後の商品コード`).toHaveValue(v.商品コード);
  await expect(form.locator("#admin_product_class_CardCondition option:checked"), `${what}: 登録後の状態`).toHaveText(new RegExp(`^\\s*${v.状態}\\s*$`));
  return { 商品規格ID: id, スマレジ商品コード: await 表示されたスマレジ商品コード(page) };
}

/**
 * 商品規格登録編集画面（開いた状態）で、スマレジ連携フラグを「連携する」・部門をショーケースにして登録する。
 * グッズ商品（カード指定なし）はスマレジ商品コードを自動で振らないので、コードを渡されたときは入力する。
 * 登録後に表示されたスマレジ商品コードを返す。
 */
export async function 連携するにして登録する(page: Page, a: { 商品コード?: string }, what: string, onIssue: Issue): Promise<string> {
  const form = page.locator("form#form");
  if (a.商品コード !== undefined) await form.locator("#admin_product_class_smaregi_product_code").fill(a.商品コード);
  await 部門を選ぶ(page, true, what, onIssue);
  await 連携フラグを選ぶ(page, true, what);
  await 登録を押す(page, what, onIssue);
  return 表示されたスマレジ商品コード(page);
}
