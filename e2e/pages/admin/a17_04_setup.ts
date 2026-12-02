/**
 * A17-04（商品詳細取得API）のシードが使う、管理画面の操作（2026-12-02）。セレクタはここ（と流用する部品）だけに書く。
 * グッズ商品CSV登録・商品と規格の読み取り・カード指定・入庫と承認は A02・A17-05 の部品を使う。ここには、A17-04 で要る
 * 「販売制限数・高額商品コード・状態別称つきの商品規格の追加」「商品説明・販売制限数・カテゴリつきの取込」「カードセット・カテゴリの用意」を置く。
 */
import { expect, Page } from "@playwright/test";
import { カテゴリの番号, カードセットの番号 } from "../../db/a17_04";
import { adminUrl } from "../../lib/session";
import { CategoryPage } from "./category";
import { chooseByLabel, expectSaved } from "./common";
import { downloadGoodsCsvTemplate } from "./m03_01_goods_csv";
import { registerGoodsCsv } from "./m03_01_goods_register";
import { readGoodsRootCategoryId, readLanguageIds } from "./m03_23_seed_products";
import { displayedClassId } from "./m03_30_products";
import { カードセットを登録する } from "./m14_08_cardset";
import { Issue, 取込の商品と規格を読む } from "./a17_05_setup";

export type 足す規格04 = {
  言語: "日本語" | "英語"; 状態: "NM" | "SP" | "MP" | "HP"; 商品コード: string; 価格: string;
  販売制限数?: string; 高額商品コード?: string; 状態別称?: string;
};

/**
 * 商品規格登録（新規）で商品規格を登録し、振られた商品規格IDを返す。販売種別は画面の既定・買取価格0・部門は選択肢の先頭・公開・スマレジ連携は「連携しない」。
 * 販売制限数・高額商品コード・状態別称は、指定したものだけ入れる。
 */
export async function 規格を足す04(page: Page, 商品ID: string, v: 足す規格04, what: string, issue: Issue): Promise<string> {
  await page.goto(adminUrl(`/product/product/class/${商品ID}/new`));
  await page.waitForLoadState("load");
  const form = page.locator("form#form");
  await expect(form, `${what}: 商品規格登録（新規）`).toBeVisible();
  await chooseByLabel(form.locator("#admin_product_class_Language"), v.言語);
  const cond = form.locator("#admin_product_class_CardCondition");
  const value = await cond.locator(`option[data-code="${v.状態}"]`).getAttribute("value");
  if (!value) throw new Error(`${what}: 状態「${v.状態}」の選択肢が無い`);
  await cond.selectOption(value);
  await form.locator("#admin_product_class_code").fill(v.商品コード);
  await form.locator("#admin_product_class_standard_price").fill(v.価格);
  await form.locator("#admin_product_class_price02").fill(v.価格);
  await form.locator("#admin_product_class_buy_price").fill("0");
  if (v.販売制限数 !== undefined) await form.locator("#admin_product_class_sale_limit").fill(v.販売制限数);
  if (v.高額商品コード !== undefined) await form.locator("#admin_product_class_high_price_code").fill(v.高額商品コード);
  if (v.状態別称 !== undefined) await form.locator("#admin_product_class_memo").fill(v.状態別称);
  if (!(await form.locator("#admin_product_class_sale_type").inputValue())) throw new Error(`${what}: 販売種別が未選択（正本は任意の種別）`);
  const section = form.locator("#admin_product_class_Section");
  if (!(await section.inputValue())) {
    const first = await section.locator("option").evaluateAll((ns) => ns.map((n) => (n as HTMLOptionElement).value).find((x) => x !== ""));
    if (!first) throw new Error(`${what}: 部門に選べる値が無い`);
    await section.selectOption(first);
  }
  await chooseByLabel(form.locator("#admin_product_class_Status"), "公開");
  const smaregi = form.locator('input[name="admin_product_class[smaregi_alignment_flg]"][value="0"]');
  if (await smaregi.count()) await smaregi.check();
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 120_000 }), form.getByRole("button", { name: "商品規格を登録", exact: true }).click({ noWaitAfter: true })]);
  for (const w of await expectSaved(page, `${what}: 商品規格を登録`)) issue(`${what}: 警告「${w}」`);
  const id = await displayedClassId(page);
  await expect(form.locator("#admin_product_class_code"), `${what}: 登録後の商品コード`).toHaveValue(v.商品コード);
  if (v.販売制限数 !== undefined) await expect(form.locator("#admin_product_class_sale_limit"), `${what}: 登録後の販売制限数`).toHaveValue(new RegExp(`^${v.販売制限数}(\\.0+)?$`));
  if (v.高額商品コード !== undefined) await expect(form.locator("#admin_product_class_high_price_code"), `${what}: 登録後の高額商品コード`).toHaveValue(v.高額商品コード);
  if (v.状態別称 !== undefined) await expect(form.locator("#admin_product_class_memo"), `${what}: 登録後の状態別称`).toHaveValue(v.状態別称);
  return id;
}

