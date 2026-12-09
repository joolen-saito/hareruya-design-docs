/**
 * B05-05 スマレジ商品削除のシード（cron の回を待つ形）。正本: cases/B05-05_seed_data.tsv の
 * S-B05-05-ENV・STORE・DASH・TARGET-001・TARGET-002・DP-MIXED-014・DP-MIXED-015。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:smaregi:otc:delete）は、バッチサーバーの cron が毎日 4:00 に流す。E2E からは流さない。
 * - 準備の回: 会員がフロント（本店）で店頭受取・店頭支払の注文を1件ずつ確定し、10分ごとの店頭受取注文スマレジ連携の cron が受注の商品を
 *   スマレジ試験環境へ載せる（スマレジ商品コードは注文番号から採番される）のを待ってから、受注ごとの状態（下）にする。
 *   受注・スマレジ商品コード・スマレジの商品ID と予定の回（作り終えてから30分以上あとの最初の 4:00）を記録 .runs/b0505_cron/<番号>_<時刻>.json に残し、
 *   spec の手順1で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（予定の回から2日以内のいちばん新しい「作成済み」）を使い回す。
 *
 * 受注ごとの状態の作り方（正本「対応状況を選び受注情報を登録」と、画面で作れないものだけ DB。lib/db_write.ts の窓口・E2E の行だけ）:
 * - キャンセル（削除の対象。001A・002A・014A・015A）: スマレジに載ったあと、DB で対応状況をキャンセルにする。管理画面でキャンセルにすると、
 *   保存のあとすぐにスマレジの商品を削除して削除フラグを立てる（新しいアプリの受注編集の動き）ので、「削除フラグ false・スマレジ上で論理削除前」を画面で作れない。
 * - 引渡し済み（001B・002B）・入金待ち（014D・015D）: スマレジに載ったあと、管理画面の受注情報編集で対応状況を選び「受注情報を登録」を押す。
 * - スマレジ商品コード未設定のキャンセル（014B・015B）: 10分ごとの cron の回の直後に注文し、次の回の前に管理画面でキャンセルにする（スマレジに載らない）。
 * - スマレジ削除フラグが立ったキャンセル（014C・015C）: スマレジに載ったあと、DB で対応状況をキャンセル・削除フラグを立てた状態にする（スマレジの商品は残る）。
 *
 * 読み替え（reportSeedIssue・ケースの「正本の外の補い」・記録 review/B05_smaregi_cron_2026-12-09.md）:
 * - 正本の商品コード（B0505-CANCEL-001 など）は DB で受注に入れず、店頭受取注文スマレジ連携の cron が採番してスマレジへ載せた値（注文番号から決まる）を使う。
 *   スマレジ試験環境の管理画面での商品の登録も、その cron が行う。控えた値は記録とケースの注記に残す。
 * - 「本ケース以外の削除対象受注を0件にする」は、ほかの方の受注の行を書き換えることになるので行わない。cron の回は受注IDの若い順に100件まで処理するので、
 *   準備の回と確かめの回で、削除の対象の件数（ほかの方の受注を含む）を読んで記録に残す。
 * - 「スマレジ試験環境の管理画面で商品を登録して論理削除前にする」は、店頭受取注文スマレジ連携の cron が載せた商品がスマレジの商品の一覧に出ることで確かめる。
 */
import { Browser, test } from "@playwright/test";
import path from "node:path";
import { B0501の受注, B0501の受注の処理 } from "../db/b05_01_cron";
import { B0505のキャンセルにする, B0505の削除の対象, B0505の受注 } from "../db/b05_05_cron";
import { cronの実行, cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文 } from "../lib/cron_wait";
import { query } from "../lib/db";
import { rc, rcFixed, RUN_MARK } from "../lib/run_marker";
import { getSeed } from "../lib/catalog";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import * as api from "../lib/smaregi_api";
import { 商品を作って入庫する, 本店の店名 } from "../pages/admin/f04_setup";
import { OrderEditPage } from "../pages/admin/m05_11_order_edit";
import { 会員が注文する } from "../pages/front/m05_11_order";
import { FrontMember } from "../pages/front/member_entry";
import { B0501_COMMAND, B0501の在庫のメンバー, 在庫のメンバーを用意する } from "./b05-01-cron";
import { markedMail, 本会員を作る } from "./f06-member";
import { Actor, ensureActor } from "./m04-25";

