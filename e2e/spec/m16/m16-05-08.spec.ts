/**
 * M16-05 販売割引率一覧・M16-08 買取減額率一覧（2026-11-16 追加）。正本: cases/M16-05_test_cases.tsv・M16-08_test_cases.tsv
 * 試験の行は名称に実行の印を付けてDBで足し、ケースの終わりに消す（seeds/m16-05-08.ts）。一人で流す。
 * 「この2件だけ」は、共有のマスタのほかの行を消さず、足した行を名称で探して確かめる形に読み替えた。
 */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { DiscountListPage } from "../../pages/admin/m16_discount_list";
import { 全レコード } from "../../db/m16_discount_write";
import { M1605_ADMIN, M1608_ADMIN, 名称, 二十五行の名称 } from "../../seeds/m16-05-08";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 共有の注記 = "一覧は共有のマスタで、ほかの行も並ぶ。試験の行は実行の印つきの名称で探した（「この件数だけ」は読み替え）";
/** 見出しの列名（販売割引率の一覧はカード状態のコードの列。NM販売割引率 などは、その列のこと） */
const 四列 = ["NM", "SP", "MP", "HP"];
const 列の値 = (r: Record<string, string> | null) => (r ? 四列.map((c) => r[c] ?? "（列が無い）") : null);

// ---------------------------------------------------------------------------
// M16-05 販売割引率一覧
// ---------------------------------------------------------------------------
function 二行を見る(n: string, A: string[], B: string[]): Parameters<typeof caseTest>[1] {
  return async ({ page, step, expected }) => {
    await loginAdmin(page, M1605_ADMIN);
    const L = new DiscountListPage(page, "販売割引率");
    let a: Record<string, string> | null = null, b: Record<string, string> | null = null;
    await step(1, async () => { expect(await L.開く(), "販売割引率一覧の応答").toBe(200); });
    await step(2, async () => { note(共有の注記); a = await L.行の値(名称(`M1605-${n}-A`)); b = await L.行の値(名称(`M1605-${n}-B`)); });
    await expected(async () => {
      expect.soft(a !== null && b !== null, `M1605-${n}-A と M1605-${n}-B の2行が表示されている`).toBe(true);
      expect.soft(列の値(a), `M1605-${n}-A 行の NM・SP・MP・HP 販売割引率`).toEqual(A);
      expect.soft(列の値(b), `M1605-${n}-B 行の NM・SP・MP・HP 販売割引率`).toEqual(B);
    });
  };
}
caseTest("IT-M16-05-001", 二行を見る("001", ["5.25", "12.34", "56.78", "99.99"], ["0.15", "1.25", "2.35", "3.75"]));
caseTest("IT-M16-05-007", 二行を見る("007", ["40.44", "30.33", "20.22", "10.11"], ["9.99", "70.07", "3.33", "55.5"]));

// 002: 「25件だけ」は、共有のマスタのほかの行を消さず、足した25行（名称に実行の印）がすべて同じ1画面に出て、ページ送りが無いことで確かめる（読み替え）
caseTest("IT-M16-05-002", async ({ page, step, expected }) => {
  await loginAdmin(page, M1605_ADMIN);
  const L = new DiscountListPage(page, "販売割引率");
  let 並び: string[] = [], ページ送り = -1, 全行 = 0;
  await step(1, async () => { expect(await L.開く(), "販売割引率一覧の応答").toBe(200); });
  await step(2, async () => {
    note(共有の注記);
    全行 = await L.データ行の数();
    並び = (await L.名称の並び()).filter((n) => 二十五行の名称.includes(n));
    ページ送り = (await L.操作部品()).ページ送り;
    note(`一覧のデータ行は全部で ${全行} 行（共有のマスタのほかの行を含む）。うち試験の25行の名称の行を数えた`);
  });
  await expected(async () => {
    expect.soft(並び.length, "M1605-002-A01〜A25 の名称のデータ行の数（同じ1画面）").toBe(25);
    expect.soft(並び, "M1605-002-A01〜A25 がすべて表示されている（IDの昇順）").toEqual(二十五行の名称);
    expect.soft(ページ送り, "ページ送りの操作部の数（1画面に収まっている）").toBe(0);
    for (const [i, k] of [[0, "A01"], [24, "A25"]] as const) {
      expect.soft(列の値(await L.行の値(二十五行の名称[i])), `M1605-002-${k} 行の NM・SP・MP・HP 販売割引率`).toEqual(["10.11", "20.22", "30.33", "40.44"]);
    }
  });
});

