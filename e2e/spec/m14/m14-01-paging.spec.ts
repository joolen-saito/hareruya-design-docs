/** M14-01 カード検索（一覧・条件抽出）の12001件のカード（036）。正本: cases/M14-01_test_cases.tsv。シード: seeds/m14-01-paging.ts */
import { test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CardSearchPage } from "../../pages/admin/m14_card";
import { M1401_ADMIN } from "../../seeds/m14-01";
import { PAGE語, 件数 } from "../../seeds/m14-01-paging";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M14-01-036", async ({ page, step, expected }) => {
  await loginAdmin(page, M1401_ADMIN);
  const list = new CardSearchPage(page);
  const 順 = [10, 50, 100, 300, 500, 1000, 2000, 10000, 12000];
  const 結果: { 件数: number; 選択値: string; 行数: number; 再読み込み: boolean }[] = [];
  let 検索結果 = -1;
  await step(1, async () => {
    await list.open();
    await list.キーワードで検索する(PAGE語());
    検索結果 = (await list.検索結果件数()) ?? -1;
    note(`検索語は、正本の「M1401PAGE」に実行の印を付けた値（${PAGE語()}）`);
  });
  await step(2, async () => {
    for (const n of 順) {
      let 再読み込み = true;
      try { await list.表示件数を選ぶ(n); } catch { 再読み込み = false; }
      結果.push({ 件数: n, 選択値: await list.表示件数の選択値(), 行数: await list.行.count(), 再読み込み });
    }
  });
  await expected(async () => {
    expect.soft(検索結果, "検索結果の件数").toBe(件数);
    for (const r of 結果) {
      expect.soft(r.再読み込み, `${r.件数}件を選んだとき、一覧が再読み込みされる`).toBe(true);
      expect.soft(r.選択値, `${r.件数}件を選んだあとの表示件数の選択`).toBe(`${r.件数}件`);
      expect.soft(r.行数, `${r.件数}件を選んだあとに表示された行数`).toBe(Math.min(r.件数, 件数));
    }
  });
});
