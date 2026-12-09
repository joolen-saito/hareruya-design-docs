/**
 * B05-01 店頭受取注文商品スマレジ連携バッチ（cron の回を待つ形）。正本: cases/B05-01_test_cases.tsv
 * 実装したのは 027・030・033・034・035（seeds/b05-01-cron.ts）。
 *
 * - 正本の「バッチB05-01「店頭受取注文商品スマレジ連携バッチ」を起動する」は、バッチサーバーの cron（10分ごと。bin/console eccube:order:otc-smaregi-post）が
 *   流すのを待つことに読み替える（依頼者 2026-12-03。E2E からはバッチを流さない）。起動の確かめは /var/log/cron の CMD・CMDEND の行（読むだけ）。
 * - cron は10分ごとに流れるので、注文を確定してから次の回までのあいだに、正本の条件（031 以外の対象外の条件）を作る必要がある。
 *   手順1の前に、cron の回の直後（毎時0・10・20…分の40秒〜4分）まで待ってから注文する。条件を作り終える前に cron の回が始まっていたら、
 *   その回が受注を拾った見込みがあるので止める（未判定）。
 * - 正本の注文番号（50002701 など）とスマレジ商品コード（2010010027018 など）は、全員が使う注文番号の採番の次回値を書き換えて作る番号なので使わない。
 *   ご注文完了画面に表示された注文番号を控え、スマレジ商品コードは設計（0405 注文番号登録）の採番ルール
 *   「20＋1＋スマレジ店舗ID（3桁）＋注文番号（8桁の下6桁）＋チェックディジット」で求める。
 * - 「非同期処理の待機中・実行中のジョブがともに0件になるまで待つ」は、手順で確定した受注の非同期処理（店頭受取注文のスマレジ連携）で見る
 *   （共有の開発環境で、ほかの方の受注の処理も積まれる）。
 * 書いていないもの: 001〜003（注文ステータスの変更で注文番号を振るトリガー。cron の回を待つ形でない）、
 * 031・032（スマレジ店舗IDか店舗コードの一方だけが未設定の店舗が要る。店舗は作らない）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { cronの回, cronの実行 } from "../../lib/batch_server";
import { RUN_MARK } from "../../lib/run_marker";
import { loginAdmin } from "../../lib/session";
import * as api from "../../lib/smaregi_api";
import {
  B0501の受注, B0501の受注の処理, B0501の待機中と実行中の処理, B0501の店舗のスマレジ設定, B0501の注文日時を移す, B0501の注文番号の受注, B0501の連携済みを立てる,
  type B0501の処理,
} from "../../db/b05_01_cron";
import { 読み取った内容を出す } from "../../pages/admin/b02_07_batch";
import { 本店の店名 } from "../../pages/admin/f04_setup";
import { frontLogin } from "../../pages/admin/m04_19_order_shortage";
import { OrderEditPage } from "../../pages/admin/m05_11_order_edit";
import { 配送と支払を選ぶ, 注文するを押す } from "../../pages/front/b05_01_otc";
import { ShoppingPage } from "../../pages/front/f04_shopping";
import { B0501_ADM035, B0501_COMMAND, B0501_本店ID, B0501の注文前 } from "../../seeds/b05-01-cron";
import "../../seeds/b05-01-cron";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const 分 = 60_000;
const 周期ms = 10 * 分;
const 日本時間 = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().replace("T", " ").slice(0, 19);

/** 合否を付けずに止める（共有の開発環境の cron の回の重なり・ほかの方の処理） */
function 未判定(理由: string): never {
  throw new Error(`未判定: ${理由}（合否を付けない。流し直す）`);
}

