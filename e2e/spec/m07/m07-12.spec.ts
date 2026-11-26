/**
 * M07-12 買取商品履歴CSV（選択した商品履歴取得）。正本: cases/M07-12_test_cases.tsv
 * シード: seeds/m07-12.ts。画面の部品は M07-10 と同じ（pages/admin/m07_10_history.ts）。
 * 決め打ちの商品コードは実行の印つきの値で作ってあり、ケースの文の同じ値も印つきの値として確かめる（lib/run_marker.ts）。
 */
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { loginAdmin } from "../../lib/session";
import { CSVの全行, CSVの内容を画面の枠に出す, CSVの枠の列 } from "../../lib/evidence_other";
import { CSVを読む } from "../../pages/admin/m07_buy";
import { HistoryPage } from "../../pages/admin/m07_10_history";
import { M0712_FGADMIN } from "../../seeds/m07-12";
import { rc } from "../../lib/run_marker";

const 品 = (n: string, 枝: string): string => rc(`M0712-FG${n}-${枝}`);

/** 手順1〜6: ログイン → 履歴の検索入力 → 会員IDで検索 → 付ける商品を選ぶ → 選択した商品履歴取得 → CSVを開く */
async function CSVを選んで取得する(ctx: CaseCtx, n: string, 付ける: string[]): Promise<Record<string, string>[]> {
  const { page, notes, step } = ctx;
  const h = new HistoryPage(page);
  let 行: Record<string, string>[] = [];
  await step(1, async () => { await loginAdmin(page, M0712_FGADMIN); });
  await step(2, async () => { await h.開く(); });
  await step(3, async () => { await h.会員IDを入れる(notes.get(`〔会員ID-M0712-${n}〕`)); await h.検索する(); });
  await step(4, async () => { for (const x of 付ける) await h.対象にする(品(n, x)); });
  await step(5, async () => {
    const file = await h.CSVをダウンロードする("選択した商品履歴取得");
    const csv = await CSVを読む(file);
    行 = csv.行;
    await h.CSVダウンロードの選択肢を閉じる();
    await CSVの内容を画面の枠に出す(page, [{ 題: `ファイル名：${file.suggestedFilename()}`, 行: CSVの全行(csv) }]);
  });
  await step(6, async () => { /* ダウンロードしたCSVの行は手順5で読み、画面の枠に出した */ });
  return 行;
}

caseTest("IT-M07-12-011", async (ctx) => {
  const 行 = await CSVを選んで取得する(ctx, "011", ["PA", "PC"]);
  await ctx.expected(async () => {
    const 列 = CSVの枠の列(ctx.page, 0, "商品コード");
    const 一致 = (x: string) => 列.filter({ hasText: new RegExp(`^${品("011", x)}$`) });
    expect.soft(行.filter((r) => r["商品コード"] === 品("011", "PA")).length, `商品コード ${品("011", "PA")} の行の数`).toBe(1);
    expect.soft(行.filter((r) => r["商品コード"] === 品("011", "PC")).length, `商品コード ${品("011", "PC")} の行の数`).toBe(1);
    expect.soft(行.filter((r) => r["商品コード"] === 品("011", "PB")).length, `商品コード ${品("011", "PB")}（チェックを付けていない行）の行の数`).toBe(0);
    await expect.soft(一致("PA"), "CSVの枠に出力された PA の行（1行）").toHaveCount(1);
    await expect.soft(一致("PC"), "CSVの枠に出力された PC の行（1行）").toHaveCount(1);
    await expect.soft(一致("PB"), "CSVの枠に PB の行は出力されない").toHaveCount(0);
  });
});

caseTest("IT-M07-12-012", async (ctx) => {
  const 行 = await CSVを選んで取得する(ctx, "012", ["PA"]);
  await ctx.expected(async () => {
    const 対象 = 行.filter((r) => r["商品コード"] === 品("012", "PA"));
    expect.soft(対象.length, `商品コード ${品("012", "PA")} の行の数`).toBe(1);
    expect.soft(対象[0]?.["入庫数"] ?? "（行が無い）", "入庫数の列").toBe("12");
  });
});
