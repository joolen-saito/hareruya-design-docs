/**
 * B05-05 スマレジ商品削除（cron の回を待つ形）。正本: cases/B05-05_test_cases.tsv
 * 実装したのは 001・002・014・015（seeds/b05-05-cron.ts）。
 * - 準備の回: シードが店頭受取の受注を作ってスマレジ試験環境へ載せ、受注ごとの状態にして、予定の cron の回（毎日 4:00）を記録に残し、
 *   手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめ、
 *   手順2で受注ごとのスマレジ商品削除の非同期処理を待ち、そのあとの手順でスマレジ試験環境（API）と DB（読むだけ）を見る。
 * - 正本の「バッチB05-05「スマレジ商品削除」を起動する」は、cron の回（bin/console eccube:smaregi:otc:delete）を待つことに読み替える（E2E からは流さない）。
 *   依頼者に頼まれてテストの外で手で流した回（記録 .runs/b0505_cron/manual_*.json。2026-12-09「b05-05は今動かして」）が準備の回のあとにあれば、その回を使う。
 * - 正本の商品コード（B0505-CANCEL-001 など）は、店頭受取注文スマレジ連携の cron が注文番号から採番してスマレジへ載せた値に読み替える（記録に残す）。
 * 書いていないもの: 004（対象が1件もないときのバッチの実行結果＝終了コード。cron の回の終了コード・出力はバッチサーバーの記録に残らず、
 * 対象を0件にするにはほかの方の受注を書き換えることになる）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import path from "node:path";
import { 記録のファイル一覧, 記録の場所, 記録を読む, 準備の回で止める } from "../../lib/cron_wait";
import * as api from "../../lib/smaregi_api";
import { B0505の削除の処理の件数, B0505の削除の対象, B0505の受注, B0505の受注の削除の処理, type B0505の処理 } from "../../db/b05_05_cron";
import { 読み取った内容を出す as 表を出す } from "../../pages/admin/b02_07_batch";
import { B0505_COMMAND, B0505の準備, type 作った受注 } from "../../seeds/b05-05-cron";
import "../../seeds/b05-05-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 読み取った内容の表を出す。まだ何も開いていないタブ（about:blank）はエビデンスに撮られないので、先に空の文書へ移ってから出す（12/09 の確かめの回で表が1枚も撮れなかった） */
async function 読み取った内容を出す(...a: Parameters<typeof 表を出す>): Promise<void> {
  if (a[0].url() === "about:blank") await a[0].goto("data:text/html;charset=utf-8,%3C!doctype%20html%3E%3Ctitle%3E%3C%2Ftitle%3E");
  await 表を出す(...a);
}

function 未判定(理由: string): never {
  throw new Error(`未判定: ${理由}（共有の開発環境で、ほかの方の受注が同じ回に載る。合否を付けない）`);
}

const 受注の = (シードID: string, 呼び名: string): 作った受注 => {
  const o = B0505の準備(シードID).記録.受注.find((x) => x.呼び名 === 呼び名);
  if (!o) throw new Error(`${シードID} の記録に受注${呼び名} が無い`);
  return o;
};

type 手で流した記録 = { 段階: string; コマンド: string; 命令: string; 開始: string; 開始ms: number; 終了: string; 終了ms: number; 終了コード: number; 出力: string; 依頼: string };

/** 準備を終えたあとに、依頼者に頼まれてテストの外で手で流した回（.runs/b0505_cron/manual_*.json）のうち最初の回。無ければ null */
function 手で流した回(以後ms: number): { ファイル: string; 記録: 手で流した記録 } | null {
  const all = 記録のファイル一覧(記録の場所("b0505_cron")).filter((f) => path.basename(f).startsWith("manual_"))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<手で流した記録>(f) }))
    .filter((x): x is { ファイル: string; 記録: 手で流した記録 } =>
      x.記録 !== null && x.記録.段階 === "手で流した" && x.記録.コマンド === B0505_COMMAND && x.記録.開始ms > 以後ms)
    .sort((a, b) => a.記録.開始ms - b.記録.開始ms);
  return all[0] ?? null;
}

