/**
 * M14-08 カードセット詳細(登録・編集・削除) のうち、特殊セットフラグを変えたあとのデッキ検索・採用枚数ランキングの画像のケース（2026-11-28 追加。042・058・059・060）。
 * 正本: cases/M14-08_test_cases.tsv。シードは seeds/m14-08-f.ts（画像の候補が2件のカード・公開の大会デッキ・販売価格100円の商品・ランキング表示のフォーマット）。
 * 手順の「デッキ検索画面で〇〇を表示する」は、デッキ検索の詳細検索でカード名にそのカード名を入れて検索し、結果の一覧のこのケースのデッキの行の画像を見る。
 * 「採用枚数ランキング画面で〇〇を表示する」は、このケースのフォーマットのメタゲーム一覧から採用枚数ランキングを開き、スペルのランキングのそのカードの件の画像を見る。
 * 画像の取得元のファイル名は、拡張子を除いた部分で比べる（シードは画像URLの最後のファイル名だけを正本のファイル名に替えた）。
 */
import { Page, test } from "@playwright/test";
import { caseTest, expect } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { 入力する, 登録を押す, 編集画面を開く } from "../../pages/admin/m14_08_cardset";
import { expectSaved } from "../../pages/admin/common";
import { 画像のファイル名 } from "../../pages/admin/f09_06_setup";
import { DeckSearchModal, DeckTopPage } from "../../pages/front/f09_01_deck_top";
import { DeckResultPage } from "../../pages/front/f09_02_deck_result";
import { UsageRankingPage, メタゲーム一覧を開く } from "../../pages/front/f09_04_usage_ranking";
import { M1408_ADMIN } from "../../seeds/m14-08";
import { 特殊の名 } from "../../seeds/m14-08-f";
import "../../seeds/m14-08-f";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
type 見た画像 = { 数: number; ファイル名: string; 取得元: string };

async function デッキ検索の画像(page: Page, カード名: string, 選手: string): Promise<見た画像> {
  await new DeckTopPage(page).開く();
  const m = new DeckSearchModal(page);
  await m.開く();
  await m.入れる("card", カード名);
  await m.検索する();
  const 行 = (await new DeckResultPage(page).行()).filter((r) => r.プレイヤー.includes(選手));
  note(`デッキ検索の結果で、このケースのデッキ（選手 ${選手}）の行: ${行.length} 件`);
  return { 数: 行.length, ファイル名: 行[0] ? 画像のファイル名(行[0].画像) : "", 取得元: 行[0]?.画像 ?? "" };
}

async function ランキングの画像(page: Page, フォーマットID: string, カード名: string): Promise<見た画像> {
  const status = await メタゲーム一覧を開く(page, フォーマットID, "ja");
  expect(status, "メタゲーム一覧の応答").toBeLessThan(400);
  const r = new UsageRankingPage(page, "ja");
  await r.入口を押す();
  const 件 = (await r.件を読む("スペル")).filter((x) => x.名前 === カード名);
  return { 数: 件.length, ファイル名: 件[0] ? 件[0].画像のファイル名.replace(/\.[A-Za-z0-9]+$/, "") : "", 取得元: 件[0]?.画像 ?? "" };
}

function 特殊セットを変える(n: string, カード: string, 特殊: boolean, 期待: string, 使わない: string) {
  return async ({ page, notes, step, expected }: import("../../lib/case").CaseCtx) => {
    await loginAdmin(page, M1408_ADMIN);
    const 名 = 特殊の名(カード), 選手 = 特殊の名(`選手M1408-${n}`);
    let 検索: 見た画像 = { 数: 0, ファイル名: "", 取得元: "" }; let 順位: 見た画像 = { 数: 0, ファイル名: "", 取得元: "" };
    await step(1, async () => { await 編集画面を開く(page, notes.get(`〔カードセットID-M1408-${n}A〕`)); });
    await step(2, async () => { await 入力する(page, { 特殊: 特殊 }); });
    await step(3, async () => {
      const r = await 登録を押す(page);
      expect(r.sent, "カードセットの登録が送信された").toBe(true);
      await expectSaved(page, "カードセットの特殊セットフラグの変更");
    });
    await step(4, async () => { 検索 = await デッキ検索の画像(page, 名, 選手); });
    await step(5, async () => { 順位 = await ランキングの画像(page, notes.get(`〔フォーマットID-M1408-${n}〕`), 名); });
    await expected(async () => {
      expect.soft(検索.数, "デッキ検索の結果に、このケースのデッキの行がある").toBeGreaterThan(0);
      expect.soft(検索.ファイル名, `デッキ検索画面の画像の取得元のファイル名（${検索.取得元}）`).toBe(期待);
      expect.soft(検索.ファイル名, `デッキ検索画面で ${使わない} が使われない`).not.toBe(使わない);
      expect.soft(順位.数, `採用枚数ランキングに「${名}」の件がある`).toBeGreaterThan(0);
      expect.soft(順位.ファイル名, `採用枚数ランキング画面の画像の取得元のファイル名（${順位.取得元}）`).toBe(期待);
      expect.soft(順位.ファイル名, `採用枚数ランキング画面で ${使わない} が使われない`).not.toBe(使わない);
    });
  };
}

// 042: 特殊版のカードセットAを特殊セットにすると、特殊セットでない通常版（B）の画像が優先される
caseTest("IT-M14-08-042", 特殊セットを変える("042", "表示優先確認カード-042", true, "normal-042", "special-042"));
caseTest("IT-M14-08-058", 特殊セットを変える("058", "表示確認カード-M1408CB058", true, "cb058-b", "cb058-a"));
caseTest("IT-M14-08-059", 特殊セットを変える("059", "表示確認カード-M1408CB059", false, "cb059-a", "cb059-b"));
caseTest("IT-M14-08-060", 特殊セットを変える("060", "表示確認カード-M1408CB060", false, "cb060-a", "cb060-b"));