/** 設計（0405 注文番号登録）のスマレジ商品コード: 20＋1＋スマレジ店舗ID（3桁0埋め。未設定は000）＋注文番号（8桁0埋めの下6桁）＋チェックディジット */
function 設計のスマレジ商品コード(スマレジ店舗ID: string, 注文番号: string): string {
  const 店 = (スマレジ店舗ID || "0").padStart(3, "0");
  const 番 = 注文番号.padStart(8, "0").slice(-6);
  const 本体 = `201${店}${番}`;
  if (!/^\d{12}$/.test(本体)) throw new Error(`スマレジ商品コードの本体「${本体}」が12桁の数字でない（スマレジ店舗ID ${スマレジ店舗ID}・注文番号 ${注文番号}）`);
  const 数 = 本体.split("").map(Number);
  const 奇数桁 = 数.filter((_, i) => i % 2 === 0).reduce((a, b) => a + b, 0);
  const 偶数桁 = 数.filter((_, i) => i % 2 === 1).reduce((a, b) => a + b, 0);
  const cd = (10 - ((奇数桁 + 偶数桁 * 3) % 10)) % 10;
  return `${本体}${cd}`;
}

/** cron の回（毎時0・10・20…分）の直後まで待つ。注文から条件を作り終えるまでに、次の回が来ないようにする */
async function 回の直後まで待つ(): Promise<void> {
  const 早 = 40_000, 遅 = 4 * 分;
  const 位置 = (Date.now() + 9 * 3600_000) % 周期ms;
  if (位置 >= 早 && 位置 <= 遅) return;
  const 待つ = 位置 < 早 ? 早 - 位置 : 周期ms - 位置 + 早;
  note(`cron の回の直後から注文するため、${Math.round(待つ / 1000)} 秒待った（${日本時間(Date.now())} から）`);
  await sleep(待つ);
}

type 注文 = { 注文番号: string; 受注ID: string; 確定ms: number; スマレジ店舗ID: string; コード: string };

/** 手順1〜3: 会員でフロント（本店）にログインして買い物かごからご注文方法指定画面を開き、店頭受取・店頭支払で注文を確定する */
async function 店頭受取で注文する(ctx: CaseCtx, 号: string): Promise<注文> {
  const s = B0501の注文前(号);
  const page = ctx.page;
  let 注文番号 = "";
  let 確定ms = 0;
  await ctx.step(1, async () => {
    await 回の直後まで待つ();
    await frontLogin(page, s.会員);
    await new ShoppingPage(page).買い物かごから開く();
    const 行 = await new ShoppingPage(page).商品の行();
    note(`ご注文方法指定画面の注文の商品: ${行.map((r) => `${r.商品名} 数量 ${r.数量}`).join("・") || "（無い）"}`);
    if (行.length !== 1 || !行[0].商品名.includes(s.商品名) || !/(^|\D)1(\D|$)/.test(行[0].数量)) {
      throw new Error(`買い物かごの中身が、シードで入れた ${s.商品名}（${s.商品コード}）数量1 の1行でない（${JSON.stringify(行)}）。前提不成立`);
    }
  });
  await ctx.step(2, async () => {
    await 配送と支払を選ぶ(page, { 配送方法: "店頭受取", 支払方法: "店頭支払" }, `IT-B05-01-${号}`);
    supplement("正本の「確認する」を押す・ご注文内容のご確認画面は、ご注文方法指定画面の「この内容で注文を確定します。」のチェックと「注文する」のボタンに読み替えた"
      + "（ほかのフロントの注文のケースと同じ操作。pages/front/m05_11_order.ts）");
  });
  await ctx.step(3, async () => {
    注文番号 = await 注文するを押す(page, `IT-B05-01-${号}`);
    確定ms = Date.now();
    note(`ご注文完了画面のご注文番号: ${注文番号}（${日本時間(確定ms)}）`);
    supplement("正本の「ご注文番号が 50002701（など）であることを確認する」は、注文番号の採番の次回値（全員が使う採番）を書き換えて作る番号なので、"
      + "画面が振った番号を控え、DB の受注の注文番号と同じことを確かめた");
  });
  const o = B0501の注文番号の受注(注文番号);
  const ss = B0501の店舗のスマレジ設定(o.店舗ID);
  const コード = 設計のスマレジ商品コード(ss.スマレジ店舗ID, 注文番号);
  const 既存 = await api.商品コードの商品(コード);
  note(`受注ID ${o.受注ID}・店舗ID ${o.店舗ID}（スマレジ店舗ID ${ss.スマレジ店舗ID}・店舗コード ${ss.スマレジ店舗コード}）・配送方法 ${o.配送方法.join("・")}・`
    + `対応状況 ${o.対応状況}・注文日時 ${o.注文日時}・設計のルールで求めたスマレジ商品コード ${コード}（注文の直後にスマレジ試験環境にあった件数 ${既存.length}）`);
  if (o.店舗ID !== B0501_本店ID || o.配送方法.join("・") !== "店頭受取" || o.対応状況 !== "注文受領") {
    throw new Error(`確定した受注が、本店・店頭受取・注文受領でない（店舗ID ${o.店舗ID}・配送方法 ${o.配送方法.join("・")}・対応状況 ${o.対応状況}）。前提不成立`);
  }
  if (既存.length > 0) {
    throw new Error(`スマレジ試験環境に、注文の前から商品コード ${コード} の商品がある（商品ID ${既存.map((x) => x.商品ID).join("・")}。ほかの環境の同じ下6桁の注文のものの見込み）。`
      + "正本は「登録されていれば削除する」だが、消さずに止める（前提不成立）");
  }
  return { 注文番号, 受注ID: o.受注ID, 確定ms, スマレジ店舗ID: ss.スマレジ店舗ID, コード };
}

