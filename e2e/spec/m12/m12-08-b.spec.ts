/** M12-08 フォーマット売上分析 CSVダウンロードの 004（見出しの順序。2026-11-16 追加）。正本: cases/M12-08_test_cases.tsv */
import { test } from "@playwright/test";
import { expect, caseTest } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { FormatSalesPage } from "../../pages/admin/m12_analysis";
import { M1208_ADMIN } from "../../seeds/m12-08";
import { 八件 } from "../../seeds/m12-08-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

caseTest("IT-M12-08-004", async ({ page, notes, step, expected }) => {
  await loginAdmin(page, M1208_ADMIN);
  notes.get("〔売上分析タグID-M1208-004A〕"); notes.get("〔売上分析タグID-M1208-004H〕");
  const p = new FormatSalesPage(page);
  let csv: Awaited<ReturnType<FormatSalesPage["CSVを取得する"]>> = null;
  await step(1, async () => { await p.open(); });
  await step(2, async () => { await p.通販.setChecked(true, { timeout: 20_000 }); await p.店舗.setChecked(true, { timeout: 20_000 }); });
  await step(3, async () => { await p.月を入れる("2026-04"); });
  await step(4, async () => {
    note("CSVダウンロードの操作は検索を実行したあとに現れる（正本の手順に検索ボタンを押す手順が無い）ので、この手順の中で先に検索ボタンを押した");
    await p.検索する();
    csv = await p.CSVを取得する();
  });
  let 見出し: string[] = [];
  await step(5, async () => {
    expect(csv, "ダウンロードしたCSV").not.toBeNull();
    note(`ブラウザのダウンロード先は試験ごとの一時の場所で、ほかの format_sales_report_ のCSVは無い。ダウンロードしたファイル: ${csv?.fileName ?? "なし"}`);
    見出し = csv?.rows[0] ?? [];
  });
  await expected(async () => {
    expect.soft(見出し, "CSVのヘッダ行").toEqual(["日", ...八件, "その他(カード)", "その他", "合計"]);
  });
});
