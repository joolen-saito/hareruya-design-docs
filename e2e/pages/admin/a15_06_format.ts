/**
 * A15-06 マスタ検索（開発環境で流す 004・020。2026-12-02）のシードで使う、フォーマット管理の登録の操作。
 * 画面の操作はシード表の投入方法どおり（フォーマット管理の新規登録）。DB には書かない。
 * ほかのフォーマット（全員が使うマスタ）の「デッキビルダーで利用」は、ここでは読みも書きもしない。
 */
import { expect, Page } from "@playwright/test";
import { adminUrl } from "../../lib/session";
import { expectSaved, setChecked } from "./common";
import { フォーマットコード } from "./f09_01_setup";

type Issue = (m: string) => void;

const 欄 = (page: Page, n: string) => page.locator(`[name="admin_format[${n}]"]`);

/** フォーマットを新規登録し、番号（編集画面のアドレスの番号）を返す。フォーマットコードは画面の入力規則（10文字以内）に合わせ、名前から作る */
export async function フォーマットを登録する(page: Page, v: { 名日: string; 名英: string; 並び順: string; デッキビルダー: boolean }, issue: Issue): Promise<string> {
  await page.goto(adminUrl("/format/new"));
  await page.waitForLoadState("load");
  await 欄(page, "nameJp").fill(v.名日);
  await 欄(page, "nameEn").fill(v.名英);
  await 欄(page, "code").fill(フォーマットコード(v.名日));
  await 欄(page, "rank").fill(v.並び順);
  await 欄(page, "MetaRange").fill("30");
  await setChecked(欄(page, "DeckbuilderFlg"), v.デッキビルダー);
  await page.locator('button[type="submit"]').filter({ hasText: /^\s*登録\s*$/ }).first().click();
  for (const w of await expectSaved(page, `フォーマット「${v.名日}」の登録`)) issue(w);
  const m = /\/format\/(\d+)\/edit/.exec(page.url());
  if (!m) throw new Error(`フォーマット「${v.名日}」を登録したが、編集画面へ移らない（${page.url()}）`);
  // 登録した値が、編集画面に出ていること
  expect(await 欄(page, "DeckbuilderFlg").isChecked(), `フォーマット「${v.名日}」の「デッキビルダーで利用」`).toBe(v.デッキビルダー);
  return m[1];
}