/** 条件を作り終えたときに、注文のあとに cron の回がもう始まっていないか（始まっていれば、その回が受注を拾った見込みがあるので止める） */
function 回の前に作り終えたか(x: 注文, 何を: string): void {
  const 先 = cronの実行(B0501_COMMAND, x.確定ms - 1000);
  const 処理 = B0501の受注の処理(x.受注ID);
  if (先.length > 0 || 処理.length > 0) {
    未判定(`${何を}を作り終える前に、cron の回（${先.map((r) => r.開始).join("・") || "記録なし"}）が始まり、受注の処理が ${処理.length} 件積まれた`);
  }
  note(`${何を}を ${日本時間(Date.now())} に作り終えた。注文のあと、まだ cron の回は始まっていない`);
}

/** 注文（と条件づくり）のあとの最初の cron の回が流れ終えるまで待つ（最長13分） */
async function 次の回を待つ(ctx: CaseCtx, x: 注文, 条件を作り終えたms: number): Promise<cronの回> {
  supplement("正本の「バッチB05-01「店頭受取注文商品スマレジ連携バッチ」を起動する」は、バッチサーバーの cron（10分ごと。bin/console eccube:order:otc-smaregi-post）が"
    + "流すのを待つことに読み替えた（依頼者 2026-12-03）。実行の開始・終了は /var/log/cron の CMD・CMDEND の行（読むだけ）で見た。E2E からはバッチを流さない");
  const 予定 = Math.ceil((Date.now() + 9 * 3600_000) / 周期ms) * 周期ms - 9 * 3600_000;
  const 上限 = Date.now() + 13 * 分;
  await sleep(Math.max(0, 予定 - Date.now() + 20_000));
  let 回: cronの回[] = [];
  for (;;) {
    回 = cronの実行(B0501_COMMAND, x.確定ms - 1000);
    if (回.some((r) => r.終了ms !== null)) break;
    if (Date.now() > 上限) 未判定(`注文 ${日本時間(x.確定ms)} のあと13分たっても、cron の店頭受取注文スマレジ連携の回が流れ終えていない（${回.map((r) => `${r.開始} 始まり`).join("・") || "記録なし"}）`);
    await sleep(20_000);
  }
  const r = 回.find((v) => v.終了ms !== null)!;
  await 読み取った内容を出す(ctx.page, "cron の店頭受取注文スマレジ連携の実行", `注文を確定した ${日本時間(x.確定ms)} のあとに cron が流した回（バッチサーバーの /var/log/cron。読むだけ）。`
    + `条件を作り終えたのは ${日本時間(条件を作り終えたms)}`, [
    { 見出し: ["回", "開始（CMD）", "終了（CMDEND）", "注文の確定からの分"], 行: 回.map((v, i) => [i + 1, v.開始, v.終了 ?? "（流れている途中）", ((v.開始ms - x.確定ms) / 分).toFixed(1)]) },
  ]);
  if (r.開始ms < 条件を作り終えたms) 未判定(`cron の回 ${r.開始} が、条件を作り終えた ${日本時間(条件を作り終えたms)} より前に始まった`);
  note(`cron の回 ${r.開始}〜${r.終了}（注文の確定から ${((r.開始ms - x.確定ms) / 分).toFixed(1)} 分）`);
  return r;
}

