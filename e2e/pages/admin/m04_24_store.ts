/**
 * M04-24 の試験店舗（本店・大阪店・名古屋店・福岡店・札幌店・仙台店）の店舗一覧・店舗登録・店舗編集（メニュー「店舗設定」）。
 * 共通の部品（tenant.ts の createTenant）は会社名・住所・電話番号を決め打ちしているので、シード表の値を入れられるようにした局所の部品。
 * - 手元のDBには、同じ店名の閉店の店舗（福岡店・札幌店・名古屋店・仙台店。会社名は「株式会社 晴れる屋」）がある。
 *   店名だけでは決まらないので、店名・会社名が一致し、開店の行だけを試験店舗とみなす。
 * - 郵便番号・電話番号は、画面がハイフンを除いて保存する。
 */
import { expect, Page } from "@playwright/test";
import { 店舗の作成は禁止 } from "../../lib/store_create_ban";
import { adminUrl } from "../../lib/session";
import { chooseByLabel, expectSaved } from "./common";
import { guardStoreCreate } from "./store_once";
import { 店舗の実際を読む, 読み替えの文 } from "../../lib/store_pick";

export type M0424StoreInput = {
  店名: string; 店名カナ: string; 店名英語: string; 支店URL: string; 店名略称3文字: string; ショップ名略称: string;
  会社名: string; 会社名カナ: string; 郵便番号: string; 都道府県: string; 住所1: string; 住所2: string; 電話番号: string;
  /** 店舗を作らず使い回す店舗（既存の店舗の入力）の店舗ID。あれば ensureStore は作らず、この店舗が店舗一覧にあることを確かめて返す（依頼者 2026-11-15） */
  店舗ID?: string; 正本の店名?: string;
};

/**
 * 店舗を作らずに、使い回す店舗の表の店舗IDで表す入力。店名・支店URLは、その店舗のいまの値を読む（実行の中で読んだときに決まる）。
 * 正本の店名（シード表の店名）は、読み替えの記録に使う。
 */
export function 使い回す店舗の入力(店舗ID: string, 正本の店名: string): M0424StoreInput {
  return {
    get 店名() { return 店舗の実際を読む(店舗ID).店名; }, get 支店URL() { return 店舗の実際を読む(店舗ID).支店URL; },
    店名カナ: "", 店名英語: "", 店名略称3文字: "", ショップ名略称: "", 会社名: "", 会社名カナ: "", 郵便番号: "", 都道府県: "", 住所1: "", 住所2: "", 電話番号: "",
    店舗ID, 正本の店名,
  };
}

type ListedStore = { id: string; 店名: string; 会社名: string; 開店: string };

/** 店舗一覧の全行（ID・店名・会社名・開店/閉店） */
async function listedStores(page: Page): Promise<ListedStore[]> {
  const res = await page.goto(adminUrl("/mall/tenant/page/1?page_count=10000"));
  if (!res || !res.ok()) throw new Error(`店舗一覧を開けない（応答 ${res?.status() ?? "なし"}）`);
  return page.locator('table.table tbody tr[id^="ex-tenant-"]').evaluateAll((trs) => trs.map((tr) => {
    const td = (i: number) => (tr.querySelectorAll("td")[i]?.textContent ?? "").replace(/\s+/g, " ").trim();
    return { id: td(1), 店名: td(2), 会社名: td(3), 開店: td(5) };
  }));
}

/** 店舗一覧で、店名・会社名が一致し、開店の行の店舗ID。無ければ null。2件以上あれば、どれを使うか決められないので止める */
export async function findOpenStoreId(page: Page, 店名: string, 会社名: string): Promise<string | null> {
  const hits = (await listedStores(page)).filter((s) => s.店名 === 店名 && s.会社名 === 会社名 && s.開店 === "開店");
  if (hits.length > 1) throw new Error(`店名「${店名}」・会社名「${会社名}」の開店の店舗が${hits.length}件ある（ID ${hits.map((h) => h.id).join("・")}）。どれを使うか決められない`);
  return hits[0]?.id ?? null;
}

const field = (page: Page, name: string) => page.locator(`[name="mall_tenant_shop_master[${name}]"]`);
const digits = (v: string) => v.replace(/-/g, "");

/** 店舗登録画面で登録する（そのほかの必須項目は、正本の「任意の有効な値」として固定の値を入れる） */
export async function createStore(page: Page, v: M0424StoreInput, 店舗種別: "本店" | "支店" = "支店"): Promise<void> {
  await guardStoreCreate(page, v.店名, v.会社名, "m04_24_store.createStore");
  await page.goto(店舗の作成は禁止("pages/admin/m04_24_store.ts"));
  await page.waitForLoadState("load");
  await field(page, "company_name").fill(v.会社名);
  await field(page, "company_kana").fill(v.会社名カナ);
  await field(page, "shop_name").fill(v.店名);
  await field(page, "shop_kana").fill(v.店名カナ);
  await field(page, "shop_name_eng").fill(v.店名英語);
  await field(page, "html_class_name").fill(v.支店URL);
  await page.getByLabel(店舗種別, { exact: true }).check();
  await page.getByLabel("公開", { exact: true }).check();
  await page.getByLabel("開店", { exact: true }).check();
  await page.getByLabel("表示する", { exact: true }).check();
  await field(page, "postal_code").fill(v.郵便番号);
  await chooseByLabel(page.locator('[name="mall_tenant_shop_master[address][pref]"]'), v.都道府県);
  await page.locator('[name="mall_tenant_shop_master[address][addr01]"]').fill(v.住所1);
  await page.locator('[name="mall_tenant_shop_master[address][addr02]"]').fill(v.住所2);
  await field(page, "phone_number").fill(v.電話番号);
  for (const m of ["email01", "email02", "email03", "email04"]) await field(page, m).fill(`${v.支店URL}@example.test`);
  await field(page, "shop_digit").fill(v.店名略称3文字);
  await field(page, "short_name_jp").fill(v.ショップ名略称);
  await field(page, "rank").fill("0");
  // 店舗の登録は店舗別の在庫の行（開発環境で約36万行）を作るので、送信の応答に1分を超える（2026-11-12・押したあとの画面の移動を待つ間に押す操作の60秒が切れていた）。5分まで待つ
  await page.getByRole("button", { name: "登録", exact: true }).click({ timeout: 300_000 });
  await expectSaved(page, `店舗「${v.店名}」の登録`);
}

