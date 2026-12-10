/**
 * B06-02 買取集計バッチ（バッチサーバーで手で流す形）。正本: cases/B06-02_test_cases.tsv
 * 実装したのは 002（2つの対象日を1回ずつ）・028（同じ対象日を2回）。依頼者 2026-12-10「良い」（手で流す）。
 *
 * - 正本の「バッチB06-02を対象日「YYYY-MM-DD」で手動実行する」は、バッチサーバー（開発環境と同じ DB）で
 *   bin/console eccube:otc-buy-order:aggregate-summary <対象日> を流すことに読み替える（lib/batch_server.ts の許すコマンド）。
 * - バッチは引数の日の全店舗の集計の行を消して作り直す。対象日は、ほかの方の買取・集計の行が無い過去の日に読み替え（seeds/b06-02-hand.ts）、
 *   流す直前ごとに、crontab の行・同じコマンドが動いていないこと・その日の全店舗の買取と集計の数・端数調整部門の値（全員が使う設定。読むだけ）を確かめて残す。
 *   ほかの方のデータがその日にあれば流さずに止める。
 * - 1件ずつ流す（部門の控えがワーカーの中で使い回されるため。seeds/b06-02-cron.ts）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの予定, バッチが動いているか, バッチを流す, type バッチの結果 } from "../../lib/batch_server";
import { 日本時間の文 } from "../../lib/cron_wait";
import { loginAdmin } from "../../lib/session";
import { 日の買取と集計, 端数調整部門ID, 部門をIDで, type 集計の行 } from "../../db/b06_02_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { SummaryPage } from "../../pages/admin/m06_09_summary";
import { 試験店舗の名前を読む } from "../../pages/admin/test_store";
import { B0602_COMMAND, B0602_L_ADM, B0602_名の先頭, type 部門 } from "../../seeds/b06-02-cron";
import { B0602_手の対象日, B0602の手の準備, ほかの方のデータが無いことを確かめる } from "../../seeds/b06-02-hand";
import "../../seeds/b06-02-cron";
import "../../seeds/b06-02-hand";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 斜線 = (日: string) => 日.replace(/-/g, "/");
const 時刻 = (iso: string) => 日本時間の文(Date.parse(iso));

type 流した記録 = { 日: string; 正本の日: string; 前: { ほかの買取: number; 集計の行: number }; 結果: バッチの結果; 後の集計: 集計の行[] };

/**
 * 手順「バッチB06-02を対象日「正本の日」で手動実行する」: 直前の確かめをしてから、対象日を引数にしてバッチを1回流す（終了コードが0でなければ投げる）。
 * 流したあとのその日の全店舗の集計の行（DB・読むだけ）も残す
 */
async function 対象日で流す(ctx: CaseCtx, no: "002" | "028", 正本の日: string, 日: string, 題: string): Promise<流した記録> {
  test.info().setTimeout(Math.max(test.info().timeout, 40 * 60_000));
  const s = B0602の手の準備(no);
  const 予定 = cronの予定(B0602_COMMAND);
  if (予定.length !== 1) throw new Error(`バッチサーバーの crontab に買取集計バッチの行が ${予定.length} 行（1行のはず）`);
  const 今の端数 = 端数調整部門ID();
  if (今の端数 !== s.部門.端数.部門ID) throw new Error(`追加システム設定の端数調整部門が、シードを作ったとき（${s.部門.端数.部門ID}）から ${今の端数} に変わっている。共有の設定なので書き換えず、流さずに止める`);
  const 動いている = バッチが動いているか(B0602_COMMAND);
  if (動いている.length) throw new Error(`バッチサーバーで買取集計バッチが動いている（ほかの方の回か cron の回）: ${動いている.join(" / ")}。流さずに止める`);
  const 前 = ほかの方のデータが無いことを確かめる(no, 日, s.部門);
  const 結果 = await バッチを流す(B0602_COMMAND, [日], 900);
  const 後の集計 = 日の買取と集計(日, `${B0602_名の先頭}${no}-`).集計;
  await 読み取った内容を出す(ctx.page, `買取集計バッチを手で流した（${題}）`, `バッチサーバーで「bin/console ${B0602_COMMAND} ${日} --no-interaction」を流した。流す前に crontab の行（読むだけ）・同じコマンドが動いていないこと・`
    + "端数調整部門（全員が使う設定。読むだけ）・その日の全店舗の買取と集計の数（DB・読むだけ）を確かめた", [
    { 見出し: ["crontab の行（読むだけ）", "端数調整部門（今の値）", `${日} のほかの方の買取`, `${日} の集計の行（流す前・全店舗）`], 行: [[予定[0], `${s.部門.端数.部門ID}・${s.部門.端数.コード}・${s.部門.端数.名前}`, 前.ほかの買取, 前.集計の行]] },
    { 見出し: ["開始", "終了", "終了コード", "出力"], 行: [[時刻(結果.開始), 時刻(結果.終了), 結果.終了コード, 結果.出力]] },
  ]);
  note(`${題}: 対象日 ${日}（正本の ${正本の日}）で流した（${時刻(結果.開始)}〜${時刻(結果.終了)}・終了コード ${結果.終了コード}）。流したあとの ${日} の集計の行は全店舗で ${後の集計.length} 行`);
  return { 日, 正本の日, 前, 結果, 後の集計 };
}

