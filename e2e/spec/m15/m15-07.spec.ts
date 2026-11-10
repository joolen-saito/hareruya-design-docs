/**
 * M15-07 デッキタグ一覧。ケースの正本: integration_test/casegen/cases/M15-07_test_cases.tsv
 *
 * - 事前準備の「試験管理者で管理画面にログインしている」は、手順1の前に管理画面のログイン画面からログインする。
 * - 手順1の「デッキ管理メニューで「デッキタグ一覧」を押す」は、左のメニューの「デッキ管理」を開いてから押す。
 */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { MTGマスターデータ管理, 管理メニュー } from "../../pages/admin/m15_07_deck_tag_list";
import { M1507_ADMIN } from "../../seeds/m15-07";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M15-07-001", async ({ page, step, expected }) => {
  await loginAdmin(page, M1507_ADMIN);
  await step(1, async () => {
    await new 管理メニュー(page).デッキタグ一覧を押す();
    note("左のメニューの「デッキ管理」を開いてから「デッキタグ一覧」を押した");
  });
  await expected(async () => {
    const m = new MTGマスターデータ管理(page);
    expect.soft(new URL(page.url()).pathname, "移った先の画面（MTGマスターデータ管理）").toMatch(/\/data\/mtg_master_data$/);
    await expect.soft(m.見出し, "画面の見出し").toHaveText(/^\s*MTGマスターデータ管理\s*$/);
    expect.soft(await m.選ばれている種類(), "マスターの種類の選択欄で選ばれているもの").toBe("デッキタグ");
  });
});