/** 手順1: 予定の cron の回（毎日 4:00）か、準備の回のあとに手で流した回が流れ終えたことを確かめる。準備の回ならここで止める */
async function 起動を確かめる(ctx: CaseCtx, シードID: string, 番号: string): Promise<cronの回> {
  const s = B0505の準備(シードID);
  const cronを待つ = "正本の「バッチB05-05「スマレジ商品削除」を起動する」は、バッチサーバーの cron（毎日 4:00。bin/console eccube:smaregi:otc:delete）が流すのを待つことに読み替えた"
    + "（依頼者 2026-12-03）。実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。読むだけ）で見た。E2E からはバッチを流さない";
  if (s.今回作った) {
    supplement(cronを待つ);
    準備の回で止める(`IT-B05-05-${番号} の受注を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（スマレジ商品削除）`);
  }
  const 予定 = s.記録.回;
  const 手 = 手で流した回(s.記録.作成完了ms);
  if (手) {
    supplement(`正本の「バッチB05-05「スマレジ商品削除」を起動する」は、依頼者の指示（${手.記録.依頼}）で、準備の回のあとにバッチサーバーで cron の行と同じ命令`
      + `（${手.記録.命令}）を1回手で流したことに読み替えた。テストの外で流し、開始・終了・終了コード・出力を記録 ${path.basename(手.ファイル)} に残した。予定の cron の回（${予定.予定}）は待っていない`);
    await 読み取った内容を出す(ctx.page, "手で流したスマレジ商品削除の回", `準備を終えた ${s.記録.作成完了} のあとにバッチサーバーで1回流した回（記録 ${path.basename(手.ファイル)}）`, [
      { 見出し: ["命令", "開始", "終了", "終了コード", "出力"], 行: [[手.記録.命令, 手.記録.開始, 手.記録.終了, 手.記録.終了コード, 手.記録.出力]] },
    ]);
    note(`手で流した回 ${手.記録.開始}〜${手.記録.終了}（終了コード ${手.記録.終了コード}）`);
    return { 開始: 手.記録.開始, 開始ms: 手.記録.開始ms, 終了: 手.記録.終了, 終了ms: 手.記録.終了ms };
  }
  supplement(cronを待つ);
  const 回 = cronの実行(B0505_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron のスマレジ商品削除の実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}`, [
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

/** 手順2: 受注ごとのスマレジ商品削除の非同期処理が、待機中・実行中でなくなるまで待つ（最長5分） */
async function 処理を待つ(ctx: CaseCtx, シードID: string, 回: cronの回): Promise<Map<string, B0505の処理[]>> {
  const s = B0505の準備(シードID).記録;
  const 始め = Date.now();
  const 処理 = new Map<string, B0505の処理[]>();
  for (;;) {
    for (const o of s.受注) 処理.set(o.呼び名, B0505の受注の削除の処理(o.受注ID).filter((j) => j.作成ms >= 回.開始ms - 5000));
    const 途中 = [...処理.values()].flat().filter((j) => j.状態 === "pending" || j.状態 === "processing");
    if (途中.length === 0 || Date.now() - 始め > 5 * 60_000) break;
    await sleep(10_000);
  }
  const 回の件数 = B0505の削除の処理の件数(回.開始ms - 5000, (回.終了ms ?? 回.開始ms) + 60_000);
  const 対象 = B0505の削除の対象();
  await 読み取った内容を出す(ctx.page, "受注ごとのスマレジ商品削除の非同期処理", `cron の回 ${回.開始} のあとに積まれた処理（DB。読むだけ）。`
    + `この回に積まれたスマレジ商品削除の処理は環境全体で ${回の件数} 件（上限100件）。いまの削除の対象はほかの方の受注を含め ${対象.件数} 件`
    + `（準備を終えたときは ${s.作り終えたときの対象の件数 ?? "不明"} 件）`, [
    { 見出し: ["受注", "受注ID", "処理", "状態", "作成", "完了", "失敗の理由"],
      行: s.受注.flatMap((o) => (処理.get(o.呼び名)!.length ? 処理.get(o.呼び名)!.map((j) => [o.呼び名, o.受注ID, j.番号, j.状態, j.作成, j.完了 || "（未完了）", j.失敗の理由]) : [[o.呼び名, o.受注ID, "（無い）", "", "", "", ""]])) },
  ]);
  supplement("正本の「非同期処理の待機中・実行中のジョブがともに0件になるまで待つ」は、準備した受注のスマレジ商品削除の処理で見た（ほかの方の受注の処理も同じ表に積まれる）。"
    + "正本の「本ケース以外の削除対象受注を0件にする」は、ほかの方の行を書き換えることになるので行っていない");
  const 途中 = [...処理.values()].flat().filter((j) => j.状態 === "pending" || j.状態 === "processing");
  if (途中.length > 0) throw new Error(`スマレジ商品削除の処理が5分たっても待機中・実行中のまま（${途中.map((j) => `${j.番号}: ${j.状態}`).join("・")}）。正本「超えた場合は失敗として記録する」`);
  const 対象の受注 = s.受注.filter((o) => o.形 === "削除の対象のキャンセル" || o.形 === "引渡し済み");
  const 積まれない = 対象の受注.filter((o) => 処理.get(o.呼び名)!.length === 0);
  if (積まれない.length > 0 && 回の件数 >= 100) {
    未判定(`削除の対象の受注（${積まれない.map((o) => o.呼び名).join("・")}）の処理が積まれていない。この回は上限の100件まで、受注IDの若いほかの方の受注を処理した`);
  }
  return 処理;
}

type スマレジの見え方 = { 一覧の件数: number; 商品IDの応答: number; 商品IDの商品コード: string };
async function スマレジで検索する(ctx: CaseCtx, シードID: string, 呼び名: string[]): Promise<Map<string, スマレジの見え方>> {
  const out = new Map<string, スマレジの見え方>();
  for (const n of 呼び名) {
    const o = 受注の(シードID, n);
    const 一覧 = await api.商品コードの商品(o.スマレジ商品コード);
    const id = await api.商品IDの応答(o.スマレジの商品ID);
    out.set(n, { 一覧の件数: 一覧.length, 商品IDの応答: id.状態, 商品IDの商品コード: id.商品コード });
  }
  await 読み取った内容を出す(ctx.page, "スマレジ試験環境の商品（API で検索）", "受注の商品のスマレジ商品コード（店頭受取注文スマレジ連携の cron が採番した値）で商品の一覧を絞った件数と、"
    + "準備の回に控えたスマレジの商品IDで商品を引いた応答", [
    { 見出し: ["受注", "受注ID", "スマレジ商品コード", "スマレジの商品ID", "一覧に出る件数", "商品IDで引いた応答", "応答の商品コード"],
      行: 呼び名.map((n) => { const o = 受注の(シードID, n); const v = out.get(n)!; return [n, o.受注ID, o.スマレジ商品コード, o.スマレジの商品ID, v.一覧の件数, v.商品IDの応答, v.商品IDの商品コード]; }) },
  ]);
  supplement("正本の「スマレジプラットフォームAPI試験環境の商品確認画面で商品コード…を検索する」は、スマレジ試験環境の API の商品の一覧（商品コードで絞る）と商品IDでの取得で読んだ。"
    + "正本の商品コード（B0505-CANCEL-001 など）は、店頭受取注文スマレジ連携の cron が注文番号から採番した値に読み替えた。"
    + "論理削除された商品は、商品の一覧に出ない（削除の前は1件出ることを準備の回に確かめた）");
  for (const n of 呼び名) note(`受注${n}: スマレジ商品コード ${受注の(シードID, n).スマレジ商品コード} の一覧の件数 ${out.get(n)!.一覧の件数}・商品IDで引いた応答 ${out.get(n)!.商品IDの応答}`);
  return out;
}

async function DBで削除フラグを見る(ctx: CaseCtx, シードID: string): Promise<Map<string, ReturnType<typeof B0505の受注>>> {
  const s = B0505の準備(シードID).記録;
  const out = new Map(s.受注.map((o) => [o.呼び名, B0505の受注(o.受注ID)] as const));
  await 読み取った内容を出す(ctx.page, "DB の受注（読むだけ）", "準備の回に作った受注のスマレジ削除フラグ", [
    { 見出し: ["受注", "受注ID", "注文番号", "対応状況", "スマレジ商品コード", "スマレジ削除フラグ"],
      行: s.受注.map((o) => { const v = out.get(o.呼び名)!; return [o.呼び名, v.受注ID, v.注文番号, v.対応状況, v.スマレジ商品コード || "（未設定）", v.スマレジ削除フラグ ? "立っている" : "立っていない"]; }) },
  ]);
  return out;
}

caseTest("IT-B05-05-001", async (ctx) => {
  const S = "S-B05-05-TARGET-001";
  let 回: cronの回 | null = null;
  let 見え方 = new Map<string, スマレジの見え方>();
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, S, "001"); });
  await ctx.step(2, async () => { await 処理を待つ(ctx, S, 回!); });
  await ctx.step(3, async () => { 見え方 = await スマレジで検索する(ctx, S, ["001A", "001B"]); });
  await ctx.expected(async () => {
    expect.soft(見え方.get("001A")!.一覧の件数, `注文ステータスが「キャンセル」の商品コード「${受注の(S, "001A").スマレジ商品コード}」がスマレジ上で論理削除されている（一覧に出ない）`).toBe(0);
    expect.soft(見え方.get("001B")!.一覧の件数, `「引き渡し済み」の商品コード「${受注の(S, "001B").スマレジ商品コード}」がスマレジ上で論理削除されている（一覧に出ない）`).toBe(0);
  });
});

caseTest("IT-B05-05-002", async (ctx) => {
  const S = "S-B05-05-TARGET-002";
  let 回: cronの回 | null = null;
  let db = new Map<string, ReturnType<typeof B0505の受注>>();
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, S, "002"); });
  await ctx.step(2, async () => { await 処理を待つ(ctx, S, 回!); });
  await ctx.step(3, async () => { db = await DBで削除フラグを見る(ctx, S); });
  await ctx.expected(async () => {
    expect.soft(db.get("002A")!.スマレジ削除フラグ, `受注ID ${受注の(S, "002A").受注ID} のスマレジ削除フラグが立っている`).toBe(true);
    expect.soft(db.get("002B")!.スマレジ削除フラグ, `受注ID ${受注の(S, "002B").受注ID} のスマレジ削除フラグが立っている`).toBe(true);
  });
});

caseTest("IT-B05-05-014", async (ctx) => {
  const S = "S-B05-05-DP-MIXED-014";
  let 回: cronの回 | null = null;
  const 見え方 = new Map<string, スマレジの見え方>();
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, S, "014"); });
  await ctx.step(2, async () => { await 処理を待つ(ctx, S, 回!); });
  await ctx.step(3, async () => { (await スマレジで検索する(ctx, S, ["014A"])).forEach((v, k) => 見え方.set(k, v)); });
  await ctx.step(4, async () => { (await スマレジで検索する(ctx, S, ["014C"])).forEach((v, k) => 見え方.set(k, v)); });
  await ctx.step(5, async () => { (await スマレジで検索する(ctx, S, ["014D"])).forEach((v, k) => 見え方.set(k, v)); });
  await ctx.expected(async () => {
    expect.soft(見え方.get("014A")!.一覧の件数, `商品コード「${受注の(S, "014A").スマレジ商品コード}」（キャンセル・対象）だけがスマレジ上で論理削除されている（一覧に出ない）`).toBe(0);
    expect.soft(見え方.get("014C")!.一覧の件数, `商品コード「${受注の(S, "014C").スマレジ商品コード}」（削除フラグが立ったキャンセル）はスマレジ上で論理削除されていない（一覧に1件出る）`).toBe(1);
    expect.soft(見え方.get("014D")!.一覧の件数, `商品コード「${受注の(S, "014D").スマレジ商品コード}」（入金待ち）はスマレジ上で論理削除されていない（一覧に1件出る）`).toBe(1);
  });
});

caseTest("IT-B05-05-015", async (ctx) => {
  const S = "S-B05-05-DP-MIXED-015";
  let 回: cronの回 | null = null;
  let db = new Map<string, ReturnType<typeof B0505の受注>>();
  await ctx.step(1, async () => { 回 = await 起動を確かめる(ctx, S, "015"); });
  await ctx.step(2, async () => { await 処理を待つ(ctx, S, 回!); });
  await ctx.step(3, async () => { db = await DBで削除フラグを見る(ctx, S); });
  await ctx.expected(async () => {
    expect.soft(db.get("015A")!.スマレジ削除フラグ, `受注ID ${受注の(S, "015A").受注ID} ではスマレジ削除フラグが立っている`).toBe(true);
    expect.soft(db.get("015B")!.スマレジ削除フラグ, `受注ID ${受注の(S, "015B").受注ID} ではスマレジ削除フラグが立っていない`).toBe(false);
    expect.soft(db.get("015C")!.スマレジ削除フラグ, `受注ID ${受注の(S, "015C").受注ID} ではスマレジ削除フラグが立ったまま`).toBe(true);
    expect.soft(db.get("015D")!.スマレジ削除フラグ, `受注ID ${受注の(S, "015D").受注ID} ではスマレジ削除フラグが立っていない`).toBe(false);
  });
});
