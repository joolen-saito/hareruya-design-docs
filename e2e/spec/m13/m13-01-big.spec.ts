/**
 * M13-01 イベント一覧の続き（2026-11-26。一度見送ったケースの見直しで実装した分）。正本: cases/M13-01_test_cases.tsv
 * 件数の選択肢ごとの1ページの行数（042・043）と、1ページの最大件数の境界（018・044）。前提は seeds/m13-01-big.ts（一括登録で大量のイベントを取り込む）。
 * 大量のイベントを取り込み・表示するので、ほかの回と並べず1本だけで流す（config/solo_cases.tsv）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseBody, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { EventListPage } from "../../pages/admin/m13_01_event_list";
import { M1301_ADMIN } from "../../seeds/m13-01";
import { 大量の語 } from "../../seeds/m13-01-big";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

/** 件数ごとの1ページ目の表示行数（042・043） */
function 件数ごとの行数(a: { 語: () => string; 呼び名: string; 総数: number; 件数: number[] }): CaseBody {
  return async ({ page, notes, step, expected }) => {
    test.setTimeout(3_600_000);
    await loginAdmin(page, M1301_ADMIN);
    const list = new EventListPage(page);
    notes.get(a.呼び名);
    const 行数: Record<number, number> = {};
    let 該当件数: number | null = null;
    await step(1, async () => { await list.開く(); });
    await step(2, async () => { await list.クリアを押す(); });
    await step(3, async () => { await list.名前略称で検索する(a.語()); 該当件数 = await list.該当件数(); });
    let k = 4;
    for (const n of a.件数) {
      await step(k++, async () => {
        await list.件数を選ぶ(n);
        行数[n] = (await list.結果のID()).length;
        note(`件数 ${n} 件を選んだ1ページ目の表示行数: ${行数[n]}`);
      });
    }
    await expected(async () => {
      expect.soft(該当件数, `該当件数（検索語「${a.語()}」）`).toBe(a.総数);
      for (const n of a.件数) expect.soft(行数[n], `件数 ${n} 件を選んだときの1ページ目の表示行数`).toBe(n);
    });
  };
}
caseTest("IT-M13-01-042", 件数ごとの行数({ 語: 大量の語["042"], 呼び名: "〔イベントID-M1301-042〕", 総数: 501, 件数: [50, 100, 300, 500] }));
caseTest("IT-M13-01-043", 件数ごとの行数({ 語: 大量の語["043"], 呼び名: "〔イベントID-M1301-043〕", 総数: 2001, 件数: [1000, 2000] }));

/** 最大件数を選んで1・2ページ目を読み、全件に重複・欠落がないこと（018・044） */
function 最大件数の境界(a: { 語: () => string; 呼び名: string; 総数: number; 最大: number }): CaseBody {
  return async ({ page, notes, step, expected }) => {
    test.setTimeout(3_600_000);
    await loginAdmin(page, M1301_ADMIN);
    const list = new EventListPage(page);
    const 控え = notes.get(a.呼び名).split(",");
    let 該当件数: number | null = null;
    let 一頁: string[] = [];
    let 二頁: string[] = [];
    await step(1, async () => { await list.開く(); });
    await step(2, async () => { await list.クリアを押す(); });
    await step(3, async () => { await list.名前略称で検索する(a.語()); 該当件数 = await list.該当件数(); });
    await step(4, async () => { await list.件数を選ぶ(a.最大); });
    await step(5, async () => {
      一頁 = await list.結果のID();
      await list.ページを選んで待つ(2);
      二頁 = await list.結果のID();
      note(`1ページ目 ${一頁.length} 行・2ページ目 ${二頁.length} 行`);
    });
    await expected(async () => {
      const 全部 = [...一頁, ...二頁];
      expect.soft(該当件数, `該当件数（検索語「${a.語()}」）`).toBe(a.総数);
      expect.soft(一頁.length, "1ページ目の表示行数").toBe(a.最大);
      expect.soft(二頁.length, "2ページ目の表示行数").toBe(a.総数 - a.最大);
      expect.soft(new Set(全部).size, "表示されたイベントIDの数（重複を除く）").toBe(a.総数);
      expect.soft(控え.filter((id) => !全部.includes(id)).length, "控えた番号のうち、表示されなかった番号の数（欠落）").toBe(0);
    });
  };
}
caseTest("IT-M13-01-044", 最大件数の境界({ 語: 大量の語["044"], 呼び名: "〔イベントID-M1301-044〕", 総数: 10001, 最大: 10000 }));
caseTest("IT-M13-01-018", 最大件数の境界({ 語: 大量の語.MAX, 呼び名: "〔イベントID-M1301-共有-MAX〕", 総数: 12001, 最大: 12000 }));
