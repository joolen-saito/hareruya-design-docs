/**
 * F07-01 イベント大会TOP のうち、共有のバナー設定・共有のブロック（イベント協賛企業様）を書き換える見送りケース（2026-11-16 に足した）。正本: cases/F07-01_test_cases.tsv
 * 前提は seeds/f07-01.ts（後半）。書き換える前に全部を画面で控え、ケースの終わりに戻して確かめる。1本だけで流す（config/solo_cases.tsv）。
 */
import { Page, test } from "@playwright/test";
import { caseTest, CaseBody, expect } from "../../lib/case";
import { EventTopPage } from "../../pages/front/f07_01_event_top";
import { F0701_048のリンク, F0701_SPONSORのリンク } from "../../seeds/f07-01";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 店の注記 = "店舗は作らず、E2E が使い回す試験店A（120・121 の他店は試験店B）で読み替えた。バナーの画像は、画像のアップロードでなく、もとからある画像なしの画像のアドレスで作った（画像alt属性で見分ける）";

async function 押して移る(page: Page, link: ReturnType<Page["locator"]>): Promise<string> {
  await link.scrollIntoViewIfNeeded();
  const before = page.url();
  await Promise.all([page.waitForURL((u) => u.toString() !== before, { timeout: 120_000 }), link.click({ noWaitAfter: true })]);
  await page.waitForLoadState("load");
  return new URL(page.url()).pathname;
}

caseTest("IT-F07-01-046", async ({ page, notes, step, expected }) => {
  const top = new EventTopPage(page);
  let alts: string[] = [];
  await step(1, async () => { await top.open(notes.get("〔店舗ID-F0701-046〕")); });
  await step(2, async () => { await top.大会特設ページの欄.scrollIntoViewIfNeeded().catch(() => undefined); alts = await top.バナーのalt一覧(top.大会特設ページの欄); });
  note(`${店の注記}。大会特設ページ一覧: ${alts.join(" / ") || "なし"}`);
  await expected(async () => {
    expect.soft([...alts].sort(), "大会特設ページ一覧に表示されたバナー（特設のみ・スライド + 特設の2件だけ）").toEqual(["FEATURE-BOTH-046", "FEATURE-ONLY-046"]);
    expect.soft(alts.includes("FEATURE-SLIDE-046"), "表示タイプ「スライド」の FEATURE-SLIDE-046 が表示されない").toBe(false);
  });
});

caseTest("IT-F07-01-047", async ({ page, notes, step, expected }) => {
  const top = new EventTopPage(page);
  let alts: string[] = [];
  await step(1, async () => { await top.open(notes.get("〔店舗ID-F0701-047〕")); });
  await step(2, async () => { await top.大会特設ページの欄.scrollIntoViewIfNeeded().catch(() => undefined); alts = await top.バナーのalt一覧(top.大会特設ページの欄); });
  note(`${店の注記}。表示条件を満たすバナーは FEATURE-LIMIT-047-01〜11（特設のみ）。大会特設ページ一覧: ${alts.join(" / ") || "なし"}`);
  await expected(async () => {
    expect.soft(alts.length, "大会特設ページ一覧のバナーの枚数").toBe(10);
  });
});

caseTest("IT-F07-01-048", async ({ page, notes, step, expected }) => {
  const top = new EventTopPage(page);
  let 行き先 = "";
  await step(1, async () => { await top.open(notes.get("〔店舗ID-F0701-048〕")); });
  await step(2, async () => { 行き先 = await 押して移る(page, top.バナーのリンク(top.大会特設ページの欄, "FEATURE-LINK-048")); });
  note(`${店の注記}。バナー設定のリンク先URLは試験用の ${F0701_048のリンク}`);
  await expected(async () => {
    expect.soft(行き先, "FEATURE-LINK-048 を押したあとのURL（バナー設定に登録したリンク先URL）").toBe(F0701_048のリンク);
  });
});

