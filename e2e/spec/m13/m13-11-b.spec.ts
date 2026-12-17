/**
 * M13-11 イベント申込登録（検索入力）の 007〜009（開催日の境界）・013（該当なし）。正本: cases/M13-11_test_cases.tsv
 * 検索語「日付境界大会」は実行の印つきの名前として読む（seeds/m13-11.ts の 日付境界大会）。店舗Aは使い回す店舗。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { EntrySearchPage } from "../../pages/admin/m13_11_entry_search";
import { 印店名 } from "../../pages/admin/m13_marked_shop";
import { M1311_ADMIN, 日付境界大会 } from "../../seeds/m13-11";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** 007〜009: 開催日(From)・(To) を入れて検索し、表示される日程（A〜D のうち）を確かめる */
function 境界(n: "007" | "008" | "009", from: string, to: string, 出る: string[], 出ない: string[]) {
  return async ({ page, notes, step, expected }: CaseCtx): Promise<void> => {
    await loginAdmin(page, M1311_ADMIN);
    const s = new EntrySearchPage(page);
    const id = (x: string) => notes.get(`〔日程ID-M1311-${n}${x}〕`);
    notes.get(`〔イベントID-M1311-${n}〕`);
    note(`検索イベント名「日付境界大会」は、実行の印つきの「${日付境界大会()}」として入れた`);
    let 日程: string[] = [];
    await step(1, async () => { await s.開く(); });
    await step(2, async () => {
      await s.店舗を選ぶ([印店名.A]);
      await s.検索イベント名.fill(日付境界大会());
      await s.日付を入れる(s.開催日From, from);
      await s.日付を入れる(s.開催日To, to);
    });
    await step(3, async () => { await s.検索する(); 日程 = await s.新規登録ボタンの日程ID(); });
    await expected(async () => {
      expect.soft([...日程].sort(), `表示された日程（${出る.join("・")}）`).toEqual(出る.map(id).sort());
      for (const x of 出ない) expect.soft(日程, `日程 ${x} は表示されない`).not.toContain(id(x));
    });
  };
}
// A=2099/06/09 23:59:59・B=2099/06/10 00:00:00・C=2099/06/10 23:59:59・D=2099/06/11 00:00:00
caseTest("IT-M13-11-007", 境界("007", "2099/06/10", "", ["B", "C", "D"], ["A"]));
caseTest("IT-M13-11-008", 境界("008", "", "2099/06/10", ["A", "B", "C"], ["D"]));
caseTest("IT-M13-11-009", 境界("009", "2099/06/10", "2099/06/10", ["B", "C"], ["A", "D"]));

caseTest("IT-M13-11-013", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1311_ADMIN);
  const s = new EntrySearchPage(page);
  notes.get("〔日程ID-M1311-013〕");
  await step(1, async () => { await s.開く(); });
  await step(2, async () => {
    await s.店舗を選ぶ([印店名.A]);
    await s.日付を入れる(s.開催日From, "");
    await s.日付を入れる(s.開催日To, "");
  });
  await step(3, async () => { await s.検索イベント名.fill("存在しない大会名999999"); await s.検索する(); });
  await expected(async () => {
    await expect(s.検索イベント名, "検索のあとの画面（検索イベント名の欄が見えている）").toBeVisible();
    expect.soft(await s.結果の行.count(), "検索結果の一覧の行数").toBe(0);
    expect.soft(await s.ページ送り.count(), "ページ送りの数").toBe(0);
  });
});