/** 店舗編集画面で、シード表が定めた項目が求める値であることを確かめる。違えば、違う項目を挙げて止める（別の店舗を黙って使わない） */
export async function expectStore(page: Page, id: string, v: M0424StoreInput): Promise<void> {
  const res = await page.goto(adminUrl(`/mall/tenant/detail/${id}`));
  if (!res || !res.ok()) throw new Error(`店舗ID ${id} の店舗編集画面を開けない（応答 ${res?.status() ?? "なし"}）`);
  await expect(field(page, "shop_name"), `店舗ID ${id} の店名の欄`).toBeVisible();
  const value = async (selector: string) => (await page.locator(selector).inputValue()).trim();
  const got: Record<string, string> = {
    店名: await value('[name="mall_tenant_shop_master[shop_name]"]'),
    店名カナ: await value('[name="mall_tenant_shop_master[shop_kana]"]'),
    会社名: await value('[name="mall_tenant_shop_master[company_name]"]'),
    会社名カナ: await value('[name="mall_tenant_shop_master[company_kana]"]'),
    郵便番号: digits(await value('[name="mall_tenant_shop_master[postal_code]"]')),
    都道府県: ((await page.locator('[name="mall_tenant_shop_master[address][pref]"] option:checked').textContent()) ?? "").trim(),
    住所1: await value('[name="mall_tenant_shop_master[address][addr01]"]'),
    住所2: await value('[name="mall_tenant_shop_master[address][addr02]"]'),
    電話番号: digits(await value('[name="mall_tenant_shop_master[phone_number]"]')),
    開店: (await page.getByLabel("開店", { exact: true }).isChecked()) ? "開店" : "閉店",
  };
  const want: Record<string, string> = {
    店名: v.店名, 店名カナ: v.店名カナ, 会社名: v.会社名, 会社名カナ: v.会社名カナ, 郵便番号: digits(v.郵便番号), 都道府県: v.都道府県,
    住所1: v.住所1, 住所2: v.住所2, 電話番号: digits(v.電話番号), 開店: "開店",
  };
  const diff = Object.keys(want).filter((k) => got[k] !== want[k]).map((k) => `${k}: 「${got[k]}」（求めるのは「${want[k]}」）`);
  if (diff.length) throw new Error(`店舗「${v.店名}」（店舗ID ${id}）は登録済みだが、内容が違う: ${diff.join(" / ")}`);
}

/** 使い回す店舗が店舗一覧にあることを確かめて、店舗IDを返す（作らない）。読み替えを onIssue に残す */
export async function 使い回す店舗を確かめる(page: Page, v: M0424StoreInput, onIssue: (message: string) => void): Promise<string> {
  const id = v.店舗ID ?? "";
  const hit = (await listedStores(page)).filter((s) => s.id === id);
  if (hit.length !== 1) throw new Error(`使い回す店舗（店舗ID ${id}）が店舗一覧に無い`);
  onIssue(読み替えの文(v.正本の店名 ?? "（正本の店名なし）", { id, 店名: hit[0].店名 }));
  return id;
}

/**
 * あれば内容を確かめて使い、無ければ登録する。店舗一覧の行に表示された店舗IDを返す。
 * 登録の送信がエラー画面になっても、店舗一覧に出ていれば内容を確かめて先へ進み、onIssue で知らせる（握りつぶさない）。
 */
export async function ensureStore(page: Page, v: M0424StoreInput, onIssue: (message: string) => void, 店舗種別: "本店" | "支店" = "支店"): Promise<string> {
  if (v.店舗ID) return 使い回す店舗を確かめる(page, v, onIssue);
  let id = await findOpenStoreId(page, v.店名, v.会社名);
  if (!id) {
    let failure = "";
    try {
      await createStore(page, v, 店舗種別);
    } catch (e) {
      failure = (e as Error).message.split("\n")[0];
    }
    id = await findOpenStoreId(page, v.店名, v.会社名);
    // 同じ店舗を別のケースが同時に登録しているとき（並列の流し）、こちらは略称の重複で登録できない。向こうの登録は数分かかるので、店舗一覧に出るまで待つ（最大5分）
    for (let k = 0; !id && /登録済の略称/.test(failure) && k < 20; k++) {
      await page.waitForTimeout(15_000);
      id = await findOpenStoreId(page, v.店名, v.会社名);
    }
    if (!id) throw new Error(`店舗「${v.店名}」を登録できない: ${failure || "店舗一覧に出ない"}`);
    if (failure) onIssue(`店舗登録画面で「${v.店名}」を登録したとき、登録は行われたが画面は成功を表示しなかった（${failure}）`);
  }
  await expectStore(page, id, v);
  return id;
}