caseTest("IT-F07-01-049", async ({ page, notes, step, expected }) => {
  const top = new EventTopPage(page);
  let alts: string[] = [];
  await step(1, async () => { await top.open(notes.get("〔店舗ID-F0701-共有〕")); });
  await step(2, async () => { await top.協賛企業の欄.scrollIntoViewIfNeeded().catch(() => undefined); alts = await top.バナーのalt一覧(top.協賛企業の欄); });
  note(`${店の注記}。イベント協賛企業様一覧: ${alts.join(" / ") || "なし"}`);
  await expected(async () => {
    expect.soft(alts, "イベント協賛企業様一覧に表示された協賛企業（ブロックに保存した SPONSOR-A・SPONSOR-B）").toEqual(["SPONSOR-A", "SPONSOR-B"]);
  });
});

caseTest("IT-F07-01-050", async ({ page, notes, step, expected }) => {
  const top = new EventTopPage(page);
  let 行き先 = "";
  await step(1, async () => { await top.open(notes.get("〔店舗ID-F0701-共有〕")); });
  await step(2, async () => { 行き先 = await 押して移る(page, top.バナーのリンク(top.協賛企業の欄, "SPONSOR-A")); });
  note(`${店の注記}。SPONSOR-A のリンク先は試験用の ${F0701_SPONSORのリンク}`);
  await expected(async () => {
    expect.soft(行き先, "SPONSOR-A を押したあとのURL（ブロックに設定したリンク先）").toBe(F0701_SPONSORのリンク);
  });
});

function スライダー(n: string, 出る: string[], 出ない: string[], 特設を見る: boolean): CaseBody {
  return async ({ page, notes, step, expected }) => {
    const top = new EventTopPage(page);
    let slide: string[] = []; let srcs: string[] = []; let special: string[] = [];
    await step(1, async () => { await top.open(notes.get(`〔店舗ID-F0701-${n}〕`)); });
    await step(2, async () => { await page.locator(".p-hareruya-event-top__mv").scrollIntoViewIfNeeded().catch(() => undefined); slide = await top.スライドのalt一覧(); srcs = await top.スライドの画像URL一覧(); });
    if (特設を見る) await step(3, async () => { special = (await top.大会特設ページの欄.count()) ? await top.バナーのalt一覧(top.大会特設ページの欄) : []; });
    note(`${店の注記}。イベント名は実行の印つき。バナースライダー: ${slide.join(" / ") || "なし"}${特設を見る ? `。大会特設ページ一覧: ${special.join(" / ") || "なし（欄が無い）"}` : ""}`);
    await expected(async () => {
      for (const a of 出る) expect.soft(slide.includes(a), `バナースライダーに画像alt属性「${a}」のバナーが表示される`).toBe(true);
      for (const a of 出ない) expect.soft(slide.includes(a), `バナースライダーに画像alt属性「${a}」のバナーが表示されない`).toBe(false);
      // 設定バナーの画像URL（?f0701=名-印）で見分ける。イベント自身のバナーは別のアドレス（?f0701ev=）
      for (const a of 出ない) expect.soft(srcs.some((u) => u.includes(`f0701=${a}-`)), `バナースライダーに設定バナー「${a}」の画像（アドレスで見分ける）が表示されない`).toBe(false);
      for (const a of 出る) expect.soft(srcs.some((u) => u.includes(`f0701=${a}-`)), `バナースライダーに設定バナー「${a}」の画像（アドレスで見分ける）が表示される`).toBe(true);
      if (特設を見る) expect.soft(special.filter((a) => [...出る, ...出ない].includes(a)), "大会特設ページ一覧にこれらのバナーが表示されない").toEqual([]);
    });
  };
}
caseTest("IT-F07-01-100", スライダー("100", ["F0701-100-BANNER"], [], false));
caseTest("IT-F07-01-120", スライダー("120", ["F0701-120-OK"], ["F0701-120-ENDED", "F0701-120-PRIV"], true));
caseTest("IT-F07-01-121", スライダー("121", ["F0701-121-OK"], ["F0701-121-OTHER"], true));
