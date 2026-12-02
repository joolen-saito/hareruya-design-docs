/**
 * M15-08 アーキタイプ検索（管理画面）の 011（すべての検索条件を未指定のまま検索すると、絞り込まれず表示される）。正本: cases/M15-08_test_cases.tsv
 *
 * 2026-12-02 に足した（seeds/m15-08-s011.ts）。共有の開発環境にはほかの方のアーキタイプがあり、正本の「未削除アーキタイプはこの7件だけ」は作らない。
 * 期待結果の「7件が絞り込まれず表示される」は、「この実行の7件（新しい順＝既定の並びで1ページ目に並ぶ）がすべて表示され、
 * 検索結果の件数が未削除のアーキタイプの全件（DB）と同じ」と読み替えて確かめる（印つきの行だけを数える読み替え。条件付き）。
 */
import { Page, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { ArchetypeSearchPage } from "../../pages/admin/m15_08_archetype_search";
import { 未削除のアーキタイプの件数 } from "../../db/m15_08_s011";
import { M1508_ADMIN } from "../../seeds/m15-08-k";
import { M1508_011の7件 } from "../../seeds/m15-08-s011";
import "../../seeds/m15-08";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

async function ログイン(page: Page): Promise<ArchetypeSearchPage> {
  page.setDefaultTimeout(60_000);
  page.setDefaultNavigationTimeout(120_000);
  await loginAdmin(page, M1508_ADMIN);
  return new ArchetypeSearchPage(page);
}

caseTest("IT-M15-08-011", async ({ page, notes, step, expected }) => {
  const s = await ログイン(page);
  const 七件 = M1508_011の7件.map(([k]) => notes.get(`〔アーキタイプID-M1508-011${k}〕`));
  let ids: string[] = [];
  let 件数: number | null = null;
  let 全件 = -1;
  await step(1, async () => { await s.開く(); });
  await step(2, async () => {
    await s.検索する();
    ids = await s.結果のID();
    件数 = await s.該当件数();
    全件 = 未削除のアーキタイプの件数();
  });
  note(`共有の開発環境にはほかの方のアーキタイプがあるので、「7件だけ」は作らず、この実行の7件（ID ${七件.join("・")}）がすべて表示され、` +
    `検索結果の件数（${件数 ?? "表示なし"}）が未削除のアーキタイプの全件（DB の ${全件}件）と同じこと（絞り込まれていない）で確かめた（読み替え）`);
  await expected(async () => {
    expect.soft(七件.filter((id) => !ids.includes(id)), "表示されなかったこの実行の7件（A〜Gのアーキタイプ）（なし）").toEqual([]);
    expect.soft(件数, "検索結果の件数（未削除のアーキタイプの全件＝絞り込まれていない）").toBe(全件);
  });
});
