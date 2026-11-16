/** M03-01 の検索参照マスタを管理画面だけで用意する。 */
import { expect, Locator, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectSaved } from "./common";

type Issue = (message: string) => void;

const singleRow = async (rows: Locator, what: string) => {
  const count = await rows.count();
  if (count !== 1) throw new Error(`${what} が ${count} 件ある（1件のはず）`);
  return rows.first();
};

/**
 * 正本の「グッズ（サプライ・グッズ）」として扱うカテゴリの番号。アプリの Category::GOODS_ID（グッズ商品CSVが親として決め打ちする番号）と同じ。
 * 依頼者の決定（2026-11-10「決め打ちで良いが、開発環境に登録されているカテゴリを使って」）による。
 * 番号2の名前と、その下のカテゴリは、開発環境に登録されているものをそのまま使う（名前では探さない。開発環境の2番は「スタンダード」など）。
 */
export const GOODS_ROOT_CATEGORY_ID = "2";

/** 正本の「グッズ」＝最上位のカテゴリ番号2の行（表示「ID:2 <名前> (<件数>)」）。予約側・同名の下位カテゴリは除く。 */
export function goodsRootCategoryLink(page: Page): Locator {
  return page.locator("#ex-secondaryCol .c-directoryTree > ul > li > span > a")
    .filter({ hasText: new RegExp(`^ID:${GOODS_ROOT_CATEGORY_ID}\\s+.+\\s+\\(\\d+\\)$`) });
}

/** 番号2のカテゴリの画面上の名前（表示「ID:2 <名前> (<件数>)」から読む）。開発環境ごとに違う。 */
export async function readGoodsRootCategoryName(page: Page): Promise<string> {
  await page.goto(adminUrl("/product/category"));
  const link = goodsRootCategoryLink(page);
  await expect(link, `最上位にカテゴリ番号${GOODS_ROOT_CATEGORY_ID}が1件ある`).toHaveCount(1);
  const text = ((await link.innerText()) ?? "").replace(/\s+/g, " ").trim();
  const m = new RegExp(`^ID:${GOODS_ROOT_CATEGORY_ID} (.+) \\(\\d+\\)$`).exec(text);
  if (!m) throw new Error(`カテゴリ番号${GOODS_ROOT_CATEGORY_ID}の行から名前を読めない: ${text}`);
  return m[1];
}

/** 番号2のカテゴリの画面に移ったことの確かめ（パンくずの最後が、その行で読んだ名前） */
export async function expectOnGoodsRootCategoryPage(page: Page, name: string): Promise<void> {
  // 開発環境の画面は、パンくずの最後の項目に aria-current="page" が付いていない作り（2026-11-16 IT-F01-02-038: 画面にはパンくず「すべてのカテゴリ > スタンダード」が出ていたのに、
  // aria-current で探して「見つからない」と止まった）。印に頼らず、パンくずの最後のリンクで確かめる
  await expect(page.locator('nav[aria-label="breadcrumb"] li.breadcrumb-item a').last(),
    `グッズのカテゴリ（番号${GOODS_ROOT_CATEGORY_ID}・名前: ${name}）の画面に移動した`).toHaveText(name);
}

/** グッズ直下のカテゴリをあれば照合、無ければ「子カテゴリ作成」で登録する。 */
export async function ensureGoodsChildCategory(page: Page, nameJp: string, nameEn: string, issue: Issue): Promise<string> {
  await page.goto(adminUrl("/product/category"));
  const goods = await singleRow(
    goodsRootCategoryLink(page),
    `グッズ親カテゴリ（番号${GOODS_ROOT_CATEGORY_ID}）`,
  );
  const goodsName = /^ID:\d+\s+(.+)\s+\(\d+\)$/.exec(((await goods.innerText()) ?? "").replace(/\s+/g, " ").trim())?.[1];
  if (!goodsName) throw new Error("グッズ親カテゴリの名前を画面から読めない");
  await goods.click();
  await expectOnGoodsRootCategoryPage(page, goodsName);
  await expect(page.locator("#admin_category_name"), "子カテゴリ作成欄が表示された").toBeVisible();
  const rows = page.locator('li[id^="ex-category-"]').filter({ has: page.getByRole("link", { name: nameJp, exact: true }) });
  if (await rows.count() === 0) {
    await page.locator("#admin_category_name").fill(nameJp);
    await page.locator("#admin_category_category_name_en").fill(nameEn);
    await page.locator('button[form="admin_category_form"]').click();
    for (const warning of await expectSaved(page, `カテゴリ「${nameJp}」の登録`)) issue(warning);
  }
  const row = await singleRow(rows, `グッズ直下のカテゴリ「${nameJp}」`);
  await expect(row.getByRole("link", { name: nameEn, exact: true })).toBeVisible();
  const id = await row.getAttribute("data-id");
  if (!id || !/^\d+$/.test(id)) throw new Error(`カテゴリ「${nameJp}」の採番IDを画面から読めない`);
  return id;
}

