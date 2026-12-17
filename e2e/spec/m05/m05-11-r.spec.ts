/** M05-11 受注情報編集（商品の追加の検索: 商品ID・カテゴリ・ページング）。正本: cases/M05-11_test_cases.tsv */
import { Browser, Page, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { rc } from "../../lib/run_marker";
import { OrderEditPage, 欠品担当者の表示 } from "../../pages/admin/m05_11_order_edit";
import { 削除済担当者の受注, 削除済担当者の名前 } from "../../seeds/m05-11-r";
import { ProductSearchDialog } from "../../pages/admin/m05_11_product_search";
import { ページングカテゴリ名, ページング商品コード, テストカテゴリA名, 商品検索ダイアログの既定表示件数 } from "../../seeds/m05-11-n-k";
import { 商品IDの控え } from "../../seeds/m05-11-f";
import { M0511_ADMIN_A, 店舗Aの店名 } from "../../seeds/m05-11";
import "../../seeds/m05-11-o";

const key = (n: string) => `〔受注番号-M0511-${n}〕`;
const note = (m: string) => test.info().annotations.push({ type: "手順の注記", description: m });

/** 受注情報編集画面を開き、「商品の追加」を押す。カテゴリを選ぶケースは、商品検索のカテゴリを受注の商品のカテゴリに合わせる補いをしない */
async function 開いて商品の追加(browser: Browser, page: Page, no: string, カテゴリを合わせる: boolean): Promise<ProductSearchDialog> {
  const p = new OrderEditPage(page);
  await p.openByOrderNo(no, await 店舗Aの店名(browser), { 商品検索のカテゴリを合わせる: カテゴリを合わせる });
  const d = new ProductSearchDialog(page);
  await d.開く();
  return d;
}

caseTest("IT-M05-11-009", async ({ page, browser, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const no = 削除済担当者の受注.注文番号;
  if (!no) throw new Error("S-M05-11-DELETED-READ の注文番号を控えていない");
  note(`正本の受注番号 M0511-DELETED は、シードで画面が振った注文番号 ${no} で読んだ`);
  const code = rc(削除済担当者の受注.商品コード);
  let 担当者 = "";
  await step(1, async () => { const p = new OrderEditPage(page); await p.openByOrderNo(no, await 店舗Aの店名(browser)); });
  await step(2, async () => { const r = await 欠品担当者の表示(page, code); await r.欄.scrollIntoViewIfNeeded().catch(() => {}); 担当者 = r.表示名; });
  await expected(async () => {
    expect.soft(担当者, "欠品登録欄の担当者の表示").toBe(削除済担当者の名前);
  });
});

caseTest("IT-M05-11-086",async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const N = 商品IDの控え("SRCH-J-A");
  const 落とした = N.slice(0, -1);
  note(`商品ID は採番を触らずに作ったので、正本の「商品ID501」は画面で振られた「日本語検索商品A」の商品ID ${N}、「50」はその末尾1桁を落とした「${落とした}」として読んだ（正本の「ID50の商品は存在しない」は、${落とした} の商品があっても ${N} が出ないことで期待を確かめる）`);
  note("商品検索は、これまでのケースと同じく、受注の商品のカテゴリ（サプライ・グッズの下）を選んだ状態で行った（ケースはカテゴリに触れない）");
  let d!: ProductSearchDialog;
  let 一回目: string[] = [], 二回目: string[] = [];
  await step(1, async () => { d = await 開いて商品の追加(browser, page, notes.get(key("共有BASE")), true); });
  await step(2, async () => { await d.検索語.fill(N); });
  await step(3, async () => { await d.検索する(); 一回目 = await d.結果の商品ID(); });
  await step(4, async () => { await d.検索語.fill(落とした); await d.検索する(); 二回目 = await d.結果の商品ID(); });
  await expected(async () => {
    expect.soft(一回目, `商品ID ${N} で検索した結果の商品ID（${N} の商品だけ）`).toEqual([N]);
    expect.soft(二回目, `「${落とした}」で検索した結果の商品ID（${N} が出ない）`).not.toContain(N);
  });
});

caseTest("IT-M05-11-087", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  let d!: ProductSearchDialog;
  let codes: string[] = [];
  await step(1, async () => { d = await 開いて商品の追加(browser, page, notes.get(key("共有BASE")), false); });
  await step(2, async () => { await d.カテゴリを選ぶ(テストカテゴリA名()); });
  await step(3, async () => { await d.検索する(); codes = await d.結果の商品コード(); });
  await expected(async () => {
    expect.soft([...codes].sort(), "検索結果の商品コード（SRCH-A-001 と SRCH-A-002 だけ）").toEqual([rc("SRCH-A-001"), rc("SRCH-A-002")].sort());
    expect.soft(await d.結果の行.count(), "検索結果の行数").toBe(2);
  });
});

caseTest("IT-M05-11-088", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const pg = ページング商品コード().map(rc);
  let d!: ProductSearchDialog;
  let 一頁目: string[] = [];
  await step(1, async () => { d = await 開いて商品の追加(browser, page, notes.get(key("共有BASE")), false); });
  await step(2, async () => { await d.カテゴリを選ぶ(ページングカテゴリ名()); await d.検索する(); 一頁目 = await d.結果の商品コード(); });
  await step(3, async () => { await d.ページへ(2); });
  await expected(async () => {
    const codes = await d.結果の商品コード();
    expect.soft(await d.今のページ(), "検索結果の今のページ（2ページ目）").toBe("2");
    expect.soft(codes.length, "2ページ目の検索結果の件数（既定表示件数より1件多い商品の残り1件）").toBe(1);
    expect.soft(codes.every((c) => pg.includes(c)), `2ページ目の商品がページングカテゴリの商品（${codes.join("、")}）`).toBe(true);
    expect.soft(codes.some((c) => 一頁目.includes(c)), "2ページ目の商品が1ページ目と重ならない").toBe(false);
  });
});

caseTest("IT-M05-11-089", async ({ page, browser, notes, step, expected }) => {
  await loginAdmin(page, M0511_ADMIN_A);
  const pg = ページング商品コード().map(rc);
  let d!: ProductSearchDialog;
  await step(1, async () => { d = await 開いて商品の追加(browser, page, notes.get(key("共有BASE")), false); });
  await step(2, async () => { await d.カテゴリを選ぶ(ページングカテゴリ名()); await d.検索する(); });
  await step(3, async () => { await d.modal.scrollIntoViewIfNeeded(); });
  await expected(async () => {
    const codes = await d.結果の商品コード();
    expect.soft(codes.length, `1ページ目の検索結果の件数（既定の表示件数 ${商品検索ダイアログの既定表示件数}）`).toBe(商品検索ダイアログの既定表示件数);
    expect.soft(codes.every((c) => pg.includes(c)), "1ページ目の商品がページングカテゴリの商品").toBe(true);
    await expect.soft(d.ページ番号(2), "残りの商品があることを示すページ送りの「2」").toBeVisible();
    expect.soft(await d.表示件数の操作項目の数(), "商品検索ダイアログの中の、表示件数を変える操作項目の数").toBe(0);
  });
});