/** 受注の非同期処理が待機中・実行中でなくなるまで待つ（最長5分。正本「超えた場合は失敗として記録する」） */
async function 処理を待つ(ctx: CaseCtx, x: 注文, 回: cronの回, 積まれるはず: boolean): Promise<B0501の処理[]> {
  const 始め = Date.now();
  let 処理: B0501の処理[] = [];
  for (;;) {
    処理 = B0501の受注の処理(x.受注ID);
    const 途中 = 処理.filter((j) => j.状態 === "pending" || j.状態 === "processing");
    if (途中.length === 0 && (処理.length > 0 || !積まれるはず || Date.now() - 始め > 60_000)) break;
    if (Date.now() - 始め > 5 * 分) break;
    await sleep(10_000);
  }
  const 全体 = B0501の待機中と実行中の処理();
  await 読み取った内容を出す(ctx.page, "受注の非同期処理（店頭受取注文のスマレジ連携）", `受注ID ${x.受注ID}（注文番号 ${x.注文番号}）の処理。cron の回 ${回.開始} のあと。`
    + "下の表は、同じ種類の処理のうち、いま待機中・実行中のもの（ほかの方の受注を含む。参考）", [
    { 見出し: ["処理", "状態", "作成", "完了", "失敗の理由", "中身"], 行: 処理.map((j) => [j.番号, j.状態, j.作成, j.完了 || "（未完了）", j.失敗の理由, j.中身]) },
    { 見出し: ["待機中・実行中の処理", "状態", "作成", "中身"], 行: 全体.map((j) => [j.番号, j.状態, j.作成, j.中身]) },
  ]);
  note(`受注の処理 ${処理.length} 件（${処理.map((j) => `${j.番号}: ${j.状態}`).join("・") || "なし"}）。同じ種類の待機中・実行中の処理は環境全体で ${全体.length} 件`);
  const 途中 = 処理.filter((j) => j.状態 === "pending" || j.状態 === "processing");
  if (途中.length > 0) {
    const 古い = 全体.filter((j) => j.作成ms < 回.開始ms - 周期ms);
    if (古い.length > 0) 未判定(`受注の処理が5分たっても待機中・実行中のまま。同じ種類の処理が、前の cron の回からも待機中のまま残っている（${古い.map((j) => `${j.番号} ${j.作成}`).join("・")}）。非同期処理が動いていない見込み（環境）`);
    throw new Error(`受注の非同期処理が5分たっても待機中・実行中のまま（${途中.map((j) => `${j.番号}: ${j.状態}`).join("・")}）。正本「超えた場合は失敗として記録する」`);
  }
  supplement("正本の「非同期処理の待機中・実行中のジョブがともに0件になるまで待つ」は、手順で確定した受注の店頭受取注文のスマレジ連携の処理で見た"
    + "（共有の開発環境で、ほかの方の受注の処理も同じ表に積まれる）");
  return 処理;
}

