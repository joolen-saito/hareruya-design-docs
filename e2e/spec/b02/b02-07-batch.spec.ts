/**
 * B02-07 週間在庫履歴更新バッチ。正本: cases/B02-07_test_cases.tsv
 * 実装したのは 002・003・008・018・019・020（記録 review/B02-07_batch_progress_2026-12-03.md）。
 * 021・022（2万件・2万1件の商品を用意する）は、共有の開発環境に商品を2万件作ることになるので実装しない。
 *
 * - バッチは、バッチサーバーで bin/console eccube:update-weekly-stock-history を流す（lib/batch_server.ts。依頼者 2026-12-02「バッチサーバにて
 *   バッチ実行できますが慎重に」）。全店舗の在庫を読み約45分かかるので、この実行のケースをまとめて1回だけ流す（最初のケースの手順1で流し、
 *   後のケースの手順1はその結果を使う）。流す前に、バッチが動いていないこと（cron の回など）と、シードを作った日から日付が変わっていないことを確かめる。
 * - 期待結果は、正本の店舗・商品コードを読み替えたもの（seeds/b02-07-batch.ts）で、DB（読むだけ）か在庫リコメンドCSVで確かめる。
 * - 週間在庫履歴は、新しいアプリでは商品在庫（店舗×在庫区分）ごとの行。商品を作るとスマレジ在庫の商品在庫もでき、履歴が無ければ各週0の行になる。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { バッチが動いているか, バッチを流す, バッチの結果 } from "../../lib/batch_server";
import { loginAdmin } from "../../lib/session";
import { downloadRecommendCsv, readCsvRows } from "../../pages/admin/m04_16_recommend_csv";
import { 店舗とコードで在庫を検索する, 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { 本店の店名DB, 試験支店 } from "../../pages/admin/reuse_store";
import { 前回のバッチのあとに書かれたほかの行, 商品と店舗の週間在庫履歴, 週間在庫履歴, 週間在庫履歴の表 } from "../../db/b02_07_batch";
import { B0207_ADM, B0207_COMMAND, B0207のバッチの記録, B0207のバッチの結果を残す, B0207の使い回し, B0207のバッチを流し始める, B0207の起動日, B0207の組, 日本時間の今日, 作った組 } from "../../seeds/b02-07-batch";
import "../../seeds/b02-07-batch";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** この実行で1回だけ流すバッチ（同じワーカーの中） */
let バッチの回: Promise<バッチの結果> | null = null;
let 流したケース = "";

/**
 * 手順「バッチB02-07を起動する（完了を待つ）」: この起動で最初のケースなら流し、後のケースは同じ回の結果を使う。
 * ワーカーが起こし直されても二重に流さないよう、流し始めた印と結果は起動ごとの記録に残す（seeds/b02-07-batch.ts）。
 */