/** 商品検索画面のエキスパンション候補から、同名カードセットのIDを読む。 */
async function findCardsetId(page: Page, nameJp: string): Promise<string | null> {
  await page.goto(adminUrl("/product"));
  const matches = await page.locator("#admin_search_product_cardset option").evaluateAll((options, name) => options
    .map((option) => option as HTMLOptionElement)
    .filter((option) => option.textContent?.trim() === name)
    .map((option) => option.value), nameJp);
  if (matches.length > 1) throw new Error(`カードセット「${nameJp}」が複数あり、再利用対象を決められない`);
  return matches[0] ?? null;
}

/** カードセットをあれば内容照合、無ければ画面登録する。 */
export async function ensureCardset(page: Page, nameJp: string, nameEn: string, code: string, issue: Issue): Promise<string> {
  let id = await findCardsetId(page, nameJp);
  if (id === null) {
    await page.goto(adminUrl("/cardset/new"));
    await page.locator("#admin_cardset_nameJp").fill(nameJp);
    await page.locator("#admin_cardset_nameEn").fill(nameEn);
    await page.locator("#admin_cardset_code").fill(code);
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tokyo", year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(new Date());
    const part = (type: string) => parts.find((value) => value.type === type)?.value ?? "";
    const year = part("year");
    const month = part("month");
    const day = part("day");
    const today = `${year}-${month}-${day}`;
    const singleDate = page.locator('input[name="admin_cardset[releaseDate]"]');
    if (await singleDate.count()) {
      await singleDate.fill(today);
    } else {
      await page.locator('[name="admin_cardset[releaseDate][year]"]').selectOption(year);
      await page.locator('[name="admin_cardset[releaseDate][month]"]').selectOption(String(Number(month)));
      await page.locator('[name="admin_cardset[releaseDate][day]"]').selectOption(String(Number(day)));
    }
    await page.getByRole("button", { name: "登録", exact: true }).click();
    for (const warning of await expectSaved(page, `カードセット「${nameJp}」の登録`)) issue(warning);
    const match = /\/cardset\/(\d+)\/edit/.exec(page.url());
    if (!match) throw new Error(`カードセット「${nameJp}」の登録後URLから採番IDを読めない`);
    id = match[1];
  } else {
    await page.goto(adminUrl(`/cardset/${id}/edit`));
    await expect(page.locator("#admin_cardset_nameJp")).toHaveValue(nameJp);
    await expect(page.locator("#admin_cardset_nameEn")).toHaveValue(nameEn);
    await expect(page.locator("#admin_cardset_code")).toHaveValue(code);
    const singleDate = page.locator('input[name="admin_cardset[releaseDate]"]');
    if (await singleDate.count()) {
      expect(await singleDate.inputValue(), `カードセット「${nameJp}」のリリース日`).not.toBe("");
    } else {
      for (const part of ["year", "month", "day"])
        expect(await page.locator(`[name="admin_cardset[releaseDate][${part}]"]`).inputValue(), `カードセット「${nameJp}」のリリース日${part}`).not.toBe("");
    }
  }
  return id;
}

/** 部門をあれば内容照合、無ければ他部門と重ならない数値コードで画面登録する。 */
export async function ensureProductSection(page: Page, name: string, issue: Issue): Promise<string> {
  await page.goto(adminUrl("/product/section"));
  const sectionRows = () => page.locator("table tbody tr")
    .filter({ has: page.getByRole("link", { name, exact: true }) });
  if (await sectionRows().count() === 0) {
    const codes = await page.locator("table tbody tr td:nth-child(3)").allInnerTexts();
    const used = new Set(codes.map((code) => code.trim()));
    let code = 90301001;
    while (used.has(String(code))) code++;
    await page.locator('#form_section input[name$="[name]"]').fill(name);
    await page.locator('#form_section input[name$="[code]"]').fill(String(code));
    await page.locator('#form_section select[name$="[tax_free_division]"]').selectOption("0");
    await page.locator('button[form="form_section"]').click();
    for (const warning of await expectSaved(page, `部門「${name}」の登録`)) issue(warning);
  }
  const row = await singleRow(sectionRows(), `部門「${name}」`);
  await expect(row.locator("td:nth-child(4)")).toContainText("対象外");
  const id = (await row.locator("td:first-child a").innerText()).trim();
  if (!/^\d+$/.test(id)) throw new Error(`部門「${name}」の採番IDを画面から読めない`);
  return id;
}

/** 正本の「M03カテゴリ」「M03セット」に一致する候補は指定の2件だけ。 */
export async function expectReadMasterScope(page: Page): Promise<void> {
  await page.goto(adminUrl("/product"));
  for (const [field, prefix, wanted] of [
    ["category_id", "M03カテゴリ", ["M03カテゴリA", "M03カテゴリB"]],
    ["cardset", "M03セット", ["M03セットA", "M03セットB"]],
  ] as const) {
    const matches = await page.locator(`#admin_search_product_${field} option`).evaluateAll((options, name) => options
      .map((option) => option.textContent?.trim() ?? "")
      .filter((label) => label.includes(name))
      .sort(), prefix);
    expect(matches, `${prefix} の検索候補は正本指定の2件だけ`).toEqual([...wanted].sort());
  }
}