type スマレジの見え方 = { 商品: api.コードの商品[]; 在庫: number | null };
async function スマレジで検索する(ctx: CaseCtx, x: 注文): Promise<スマレジの見え方> {
  const 商品 = await api.商品コードの商品(x.コード);
  const 在庫 = 商品.length === 1 ? await api.店舗の在庫数(商品[0].商品ID, x.スマレジ店舗ID) : null;
  await 読み取った内容を出す(ctx.page, "スマレジ試験環境の商品（API で検索）", `商品コード ${x.コード}（注文番号 ${x.注文番号} から設計の採番ルールで求めた値）で検索した結果と、`
    + `店舗ID ${x.スマレジ店舗ID} の在庫数`, [
    { 見出し: ["商品ID", "商品コード", "商品名", "単価", "部門ID", "在庫管理区分", "在庫数"], 行: 商品.map((p) => [p.商品ID, p.商品コード, p.商品名, p.単価, p.部門ID, p.在庫管理区分, 在庫 ?? "（在庫の行なし）"]) },
  ]);
  supplement("正本の「スマレジプラットフォームAPI試験環境の商品確認画面で検索する」は、スマレジ試験環境の API（商品の一覧を商品コードで絞る・店舗の在庫）で読んだ");
  note(`スマレジ試験環境の商品コード ${x.コード} の商品: ${商品.length} 件${商品.length === 1 ? `（商品ID ${商品[0].商品ID}・在庫数 ${在庫 ?? "なし"}）` : ""}`);
  return { 商品, 在庫 };
}

async function DBで受注を見る(ctx: CaseCtx, x: 注文): Promise<ReturnType<typeof B0501の受注>> {
  const o = B0501の受注(x.受注ID);
  await 読み取った内容を出す(ctx.page, "DB の受注（読むだけ）", `注文番号 ${x.注文番号} の受注`, [
    { 見出し: ["受注ID", "注文番号", "対応状況", "注文日時", "スマレジ商品コード", "スマレジ連携済み", "スマレジ在庫連携済み", "スマレジ連携エラー"],
      行: [[o.受注ID, o.注文番号, o.対応状況, o.注文日時, o.スマレジ商品コード || "（未設定）", o.スマレジ連携済み ? "立っている" : "立っていない", o.スマレジ在庫連携済み ? "立っている" : "立っていない", o.スマレジ連携エラー ? "立っている" : "立っていない"]] },
  ]);
  return o;
}

caseTest("IT-B05-01-027", async (ctx) => {
  test.setTimeout(60 * 分);
  const x = await 店頭受取で注文する(ctx, "027");
  let 回: cronの回 | null = null;
  let 見え方: スマレジの見え方 | null = null;
  let o: ReturnType<typeof B0501の受注> | null = null;
  await ctx.step(4, async () => {
    回 = await 次の回を待つ(ctx, x, x.確定ms);
    if (回.開始ms - x.確定ms >= 30 * 分) 未判定(`cron の回 ${回.開始} が、ご注文完了から30分以内でない`);
  });
  await ctx.step(5, async () => { await 処理を待つ(ctx, x, 回!, true); });
  await ctx.step(6, async () => { 見え方 = await スマレジで検索する(ctx, x); });
  await ctx.step(7, async () => { o = await DBで受注を見る(ctx, x); });
  await ctx.expected(async () => {
    expect.soft(見え方!.商品.length, `商品コード「${x.コード}」の商品がスマレジ上に登録されている`).toBe(1);
    expect.soft(見え方!.在庫, "スマレジ上の在庫数が1").toBe(1);
    expect.soft(o!.スマレジ商品コード, `注文番号 ${x.注文番号} の受注のスマレジ商品コードが「${x.コード}」`).toBe(x.コード);
    expect.soft(o!.スマレジ連携済み, "スマレジ連携済みフラグが立っている").toBe(true);
    expect.soft(o!.スマレジ在庫連携済み, "スマレジ在庫連携済みフラグが立っている").toBe(true);
  });
});

type 回のあと = { 回: cronの回; 処理: B0501の処理[]; 見え方: スマレジの見え方; o: ReturnType<typeof B0501の受注> };

