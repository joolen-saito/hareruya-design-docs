/**
 * B02-01 期間別販売数集計（cron の回を待つ形）。正本: cases/B02-01_test_cases.tsv
 * 実装したのは 001・002・003・005・008・016・021・022・030・031 の10件。005 は seeds/b02-0103-cron.ts、ほかは seeds/b02-01-orders-cron.ts
 * （受注はフロントの注文の代わりに DB で足す。注文日・ステータス・数量・配送先店舗はシード表の値）。
 * - 準備の回: シードが商品を作り、前回の販売数の行（各9）を DB で足して、次の cron の回（毎日 0:00）を記録に残し、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   手順2で DB の販売数集計データ（読むだけ）を見る。
 * - 正本の「バッチB02-01『期間別販売数集計』を入力引数を指定せず起動する」は、cron の回（bin/console eccube:aggregate-sales。引数なし）を待つことに読み替える。
 * 書いていないもの（12/03）: 004・032・033（閉店の店舗。店舗は作らない）、009（同じ日に2回）、010・014・017（実行コンソールの出力・引数）、
 * 018〜020・023〜027・029・034・035（スマレジ由来・統合受注。スマレジの取引の取込が要る）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める } from "../../lib/cron_wait";
import { B0201の販売数の行, B0201の行 } from "../../db/b02_0103_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { B0201_COMMAND, B0201_03の準備 } from "../../seeds/b02-0103-cron";
import { B0201受注の準備 } from "../../seeds/b02-01-orders-cron";
import "../../seeds/b02-0103-cron";
import "../../seeds/b02-01-orders-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 期間 = ["当日", "昨日", "3日間", "1週間", "1か月", "90日間", "180日間", "365日間"];

type 準備 = { 今回作った: boolean; ファイル: string; 記録: { 作成完了ms: number; 作成完了?: string; 回: { 予定ms: number; 予定: string } } };
async function 起動を確かめる(ctx: CaseCtx, s: 準備, 番号: string): Promise<cronの回> {
  supplement("正本の「バッチB02-01『期間別販売数集計』を入力引数を指定せず起動する」は、バッチサーバーの cron（毎日 0:00。bin/console eccube:aggregate-sales。引数なし）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B02-01-${番号} の商品（受注・前回の販売数の行）を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（期間別販売数集計）`);
  const 予定 = s.記録.回;
  const 回 = cronの実行(B0201_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron の期間別販売数集計の実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}`, [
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

caseTest("IT-B02-01-005", async (ctx) => {
  const S = "S-B02-01-STALE-005";
  let rows: B0201の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201_03の準備(S), "005"); });
  await ctx.step(2, async () => {
    const s = B0201_03の準備(S).記録;
    const a = s.商品[0];
    rows = B0201の販売数の行(a.規格ID);
    await 読み取った内容を出す(ctx.page, "DB の販売数集計データ", `商品規格ID ${a.規格ID}（〔商品規格ID-B0201-005A〕・${a.商品コード}）の行（読むだけ）。準備の回で足した行は行ID ${s.前回の行?.行ID}（${s.前回の行?.更新日時}・各 ${s.前回の行?.値.join("・")}）`, [
      { 見出し: ["行ID", "支店ID", "販売場所", ...期間, "更新日時"], 行: rows.map((r) => [r.行ID, r.支店ID, r.販売場所, ...r.値, r.更新日時]) },
    ]);
    supplement("正本の支店「B02-01集計店-005」は作らず、試験支店（1574）に読み替えた（2026-11-13 店舗は作らない）");
  });
  await ctx.expected(async () => {
    const s = B0201_03の準備(S).記録;
    const row = rows.find((r) => r.支店ID === s.支店ID && r.販売場所 === "ECCUBE");
    note(`商品規格ID ${s.商品[0].規格ID}・支店ID ${s.支店ID} の行: ${row ? `${期間.map((k, i) => `${k} ${row.値[i]}`).join("・")}（更新日時 ${row.更新日時}）` : "無い"}`);
    expect.soft(row ? 1 : 0, `商品規格ID 〔商品規格ID-B0201-005A〕（${s.商品[0].規格ID}）・支店ID 〔支店ID-B0201-005〕（${s.支店ID}）の販売数集計データの行が残っている`).toBe(1);
    expect.soft(row ? row.値.slice(1) : [], "昨日から365日間までの各販売数が9のまま残る").toEqual([9, 9, 9, 9, 9, 9, 9]);
  });
});

// ---- 受注で作るケース（seeds/b02-01-orders-cron.ts） ----

/** 手順2: DB の販売数集計データ（読むだけ）。準備の回で足した受注も出す */
async function 販売数を出す(ctx: CaseCtx, S: string): Promise<B0201の行[]> {
  const s = B0201受注の準備(S).記録;
  const p = s.商品!;
  const rows = B0201の販売数の行(p.規格ID);
  await 読み取った内容を出す(ctx.page, "DB の販売数集計データ", `商品規格ID ${p.規格ID}（${p.商品コード}）の行（読むだけ）。実行日 ${s.回.予定.slice(0, 10)}${s.前回の行 ? `。準備の回で足した前回の行は行ID ${s.前回の行.行ID}（各 ${s.前回の行.値.join("・")}）` : ""}`, [
    { 見出し: ["行ID", "支店ID", "販売場所", ...期間, "更新日時"], 行: rows.map((r) => [r.行ID, r.支店ID, r.販売場所, ...r.値, r.更新日時]) },
    { 見出し: ["準備の回の受注", "受注ID", "配送先店舗", "ステータス", "数量", "注文日時"], 行: s.受注.map((o) => [o.呼び名, o.受注ID, o.支店ID, o.状態, o.数量, o.注文日時]) },
  ]);
  supplement("正本の支店（B02-01集計店・B02-01支店A・B0201-CB0NN-集計店）は作らず、試験支店（1574）に読み替えた（2026-11-13 店舗は作らない）。"
    + "受注はフロントの支店サイトでの注文の代わりに、E2E の商品の受注・配送・商品明細を DB で足した（注文日・ステータス・数量・配送先店舗はシード表の値。E2E の商品は在庫0で、001 は数量32,768 まで要る）");
  return rows;
}
const 行 = (rows: B0201の行[], 支店ID: string) => rows.filter((r) => r.支店ID === 支店ID && r.販売場所 === "ECCUBE");
const 行の文 = (r: B0201の行 | undefined) => (r ? `${期間.map((k, i) => `${k} ${r.値[i]}`).join("・")}（更新日時 ${r.更新日時}）` : "無い");