async function バッチを起動する(ctx: CaseCtx): Promise<バッチの結果> {
  test.info().setTimeout(Math.max(test.info().timeout, 3 * 3600_000));
  const 自分 = test.info().title.split(" ")[0];
  let 最初 = false;
  const 記録 = B0207のバッチの記録();
  if (!バッチの回 && 記録) {
    // 同じ起動の前のワーカーで流した（または流し始めた）回
    流したケース = 記録.流したケース;
    if (記録.段階 !== "流し済み") throw new Error(`同じ起動の ${記録.流したケース} でバッチを流し始めたが、結果が残っていない（${記録.開始}〜）。二重に流さないため止める`);
    if (!記録.結果) throw new Error(`同じ起動の ${記録.流したケース} で流したバッチが失敗した: ${(記録.誤り ?? "").slice(0, 1500)}`);
    バッチの回 = Promise.resolve(記録.結果);
  }
  if (!バッチの回) {
    最初 = true;
    流したケース = 自分;
    const 起動日 = B0207の起動日();
    if (日本時間の今日() !== 起動日) throw new Error(`シードを作った日 ${起動日} から日付が変わった（${日本時間の今日()}）。履歴の日時が起動日からずれるので流さない`);
    const 動いている = バッチが動いているか(B0207_COMMAND);
    if (動いている.length) throw new Error(`バッチサーバーで週間在庫履歴更新バッチが動いている: ${動いている.join(" / ")}`);
    const ほか = 前回のバッチのあとに書かれたほかの行();
    if (ほか.length) throw new Error(`前回のバッチのあとに、ほかの方が週間在庫履歴に書いた行がある（流すと消える）ので流さない: ${ほか.slice(0, 10).map((r) => `${r.商品コード}（商品在庫ID ${r.商品在庫ID}）`).join("・")}${ほか.length > 10 ? " ほか" : ""}`);
    note("流す前に、前回のバッチ（cron の回）のあとにほかの方が週間在庫履歴へ書いた行が無いことを確かめた（一時テーブルとの違い。読むだけ）。バッチは表を全部消して作り直すため");
    B0207のバッチを流し始める(自分);
    バッチの回 = (async () => {
      try {
        const r = await バッチを流す(B0207_COMMAND, [], 7200);
        B0207のバッチの結果を残す(r);
        return r;
      } catch (e) {
        B0207のバッチの結果を残す(null, String(e));
        throw e;
      }
    })();
  }
  const r = await バッチの回;
  if (日本時間の今日() !== B0207の起動日()) note(`バッチの終了時に日付が変わっていた（起動日 ${B0207の起動日()}）`);
  note(最初
    ? `バッチサーバーで「bin/console ${B0207_COMMAND}」を流した（${r.開始}〜${r.終了}・終了コード ${r.終了コード}）。この実行のケースは、この1回の結果を確かめる`
    : B0207の使い回し()
      ? `バッチは、前の実行（記録 ${B0207の使い回し()}）の ${流したケース} の手順で流した1回（${r.開始}〜${r.終了}・終了コード ${r.終了コード}）の結果を使う（前の実行では画面の操作で止まったので、画面の確かめだけ流し直した。バッチは流し直していない）`
      : `バッチは、同じ実行の ${流したケース} の手順で流した1回（${r.開始}〜${r.終了}・終了コード ${r.終了コード}）の結果を使う（全店舗の在庫を読み約45分かかるため、ケースごとには流さない）`);
  supplement("正本の「バッチB02-07を起動する」は、バッチサーバー（開発環境と同じ DB）で bin/console のコマンドを流すことで行った。参照先・業務時刻帯の設定は書き換えていない");
  await 読み取った内容を出す(ctx.page, "週間在庫履歴更新バッチの実行", 最初 ? "この手順で流した" : B0207の使い回し() ? `前の実行（記録 ${B0207の使い回し()}）の ${流したケース} で流した回` : `同じ実行の ${流したケース} で流した回`, [
    { 見出し: ["命令", "開始", "終了", "終了コード"], 行: [[`bin/console ${B0207_COMMAND} --no-interaction`, r.開始, r.終了, r.終了コード]] },
  ], r.出力.slice(-3000));
  return r;
}

/** DB の週間在庫履歴の、組の商品・店舗の行を読んで画面に出す */
async function 週間在庫履歴を読む(ctx: CaseCtx, 表: 週間在庫履歴の表, g: 作った組, 店舗ID: string) {
  const rows = 商品と店舗の週間在庫履歴(表, g.商品コード, 店舗ID);
  await 読み取った内容を出す(ctx.page, `DB の週間在庫履歴${表 === "一時テーブル" ? "一時テーブル" : "テーブル"}`, `商品コード ${g.商品コード}・店舗ID ${店舗ID} の行（読むだけ）`, [
    { 見出し: ["商品在庫ID", "在庫区分", ...Array.from({ length: 11 }, (_, i) => `${i + 1}週間前在庫`)], 行: rows.map((r) => [r.商品在庫ID, r.在庫区分, ...r.在庫]) },
  ]);
  note(`${表} の商品コード ${g.商品コード}・店舗ID ${店舗ID} の行: ${rows.map((r) => `商品在庫ID ${r.商品在庫ID}（${r.在庫区分}）: ${r.在庫.join("・")}`).join("／") || "なし"}`);
  return rows;
}

const 各 = (n: number, k = 11) => Array.from({ length: k }, () => n);

caseTest("IT-B02-07-002", async (ctx) => {
  const g = B0207の組("S-B02-07-LATEST-002");
  const ec = g.在庫[0];
  let rows: Awaited<ReturnType<typeof 週間在庫履歴を読む>> = [];
  await ctx.step(1, async () => { await バッチを起動する(ctx); });
  await ctx.step(2, async () => { rows = await 週間在庫履歴を読む(ctx, "本テーブル", g, ec.店舗ID); });
  await ctx.expected(async () => {
    const ecRows = rows.filter((r) => r.商品在庫ID === ec.商品在庫ID);
    expect.soft(ecRows.length, "EC-CUBE 在庫の行が1行").toBe(1);
    expect.soft(ecRows[0]?.在庫, "1〜11週間前在庫が順に 1、30、50、60、70、80、85、90、95、98、100").toEqual([1, 30, 50, 60, 70, 80, 85, 90, 95, 98, 100]);
    const 他 = rows.filter((r) => r.商品在庫ID !== ec.商品在庫ID);
    if (他.length) note(`同じ商品・店舗のほかの行（アプリが商品を作ったときにできたスマレジ在庫の商品在庫。履歴なし）: ${他.map((r) => `${r.在庫区分} ${r.在庫.join("・")}`).join("／")}`);
  });
});