/** 対象外のケース（030・033・034・035）の、cron の回を待ってから見る手順（起動・処理・スマレジの検索・DB）。期待結果は各ケースで確かめる */
async function 回のあとを見る(ctx: CaseCtx, x: 注文, 手順: { 起動: number; 処理: number; 検索: number; DB: number }, 条件を作り終えたms: number): Promise<回のあと> {
  const r: Partial<回のあと> = {};
  await ctx.step(手順.起動, async () => { r.回 = await 次の回を待つ(ctx, x, 条件を作り終えたms); });
  await ctx.step(手順.処理, async () => { r.処理 = await 処理を待つ(ctx, x, r.回!, false); });
  await ctx.step(手順.検索, async () => { r.見え方 = await スマレジで検索する(ctx, x); });
  await ctx.step(手順.DB, async () => { r.o = await DBで受注を見る(ctx, x); });
  note(`cron の回 ${r.回!.開始} のあと、受注の店頭受取注文のスマレジ連携の処理は ${r.処理!.length} 件（対象外なら積まれない）`);
  return r as 回のあと;
}

caseTest("IT-B05-01-030", async (ctx) => {
  test.setTimeout(60 * 分);
  const x = await 店頭受取で注文する(ctx, "030");
  let 作り終え = 0;
  await ctx.step(4, async () => {
    const 移す先 = new Date(x.確定ms - 31 * 分).toISOString();
    B0501の注文日時を移す(x.受注ID, RUN_MARK, 移す先);
    const o = B0501の受注(x.受注ID);
    note(`受注の注文日時を ${o.注文日時} に移した（ご注文完了の ${日本時間(x.確定ms)} の31分前）`);
    supplement("正本の「ご注文完了画面を表示した時刻から31分が過ぎるまで待つ」は、cron が10分ごとに流れ、待つあいだに cron の回が受注を拾ってしまうので、"
      + "次の cron の回の前に、受注（E2E が作った行）の注文日時を DB で31分前へ移して作った（条件付き。lib/db_write.ts）");
    回の前に作り終えたか(x, "注文日時の移し");
    作り終え = Date.now();
  });
  const a = await 回のあとを見る(ctx, x, { 起動: 5, 処理: 6, 検索: 7, DB: 8 }, 作り終え);
  await ctx.expected(async () => {
    expect.soft(a.見え方.商品.length, `商品コード「${x.コード}」の商品がスマレジ上に登録されていない`).toBe(0);
    expect.soft(a.o.スマレジ連携済み, "スマレジ連携済みフラグは立たない").toBe(false);
    expect.soft(a.o.スマレジ在庫連携済み, "スマレジ在庫連携済みフラグは立たない").toBe(false);
    expect.soft(a.o.スマレジ商品コード, "スマレジ商品コードは未設定のまま").toBe("");
  });
});

/** 033・034: 注文のあと、次の cron の回の前に、受注のスマレジ連携済みかスマレジ在庫連携済みの一方だけを DB で立てる（正本の手順4） */
async function 片方のフラグを立てる(ctx: CaseCtx, x: 注文, どちら: "商品" | "在庫"): Promise<number> {
  let 作り終え = 0;
  await ctx.step(4, async () => {
    B0501の連携済みを立てる(x.受注ID, RUN_MARK, どちら);
    const o = B0501の受注(x.受注ID);
    note(`受注のスマレジ連携済み ${o.スマレジ連携済み ? "立っている" : "立っていない"}・スマレジ在庫連携済み ${o.スマレジ在庫連携済み ? "立っている" : "立っていない"}（DB で立てたあと）`);
    if (o.スマレジ連携済み !== (どちら === "商品") || o.スマレジ在庫連携済み !== (どちら === "在庫")) throw new Error("フラグを片方だけ立てられなかった。前提不成立");
    回の前に作り終えたか(x, `${どちら === "商品" ? "スマレジ連携済み" : "スマレジ在庫連携済み"}フラグ`);
    作り終え = Date.now();
  });
  return 作り終え;
}