export const B0505_COMMAND = "eccube:smaregi:otc:delete";
const 置き場 = 記録の場所("b0505_cron");
const 予定までの最短ms = 30 * 60_000;
const 日ms = 86_400_000;
const 分 = 60_000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** 受注の対応状況を管理画面で変え、非同期処理の状態を見る管理者（正本 b0505_dash。ログインIDに固定の印。1度だけ作って使い回す） */
export const B0505_DASH: Actor = { 名前: rcFixed("B05-05ダッシュボード確認者"), account: { loginId: rcFixed("b0505_dash").toLowerCase(), password: "Passw0rd!B0505dash" } };

export type 受注の形 = "削除の対象のキャンセル" | "コード未設定のキャンセル" | "削除フラグつきのキャンセル" | "引渡し済み" | "入金待ち";
type 受注の定め = { 呼び名: string; 形: 受注の形 };
type 定め = { シードID: string; 番号: string; 受注: 受注の定め[] };
const 二つ = (n: string): 受注の定め[] => [{ 呼び名: `${n}A`, 形: "削除の対象のキャンセル" }, { 呼び名: `${n}B`, 形: "引渡し済み" }];
const 四つ = (n: string): 受注の定め[] => [
  { 呼び名: `${n}A`, 形: "削除の対象のキャンセル" }, { 呼び名: `${n}B`, 形: "コード未設定のキャンセル" },
  { 呼び名: `${n}C`, 形: "削除フラグつきのキャンセル" }, { 呼び名: `${n}D`, 形: "入金待ち" },
];
const 定め一覧: 定め[] = [
  { シードID: "S-B05-05-TARGET-001", 番号: "001", 受注: 二つ("001") },
  { シードID: "S-B05-05-TARGET-002", 番号: "002", 受注: 二つ("002") },
  { シードID: "S-B05-05-DP-MIXED-014", 番号: "014", 受注: 四つ("014") },
  { シードID: "S-B05-05-DP-MIXED-015", 番号: "015", 受注: 四つ("015") },
];

export type 作った受注 = {
  呼び名: string; 形: 受注の形; 受注ID: string; 注文番号: string; 対応状況: string;
  スマレジ商品コード: string; スマレジの商品ID: string; スマレジ削除フラグ: boolean;
};
export type 予定の回 = { 予定ms: number; 予定: string };
export type B0505の記録 = {
  シードID: string; 番号: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number; 回?: 予定の回;
  会員ID: string; 商品ID: string; 受注: 作った受注[];
  /** 作り終えたときの削除の対象（ほかの方の受注を含む）の件数 */
  作り終えたときの対象の件数?: number;
};
export type B0505の状態 = { 今回作った: boolean; 記録: B0505の記録 & { 作成完了ms: number; 回: 予定の回 }; ファイル: string };
const 状態 = new Map<string, B0505の状態>();

export function B0505の準備(シードID: string): B0505の状態 {
  const s = 状態.get(シードID);
  if (!s) throw new Error(`${シードID} のシードをまだ作っていない`);
  return s;
}

/** 毎日 4:00（日本時間）の回のうち、ms から30分以上あとのいちばん近い回 */
function 次の回(ms: number): 予定の回 {
  const t = ms + 予定までの最短ms;
  let c = Math.floor(t / 日ms) * 日ms + 19 * 3_600_000; // 日本時間の 4:00 は UTC の 19:00（前日）
  if (c < t) c += 日ms;
  return { 予定ms: c, 予定: 日本時間の文(c) };
}

