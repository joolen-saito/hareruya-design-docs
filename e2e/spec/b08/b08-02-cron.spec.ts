/**
 * B08-02 ポイント失効。正本: cases/B08-02_test_cases.tsv
 * 実装したのは 006・014・015・016・021（正本の全5件）。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。seeds/b08-02-cron.ts）:
 * - 準備の回: シードが会員とポイント履歴を作り、次の cron の回（毎日 0:00）を記録に残して、手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 予定の回のあとに流す。手順1で、その回が流れ終えたことをバッチサーバーの /var/log/cron（CMD・CMDEND の行。読むだけ）で確かめる。
 * - 正本の「バッチB08-02を手動起動する」「実行履歴で成功になるまで待つ」は、cron の回を待ち、その回の終了（CMDEND）を見ることに読み替える（E2E からは流さない）。
 */
import { test } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { 準備の回で止める } from "../../lib/cron_wait";
import { loginAdmin } from "../../lib/session";
import { B0802のポイント履歴, B0802の会員 } from "../../db/b08_02_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { PointPage } from "../../pages/admin/m08_05_07";
import { MainNavPage } from "../../pages/front/f02_01_nav";
import { 別のブラウザで会員としてログインする } from "../../pages/front/f07_04_entry";
import { B0802_COMMAND, B0802_失効の備考, B0802の準備 } from "../../seeds/b08-02-cron";
import "../../seeds/b08-02-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

/** 手順1: 予定の回（cron の記録で、予定の時刻の前後2分に始まった回）が流れ終えたことを確かめる。まだなら止める */
async function 起動を確かめる(ctx: CaseCtx, no: string): Promise<cronの回> {
  const s = B0802の準備(no);
  supplement("正本の「バッチB08-02『ポイント失効』を手動起動する」は、バッチサーバーの cron（毎日 0:00）が流すのを待つことに読み替えた（依頼者 2026-12-03）。"
    + "実行の開始・終了は cron の記録（/var/log/cron の CMD・CMDEND の行。秒まで。読むだけ）で見た。E2E からはバッチを流さない");
  if (s.今回作った) 準備の回で止める(`IT-B08-02-${no} の会員を作って記録 ${s.ファイル} に残した（${s.記録.作成完了}）`, `予定の回 ${s.記録.回.予定} の cron（ポイント失効）`);
  const 予定 = s.記録.回;
  const 回 = cronの実行(B0802_COMMAND, s.記録.作成完了ms);
  await 読み取った内容を出す(ctx.page, "cron のポイント失効の実行", `準備を終えた ${s.記録.作成完了} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。予定の回は ${予定.予定}（実行日 ${予定.実行日}）`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）", "予定の回か"], 行: 回.map((r, i) => [i + 1, r.開始, r.終了 ?? "（流れている途中）", Math.abs(r.開始ms - 予定.予定ms) < 120_000 ? "予定の回" : ""]) },
  ]);
  const r = 回.find((x) => Math.abs(x.開始ms - 予定.予定ms) < 120_000);
  if (!r || r.終了ms === null) {
    const 過ぎた = Date.now() > 予定.予定ms + 30 * 60_000;
    throw new Error(`予定の cron の回 ${予定.予定} が${!r ? (過ぎた ? "、cron の記録に無い（流れなかった）" : "まだ来ていない。そのあとに流し直す") : "まだ流れている途中。終わってから流し直す"}（未判定・バッチ未実行）`);
  }
  note(`cron の回 ${r.開始}〜${r.終了}（予定の回 ${予定.予定}・実行日 ${予定.実行日}）`);
  return r;
}

/** 手順2: 実行の完了を待つ（cron の回の終了を見たことに読み替える） */
function 完了を待つ(r: cronの回): void {
  supplement("正本の「バッチの実行履歴で当該実行の状態が成功になるまで待つ（最長10分）」は、cron の記録で回の終了（CMDEND）を見たことに読み替えた（実行履歴の画面は無い）");
  note(`cron の回の終了: ${r.終了}（開始から ${Math.round(((r.終了ms ?? r.開始ms) - r.開始ms) / 1000)} 秒）`);
}

