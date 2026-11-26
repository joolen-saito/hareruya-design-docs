/**
 * F01-01 本店ECTOP の続き（2026-11-26。一度見送ったケースの見直しで実装した分）。正本: cases/F01-01_test_cases.tsv
 * 055: デッキ採用枚数ランキングの保存済みの結果（表示後に採用枚数を書き換えても変わらない）。
 */
import { test } from "@playwright/test";
import { 採用枚数を読む, 採用枚数を書き換える } from "../../db/f01_01_write";
import { caseTest, expect } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import { F0101TopPage } from "../../pages/front/f01_01_top";
import "../../seeds/f01-01";
import "../../seeds/f01-01-top";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
type 順位の商品 = { 順位: string; 商品名: string; SALE: boolean; 言語: string };
const 一覧 = (商品: 順位の商品[]) => 商品.map((x) => `${x.順位}位 ${x.商品名}`);

caseTest("IT-F01-01-055", async ({ page, step, expected }) => {
  const top = new F0101TopPage(page);
  const フォーマット = rc("F0101-055-FMT");
  let 最初: 順位の商品[] = [];
  let 再表示: 順位の商品[] = [];
  const 開いて読む = async (): Promise<順位の商品[]> => {
    await top.本店TOPを開く("ja");
    await top.ランキング欄().scrollIntoViewIfNeeded();
    await top.フォーマットを選ぶ(フォーマット);
    await top.表示中のランキング().scrollIntoViewIfNeeded();
    return top.表示中のランキングの商品();
  };
  await step(1, async () => {
    最初 = await 開いて読む();
  });
  await step(2, async () => {
    note(`専用フォーマット「${フォーマット}」（実行の印つき）のタブを選んで読んだ。最初に表示されたランキング: ${一覧(最初).join(" / ") || "なし"}`);
  });
  await step(3, async () => {
    const 一位 = rc("DECK-01-055");
    const 最下位 = rc("DECK-31-055");
    const 前 = { 一位: 採用枚数を読む(一位), 最下位: 採用枚数を読む(最下位) };
    note(`書き換える前の採用枚数: ${一位} ${前.一位}枚・${最下位} ${前.最下位}枚`);
    採用枚数を書き換える("IT-F01-01-055: 1位商品の採用枚数を31から1へ", 一位, 1);
    採用枚数を書き換える("IT-F01-01-055: 31位商品の採用枚数を1から100へ", 最下位, 100);
    expect.soft(採用枚数を読む(一位), "書き換え後の1位商品の採用枚数").toBe(1);
    expect.soft(採用枚数を読む(最下位), "書き換え後の31位商品の採用枚数").toBe(100);
  });
  await step(4, async () => {
    再表示 = await 開いて読む();
    note(`再表示したランキング: ${一覧(再表示).join(" / ") || "なし"}`);
  });
  await expected(async () => {
    expect.soft(最初.length, "最初に表示されたランキングの商品の数（表示されたうえで比べる）").toBeGreaterThan(0);
    expect.soft(一覧(再表示), "再表示したランキングが最初に表示されたランキングから変わらない").toEqual(一覧(最初));
  });
});