/** 手順「実行が成功で完了するまで待つ」の読み替え: 手で流したときの終了コードが0で、出力に集計対象日と完了の文があること（実行履歴の画面は無い） */
function 成功で完了したか(x: 流した記録): void {
  supplement("正本の「バッチの実行履歴で、実行が成功で完了するまで待つ（上限10分）」は、手で流したときに終わるまで待ち、終了コード0と出力（「集計対象日: <対象日>」と「店頭買取集計が完了しました。」）で確かめた（実行履歴の画面は無い）");
  if (x.結果.終了コード !== 0) throw new Error(`対象日 ${x.日} の実行の終了コードが ${x.結果.終了コード}`);
  if (!x.結果.出力.includes(`集計対象日: ${x.日}`) || !x.結果.出力.includes("店頭買取集計が完了しました")) throw new Error(`対象日 ${x.日} の実行の出力に、集計対象日と完了の文が無い: ${x.結果.出力}`);
  note(`対象日 ${x.日} の実行は、終了コード0・「集計対象日: ${x.日}」「店頭買取集計が完了しました。」で終わった`);
}

const 店の名 = (店舗ID: string, s: ReturnType<typeof B0602の手の準備>) => (店舗ID === s.部門.店舗ID ? "東京店（試験支店）" : 店舗ID === s.部門.相手の店舗ID ? "大阪店（本店）" : `店舗ID ${店舗ID}`);
const 部門の名 = (部門ID: string) => { const p = 部門をIDで(部門ID); return p ? `${p.コード} ${p.名前}` : `部門ID ${部門ID}`; };

caseTest("IT-B06-02-002", async (ctx) => {
  const [d1, d2] = B0602_手の対象日["002"];
  let 行: 集計の行[] = [];
  await ctx.step(1, async () => { 成功で完了したか(await 対象日で流す(ctx, "002", d1.正本, d1.日, "1回目")); });
  await ctx.step(2, async () => { 成功で完了したか(await 対象日で流す(ctx, "002", d2.正本, d2.日, "2回目")); });
  await ctx.step(3, async () => {
    const s = B0602の手の準備("002");
    行 = [d1.日, d2.日].flatMap((d) => 日の買取と集計(d, `${B0602_名の先頭}002-`).集計);
    await 読み取った内容を出す(ctx.page, "DB の買取集計データ", `${d1.日}（正本の ${d1.正本}）と ${d2.日}（正本の ${d2.正本}）の、全店舗の買取集計の行（読むだけ）`, [
      { 見出し: ["集計ID", "集計日", "店舗ID", "店舗", "部門ID", "部門", "買取金額", "売価金額"], 行: 行.map((r) => [r.集計ID, r.日, r.店舗ID, 店の名(r.店舗ID, s), r.部門ID, 部門の名(r.部門ID), r.買取金額, r.販売金額]) },
    ]);
    supplement(`対象日 2026-09-02・2026-09-03 は ${d1.日}・${d2.日} に、東京店は試験支店（店舗ID ${s.部門.店舗ID}）、大阪店は本店（店舗ID ${s.部門.相手の店舗ID}）に読み替えた。`
      + "両日とも、ほかの方の買取・集計の行が無いことを流す直前に確かめたので、両日の全店舗の集計の行を見た");
    note(`両日の全店舗の集計の行 ${行.length} 行: ${行.map((r) => `${r.日}・${店の名(r.店舗ID, s)}・${部門の名(r.部門ID)}=${r.買取金額}/${r.販売金額}`).join("、") || "なし"}`);
  });
  await ctx.expected(async () => {
    const s = B0602の手の準備("002");
    const p = s.部門;
    const 形 = (日: string, 店舗ID: string, 部門ID: string, 買取金額: number, 販売金額: number) => ({ 日, 店舗ID, 部門ID, 買取金額, 販売金額 });
    const 並べる = <T extends { 日: string; 店舗ID: string; 部門ID: string }>(xs: T[]) => [...xs].sort((a, b) => `${a.日}|${a.店舗ID}|${a.部門ID}`.localeCompare(`${b.日}|${b.店舗ID}|${b.部門ID}`));
    const 期待 = [
      形(d2.日, p.店舗ID, p.カード!.部門ID, 100, 200),
      形(d2.日, p.店舗ID, p.サプライ!.部門ID, 300, 400),
      形(d2.日, p.相手の店舗ID, p.カード!.部門ID, 500, 600),
      形(d1.日, p.店舗ID, p.カード!.部門ID, 700, 800),
    ];
    expect.soft(並べる(行.map((r) => 形(r.日, r.店舗ID, r.部門ID, r.買取金額, r.販売金額))),
      "東京店・後の日・カード部門（100・200）、東京店・後の日・サプライ部門（300・400）、大阪店・後の日・カード部門（500・600）、東京店・前の日・カード部門（700・800）の4件に分かれて集計される").toEqual(並べる(期待));
  });
});