const 会員 = (no: string) => B0802の準備(no).記録.会員;

/** 管理画面でポイント履歴確認画面を開き、残高と履歴を読む */
async function 履歴確認画面(ctx: CaseCtx, no: string): Promise<{ 残高: number | null; 履歴: Awaited<ReturnType<PointPage["履歴"]>> }> {
  const p = new PointPage(ctx.page);
  const res = await p.開く(会員(no).会員ID, "history");
  if (res && res.status() !== 200) throw new Error(`会員ID ${会員(no).会員ID} のポイント履歴確認画面の応答が ${res.status()}`);
  return { 残高: await p.ポイント残高(), 履歴: await p.履歴() };
}
const 増減の数 = (s: string) => s.replace(/[,\s]|pt/gi, "");

caseTest("IT-B08-02-006", async (ctx) => {
  await ctx.step(1, async () => { await 起動を確かめる(ctx, "006"); });
  let c: ReturnType<typeof B0802の会員> = null; let hs: ReturnType<typeof B0802のポイント履歴> = [];
  await ctx.step(2, async () => {
    c = B0802の会員(会員("006").会員ID);
    hs = B0802のポイント履歴(会員("006").会員ID);
    await 読み取った内容を出す(ctx.page, "会員ID 〔会員ID-B0802-006〕のポイント残高とポイント履歴（DB。読むだけ）", `会員ID ${会員("006").会員ID}`, [
      { 見出し: ["ポイント残高", "スマレジ会員ID"], 行: [[c?.残高 ?? "", c?.スマレジ会員ID ? "あり" : "未登録"]] },
      { 見出し: ["ポイント履歴ID", "増減", "発行日時", "備考", "作成日時"], 行: hs.map((h) => [h.履歴ID, h.増減, h.発行日時, h.備考, h.作成日時]) },
    ]);
  });
  await ctx.expected(async () => {
    expect.soft(c?.スマレジ会員ID ?? "x", "スマレジ会員IDが未登録の会員").toBe("");
    expect.soft(c?.残高, "有効期限を過ぎたポイントを持っていてもポイント残高が100のまま").toBe(100);
    expect.soft(hs.filter((h) => h.備考 === B0802_失効の備考).length, "失効履歴が追加されない").toBe(0);
  });
});

caseTest("IT-B08-02-014", async (ctx) => {
  let r!: cronの回; let v = { 残高: null as number | null };
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, "014"); });
  await ctx.step(2, async () => { 完了を待つ(r); });
  await ctx.step(3, async () => {
    supplement("正本の管理者 b0802ladmin は作らず、E2E の管理者（システム管理者）でログインした");
    await loginAdmin(ctx.page, SETUP_ADMIN);
  });
  await ctx.step(4, async () => { v = await 履歴確認画面(ctx, "014"); });
  await ctx.step(5, async () => { note(`ポイント履歴確認画面のポイント残高: ${v.残高 ?? "読めない"}`); });
  await ctx.expected(async () => {
    expect.soft(v.残高, "ポイント残高に、失効処理後のプレイヤーデータのポイント残高である300が表示される").toBe(300);
    expect.soft(B0802の会員(会員("014").会員ID)?.残高, "失効処理後のプレイヤーデータのポイント残高（DB）").toBe(300);
  });
});