/** 10分ごとの店頭受取注文スマレジ連携の cron の回（毎時0・10・20…分）の直後（40秒〜4分）まで待つ */
async function 回の直後まで待つ(): Promise<void> {
  const 周期 = 10 * 分, 早 = 40_000, 遅 = 4 * 分;
  const 位置 = (Date.now() + 9 * 3600_000) % 周期;
  if (位置 >= 早 && 位置 <= 遅) return;
  await sleep(位置 < 早 ? 早 - 位置 : 周期 - 位置 + 早);
}

/** 店頭受取注文スマレジ連携の cron が、受注の商品をスマレジへ載せるまで待つ（最長25分） */
async function スマレジに載るのを待つ(シードID: string, 受注ID: string): Promise<ReturnType<typeof B0501の受注>> {
  const start = Date.now();
  for (;;) {
    const o = B0501の受注(受注ID);
    if (o.スマレジ商品コード && o.スマレジ連携済み && o.スマレジ在庫連携済み) return o;
    if (o.スマレジ連携エラー) throw new Error(`${シードID}: 受注ID ${受注ID} のスマレジへの登録がエラー（${JSON.stringify(o)}）`);
    if (Date.now() - start > 25 * 分) throw new Error(`${シードID}: 受注ID ${受注ID} が25分たってもスマレジに載らない（${JSON.stringify(o)}）`);
    await sleep(15_000);
  }
}

function 注文番号の受注ID(注文番号: string): string {
  const r = query(`select o.id::text as id from dtb_order o where o.order_number = $1`, [注文番号]);
  if (r.length !== 1) throw new Error(`注文番号 ${注文番号} の受注が ${r.length} 件（1件のはず）`);
  return r[0].id ?? "";
}
function 会員IDを読む(メール: string): string {
  const r = query(`select c.id::text as id from dtb_customer c where c.email = $1`, [メール]);
  if (r.length !== 1) throw new Error(`会員 ${メール} が ${r.length} 件（1件のはず）`);
  return r[0].id ?? "";
}

async function 対応状況を変える(browser: Browser, 注文番号: string, 名前: string, what: string): Promise<string[]> {
  const 本店 = await 本店の店名(browser);
  return withAdminSession(browser, B0505_DASH.account, async (page) => {
    page.setDefaultTimeout(60_000);
    const e = new OrderEditPage(page);
    await e.openByOrderNo(注文番号, 本店);
    await e.ステータスを選ぶ(名前);
    const 知らせ: string[] = [];
    知らせ.push(...await e.受注情報を登録する((m) => 知らせ.push(`${what}: ${m}`)));
    return 知らせ;
  });
}