caseTest("IT-M16-05-003", async ({ page, step, expected }) => {
  await loginAdmin(page, M1605_ADMIN);
  const L = new DiscountListPage(page, "販売割引率");
  let r = { 入力欄: -1, ボタン: -1, ページ送り: -1, フォーム: -1 }, 行 = 0;
  await step(1, async () => { expect(await L.開く(), "販売割引率一覧の応答").toBe(200); 行 = await L.データ行の数(); });
  await step(2, async () => { r = await L.操作部品(); });
  await expected(async () => {
    expect.soft(行, "一覧のデータ行（表示されている）").toBeGreaterThan(0);
    expect.soft(r.入力欄, "本文の入力欄の数").toBe(0);
    expect.soft(r.ボタン, "本文の保存・絞り込みなどの操作部（ボタン）の数").toBe(0);
    expect.soft(r.フォーム, "本文の送信のフォームの数").toBe(0);
    expect.soft(r.ページ送り, "ページ送りの操作部の数").toBe(0);
  });
});

caseTest("IT-M16-05-004", async ({ page, step, expected }) => {
  await loginAdmin(page, M1605_ADMIN);
  const L = new DiscountListPage(page, "販売割引率");
  let a: Record<string, string> | null = null;
  await step(1, async () => { expect(await L.開く(), "販売割引率一覧の応答").toBe(200); });
  await step(2, async () => { note(共有の注記); a = await L.行の値(名称("M1605-004-A")); });
  await expected(async () => {
    expect.soft(列の値(a), "M1605-004-A 行の NM・SP・MP・HP 販売割引率（MP は未定義）").toEqual(["10.11", "20.22", "未定義", "40.44"]);
    expect.soft(L.いまの画面か(), "販売割引率一覧画面に留まっている").toBe(true);
  });
});

caseTest("IT-M16-05-006", async ({ page, step, expected }) => {
  await loginAdmin(page, M1605_ADMIN);
  const L = new DiscountListPage(page, "販売割引率");
  let 前 = 全レコード("販売割引率"), 後 = 前;
  await step(1, async () => { 前 = 全レコード("販売割引率"); });
  await step(2, async () => { expect(await L.開く(), "販売割引率一覧の応答").toBe(200); });
  await step(3, async () => { 後 = 全レコード("販売割引率"); });
  await expected(async () => {
    expect.soft(後.カード状態, "カード状態の全レコード（件数と保存値）").toEqual(前.カード状態);
    expect.soft(後.率, "販売割引率の全レコード（件数と保存値）").toEqual(前.率);
    expect.soft(後.組別, "組別割引率の全レコード（件数と保存値）").toEqual(前.組別);
  });
});

// ---------------------------------------------------------------------------
// M16-08 買取減額率一覧
// ---------------------------------------------------------------------------
caseTest("IT-M16-08-001", async ({ page, step, expected }) => {
  await loginAdmin(page, M1608_ADMIN);
  const L = new DiscountListPage(page, "買取減額率");
  let a: Record<string, string> | null = null, b: Record<string, string> | null = null;
  await step(1, async () => { expect(await L.開く(), "買取減額率一覧の応答").toBe(200); });
  await step(2, async () => { note(共有の注記); a = await L.行の値(名称("BUY-A-001")); b = await L.行の値(名称("BUY-B-001")); });
  await expected(async () => {
    expect.soft(a !== null && b !== null, "BUY-A-001 と BUY-B-001 の2行が表示されている").toBe(true);
    expect.soft(列の値(a), "BUY-A-001 行の NM・SP・MP・HP").toEqual(["0.50", "12.34", "56.78", "99.99"]);
    expect.soft(列の値(b), "BUY-B-001 行の NM・SP・MP・HP").toEqual(["1.25", "2.50", "3.75", "5.00"]);
  });
});