caseTest("IT-B08-02-015", async (ctx) => {
  let r!: cronの回; let v: Awaited<ReturnType<typeof 履歴確認画面>> = { 残高: null, 履歴: [] };
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, "015"); });
  await ctx.step(2, async () => { 完了を待つ(r); });
  await ctx.step(3, async () => {
    supplement("正本の管理者 b0802ladmin は作らず、E2E の管理者（システム管理者）でログインした");
    await loginAdmin(ctx.page, SETUP_ADMIN);
  });
  await ctx.step(4, async () => { v = await 履歴確認画面(ctx, "015"); });
  const 行 = () => v.履歴.filter((h) => h.備考 === B0802_失効の備考);
  await ctx.step(5, async () => { note(`備考が「${B0802_失効の備考}」の行: ${行().map((h) => `ID ${h.ID}・増減量 ${h.増減量}・発行日 ${h.発行日}`).join(" ／ ") || "無い"}`); });
  await ctx.expected(async () => {
    expect.soft(行().length, `備考が「${B0802_失効の備考}」の行が表示される`).toBe(1);
    expect.soft(増減の数(行()[0]?.増減量 ?? ""), "その行の増減量が-150").toBe("-150");
    expect.soft(行()[0]?.備考 ?? "", `その行の備考が「${B0802_失効の備考}」`).toBe(B0802_失効の備考);
  });
});

caseTest("IT-B08-02-016", async (ctx) => {
  let r!: cronの回; let 数字: string[] = [];
  const x = () => 会員("016");
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, "016"); });
  await ctx.step(2, async () => { 完了を待つ(r); });
  const s: { v?: Awaited<ReturnType<typeof 別のブラウザで会員としてログインする>> } = {};
  try {
    await ctx.step(3, async () => {
      s.v = await 別のブラウザで会員としてログインする(ctx.browser, { メール: x().メール, パスワード: x().パスワード });
      supplement("正本のメール b0802l-003@example.test は、実行の印を付けた値で登録してログインした（パスワードは正本の値）");
    });
    await ctx.step(4, async () => {
      const page = s.v!.page;
      await page.goto(`${BASE_URL}/ja/`, { timeout: 60_000 });
      await page.waitForLoadState("load");
    });
    await ctx.step(5, async () => {
      const nav = new MainNavPage(s.v!.page);
      数字 = (await nav.ポイントの数字().allInnerTexts()).map((t) => t.replace(/[,\s]|pt/gi, "")).filter(Boolean);
      await s.v!.page.screenshot({ path: test.info().outputPath("b0802-016-top.png") }).catch(() => undefined);
      note(`共通ヘッダーのポイント表示の数字: ${数字.join("・") || "読めない"}`);
    });
  } finally {
    await s.v?.context.close().catch(() => undefined);
  }
  await ctx.expected(async () => {
    expect.soft(数字.length, "グローバルナビのポイント表示がある").toBeGreaterThan(0);
    expect.soft(数字.every((n) => n === "300"), `グローバルナビのポイント表示に、失効処理後のプレイヤーデータのポイント残高である300が表示される（読んだ値: ${数字.join("・")}）`).toBe(true);
  });
});

caseTest("IT-B08-02-021", async (ctx) => {
  let r!: cronの回; let v: Awaited<ReturnType<typeof 履歴確認画面>> = { 残高: null, 履歴: [] };
  await ctx.step(1, async () => { r = await 起動を確かめる(ctx, "021"); });
  await ctx.step(2, async () => { 完了を待つ(r); });
  await ctx.step(3, async () => {
    supplement("正本の管理者 b0802ladmin は作らず、E2E の管理者（システム管理者）でログインした");
    await loginAdmin(ctx.page, SETUP_ADMIN);
  });
  await ctx.step(4, async () => { v = await 履歴確認画面(ctx, "021"); });
  await ctx.step(5, async () => { note(`ポイント残高: ${v.残高 ?? "読めない"}。備考が「${B0802_失効の備考}」の行: ${v.履歴.filter((h) => h.備考 === B0802_失効の備考).length} 行`); });
  await ctx.expected(async () => {
    expect.soft(v.残高, "ポイント残高が300のまま表示される").toBe(300);
    expect.soft(v.履歴.filter((h) => h.備考 === B0802_失効の備考).length, `備考が「${B0802_失効の備考}」の行が表示されない`).toBe(0);
  });
});