caseTest("IT-B05-01-033", async (ctx) => {
  test.setTimeout(60 * 分);
  const x = await 店頭受取で注文する(ctx, "033");
  const 作り終え = await 片方のフラグを立てる(ctx, x, "商品");
  const a = await 回のあとを見る(ctx, x, { 起動: 5, 処理: 6, 検索: 7, DB: 8 }, 作り終え);
  await ctx.expected(async () => {
    expect.soft(a.見え方.商品.length, `商品コード「${x.コード}」の商品がスマレジ上に登録されていない`).toBe(0);
    expect.soft(a.o.スマレジ連携済み, "スマレジ連携済みフラグは立ったまま").toBe(true);
    expect.soft(a.o.スマレジ在庫連携済み, "スマレジ在庫連携済みフラグは立たない").toBe(false);
    expect.soft(a.o.スマレジ商品コード, "スマレジ商品コードは未設定のまま").toBe("");
  });
});

caseTest("IT-B05-01-034", async (ctx) => {
  test.setTimeout(60 * 分);
  const x = await 店頭受取で注文する(ctx, "034");
  const 作り終え = await 片方のフラグを立てる(ctx, x, "在庫");
  const a = await 回のあとを見る(ctx, x, { 起動: 5, 処理: 6, 検索: 7, DB: 8 }, 作り終え);
  await ctx.expected(async () => {
    expect.soft(a.見え方.商品.length, `商品コード「${x.コード}」の商品がスマレジ上に登録されていない`).toBe(0);
    expect.soft(a.o.スマレジ在庫連携済み, "スマレジ在庫連携済みフラグは立ったまま").toBe(true);
    expect.soft(a.o.スマレジ連携済み, "スマレジ連携済みフラグは立たない").toBe(false);
    expect.soft(a.o.スマレジ商品コード, "スマレジ商品コードは未設定のまま").toBe("");
  });
});

caseTest("IT-B05-01-035", async (ctx) => {
  test.setTimeout(60 * 分);
  const x = await 店頭受取で注文する(ctx, "035");
  const edit = new OrderEditPage(ctx.page);
  let 作り終え = 0;
  const 知らせ: string[] = [];
  await ctx.step(4, async () => {
    await loginAdmin(ctx.page, B0501_ADM035.account);
    await edit.openByOrderNo(x.注文番号, await 本店の店名(ctx.browser));
    supplement(`正本のブラウザB・ログインID cbb0501adm035 は、同じブラウザで、固定の印つきのログインID ${B0501_ADM035.account.loginId}（シードで作った本店の受注編集者）で管理画面にログインして行った`);
  });
  await ctx.step(5, async () => {
    await edit.ステータスを選ぶ("キャンセル");
    知らせ.push(...await edit.受注情報を登録する((m) => 知らせ.push(m)));
    const o = B0501の受注(x.受注ID);
    note(`受注情報を登録したあとの対応状況: ${o.対応状況}・スマレジ商品コード ${o.スマレジ商品コード || "（未設定）"}（画面の知らせ: ${知らせ.join(" / ") || "なし"}）`);
    if (o.対応状況 !== "キャンセル") throw new Error(`受注の対応状況がキャンセルにならない（${o.対応状況}）`);
    回の前に作り終えたか(x, "キャンセル");
    作り終え = Date.now();
  });
  const a = await 回のあとを見る(ctx, x, { 起動: 6, 処理: 7, 検索: 8, DB: 9 }, 作り終え);
  await ctx.expected(async () => {
    expect.soft(a.見え方.商品.length, `商品コード「${x.コード}」の商品がスマレジ上に登録されていない`).toBe(0);
    expect.soft(a.o.スマレジ連携済み, "スマレジ連携済みフラグは立たない").toBe(false);
    expect.soft(a.o.スマレジ在庫連携済み, "スマレジ在庫連携済みフラグは立たない").toBe(false);
    expect.soft(a.o.スマレジ商品コード, "スマレジ商品コードは未設定のまま").toBe("");
  });
});
