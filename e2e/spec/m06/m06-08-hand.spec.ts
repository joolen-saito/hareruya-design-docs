/**
 * M06-08 買取集計データ(検索入力) の、買取集計バッチで集計したデータを検索するケース（006・014）。正本: cases/M06-08_test_cases.tsv
 * 依頼者 2026-12-11「すべておすすめで」（買取集計バッチをバッチサーバーで手で流す）。ほかのケースは spec/m06/m06-08.spec.ts。
 *
 * - 買取（明細1件・個別入力商品1件）を DB で足し、シードの中でバッチサーバーの買取集計バッチを対象日（2100 年の日）で1回流して集計の行を作る（seeds/m06-hand.ts）。
 * - 東京店は使い回す E2E の店舗（店舗ID 221）、価格検証部門は M06-08 のほかのケースと同じ3つ目の部門（共有のマスタ）。
 * - 端数調整部門（全員が使う設定）は書き換えない（端数が0で、端数調整部門の行は作られない）。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { M0608SummaryPage } from "../../pages/admin/m06_08_summary";
import { M0608_ADMIN } from "../../seeds/m06-08";
import { M06手の対象日, M06手の店名, M06手の準備 } from "../../seeds/m06-hand";
import "../../seeds/m06-08";
import "../../seeds/m06-hand";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 斜線 = (日: string) => 日.replace(/-/g, "/");

type 行 = { 部門コード: string; 部門: string; 買取金額: number; 販売金額: number };

/** 手順1・2: 画面を開き、対象日・東京店（の役）・価格検証部門（の役）で検索して、期間全体と日別の行を読む */
async function 開いて検索する(ctx: CaseCtx, no: "006" | "014"): Promise<{ 期間全体: 行[]; 日別: (行 & { 集計日: string })[] }> {
  const r = M06手の準備(`M06-08-${no}`);
  await loginAdmin(ctx.page, M0608_ADMIN(no));
  const s = new M0608SummaryPage(ctx.page);
  let 期間全体: 行[] = [];
  let 日別: (行 & { 集計日: string })[] = [];
  await ctx.step(1, async () => { await s.open(); });
  await ctx.step(2, async () => {
    await s.集計日を入れる(r.日, r.日);
    await s.買取店舗を選ぶ(M06手の店名());
    await s.部門を選ぶ(r.部門.部門名);
    await s.検索する();
    期間全体 = await s.期間全体の行();
    日別 = await s.日別の行();
  });
  supplement(`正本の集計日 2026/09/03 は、シードで買取集計バッチを手で流した対象日 ${斜線(r.日)} に読み替えた（cron の回の対象日と重ならず、ほかの方の買取・集計の行が無い日）。`
    + `東京店は使い回す E2E の店舗「${M06手の店名()}」（店舗ID ${r.店舗ID}）、価格検証部門は「${r.部門.部門名}」（コード ${r.部門.部門コード}）で選んだ`);
  note(`検索結果: 期間全体 ${期間全体.map((x) => `${x.部門コード} ${x.部門} ${x.買取金額}/${x.販売金額}`).join("、") || "なし"}。日別 ${日別.map((x) => `${x.集計日} ${x.部門コード} ${x.買取金額}/${x.販売金額}`).join("、") || "なし"}`);
  return { 期間全体, 日別 };
}

caseTest("IT-M06-08-006", async (ctx) => {
  const { 期間全体, 日別 } = await 開いて検索する(ctx, "006");
  const r = M06手の準備("M06-08-006");
  const 期待: 行 = { 部門コード: r.部門.部門コード, 部門: r.部門.部門名, 買取金額: 3000, 販売金額: 7000 };
  await ctx.expected(async () => {
    expect.soft(期間全体, `期間全体の「集計」に、買取集計バッチで集計した ${斜線(r.日)}（正本の 2026/09/03）の価格検証部門の行（買取金額3000・販売金額7000）が表示される`).toEqual([期待]);
    expect.soft(日別, `「日別」に、${斜線(r.日)} の価格検証部門の行が表示される`).toEqual([{ 集計日: 斜線(r.日), ...期待 }]);
  });
});

caseTest("IT-M06-08-014", async (ctx) => {
  const { 期間全体, 日別 } = await 開いて検索する(ctx, "014");
  const r = M06手の準備("M06-08-014");
  let 販売: { 期間全体: number[]; 日別: number[] } = { 期間全体: [], 日別: [] };
  await ctx.step(3, async () => {
    販売 = { 期間全体: 期間全体.map((x) => x.販売金額), 日別: 日別.map((x) => x.販売金額) };
    note(`期間全体の販売金額: ${販売.期間全体.join("・") || "なし"}。日別の販売金額: ${販売.日別.join("・") || "なし"}`);
  });
  await ctx.expected(async () => {
    expect.soft(販売.期間全体, "期間全体の販売金額（個別入力商品以外の基準価格3000＋個別入力商品の販売価格4000）").toEqual([7000]);
    expect.soft(販売.日別, `日別（${斜線(r.日)}）の販売金額`).toEqual([7000]);
  });
});