type 確かめ = { 実際: unknown; 期待: unknown; 名: string };
/** 昨日〜365日間の7つの確かめ（当日は見ない） */
function 七つ(S: string, 支店ID: string, rows: B0201の行[], 期待: number[], 名: string): 確かめ[] {
  const s = B0201受注の準備(S).記録;
  const r = 行(rows, 支店ID);
  note(`商品規格ID ${s.商品!.規格ID}・支店ID ${支店ID} の行: ${r.length === 1 ? 行の文(r[0]) : `${r.length} 行`}`);
  return [
    { 実際: r.length, 期待: 1, 名: `商品規格ID 〔商品規格ID-B0201-${s.番号}〕（${s.商品!.規格ID}）・支店ID ${支店ID}（${名}）の販売数集計データの行が1行ある` },
    { 実際: r[0] ? r[0].値.slice(1) : [], 期待, 名: `${名}の昨日・3日間・1週間・1か月・90日間・180日間・365日間の販売数` },
  ];
}

caseTest("IT-B02-01-001", async (ctx) => {
  const S = "S-B02-01-PERIOD-001";
  let rows: B0201の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201受注の準備(S), "001"); });
  await ctx.step(2, async () => { rows = await 販売数を出す(ctx, S); });
  await ctx.expected(async () => {
    for (const c of 七つ(S, B0201受注の準備(S).記録.支店ID, rows, [6, 31, 127, 511, 2047, 8191, 32767], "支店")) expect.soft(c.実際, c.名).toEqual(c.期待);
  });
});

caseTest("IT-B02-01-002", async (ctx) => {
  const S = "S-B02-01-STATUS-002";
  let rows: B0201の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201受注の準備(S), "002"); });
  await ctx.step(2, async () => { rows = await 販売数を出す(ctx, S); });
  await ctx.expected(async () => {
    for (const c of 七つ(S, B0201受注の準備(S).記録.支店ID, rows, [5, 5, 5, 5, 5, 5, 5], "支店（キャンセルではない数量5だけ）")) expect.soft(c.実際, c.名).toEqual(c.期待);
  });
});

caseTest("IT-B02-01-003", async (ctx) => {
  const S = "S-B02-01-STORES-003";
  let rows: B0201の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201受注の準備(S), "003"); });
  await ctx.step(2, async () => { rows = await 販売数を出す(ctx, S); });
  await ctx.expected(async () => {
    const s = B0201受注の準備(S).記録;
    expect.soft(rows.filter((r) => r.販売場所 === "ECCUBE").length, "店舗ごとの2行に分かれる").toBe(2);
    for (const c of 七つ(S, "1", rows, [2, 2, 2, 2, 2, 2, 2], "本店（支店ID 1）")) expect.soft(c.実際, c.名).toEqual(c.期待);
    for (const c of 七つ(S, s.支店ID, rows, [3, 3, 3, 3, 3, 3, 3], "B02-01支店A（試験支店）")) expect.soft(c.実際, c.名).toEqual(c.期待);
  });
});

caseTest("IT-B02-01-008", async (ctx) => {
  const S = "S-B02-01-TODAY-008";
  let rows: B0201の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201受注の準備(S), "008"); });
  await ctx.step(2, async () => { rows = await 販売数を出す(ctx, S); });
  await ctx.expected(async () => {
    const s = B0201受注の準備(S).記録;
    const r = 行(rows, s.支店ID);
    expect.soft(r[0] ? r[0].値[0] : null, `商品規格ID 〔商品規格ID-B0201-008〕（${s.商品!.規格ID}）の当日分の販売数が0に初期化される（前回は9）`).toBe(0);
    for (const c of 七つ(S, s.支店ID, rows, [2, 2, 2, 2, 2, 2, 2], "支店")) expect.soft(c.実際, c.名).toEqual(c.期待);
  });
});

