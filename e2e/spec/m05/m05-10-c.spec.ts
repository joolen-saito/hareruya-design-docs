/**
 * M05-10 納品書印刷（英語）の追加分（008）。正本: cases/M05-10_test_cases.tsv
 * 2026-12-07 追加（依頼者決定「3-aはおすすめ」・判断待ち15番）。判定済みのケース（m05-10.spec.ts・m05-10-b.spec.ts）の指紋を変えないため、別のファイルに書く。
 * 受注情報検索 一覧(検索結果)で受注を選び、「納品書印刷（英語）」で開いた新しい窓の英語の納品書を読んで、明細の行を確かめる（m05-10.spec.ts と同じ見方）。
 * 「商品サブ情報」「商品規格サブ情報」はベース実装の別の表で、新しいアプリに当たる表が無いので、その2明細は作らず、残りの欠け方（商品・商品規格）で確かめる。
 */
import { Page, test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { rc } from "../../lib/run_marker";
import { SlipEnOrderListPage, 英語の納品書のページ, 英語の納品書を読む } from "../../pages/admin/m05_10_delivery_slips_en";
import { M0510_ADMIN, 会員の検索語, 作ったものの } from "../../seeds/m05-10";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

caseTest("IT-M05-10-008", async (ctx: CaseCtx) => {
  const { page, step, expected } = ctx;
  await loginAdmin(page, M0510_ADMIN);
  const l = new SlipEnOrderListPage(page);
  let popup!: Page; let pages: 英語の納品書のページ[] = [];
  const 検索語 = 会員の検索語("008");
  // シード表の文に注文番号の呼び名が無いので、シードが作った受注の注文番号を読む
  const 注文番号 = 作ったものの("S-M05-10-ITEM-RELATIONS-008").注文番号[0];
  await step(1, async () => {
    await l.会員の受注を出す(検索語);
    supplement(`事前準備の受注日での検索は、ケースの試験会員のメールアドレスに共通する先頭（${検索語}）で、全ての対応状況を選んで検索して読み替えた。正本の注文番号 EN-ITEM-001-008 は、画面が振った注文番号 ${注文番号} で読み替えた`);
    note(`検索結果の注文番号: ${(await l.結果の注文番号()).join("・")}`);
  });
  await step(2, async () => { await l.受注を選ぶ(注文番号); });
  await step(3, async () => {
    popup = await l.英語の納品書印刷を押す();
    pages = await 英語の納品書を読む(popup);
    note(`納品書の明細（ページごと）: ${pages.map((p) => `${p.注文番号}(${p.ページ}): ${p.明細.map((r) => r.商品名).join("・")}`).join(" / ") || "なし"}`);
  });
  await expected(async () => {
    for (const m of [
      "「商品サブ情報との紐付けなし」「商品規格サブ情報との紐付けなし」の2明細は作っていない。ベース実装（pf-api）の別の表で、新しいアプリに当たる表が無く、欠けた状態を作れない（依頼者決定 2026-12-07・判断待ち15番。正本の問題）。残りの欠け方（商品・商品規格）で確かめた",
      "明細の商品名は、シード表に値が無いので「M0510-008-有効明細」「M0510-008-商品なし明細」「M0510-008-商品規格なし明細」（印つき）にした。商品・商品規格の紐付けは、受注のあとで E2E の受注の明細だけ DB で外した（画面で外せない）",
    ]) supplement(m);
    expect.soft(popup.url(), "納品書印刷（英語）の窓が開いた").toMatch(/\/order\/print\/delivery_slips\/en/);
    const names = pages.filter((p) => p.注文番号 === 注文番号).flatMap((p) => p.明細.map((r) => r.商品名));
    expect.soft(pages.length, "納品書が出た").toBeGreaterThan(0);
    expect.soft(names, "商品・商品規格をすべて持つ「有効明細」だけが明細に出る").toEqual([rc("M0510-008-有効明細")]);
    for (const n of ["M0510-008-商品なし明細", "M0510-008-商品規格なし明細"]) {
      expect.soft(names.includes(rc(n)), `「${n}」の明細は出ない`).toBe(false);
    }
  });
});
