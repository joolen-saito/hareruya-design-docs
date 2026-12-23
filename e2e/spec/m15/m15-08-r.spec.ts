/** M15-08 アーキタイプ管理(検索入力) の 002（課題 ECCUBE_HARERUYA-4974 の確かめ）。正本: cases/M15-08_test_cases.tsv */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { ArchetypeSearchPage } from "../../pages/admin/m15_08_archetype_search";
import { M1508_ADMIN, 語 } from "../../seeds/m15-08-k";
import "../../seeds/m15-08";
import "../../seeds/m15-08-r";

const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

caseTest("IT-M15-08-002", async ({ page, notes, step, expected }) => {
  page.setDefaultTimeout(60_000); page.setDefaultNavigationTimeout(120_000);
  await loginAdmin(page, M1508_ADMIN);
  const s = new ArchetypeSearchPage(page);
  const 期待の順 = ["C", "B", "A"].map((x) => notes.get(`〔アーキタイプID-M1508-002${x}〕`));
  const 並び = { 項目: "", 順: "" };
  let 並べ替えた: string[] = [], 絞った: string[] = [];
  await step(1, async () => { await s.開く(); });
  await step(2, async () => { await s.名前で検索する(語("並べ替え")); });
  await step(3, async () => { await s.並べかえを選ぶ("アーキタイプ名", "降順"); 並べ替えた = await s.結果のID(); });
  await step(4, async () => { await s.開く(); });
  await step(5, async () => {
    await s.検索する();
    const v = await s.選択中の並べかえ(); 並び.項目 = v.項目; 並び.順 = v.ソート順;
  });
  await expected(async () => {
    expect.soft(並べ替えた, "手順3の並び（比べる前提。C・B・A の順）").toEqual(期待の順);
    expect.soft(並び, "初期表示を経たあとの検索結果の、並べかえの項目とソート順（保持）").toEqual({ 項目: "アーキタイプ名", 順: "降順" });
    supplement("ほかの方のアーキタイプを消さないため、条件なしの検索結果には3件以外も並ぶ。並べかえの項目・ソート順が保持されていることを並べかえのボタンの表示で確かめ、3件の順は、続けて並べかえを選び直さずに名前だけで絞って確かめた");
    await s.名前で検索する(語("並べ替え"));
    絞った = await s.結果のID();
    expect.soft(絞った, "並べかえを選び直さずに絞った一覧の順（〔002C〕〔002B〕〔002A〕）").toEqual(期待の順);
  });
});