caseTest("IT-B02-01-016", async (ctx) => {
  const S = "S-B02-01-PENDING-016";
  let rows: B0201の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201受注の準備(S), "016"); });
  await ctx.step(2, async () => { rows = await 販売数を出す(ctx, S); });
  await ctx.expected(async () => {
    supplement("ステータス「決済処理中」は、新しいアプリのマスタで名前が「決済処理中」の番号で受注を作った");
    for (const c of 七つ(S, B0201受注の準備(S).記録.支店ID, rows, [5, 5, 5, 5, 5, 5, 5], "支店（決済処理中の数量7は集計されず、対応中の数量5だけ）")) expect.soft(c.実際, c.名).toEqual(c.期待);
  });
});

/** 前回の9が残るケース（021・030） */
function 前回が残る(S: string, rows: B0201の行[], 理由: string): 確かめ[] {
  const s = B0201受注の準備(S).記録;
  const r = 行(rows, s.支店ID);
  note(`商品規格ID ${s.商品!.規格ID}・支店ID ${s.支店ID} の行: ${r.length === 1 ? 行の文(r[0]) : `${r.length} 行`}（準備の回で足した行ID ${s.前回の行?.行ID}）`);
  return [
    { 実際: r.length, 期待: 1, 名: `商品規格ID 〔商品規格ID-B0201-${s.番号}〕（${s.商品!.規格ID}）・支店ID 〔支店ID-B0201-${s.番号}〕（${s.支店ID}）の販売数集計データの行が残っている` },
    { 実際: r[0] ? r[0].値.slice(1) : [], 期待: [9, 9, 9, 9, 9, 9, 9], 名: `${理由}、昨日から365日間までの各販売数が前回の9のまま残る` },
  ];
}
/** 行が足されないケース（022・031） */
function 行が無い(S: string, rows: B0201の行[], 理由: string): 確かめ[] {
  const s = B0201受注の準備(S).記録;
  note(`商品規格ID ${s.商品!.規格ID} の行: ${rows.length ? rows.map((r) => `支店ID ${r.支店ID}・${r.販売場所}・${行の文(r)}`).join("／") : "無い"}`);
  return [{ 実際: 行(rows, s.支店ID).length, 期待: 0, 名: `${理由}、商品規格ID 〔商品規格ID-B0201-${s.番号}〕（${s.商品!.規格ID}）・支店ID 〔支店ID-B0201-${s.番号}〕（${s.支店ID}）の販売数集計データの行が追加されず0件のまま` }];
}

caseTest("IT-B02-01-021", async (ctx) => {
  const S = "S-B02-01-CBECOUT-021";
  let rows: B0201の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201受注の準備(S), "021"); });
  await ctx.step(2, async () => { rows = await 販売数を出す(ctx, S); });
  await ctx.expected(async () => { for (const c of 前回が残る(S, rows, "EC受注日が集計期間外（実行日の400日前）の数量3は集計に入らず")) expect.soft(c.実際, c.名).toEqual(c.期待); });
});

caseTest("IT-B02-01-022", async (ctx) => {
  const S = "S-B02-01-CBECOUT-022";
  let rows: B0201の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201受注の準備(S), "022"); });
  await ctx.step(2, async () => { rows = await 販売数を出す(ctx, S); });
  await ctx.expected(async () => { for (const c of 行が無い(S, rows, "EC受注日が集計期間外（実行日の400日前）の数量3は集計に入らず")) expect.soft(c.実際, c.名).toEqual(c.期待); });
});

caseTest("IT-B02-01-030", async (ctx) => {
  const S = "S-B02-01-CBCANCEL-030";
  let rows: B0201の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201受注の準備(S), "030"); });
  await ctx.step(2, async () => { rows = await 販売数を出す(ctx, S); });
  await ctx.expected(async () => {
    supplement("ステータス「決済処理中」は、新しいアプリのマスタで名前が「決済処理中」の番号で受注を作った");
    for (const c of 前回が残る(S, rows, "ステータス注文取消しの数量7と決済処理中の数量5はどちらも集計から除外され")) expect.soft(c.実際, c.名).toEqual(c.期待);
  });
});

caseTest("IT-B02-01-031", async (ctx) => {
  const S = "S-B02-01-CBCANCEL-031";
  let rows: B0201の行[] = [];
  await ctx.step(1, async () => { await 起動を確かめる(ctx, B0201受注の準備(S), "031"); });
  await ctx.step(2, async () => { rows = await 販売数を出す(ctx, S); });
  await ctx.expected(async () => {
    supplement("ステータス「決済処理中」は、新しいアプリのマスタで名前が「決済処理中」の番号で受注を作った");
    for (const c of 行が無い(S, rows, "ステータス注文取消しの数量7と決済処理中の数量5はどちらも集計から除外され")) expect.soft(c.実際, c.名).toEqual(c.期待);
  });
});
