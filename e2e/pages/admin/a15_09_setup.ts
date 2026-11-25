/**
 * A15-09 デッキ情報登録のシードが使う、管理画面の操作（フォーマット登録の枚数・統率・ハイランダー、特殊制限、アーキタイプの代表カード）。
 * セレクタはここだけに置く。カードの登録・アーキタイプの登録・キャンペーンタグは既にある部品（m14_card.ts・a15_17_setup.ts）を呼ぶ。
 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectSaved, setChecked } from "./common";

type Issue = (m: string) => void;

export type フォーマット入力 = {
  名日: string; 名英: string; 並び順: string; コード: string;
  統率を使う: boolean; ハイランダー: boolean;
  /** [下限, 上限]。省略すると空のまま（シード表の「上限枚数と下限枚数は空のまま」） */
  メイン?: [number, number]; サイド?: [number, number];
};

/** フォーマット管理の新規登録（シード表のとおり、枚数・統率・ハイランダーを入れる）。フォーマットの番号を返す */
export async function フォーマットを枚数つきで登録する(page: Page, v: フォーマット入力, issue: Issue): Promise<string> {
  await page.goto(adminUrl("/format/new"));
  await page.waitForLoadState("load");
  const f = (n: string) => page.locator(`[name="admin_format[${n}]"]`);
  await expect(f("nameJp"), "フォーマット登録画面のフォーマット名(日)").toBeVisible();
  await f("nameJp").fill(v.名日);
  await f("nameEn").fill(v.名英);
  await f("code").fill(v.コード);
  await f("rank").fill(v.並び順);
  if ((await f("MetaRange").inputValue()) === "") await f("MetaRange").fill("30");
  if (v.メイン) {
    await f("mainMaxCardCount").fill(String(v.メイン[1]));
    await f("mainMinCardCount").fill(String(v.メイン[0]));
  }
  if (v.サイド) {
    await f("sideMaxCardCount").fill(String(v.サイド[1]));
    await f("sideMinCardCount").fill(String(v.サイド[0]));
  }
  await setChecked(f("useCommandFlg"), v.統率を使う);
  await setChecked(f("HighlanderFlg"), v.ハイランダー);
  await page.locator('button[type="submit"]').filter({ hasText: /^\s*登録\s*$/ }).first().click();
  for (const w of await expectSaved(page, `フォーマット「${v.名日}」の登録`)) issue(`フォーマット「${v.名日}」の警告「${w}」`);
  const m = /\/format\/(\d+)\/edit/.exec(page.url());
  if (!m) throw new Error(`フォーマット「${v.名日}」を登録したが、編集画面へ移らない（${page.url()}）`);
  return m[1];
}

/** MTGマスターデータの「特殊制限」の表の最下行（空の行）に1件登録する（カードの番号・制限枚数・並び順） */
export async function 特殊制限を登録する(page: Page, v: { カード番号: string; 枚数: number; 並び順: string }, issue: Issue): Promise<void> {
  await page.goto(adminUrl("/data/mtg_master_data"));
  await page.waitForLoadState("load");
  await page.locator('select[name="entity"]').selectOption({ label: "特殊制限" });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }),
    page.locator('form[method="get"] button[type="submit"]').click({ noWaitAfter: true }),
  ]);
  await page.waitForLoadState("load");
  await expect(page.locator("form#edit_form table.mtg-master-table"), "特殊制限の一覧").toBeVisible();
  const f = (n: string) => page.locator(`[name="rows[new][${n}]"]`);
  await f("cardId").fill(v.カード番号);
  await f("count").fill(String(v.枚数));
  await f("sortNo").fill(v.並び順);
  await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 120_000 }),
    page.locator('button[type="submit"][form="edit_form"]').click({ noWaitAfter: true }),
  ]);
  await page.waitForLoadState("load");
  for (const w of await expectSaved(page, `特殊制限（カード ${v.カード番号}・${v.枚数}枚）の登録`)) issue(`特殊制限の警告「${w}」`);
}