// ---- 1回の流しで1度だけ用意するもの（商品。落ちてワーカーが起き直したら、同じ起動の前のワーカーの商品を使い回す） ----
let 商品の用意: Promise<string> | null = null;
function 商品を用意する(browser: Browser, issue: (m: string) => void): Promise<string> {
  商品の用意 ??= (async () => {
    const ファイル = path.join(置き場, `common_${process.ppid}.json`);
    const 前 = 記録を読む<{ 商品ID: string }>(ファイル);
    if (前) { issue(`同じ起動の前のワーカーが用意した商品（商品ID ${前.商品ID}）を使い回した`); return 前.商品ID; }
    await 在庫のメンバーを用意する(browser);
    const [p] = await 商品を作って入庫する(browser, "S-B05-05", [{ 商品コード: rc("B0505-OTC"), 商品名: rc("B05-05店頭受取商品"), 価格: "1000", 入庫数: 40, 入庫方法: "在庫変更CSV", 仕入単価: "100" }], issue,
      { 登録者: B0501の在庫のメンバー.登録者, 承認者: B0501の在庫のメンバー.承認者 });
    issue(`店頭受取の注文に使う商品 ${rc("B0505-OTC")}（商品ID ${p.productId}・販売価格1,000円）をグッズ商品CSV登録で登録し、本店・EC-CUBE に40入庫して承認した（1回の流しで1つ）`);
    記録を書く(ファイル, { 商品ID: p.productId });
    return p.productId;
  })();
  return 商品の用意;
}

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0505の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0505の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0505の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B05-05 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの会員・受注は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && x.記録.回 && Date.now() < x.記録.回.予定ms + 2 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0505の状態["記録"]> {
  const r: B0505の記録 = {
    シードID: d.シードID, 番号: d.番号, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 会員ID: "", 商品ID: "", 受注: [],
  };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  r.商品ID = await 商品を用意する(browser, issue);
  await ensureActor(browser, B0505_DASH, { 所属店舗ID: "1", 編集可能店舗ID: ["1"], email: "b0505_dash@example.test" });
  const 前半 = `b0505-${d.番号}`;
  const パスワード = `Passw0rd-B0505${d.番号}`;
  const 会員: FrontMember = { 姓: `試験B0505`, 名: `受取${d.番号}`, セイ: "シケン", メイ: "ウケトリ", メール: markedMail(前半), パスワード };
  await 本会員を作る(browser, { 姓: 会員.姓, 名: 会員.名, セイ: 会員.セイ, メイ: 会員.メイ, 前半, パスワード, 電話番号: "0312345678" });
  r.会員ID = 会員IDを読む(会員.メール);
  記録を書く(ファイル, r);
  issue(`${d.シードID}: 会員（会員ID ${r.会員ID}）をフロントの新規会員登録で登録して本会員にした`);
  // 受注を1件ずつ作る（先に作った受注ほど受注IDが小さい）
  for (const o of d.受注) {
    if (o.形 === "コード未設定のキャンセル") await 回の直後まで待つ();
    const 確定前 = Date.now();
    const x = await 会員が注文する(browser, 会員, [{ 商品ID: r.商品ID, 数量: 1 }], `${d.シードID}: 受注${o.呼び名}`, { 配送: "店頭受取", 支払候補: ["店頭支払"] });
    if (x.配送方法 !== "店頭受取" || x.支払方法 !== "店頭支払") throw new Error(`${d.シードID}: 受注${o.呼び名} を店頭受取・店頭支払で注文できなかった（${x.配送方法}・${x.支払方法}）`);
    const 受注ID = 注文番号の受注ID(x.注文番号);
    r.受注.push({ 呼び名: o.呼び名, 形: o.形, 受注ID, 注文番号: x.注文番号, 対応状況: "", スマレジ商品コード: "", スマレジの商品ID: "", スマレジ削除フラグ: false });
    記録を書く(ファイル, r);
    if (o.形 === "コード未設定のキャンセル") {
      const 知らせ = await 対応状況を変える(browser, x.注文番号, "キャンセル", `${d.シードID}: 受注${o.呼び名}`);
      const 先 = cronの実行(B0501_COMMAND, 確定前 - 1000);
      const 処理 = B0501の受注の処理(受注ID);
      const 今 = B0505の受注(受注ID);
      if (先.length > 0 || 処理.length > 0 || 今.スマレジ商品コード) {
        throw new Error(`${d.シードID}: 受注${o.呼び名}（受注ID ${受注ID}）をキャンセルにする前に、店頭受取注文スマレジ連携の cron の回（${先.map((v) => v.開始).join("・") || "なし"}）が始まった`
          + `（受注の処理 ${処理.length} 件・スマレジ商品コード「${今.スマレジ商品コード}」）。前提不成立`);
      }
      issue(`${d.シードID}: 受注${o.呼び名}（受注ID ${受注ID}・注文番号 ${x.注文番号}）は、店頭受取注文スマレジ連携の cron の回の直後に注文し、次の回の前に`
        + `管理画面の受注情報編集で対応状況「キャンセル」を選んで「受注情報を登録」を押した（スマレジに載らない。画面の知らせ: ${知らせ.join(" / ") || "なし"}）`);
    }
  }
  // スマレジに載るのを待ってから、受注ごとの状態にする
  for (const c of r.受注) {
    if (c.形 === "コード未設定のキャンセル") continue;
    const o = await スマレジに載るのを待つ(d.シードID, c.受注ID);
    c.スマレジ商品コード = o.スマレジ商品コード;
    const 商品 = await api.商品コードの商品(o.スマレジ商品コード);
    if (商品.length !== 1) throw new Error(`${d.シードID}: 受注${c.呼び名} のスマレジ商品コード ${o.スマレジ商品コード} の商品がスマレジ試験環境に ${商品.length} 件（1件のはず）`);
    c.スマレジの商品ID = 商品[0].商品ID;
    記録を書く(ファイル, r);
    if (c.形 === "削除の対象のキャンセル" || c.形 === "削除フラグつきのキャンセル") {
      B0505のキャンセルにする(c.受注ID, RUN_MARK, c.形 === "削除フラグつきのキャンセル");
    } else {
      const 知らせ = await 対応状況を変える(browser, c.注文番号, c.形, `${d.シードID}: 受注${c.呼び名}`);
      issue(`${d.シードID}: 受注${c.呼び名} の受注情報編集で対応状況「${c.形}」を選んで「受注情報を登録」を押した（画面の知らせ: ${知らせ.join(" / ") || "なし"}）`);
    }
  }
  // 作ったあとの状態を読み、スマレジの商品が残っていることを確かめる
  for (const c of r.受注) {
    const o = B0505の受注(c.受注ID);
    c.対応状況 = o.対応状況;
    c.スマレジ削除フラグ = o.スマレジ削除フラグ;
    const 期待の状態 = c.形.endsWith("キャンセル") ? "キャンセル" : c.形;
    if (o.対応状況 !== 期待の状態) throw new Error(`${d.シードID}: 受注${c.呼び名} の対応状況が「${o.対応状況}」（「${期待の状態}」のはず）`);
    if (o.スマレジ商品コード !== c.スマレジ商品コード) throw new Error(`${d.シードID}: 受注${c.呼び名} のスマレジ商品コードが「${o.スマレジ商品コード}」に変わった（「${c.スマレジ商品コード}」のはず）`);
    if (o.スマレジ削除フラグ !== (c.形 === "削除フラグつきのキャンセル")) throw new Error(`${d.シードID}: 受注${c.呼び名} のスマレジ削除フラグが ${o.スマレジ削除フラグ}`);
    if (c.スマレジ商品コード) {
      const 商品 = await api.商品コードの商品(c.スマレジ商品コード);
      if (商品.length !== 1) throw new Error(`${d.シードID}: 受注${c.呼び名} の状態を変えたあと、スマレジ商品コード ${c.スマレジ商品コード} の商品がスマレジの一覧に ${商品.length} 件（論理削除前の1件のはず）`);
    }
    記録を書く(ファイル, r);
  }
  issue(`${d.シードID}: 受注 ${r.受注.map((c) => `${c.呼び名}（受注ID ${c.受注ID}・注文番号 ${c.注文番号}・${c.対応状況}・スマレジ商品コード ${c.スマレジ商品コード || "未設定"}`
    + `${c.スマレジの商品ID ? `・スマレジの商品ID ${c.スマレジの商品ID}` : ""}・削除フラグ ${c.スマレジ削除フラグ ? "立っている" : "false"}）`).join("、")}。`
    + "キャンセル（コード未設定のものを除く）は、スマレジに載ったあとに DB で対応状況をキャンセル（014C・015C は削除フラグも）にした（管理画面のキャンセルはスマレジの商品をすぐ削除するため。条件付き）");
  const 対象 = B0505の削除の対象();
  r.作り終えたときの対象の件数 = 対象.件数;
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  r.回 = 次の回(r.作成完了ms);
  r.段階 = "作成済み";
  記録を書く(ファイル, r);
  issue(`${d.シードID}: 作り終えたときの削除の対象（ほかの方の受注を含む）は ${対象.件数} 件。正本の「本ケース以外の削除対象受注を0件にする」は、ほかの方の行を書き換えることになるので行っていない`);
  return r as B0505の状態["記録"];
}