caseTest("IT-M16-08-002", async ({ page, step, expected }) => {
  await loginAdmin(page, M1608_ADMIN);
  const L = new DiscountListPage(page, "買取減額率");
  let 見出し: string[] = [], a: Record<string, string> | null = null, 表の文字 = "";
  await step(1, async () => { expect(await L.開く(), "買取減額率一覧の応答").toBe(200); });
  await step(2, async () => { 見出し = await L.見出し(); a = await L.行の値(名称("BUY-A-002")); 表の文字 = (await L.表.innerText()).replace(/\s+/g, " "); });
  await expected(async () => {
    expect.soft(見出し.slice(1), "一覧表のカード状態の列").toEqual(四列);
    expect.soft(見出し.includes("OT"), "OT の列").toBe(false);
    expect.soft(Object.values(a ?? {}).includes("88.88"), "BUY-A-002 行の OT の減額率 88.88").toBe(false);
    expect.soft(表の文字.includes("88.88"), "一覧表の中の 88.88").toBe(false);
  });
});

caseTest("IT-M16-08-003", async ({ page, step, expected }) => {
  await loginAdmin(page, M1608_ADMIN);
  const L = new DiscountListPage(page, "買取減額率");
  let a: Record<string, string> | null = null;
  await step(1, async () => { expect(await L.開く(), "買取減額率一覧の応答").toBe(200); });
  await step(2, async () => { note(共有の注記); a = await L.行の値(名称("BUY-MISSING-003")); });
  await expected(async () => {
    expect.soft(a?.MP, "BUY-MISSING-003 と MP の組のセル").toBe("未定義");
    expect.soft(L.いまの画面か(), "買取減額率一覧画面に留まっている").toBe(true);
  });
});

caseTest("IT-M16-08-005", async ({ page, step, expected }) => {
  await loginAdmin(page, M1608_ADMIN);
  const L = new DiscountListPage(page, "買取減額率");
  let 前 = 全レコード("買取減額率"), 後 = 前;
  await step(1, async () => { 前 = 全レコード("買取減額率"); });
  await step(2, async () => { expect(await L.開く(), "買取減額率一覧の応答").toBe(200); });
  await step(3, async () => { 後 = 全レコード("買取減額率"); });
  await expected(async () => {
    expect.soft(後.カード状態, "カード状態の全レコード（件数と保存値）").toEqual(前.カード状態);
    expect.soft(後.率, "買取減額率の全レコード（件数と保存値）").toEqual(前.率);
    expect.soft(後.組別, "組別減額率の全レコード（件数と保存値）").toEqual(前.組別);
  });
});

caseTest("IT-M16-08-008", async ({ page, step, expected }) => {
  await loginAdmin(page, M1608_ADMIN);
  const L = new DiscountListPage(page, "買取減額率");
  type 見た = { 入力欄: number; A: string[] | null; B: string[] | null };
  const 読む = async (): Promise<見た> => ({ 入力欄: (await L.操作部品()).入力欄, A: 列の値(await L.行の値(名称("BUY-A-008"))), B: 列の値(await L.行の値(名称("BUY-B-008"))) });
  let 一: 見た = { 入力欄: -1, A: null, B: null }, 三: 見た = 一;
  await step(1, async () => { expect(await L.開く(), "買取減額率一覧の応答").toBe(200); 一 = await 読む(); });
  await step(2, async () => { await L.メニューから買取価格対応表を開く(); expect(new URL(page.url()).pathname, "買取価格対応表(一覧)画面").toMatch(/\/data\/buy_price_list\/?$/); });
  await step(3, async () => { expect(await L.開く(), "買取減額率一覧の応答（開き直し）").toBe(200); 三 = await 読む(); });
  await expected(async () => {
    expect.soft(一.入力欄, "手順1の検索条件の入力欄の数").toBe(0);
    expect.soft(三.入力欄, "手順3の検索条件の入力欄の数").toBe(0);
    expect.soft(一.A, "手順1の BUY-A-008 行の NM・SP・MP・HP").toEqual(["0.50", "12.34", "56.78", "99.99"]);
    expect.soft(一.B, "手順1の BUY-B-008 行の NM・SP・MP・HP").toEqual(["1.25", "2.50", "3.75", "5.00"]);
    expect.soft(三, "手順3の内容（手順1と同じ）").toEqual(一);
  });
});