caseTest("IT-B02-07-003", async (ctx) => {
  const g = B0207の組("S-B02-07-COMBINED-003");
  let rows: Awaited<ReturnType<typeof 週間在庫履歴を読む>> = [];
  await ctx.step(1, async () => { await バッチを起動する(ctx); });
  await ctx.step(2, async () => { rows = await 週間在庫履歴を読む(ctx, "本テーブル", g, g.在庫[0].店舗ID); });
  await ctx.expected(async () => {
    expect.soft(rows.length, "商品コード・店舗の行が1行だけ").toBe(1);
    expect.soft(rows.map((r) => r.在庫), "1〜11週間前在庫が各100（EC-CUBE在庫40とスマレジ在庫60の合算）").toEqual([各(100)]);
  });
});

/** 在庫リコメンドCSVを出して、商品コードの行（見出しつき）を返す */
async function リコメンドCSVを出す(ctx: CaseCtx, 店名: string, 商品コード: string, 手順: number[]): Promise<string[][]> {
  let csv: string[][] = [];
  await ctx.step(手順[0], async () => {
    await 店舗とコードで在庫を検索する(ctx.page, { 店名, 商品コード });
    note(`在庫検索一覧で店舗「${店名}」を選び、コードに ${商品コード} を入れて検索した`);
  });
  await ctx.step(手順[1], async () => {
    csv = await readCsvRows(await downloadRecommendCsv(ctx.page));
    const head = csv[0] ?? [];
    const i = head.indexOf("商品コード");
    const 行 = csv.slice(1).filter((r) => r[i] === 商品コード);
    await 読み取った内容を出す(ctx.page, "ダウンロードした在庫リコメンドCSV", `店舗「${店名}」・商品コード ${商品コード} の行`, [{ 見出し: head, 行 }]);
    note(`CSV の見出し: ${head.join("・")}／商品コード ${商品コード} の行: ${行.map((r) => r.join(",")).join(" ／ ") || "なし"}`);
  });
  return csv;
}

/** CSV の見出しの列の値（商品コードの行ごと） */
function 列(csv: string[][], 商品コード: string, 名前: string[]): string[][] {
  const head = csv[0] ?? [];
  const i = head.indexOf("商品コード");
  return csv.slice(1).filter((r) => r[i] === 商品コード).map((r) => 名前.map((n) => (head.indexOf(n) >= 0 ? r[head.indexOf(n)] : "（列なし）")));
}
const 週の列名 = ["一週前在庫", "二週前在庫", "三週前在庫", "一月前在庫"];

caseTest("IT-B02-07-008", async (ctx) => {
  const g = B0207の組("S-B02-07-LATEST-008");
  supplement("正本の「在庫リコメンド画面で支店選択・在庫リコメンドにチェック・移動平均集計期間を空欄で CSVダウンロード」は、新しいアプリの在庫検索一覧で店舗とコードで検索して「在庫リコメンドCSV出力」を押すことで行った（M04-16 と同じ）");
  await ctx.step(1, async () => { await バッチを起動する(ctx); });
  await ctx.step(2, async () => { await loginAdmin(ctx.page, B0207_ADM.account); note(`試験管理者 ${B0207_ADM.名前} でログインした`); });
  const csv = await リコメンドCSVを出す(ctx, 試験支店.店名, g.商品コード, [3, 4]);
  await ctx.expected(async () => {
    const head = csv[0] ?? [];
    const v = 列(csv, g.商品コード, 週の列名);
    const 週の見出し = head.filter((h) => /週.*前在庫/.test(h));
    note(`CSV の週の列（${週の列名.join("・")}）: ${JSON.stringify(v)}。CSV の見出しのうち「〜週前在庫」の列: ${週の見出し.join("・") || "なし"}`);
    expect.soft(v.length, "CSV に商品コードの行が1行").toBe(1);
    expect.soft(v[0]?.slice(0, 3), "CSV の1〜3週間前在庫（一週前・二週前・三週前在庫の列）が 1、30、50").toEqual(["1", "30", "50"]);
    expect.soft(週の見出し.length, "CSV に1〜11週間前在庫の11列が出力される").toBe(11);
  });
});