function 控える(notes: { set: (l: string, v: string) => void }, シードID: string, 呼び名: string, 値: string): void {
  const 文 = getSeed(シードID)["状態・属性"] + getSeed(シードID).投入方法;
  if (文.includes(呼び名)) notes.set(呼び名, 値);
}

function defineB0505Seed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`${シードID} の定めが無い`);
  defineSeed(シードID, { needs: ["S-B05-05-ENV", "S-B05-05-STORE"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 60 * 分));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(シードID, { 今回作った: false, 記録: 前.記録 as B0505の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回?.予定}。記録 ${path.basename(前.ファイル)}）で作った会員・受注を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(シードID, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    for (const o of 状態.get(シードID)!.記録.受注) {
      控える(notes, シードID, `〔受注ID-B0505-${o.呼び名}〕`, o.受注ID);
      控える(notes, シードID, `〔注文番号-B0505-${o.呼び名}〕`, o.注文番号);
    }
  });
}

defineSeed("S-B05-05-ENV", async () => {
  const 予定 = cronの予定(B0505_COMMAND);
  if (予定.length !== 1 || !/^0 4 \* \* \* /.test(予定[0])) throw new Error(`バッチサーバーの crontab のスマレジ商品削除（${B0505_COMMAND}）の行が毎日 4:00 の1行でない: ${予定.join(" / ") || "無い"}`);
  reportSeedIssue("S-B05-05-ENV", `≪共有の設定≫ スマレジの接続先・バッチの設定は書き換えない。バッチはテストからは起動せず、バッチサーバーの cron（毎日 4:00。読むだけ）が流すのを待つ（依頼者 2026-12-03）。依頼者に頼まれてテストの外で手で流した回（記録 .runs/b0505_cron/manual_*.json。2026-12-09「b05-05は今動かして」）が準備の回のあとにあれば、確かめの回はその回を使う。`
    + "非同期処理の稼働は、受注ごとのスマレジ商品削除の処理の状態（DB。読むだけ）で見る");
});
defineSeed("S-B05-05-STORE", async () => {
  const r = query(`select coalesce(b.smaregi_shop_id::text, '') as sid from dtb_base_info b where b.id = 1`);
  if (r[0]?.sid !== "1") throw new Error(`店舗ID 1 のスマレジ店舗ID が「${r[0]?.sid ?? ""}」（1 のはず）。全員が使う設定なので書き換えない（前提不成立）`);
  reportSeedIssue("S-B05-05-STORE", "店舗ID 1（本店）がスマレジ試験環境の店舗ID 1 に対応していることを、店舗基本情報（全員が使う設定）を書き換えずに DB で読んで確かめた");
});
defineSeed("S-B05-05-DASH", async ({ browser }) => {
  await ensureActor(browser, B0505_DASH, { 所属店舗ID: "1", 編集可能店舗ID: ["1"], email: "b0505_dash@example.test" });
  reportSeedIssue("S-B05-05-DASH", `システム管理者の権限の管理者を、ログインID「${B0505_DASH.account.loginId}」（正本の b0505_dash に固定の印）で登録した（1度だけ作って使い回す）。`
    + "非同期処理のジョブの状態は、画面の代わりに DB（読むだけ）で見る");
});

// coverage.mjs が define…Seed の第1引数の文字列でシードの作り方を数えるので、1つずつ書く
defineB0505Seed("S-B05-05-TARGET-001");
defineB0505Seed("S-B05-05-TARGET-002");
defineB0505Seed("S-B05-05-DP-MIXED-014");
defineB0505Seed("S-B05-05-DP-MIXED-015");
