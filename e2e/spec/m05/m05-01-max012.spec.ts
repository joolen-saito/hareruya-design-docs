/**
 * M05-01 受注情報検索 一覧(検索入力) の 012（12001件の受注を件数12000で分ける）。正本: cases/M05-01_test_cases.tsv
 *
 * 依頼者の方針 2026-12-01（E2E のコードからの DB 直接書き込みは実装してよい。実行の印つきの行だけ。準備が3分超でもよい）で実装した。
 * 12001件の受注は seeds/m05-01-max012.ts が、画面で作った基の受注を DB で連番で写して作り、ケースの終わりに消す。
 * 手順の注文番号「M0501-MAX-012」は、12001件だけの共通の先頭（X＋実行の印の下5桁）に読み替える（注文番号は11文字までの列）。
 * 表示件数のマスタ（10〜12000）は共有の設定なので書き換えず、S-M05-01-PERPAGE が正本の9つであることを確かめる。
 * 12000行の一覧の表示は時間がかかるので、画面の移り変わりの待ちを長くとる（ケースの時間の上限は30分）。
 */
import type { Locator, Page } from "@playwright/test";
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { OrderSearchPage } from "../../pages/admin/m05_01_order_search_k";
import { M0501_ADMIN } from "../../seeds/m05-01";
import "../../seeds/m05-01-x"; // S-M05-01-PERPAGE（表示件数のマスタの確かめ）
import { 十二千件 } from "../../seeds/m05-01-max012";
import { 十二千件の頭 } from "../../db/m05_01_max012";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

const 長い待ち = 600_000;

/** 画面の移り変わり（押す・選ぶ）を、12000行の一覧の読み込みに見合う長さで待つ */
async function 移るのを待つ(page: Page, 操作: () => Promise<unknown>, 結果の件数: Locator): Promise<void> {
  await Promise.all([page.waitForNavigation({ waitUntil: "load", timeout: 長い待ち }), 操作()]);
  await expect(結果の件数, "検索結果の件数の表示").toBeVisible({ timeout: 長い待ち });
}

caseTest("IT-M05-01-012", async ({ page, step, expected }) => {
  test.info().setTimeout(Math.max(test.info().timeout, 1_800_000));
  await loginAdmin(page, M0501_ADMIN);
  const p = new OrderSearchPage(page);
  const 頭 = 十二千件の頭();
  note(`「M0501-MAX-012」は、シードが作った12001件だけの共通の先頭「${頭}」に読み替えた（注文番号は11文字までなので、M0501-MAX-012-00001〜12001 は ${頭}00001〜${頭}12001 にしている）`);
  let 総件数: number | null = null;
  let 一ページ目: string[] = [];
  let 二ページ目: string[] = [];
  let 今のページ = 0;
  let 選んだ件数 = "";
  await step(1, async () => { await p.open(); await p.orderNumber.fill(頭); });
  await step(2, async () => { await 移るのを待つ(page, () => p.searchButton.click({ noWaitAfter: true }), p.totalCount); });
  await step(3, async () => {
    await expect(p.pageCountSelect, "件数の選択欄").toBeVisible();
    await 移るのを待つ(page, () => p.pageCountSelect.selectOption({ label: "12000件" }), p.totalCount);
    選んだ件数 = (await p.pageCountSelect.locator("option:checked").innerText()).trim();
  });
  await step(4, async () => {
    総件数 = await p.totalCountNumber();
    一ページ目 = await p.shownOrderNumbers();
    // 1ページ目の行数は、1ページ目を写すこの手順の画像に付ける（期待結果の画像は2ページ目）
    expect.soft(一ページ目.length, "1ページ目に表示された受注の数").toBe(12_000);
    const link = p.pageLink(2);
    await expect(link, "ページングの2ページ目のリンク").toHaveCount(1);
    await 移るのを待つ(page, () => link.click({ noWaitAfter: true }), p.totalCount);
    二ページ目 = await p.shownOrderNumbers();
    今のページ = await p.currentPage();
  });
  await expected(async () => {
    const 全部 = new Set([...一ページ目, ...二ページ目]);
    expect.soft(選んだ件数, "選んだ件数").toBe("12000件");
    expect.soft(総件数, "検索結果の件数（全12001件）").toBe(十二千件);
    expect.soft(一ページ目.length, "1ページ目に表示された受注の数").toBe(12_000);
    expect.soft(今のページ, "表示しているページ").toBe(2);
    expect.soft(二ページ目.length, "2ページ目に表示された受注の数").toBe(1);
    expect.soft(全部.size, "2ページを通して表示された受注（重複なし）の数").toBe(十二千件);
    expect.soft([...全部].filter((n) => !n.startsWith(頭)), "共通の先頭に当たらない受注").toEqual([]);
  });
});