caseTest("IT-B02-07-018", async (ctx) => {
  const g = B0207の組("S-B02-07-FGSTORE-018");
  supplement("店舗「B02-07支店-B0207FG018A」は試験支店、「B02-07支店-B0207FG018B」は本店に読み替えた（店舗は作らない）。CSV は在庫検索一覧の「在庫リコメンドCSV出力」（008 と同じ）");
  await ctx.step(1, async () => { await バッチを起動する(ctx); });
  await ctx.step(2, async () => { await loginAdmin(ctx.page, B0207_ADM.account); note(`試験管理者 ${B0207_ADM.名前} でログインした`); });
  const a = await リコメンドCSVを出す(ctx, 試験支店.店名, g.商品コード, [3, 4]);
  let b: string[][] = [];
  await ctx.step(5, async () => {
    const 本店 = 本店の店名DB();
    await 店舗とコードで在庫を検索する(ctx.page, { 店名: 本店, 商品コード: g.商品コード });
    b = await readCsvRows(await downloadRecommendCsv(ctx.page));
    const head = b[0] ?? [];
    const i = head.indexOf("商品コード");
    await 読み取った内容を出す(ctx.page, "ダウンロードした在庫リコメンドCSV", `店舗「${本店}」・商品コード ${g.商品コード} の行`, [{ 見出し: head, 行: b.slice(1).filter((r) => r[i] === g.商品コード) }]);
    note(`店舗「${本店}」の CSV の週の列: ${JSON.stringify(列(b, g.商品コード, 週の列名))}`);
  });
  await ctx.expected(async () => {
    const va = 列(a, g.商品コード, 週の列名), vb = 列(b, g.商品コード, 週の列名);
    expect.soft(va, "試験支店（FG018A）の CSV の商品の行は1行で、週の列が各40（EC-CUBE在庫10とスマレジ在庫30の合算）").toEqual([各(40, 4).map(String)]);
    expect.soft(vb, "本店（FG018B）の CSV の商品の行は1行で、週の列が各20").toEqual([各(20, 4).map(String)]);
    const head = a[0] ?? [];
    expect.soft(head.filter((h) => /週.*前在庫/.test(h)).length, "CSV に1〜11週間前在庫の11列が出力される").toBe(11);
  });
});

caseTest("IT-B02-07-019", async (ctx) => {
  const g = B0207の組("S-B02-07-FGZERO-019");
  const ec = g.在庫[0];
  let rows: Awaited<ReturnType<typeof 週間在庫履歴を読む>> = [];
  await ctx.step(1, async () => { await バッチを起動する(ctx); });
  await ctx.step(2, async () => { rows = await 週間在庫履歴を読む(ctx, "本テーブル", g, ec.店舗ID); });
  await ctx.expected(async () => {
    const ecRows = rows.filter((r) => r.商品在庫ID === ec.商品在庫ID);
    expect.soft(ecRows.length, "EC-CUBE 在庫の行が1行").toBe(1);
    expect.soft(ecRows[0]?.在庫, "1〜5週間前在庫が各7、6〜11週間前在庫が各0").toEqual([...各(7, 5), ...各(0, 6)]);
  });
});

caseTest("IT-B02-07-020", async (ctx) => {
  const g = B0207の組("S-B02-07-FGREPLACE-020");
  const ec = g.在庫[0];
  supplement(`前回結果の「商品在庫の存在しない商品コード B0207-OLD-FG020 の行」は作れない（2つの表とも商品在庫の番号に外部キーがある）。前回結果は同じ商品の商品在庫ID ${ec.商品在庫ID} の行（各${g.前回結果}）として足し、洗い替えで今回の結果だけになるかを確かめる`);
  const 読む = (表: 週間在庫履歴の表) => 週間在庫履歴(表, [ec.商品在庫ID]);
  let 一時: ReturnType<typeof 読む> = [], 本: ReturnType<typeof 読む> = [];
  await ctx.step(1, async () => { await バッチを起動する(ctx); });
  await ctx.step(2, async () => { await 週間在庫履歴を読む(ctx, "一時テーブル", g, ec.店舗ID); 一時 = 読む("一時テーブル"); });
  await ctx.step(3, async () => { await 週間在庫履歴を読む(ctx, "本テーブル", g, ec.店舗ID); 本 = 読む("本テーブル"); });
  await ctx.expected(async () => {
    expect.soft(一時.map((r) => r.在庫), "一時テーブル: 商品在庫の行が1行だけで、1〜11週間前在庫が各5（前回結果の各999は残らない）").toEqual([各(5)]);
    expect.soft(本.map((r) => r.在庫), "週間在庫履歴テーブル: 商品在庫の行が1行だけで、1〜11週間前在庫が各5（前回結果の各999は残らない）").toEqual([各(5)]);
  });
});
