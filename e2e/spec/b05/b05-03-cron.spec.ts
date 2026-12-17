/**
 * B05-03 店頭注文番号初期化（cron の回を待つ形）。正本: cases/B05-03_test_cases.tsv
 * 実装したのは 001・002・005（seeds/b05-03-cron.ts）。
 * - 準備の回: シードが店内注文専用・支店店内注文専用の会員で本店・試験支店のフロントから注文し（整理番号が振られる）、次の cron の回（毎日 0:00）を
 *   記録に残し、バッチを起動する手順で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。起動の手順で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   そのあとの手順で DB（読むだけ）を見る。
 * - 正本の「バッチB05-03「店頭注文番号初期化」を起動する」は、cron の回（bin/console eccube:order:truncate-waiting-number）を待つことに読み替える。
 * 書いていないもの: 003（店頭注文番号0件の前提。ほかの方の行を消せず、001 などの準備と同じ夜には成り立たない）、004（同じ日に2回）、
 * 008・012（実行コンソールの引数・出力。手で流さない）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める } from "../../lib/cron_wait";
import { B0503の受注, B0503の採番, B0503の整理番号, B0503の整理番号の全体 } from "../../db/b05_03_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B0503_COMMAND, B0503_本店ID, B0503の準備 } from "../../seeds/b05-03-cron";
import "../../seeds/b05-03-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

async function 起動を確かめる(ctx: CaseCtx, シードID: string, 番号: string): Promise<cronの回> {
  const s = B0503の準備(シードID);
  supplement("正本の「バッチB05-03「店頭注文番号初期化」を起動する」は、バッチサーバーの cron（毎日 0:00。bin/console eccube:order:truncate-waiting-number）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B05-03-${番号} の会員・受注（店頭注文番号つき）を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（店頭注文番号初期化）`);
  const 予定 = s.記録.回;
  const 回 = cronの実行(B0503_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron の店頭注文番号初期化の実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}`, [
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

const 店の名 = (店: string) => (店 === "本店" ? "本店" : "試験支店");

caseTest("IT-B05-03-001", async (ctx) => {
  const S = "S-B05-03-MIXED-001";
  let 回: cronの回 | null = null;
  let 残り: ReturnType<typeof B0503の整理番号> = [];
  let 全体: ReturnType<typeof B0503の整理番号の全体> | null = null;
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, S, "001"); });
  await ctx.step(2, async () => {
    const s = B0503の準備(S).記録;
    残り = B0503の整理番号(s.受注.map((o) => o.受注ID));
    全体 = B0503の整理番号の全体(回!.開始ms);
    await 読み取った内容を出す(ctx.page, "DB の店頭注文番号（読むだけ）", `準備の回で作った受注4件の店頭注文番号と、全レコードの件数。cron の回の開始 ${回!.開始}`, [
      { 見出し: ["受注", "受注ID", "店舗", "準備の回の整理番号", "いまの店頭注文番号"], 行: s.受注.map((o) => [o.呼び名, o.受注ID, 店の名(o.店), o.整理番号, 残り.filter((w) => w.受注ID === o.受注ID).map((w) => w.整理番号).join("・") || "（無い）"]) },
      { 見出し: ["全レコード", "cron の回より前の注文の行", "店舗ごと"], 行: [[全体!.全部, 全体!.時刻の前, 全体!.店舗ごと.map((x) => `${x.支店ID}: ${x.件数}`).join("・") || "（無い）"]] },
    ]);
    supplement("正本の「店頭注文番号を0件にしてから…この4件だけにする」は、ほかの方の店内注文の行を消すことになるので行わない。全レコードのうち cron の回のあとの注文の行（ほかの方の注文）は、バッチの結果に入れない");
  });
  await ctx.expected(async () => {
    const s = B0503の準備(S).記録;
    note(`準備の回の4件（${s.受注.map((o) => `${o.呼び名} ${店の名(o.店)} 整理番号 ${o.整理番号}`).join("・")}）のうち、残っている店頭注文番号: ${残り.length} 件。全レコード ${全体?.全部} 件のうち cron の回より前の注文の行 ${全体?.時刻の前} 件`);
    expect.soft(残り.length, "本店の店頭注文番号2件と支店の店頭注文番号2件（受注IDとの対応を含む4件）が物理削除されている").toBe(0);
    expect.soft(全体?.時刻の前 ?? -1, "DB 上の店頭注文番号（cron の回より前の注文のもの）が0件").toBe(0);
  });
});

caseTest("IT-B05-03-002", async (ctx) => {
  const S = "S-B05-03-MIXED-002";
  let 回: cronの回 | null = null;
  let 採番: ReturnType<typeof B0503の採番> = [];
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, S, "002"); });
  await ctx.step(2, async () => {
    const s = B0503の準備(S).記録;
    採番 = B0503の採番([B0503_本店ID, s.支店ID], 回!.開始ms);
    await 読み取った内容を出す(ctx.page, "DB の店頭注文番号の採番カウンタ（読むだけ）", `店舗ごとの採番カウンタ。準備の回の注文のあとの値と、cron の回（${回!.開始}）のあとの値`, [
      { 見出し: ["店舗", "準備の回のあと", "いま", "cron の回のあとの注文の店頭注文番号"], 行: 採番.map((c) => [`${c.支店ID === B0503_本店ID ? "本店" : "試験支店"}（${c.支店ID}）`, s.採番の前.find((x) => x.支店ID === c.支店ID)?.値 ?? "", c.値 ?? "（無い）", c.時刻の後の件数]) },
    ]);
    supplement("正本の「本店・支店共用の採番カウンタ」は、新しいアプリでは店舗ごとにあるので、本店と試験支店の両方を見た。正本の「次回採番ID=57 に設定する」は共有のカウンタなので行わず、準備の回の注文で進んだ値（記録）を前の値とした。"
      + "cron の回のあとにほかの方が店内注文したときは、その件数だけ進むので、「いまの値＝cron の回のあとの注文の件数」を「次回1から開始する状態にリセットされた」と読む");
  });
  await ctx.expected(async () => {
    const s = B0503の準備(S).記録;
    note(`採番カウンタ: ${採番.map((c) => `店舗 ${c.支店ID} は準備の回のあと ${s.採番の前.find((x) => x.支店ID === c.支店ID)?.値}・いま ${c.値}（cron の回のあとの注文 ${c.時刻の後の件数} 件）`).join("／")}`);
    for (const c of 採番) {
      expect.soft(c.値, `${c.支店ID === B0503_本店ID ? "本店" : "支店（試験支店）"}の店頭注文番号の採番カウンタが、次回1から開始する状態（cron の回のあとの注文 ${c.時刻の後の件数} 件の分だけ）にリセットされている`).toBe(c.時刻の後の件数);
    }
  });
});

caseTest("IT-B05-03-005", async (ctx) => {
  const S = "S-B05-03-MIXED-005";
  let 今: ReturnType<typeof B0503の受注> = [];
  await ctx.step(1, async () => {
    const s = B0503の準備(S).記録;
    await 読み取った内容を出す(ctx.page, "実行前の受注（準備の回の記録）", `準備の回（${s.作成完了 ?? ""}）で DB から読んで記録した受注4件の金額項目と集計（記録 ${B0503の準備(S).ファイル}）`, [
      { 見出し: ["受注", "受注ID", "店舗", "ステータス", "商品小計", "送料", "手数料", "値引き", "支払合計"], 行: s.受注.map((o) => [o.呼び名, o.受注ID, 店の名(o.店), o.状態, o.小計, o.送料, o.手数料, o.値引き, o.支払合計]) },
      { 見出し: ["受注件数", "商品小計合計", "送料合計", "値引き合計", "支払合計"], 行: [[s.受注.length, ...(["小計", "送料", "値引き", "支払合計"] as const).map((k) => s.受注.reduce((a, o) => a + o[k], 0))]] },
    ]);
    supplement("正本の手順1「DBで…記録する」は、準備の回（cron の回の前）に DB から読んだ値の記録を使った");
  });
  await ctx.step(2, async () => { await 起動を確かめる(ctx, S, "005"); });
  await ctx.step(3, async () => {
    const s = B0503の準備(S).記録;
    今 = B0503の受注(s.受注.map((o) => o.受注ID));
    await 読み取った内容を出す(ctx.page, "実行後の受注（DB。読むだけ）", "受注4件の金額項目と集計", [
      { 見出し: ["受注ID", "ステータス", "削除", "商品小計", "送料", "手数料", "値引き", "支払合計"], 行: 今.map((o) => [o.受注ID, o.状態, o.削除 ? "削除" : "なし", o.小計, o.送料, o.手数料, o.値引き, o.支払合計]) },
      { 見出し: ["受注件数", "商品小計合計", "送料合計", "値引き合計", "支払合計"], 行: [[今.filter((o) => !o.削除).length, ...(["小計", "送料", "値引き", "支払合計"] as const).map((k) => 今.reduce((a, o) => a + o[k], 0))]] },
    ]);
  });
  await ctx.expected(async () => {
    const s = B0503の準備(S).記録;
    const 前 = s.受注.map((o) => ({ 受注ID: o.受注ID, 小計: o.小計, 送料: o.送料, 手数料: o.手数料, 値引き: o.値引き, 支払合計: o.支払合計 }));
    const 後 = s.受注.map((o) => 今.find((x) => x.受注ID === o.受注ID)).map((x) => (x ? { 受注ID: x.受注ID, 小計: x.小計, 送料: x.送料, 手数料: x.手数料, 値引き: x.値引き, 支払合計: x.支払合計 } : null));
    const 合計 = (rows: ({ 小計: number; 送料: number; 値引き: number; 支払合計: number } | null)[]) => [rows.filter(Boolean).length, ...(["小計", "送料", "値引き", "支払合計"] as const).map((k) => rows.reduce((a, o) => a + (o ? o[k] : 0), 0))];
    note(`実行前: ${JSON.stringify(前)}／実行後: ${JSON.stringify(後)}`);
    expect.soft(今.filter((o) => !o.削除).map((o) => o.受注ID), "受注ID 005A・005B・005C・005D の受注レコードが残っている（論理削除もされていない）").toEqual(s.受注.map((o) => o.受注ID));
    expect.soft(後, "4件の金額項目（商品小計・送料・手数料・値引き・支払合計）が実行前から変化していない").toEqual(前);
    expect.soft(合計(後), "集計結果（受注件数・商品小計合計・送料合計・値引き合計・支払合計）が実行前から変化していない").toEqual(合計(前));
  });
});