// ---------------------------------------------------------------- 028（同じ対象日を2回。買取集計データ画面で見る）

type 画面の行 = { 部門コード: string; 部門: string; 買取金額: number; 販売金額: number };
const コード順 = <T extends { 部門コード: string }>(xs: T[]) => [...xs].sort((a, b) => a.部門コード.localeCompare(b.部門コード));

/** 買取集計データ(検索入力)画面を開いて検索する。ログインは最初の1回だけ（ログインした画面でもう一度ログイン画面を開くと、入力欄が出ない） */
async function 画面で検索する(ctx: CaseCtx, 日: string, ログインする: boolean): Promise<SummaryPage> {
  if (ログインする) await loginAdmin(ctx.page, B0602_L_ADM);
  const 店名 = (await 試験店舗の名前を読む(ctx.page)).試験支店;
  const s = new SummaryPage(ctx.page);
  await s.open();
  await s.集計日を入れる(日, 日);
  await s.買取店舗を選ぶ(店名);
  await s.検索する();
  supplement(`集計日(From)・(To) は対象日 ${斜線(日)}（正本の 2026/09/15 の読み替え）、買取店舗はリンク試験東京店の読み替えの「${店名}」を選んだ。部門は選ばない`);
  return s;
}

async function 画面を読む(ctx: CaseCtx, s: SummaryPage, 題: string): Promise<{ 集計: 画面の行[]; 日別: (画面の行 & { 集計日: string })[] }> {
  const 集計 = await s.期間全体の行();
  const 日別 = await s.日別の行();
  await ctx.capture(`買取集計データ(検索結果)の「集計」と「日別」（${題}）`);
  note(`${題}: 集計=${集計.map((r) => `${r.部門コード} ${r.部門}:${r.買取金額}/${r.販売金額}`).join("・") || "なし"}／日別=${日別.map((r) => `${r.集計日} ${r.部門コード} ${r.部門}:${r.買取金額}/${r.販売金額}`).join("・") || "なし"}`);
  return { 集計, 日別 };
}

caseTest("IT-B06-02-028", async (ctx) => {
  const [d] = B0602_手の対象日["028"];
  let x1: 流した記録 | null = null, x2: 流した記録 | null = null;
  let s: SummaryPage | null = null;
  let 一回目: Awaited<ReturnType<typeof 画面を読む>> = { 集計: [], 日別: [] };
  let 二回目: Awaited<ReturnType<typeof 画面を読む>> = { 集計: [], 日別: [] };
  await ctx.step(1, async () => { x1 = await 対象日で流す(ctx, "028", d.正本, d.日, "1回目"); });
  await ctx.step(2, async () => { 成功で完了したか(x1!); });
  await ctx.step(3, async () => { s = await 画面で検索する(ctx, d.日, true); });
  await ctx.step(4, async () => { 一回目 = await 画面を読む(ctx, s!, "1回目実行後"); });
  await ctx.step(5, async () => { x2 = await 対象日で流す(ctx, "028", d.正本, d.日, "2回目"); });
  await ctx.step(6, async () => { 成功で完了したか(x2!); });
  await ctx.step(7, async () => { s = await 画面で検索する(ctx, d.日, false); });
  await ctx.step(8, async () => {
    二回目 = await 画面を読む(ctx, s!, "2回目実行後");
    supplement("対象日にほかの方の買取・集計の行が無いことを流す直前ごとに確かめたので、「集計」「日別」の全部の行を見た（ケースの部門の行に絞っていない）");
  });
  await ctx.expected(async () => {
    const p = B0602の手の準備("028").部門;
    const 期待 = (x: 部門, 買取金額: number, 販売金額: number): 画面の行 => ({ 部門コード: x.コード, 部門: x.名前, 買取金額, 販売金額 });
    const 集計の期待 = コード順([期待(p.LD01!, 700, 1500), 期待(p.LD02!, 200, 480)]);
    const 日別の期待 = 集計の期待.map((x) => ({ 集計日: 斜線(d.日), ...x }));
    for (const [題, r] of [["1回目実行後", 一回目], ["2回目実行後", 二回目]] as const) {
      expect.soft(コード順(r.集計), `${題}の「集計」が LD01（リンク試験カード部門）700・1500 と LD02（リンク試験サプライ部門）200・480 の2行だけ`).toEqual(集計の期待);
      expect.soft(コード順(r.日別), `${題}の「日別」が ${斜線(d.日)} の同じ2部門・同じ金額の2行だけ`).toEqual(日別の期待);
    }
  });
});
