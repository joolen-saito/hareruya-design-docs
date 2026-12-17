/**
 * M15-08 アーキタイプ検索（管理画面）の 007・012・013。正本: cases/M15-08_test_cases.tsv
 * フォーマットは S-M15-08-FORMATS が登録した実行の印つきのもの（seeds/m15-08-k.ts の フォーマット）。ケースの「スタンダード」などは、この印つきの名前として読む。
 */
import { Page, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { ArchetypeSearchPage } from "../../pages/admin/m15_08_archetype_search";
import { M1508_ADMIN, フォーマット } from "../../seeds/m15-08-k";
import "../../seeds/m15-08";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

async function ログイン(page: Page): Promise<ArchetypeSearchPage> {
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(120_000);
  await loginAdmin(page, M1508_ADMIN);
  return new ArchetypeSearchPage(page);
}

caseTest("IT-M15-08-007", async ({ page, notes, step, expected }) => {
  const s = await ログイン(page);
  const id = (k: string) => notes.get(`〔アーキタイプID-M1508-007${k}〕`);
  let ids: string[] = [];
  note(`フォーマット「スタンダード」「モダン」は、この実行で登録した印つきの「${フォーマット.スタンダード}」「${フォーマット.モダン}」として選んだ`);
  await step(1, async () => { await s.開く(); });
  await step(2, async () => { await s.フォーマットを選ぶ([フォーマット.スタンダード, フォーマット.モダン]); });
  await step(3, async () => { await s.検索する(); ids = await s.結果のID(); });
  await expected(async () => {
    expect.soft([...ids].sort(), "表示されたアーキタイプID（A・B・C・E・G の5件だけ）").toEqual(["A", "B", "C", "E", "G"].map(id).sort());
  });
});

caseTest("IT-M15-08-012", async ({ page, notes, step, expected }) => {
  const s = await ログイン(page);
  notes.get("〔フォーマットID-M1508-共有A〕");
  let 一覧: string[] = [];
  const 三つ = [フォーマット.スタンダード, フォーマット.レガシー, フォーマット.モダン];
  note("共有の開発環境にはほかのフォーマットもあるので、「有効なフォーマット選択肢は3件だけ」は作らず、選択肢の中での印つきの3件の前後を確かめた（読み替え・条件付き）。" +
    "3件の表示順は、ほかの画面の既定の選択を変えないよう 9081・9082・9082（正本の 1・2・2 と大小の関係は同じ）。登録はスタンダード・レガシー・モダンの順");
  await step(1, async () => { await s.開く(); });
  await step(2, async () => { 一覧 = await s.フォーマットの一覧を開く(); });
  await step(3, async () => { if (一覧.length === 0) 一覧 = await s.フォーマットの選択肢(); });
  await expected(async () => {
    const 位置 = 三つ.map((n) => 一覧.indexOf(n));
    expect.soft(位置.every((i) => i >= 0), `選択肢に印つきの3件がある（${三つ.join("・")}）`).toBe(true);
    expect.soft(一覧.filter((n) => 三つ.includes(n)), "選択肢の中での3件の順（スタンダード・レガシー・モダン）").toEqual(三つ);
    // 画像に印つきの3件が写るよう、開いている候補の一覧の高さの制限を外して並べる（確かめの最後なので戻さない）
    await page.locator(".select2-container--open .select2-results__options").evaluate((el) => {
      const e = el as HTMLElement;
      e.style.maxHeight = "none"; e.style.height = "auto"; e.style.overflow = "visible";
      (e.closest(".select2-results") as HTMLElement | null)?.style.setProperty("max-height", "none");
    }).catch(() => undefined);
    for (const n of 三つ) {
      const 行 = page.locator(".select2-container--open .select2-results__option").filter({ hasText: new RegExp(`^\\s*${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`) }).first();
      await 行.scrollIntoViewIfNeeded().catch(() => undefined);
      await expect.soft(行, `候補の一覧に印つきの「${n}」が表示されている`).toBeVisible();
    }
  });
});

caseTest("IT-M15-08-013", async ({ page, notes, step, expected }) => {
  const s = await ログイン(page);
  notes.get("〔アーキタイプID-M1508-013〕");
  let 見えた = { フォーマット: false, カラー: false, デッキタグ: false };
  note(`フォーマット「スタンダード」は、この実行で登録した印つきの「${フォーマット.スタンダード}」として選んだ`);
  await step(1, async () => { await s.開く(); });
  await step(2, async () => { await s.フォーマットを選ぶ([フォーマット.スタンダード]); });
  await step(3, async () => { await s.検索する(); });
  await expected(async () => {
    expect.soft(await s.結果のID(), "検索結果（スタンダードのアーキタイプ1件）").toEqual([notes.get("〔アーキタイプID-M1508-013〕")]);
    見えた = await s.詳細条件の欄が見えているか();
    note("アーキタイプ管理(検索結果)画面の検索条件は、開閉の部品が無く、フォーマット・カラー・デッキタグの欄が常に並ぶ作り。欄が見えていることを「詳細条件入力欄が開いた状態」として確かめた");
    expect.soft(見えた.フォーマット, "検索結果画面の詳細条件のフォーマットの欄が見えている").toBe(true);
    expect.soft(見えた.カラー, "検索結果画面の詳細条件のカラーの欄が見えている").toBe(true);
    expect.soft(見えた.デッキタグ, "検索結果画面の詳細条件のデッキタグの欄が見えている").toBe(true);
    expect.soft((await s.検索条件()).フォーマット, "検索結果画面のフォーマットの欄の値").toEqual([フォーマット.スタンダード]);
  });
});
