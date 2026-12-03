/**
 * B02-03 期間別入庫数集計（cron の回を待つ形）。正本: cases/B02-03_test_cases.tsv
 * 実装したのは 005 の1件（対象となる在庫変動履歴が無い商品の前回の入庫数が残るか）。seeds/b02-0103-cron.ts。
 * - 準備の回: シードが商品を作り、前回の入庫数の行（各77）を DB で足して、次の cron の回（毎日 0:00）を記録に残し、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   手順2で DB の専用の集計データ（読むだけ）を見る。
 * - 正本の「期間別入庫数集計バッチを手動実行する」は、cron の回（bin/console eccube:aggregate-stock-up）を待つことに読み替える。
 * ほかのケースは、日付をずらした在庫履歴・閉店の店舗・本店の支店ID 0 の行が要り、まだ書いていない（12/03）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める } from "../../lib/cron_wait";
import { B0203の入庫数の行, B0203の行 } from "../../db/b02_0103_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B0203_COMMAND, B0201_03の準備 } from "../../seeds/b02-0103-cron";
import "../../seeds/b02-0103-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 期間 = ["当日", "前日", "3日間", "1週間", "2週間", "3週間", "1ヶ月間", "90日間", "180日間", "365日間"];

async function 起動を確かめる(ctx: CaseCtx, シードID: string, 番号: string): Promise<cronの回> {
  const s = B0201_03の準備(シードID);
  supplement("正本の「期間別入庫数集計バッチを手動実行する」は、バッチサーバーの cron（毎日 0:00。bin/console eccube:aggregate-stock-up）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B02-03-${番号} の商品と前回の入庫数の行を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（期間別入庫数集計）`);
  const 予定 = s.記録.回;
  const 回 = cronの実行(B0203_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron の期間別入庫数集計の実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）", "予定の回か"], 行: 回.map((r, i) => [i + 1, r.開始, r.終了 ?? "（流れている途中）", Math.abs(r.開始ms - 予定.予定ms) < 120_000 ? "予定の回" : ""]) },
  ]);
  const r = 回.find((x) => Math.abs(x.開始ms - 予定.予定ms) < 120_000);
  if (!r || r.終了ms === null) {
    const 過ぎた = Date.now() > 予定.予定ms + 30 * 60_000;
    throw new Error(`予定の cron の回 ${予定.予定} が${!r ? (過ぎた ? "、cron の記録に無い（流れなかった）" : "まだ来ていない。そのあとに流し直す") : "まだ流れている途中。終わってから流し直す"}（未判定・バッチ未実行）`);
  }
  note(`cron の回 ${r.開始}〜${r.終了}（予定の回 ${予定.予定}）`);
  return r;
}

caseTest("IT-B02-03-005", async (ctx) => {
  const S = "S-B02-03-UNCHANGED-005";
  let rows: B0203の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, S, "005"); });
  await ctx.step(2, async () => {
    const s = B0201_03の準備(S).記録;
    const a = s.商品[0];
    rows = B0203の入庫数の行(a.規格ID);
    await 読み取った内容を出す(ctx.page, "DB の専用の集計データ（期間別入庫数）", `商品コード ${a.商品コード}（正本の B0203-006-005。商品規格ID ${a.規格ID}）の行（読むだけ）。準備の回で足した行は行ID ${s.前回の行?.行ID}（${s.前回の行?.更新日時}・各 ${s.前回の行?.値.join("・")}）`, [
      { 見出し: ["行ID", "支店ID", "在庫場所ID", ...期間, "更新日時"], 行: rows.map((r) => [r.行ID, r.支店ID, r.在庫場所ID, ...r.値, r.更新日時]) },
    ]);
    supplement(`正本の店舗「TOKYO-005」は試験支店（1574）、在庫場所「A-03-005」は試験支店の商品在庫の在庫場所（${s.在庫場所ID}）、在庫区分 NM は EC-CUBE 在庫に読み替えた（店舗・在庫場所は作らない）`);
  });
  await ctx.expected(async () => {
    const s = B0201_03の準備(S).記録;
    const row = rows.find((r) => r.支店ID === s.支店ID && r.在庫場所ID === s.在庫場所ID);
    note(`商品コード ${s.商品[0].商品コード}・支店ID ${s.支店ID}・在庫場所ID ${s.在庫場所ID} の行: ${row ? `${期間.map((k, i) => `${k} ${row.値[i]}`).join("・")}（更新日時 ${row.更新日時}）` : "無い"}`);
    expect.soft(row ? 1 : 0, `商品コード B0203-006-005（${s.商品[0].商品コード}）・店舗 TOKYO-005（試験支店）・在庫場所 A-03-005 の集計データの行が残っている`).toBe(1);
    expect.soft(row ? row.値 : [], "対象となる在庫変動履歴がない B0203-006-005 の当日から365日間までの集計値が、実行前の77のまま残る").toEqual([77, 77, 77, 77, 77, 77, 77, 77, 77, 77]);
  });
});