export type 取込の商品04 = {
  商品コード: string; 商品名日: string; 商品名英: string; 価格: string; 言語?: "日本語" | "英語"; 非公開?: boolean;
  商品説明日?: string; 販売制限数?: string; カテゴリID?: string;
};

/** グッズ商品CSV登録で1商品・1商品規格（状態 NM・在庫0）を取り込み、商品IDと商品規格IDを返す。各行共通の値は A17-05 と同じ */
export async function 商品を取り込む04(page: Page, seedId: string, v: 取込の商品04, issue: Issue): Promise<{ 商品ID: string; 規格ID: string }> {
  const categoryId = v.カテゴリID ?? await readGoodsRootCategoryId(page);
  const template = await downloadGoodsCsvTemplate(page);
  const zeros = Object.fromEntries(template.headers.filter((h) => h.includes("地域") || h.includes("スマレジ連携")).map((h) => [h, "0"]));
  const extra: Record<string, string> = {
    ...(v.言語 === "英語" ? { "言語(ID)": (await readLanguageIds(page)).英語 } : {}),
    ...(v.商品説明日 !== undefined ? { "商品説明(日)": v.商品説明日 } : {}),
    ...(v.販売制限数 !== undefined ? { "販売制限数": v.販売制限数 } : {}),
  };
  await registerGoodsCsv(page, {
    what: `${seedId} のグッズ商品CSV登録`, fileName: `${seedId.toLowerCase()}-${Date.now()}.csv`, categoryId,
    common: { "購入グループ名称": "通常商品", "買取価格": "0", "原価単価": "0", ...zeros },
    lines: [{ code: v.商品コード, nameJp: v.商品名日, nameEn: v.商品名英, productStatus: v.非公開 ? "非公開" : undefined, values: { "基準価格": v.価格, "販売価格": v.価格, ...extra } }],
    onWarning: (w) => issue(`グッズ商品CSV登録の警告「${w}」`), uploadWaitMs: 300_000,
  });
  return 取込の商品と規格を読む(page, v.商品コード, issue);
}

/** カードセット（日本語名・ブロック）を、無ければ登録する（決まった印の名前で使い回す）。カードセットIDを返す */
export async function カードセットを用意する04(page: Page, v: { 名日: string; 名英: string; 略称: string; ブロック: string }, what: string, issue: Issue): Promise<string> {
  const 有る = カードセットの番号(v.名日);
  if (有る) { issue(`${what}: カードセット「${v.名日}」は前の実行で登録したものを使い回した（番号 ${有る}）`); return 有る; }
  const id = await カードセットを登録する(page, { 名日: v.名日, 名英: v.名英, 略称: v.略称, ブロック: v.ブロック, リリース日: "2026-01-01" }, what);
  issue(`${what}: カードセット「${v.名日}」（ブロック「${v.ブロック}」）を登録した（番号 ${id}）`);
  return id;
}

/** グッズのカテゴリの下にカテゴリを、無ければ登録する（決まった印の名前で使い回す）。カテゴリIDを返す */
export async function カテゴリを用意する04(page: Page, 名: string, what: string, issue: Issue): Promise<string> {
  const 有る = カテゴリの番号(名);
  if (有る) { issue(`${what}: カテゴリ「${名}」は前の実行で登録したものを使い回した（番号 ${有る}）`); return 有る; }
  const root = await readGoodsRootCategoryId(page);
  const id = await new CategoryPage(page).createChild(root, { nameJp: 名, nameEn: `${名} EN` }, (w) => issue(`${what}: 警告「${w}」`));
  issue(`${what}: グッズのカテゴリ（番号 ${root}）の下にカテゴリ「${名}」を登録した（番号 ${id}）`);
  return id;
}
