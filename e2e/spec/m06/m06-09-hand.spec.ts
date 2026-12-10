/**
 * M06-09 買取集計データCSV出力 の、買取集計バッチで集計した販売金額を CSV で確かめるケース（007）。正本: cases/M06-09_test_cases.tsv
 * 依頼者 2026-12-11「すべておすすめで」（買取集計バッチをバッチサーバーで手で流す）。ほかのケースは spec/m06/m06-09.spec.ts・m06-09-b.spec.ts。
 *
 * - 買取（明細1件・個別入力商品1件）を DB で足し、シードの中でバッチサーバーの買取集計バッチを対象日（2100 年の日）で1回流して集計の行を作る（seeds/m06-hand.ts）。
 * - M06-09試験店舗007 は使い回す E2E の店舗（店舗ID 221）、価格検証部門は M06-08 と同じ3つ目の部門（共有のマスタ）。
 * - 端数調整部門（全員が使う設定）は書き換えない（端数が0で、端数調整部門の行は作られない）。
 */
import { Page, test } from "@playwright/test";
import fs from "node:fs";
import { expect, caseTest } from "../../lib/case";
import { decodeCsvBytes, parseCsv } from "../../lib/csv";
import { CSVの内容を画面の枠に出す, CSVの枠のセル, CSVの枠のデータ行 } from "../../lib/evidence_other";
import { loginAdmin } from "../../lib/session";
import { SummaryPage } from "../../pages/admin/m06_09_summary";
import { M0609_ADMIN } from "../../seeds/m06-09-b";
import { M06手の店名, M06手の準備 } from "../../seeds/m06-hand";
import "../../seeds/m06-09-b";
import "../../seeds/m06-hand";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 斜線 = (日: string) => 日.replace(/-/g, "/");

/** CSVダウンロードを押し、ダウンロードされたファイル名と行（見出しを含む）を返す。読んだ CSV は画面の枠に書き出して残す */
async function CSVをダウンロードする(page: Page, s: SummaryPage): Promise<{ ファイル名: string; 行: string[][] }> {
  const dl = page.waitForEvent("download", { timeout: 60_000 });
  await s.CSVダウンロードのボタン().click({ timeout: 30_000 });
  const d = await dl;
  const 行 = parseCsv(decodeCsvBytes(fs.readFileSync(await d.path())));
  await CSVの内容を画面の枠に出す(page, [{ 題: `ファイル名：${d.suggestedFilename()}`, 行 }]);
  return { ファイル名: d.suggestedFilename(), 行 };
}

caseTest("IT-M06-09-007", async ({ page, step, expected }) => {
  const r = M06手の準備("M06-09-007");
  await loginAdmin(page, M0609_ADMIN);
  const s = new SummaryPage(page);
  await step(1, async () => { await s.open(); });
  await step(2, async () => {
    await s.集計日を入れる(r.日, r.日);
    await s.買取店舗を選ぶ(M06手の店名());
    await s.部門を選ぶ(r.部門.部門名);
    await s.検索する();
  });
  let csv = { ファイル名: "", 行: [] as string[][] };
  await step(3, async () => { csv = await CSVをダウンロードする(page, s); });
  await step(4, async () => {
    note(`CSV「${csv.ファイル名}」のデータ行: ${csv.行.slice(1).map((x) => x.join(",")).join(" / ") || "なし"}`);
  });
  supplement(`正本の集計日 2026/09/03 は、シードで買取集計バッチを手で流した対象日 ${斜線(r.日)} に読み替えた（cron の回の対象日と重ならず、ほかの方の買取・集計の行が無い日）。`
    + `M06-09試験店舗007 は使い回す E2E の店舗「${M06手の店名()}」（店舗ID ${r.店舗ID}）、価格検証部門は「${r.部門.部門名}」（コード ${r.部門.部門コード}）で選んだ`);
  await expected(async () => {
    await expect.soft(CSVの枠のデータ行(page, 0), "CSVのデータ行（対象日・価格検証部門の1行）").toHaveCount(1);
    await expect.soft(CSVの枠のセル(page, 0, 0, "集計日"), "データ行の集計日").toHaveText(斜線(r.日));
    await expect.soft(CSVの枠のセル(page, 0, 0, "部門コード"), "データ行の部門コード（価格検証部門）").toHaveText(r.部門.部門コード);
    await expect.soft(CSVの枠のセル(page, 0, 0, "販売金額"), "販売金額（個別入力商品以外の基準価格3000＋個別入力商品の販売価格4000）").toHaveText("7000");
  });
});
