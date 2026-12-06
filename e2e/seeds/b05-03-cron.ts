/**
 * B05-03 店頭注文番号初期化のシード（cron の回を待つ形）。正本: cases/B05-03_seed_data.tsv の
 * S-B05-03-BATCH-ENV・STORES・COUNTER・MIXED-001・MIXED-002・MIXED-005。
 *
 * 2回に分けて流す（依頼者 2026-12-03「２はすすめて」。cron で動くバッチは手で流さず、データを作って cron のあとに確かめる）:
 * - バッチ（bin/console eccube:order:truncate-waiting-number）は、バッチサーバーの cron が毎日 0:00 に流す。E2E からは流さない。
 * - 準備の回: 予定の回（作り始めてから60分以上あとの最初の 0:00）を先に決め、店内注文専用・支店店内注文専用の顧客グループの会員で、
 *   本店と試験支店のフロントで2回ずつ注文する（店頭販売用整理番号が振られる）。受注の作成日時を「予定の回の前日12:00」に DB で移し、
 *   受注・整理番号・採番カウンタを記録 .runs/b0503_cron/<番号>_<作り始めた時刻>.json に残す。spec の手順で止める（未判定・バッチ未実行）。
 * - 確かめの回: 記録（予定の回から2日以内のいちばん新しい「作成済み」）を使い回す。
 *
 * 読み替え（正本の外の補い）:
 * - 支店は作らず、試験支店（1574・支店URL m0419branch）に読み替える（2026-11-13 店舗は作らない）。
 * - 正本の「店頭注文番号を0件にしてから」「この4件だけにする」「次回採番ID=57 に設定する」は、ほかの方の店内注文の行・店舗ごとの採番カウンタ（共有）を
 *   書き換えることになるので行わない。バッチは全件を消すので、確かめは「準備した受注の整理番号が消えたこと」「cron の回より前の注文の整理番号が0件」
 *   「採番カウンタが cron の回のあとの件数（ふつうは0）と同じ＝次は1から」で見る。
 * - 顧客グループは、名前に固定の印を付けた2つ（店内注文専用・支店店内注文専用）を1度だけ作って使い回す（正本「すでにあればそれを使う」）。
 *   支払方法は郵便振替・銀行振込（支店用は店頭支払も）を選ぶ（配送方法は顧客グループに許された支払方法から決まる。正本は支払方法を定めていない）。
 * - 本店の注文の配送方法はゆうパック・ゆうパケットに限る（本店はスマレジの店舗の設定があり、店頭受取の受注は10分ごとの店頭受取注文スマレジ連携の
 *   cron がスマレジへ送る）。支店の注文は店頭受取（支店の画面の配送方法は店頭受取・スムーズ店頭受取だけ。試験支店にはスマレジの店舗の設定が無く送られない）。
 *   支払方法は銀行振込・郵便振替・店頭支払に限る（クレジットカードなどは外部の決済へ移る）。
 * - 商品は、本店と試験支店にそれぞれ在庫を入れた印つきの商品（販売価格1,000円・税込み）を、1回の流しで1つずつ作って3ケースで使う。
 * - 整理番号は、受注編集画面の店頭販売用整理番号の代わりに DB で読む（読むだけ）。
 */
import { Browser, Page, test } from "@playwright/test";
import path from "node:path";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { B0503の会員の最大受注ID, B0503の会員の新しい受注, B0503の作成日時を移す, B0503の受注, B0503の採番, B0503の整理番号 } from "../db/b05_03_cron";
import { cronの予定 } from "../lib/batch_server";
import { 記録のファイル一覧, 記録の場所, 記録を書く, 記録を新しく作る, 記録を読む, 日本時間の文, 日をずらす } from "../lib/cron_wait";
import { rc, rcFixed, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { 会員を登録して待つ, 商品を作って入庫する, 本店の店名 } from "../pages/admin/f04_setup";
import { 会員の顧客グループを選ぶ, 顧客グループを用意する } from "../pages/admin/f06_26_setup";
import { M08CustomerGroupPage } from "../pages/admin/m08_customer_group";
import { clearCart, frontLogin } from "../pages/admin/m04_19_order_shortage";
import { OrderEditPage, OrderItemsEdit, 会員IDを一覧から読む } from "../pages/admin/m05_11_order_edit";
import { 受注編集を受注IDで開く } from "../pages/admin/b05_03_order";
import { 試験支店 } from "../pages/admin/reuse_store";
import { 試験支店ID } from "../pages/admin/test_store";
import { 店内注文を確定する } from "../pages/front/b05_03_instore";
import { FrontMember } from "../pages/front/member_entry";
import { defineSeed } from "./current_seed";
import { Actor, ensureActor } from "./m04-25";

export const B0503_COMMAND = "eccube:order:truncate-waiting-number";
const 置き場 = 記録の場所("b0503_cron");
const 予定までの最短ms = 60 * 60_000;
const 作り終えの余裕ms = 5 * 60_000;
const 日ms = 86_400_000;
export const B0503_本店ID = "1";
const 本店の配送 = ["ゆうパック", "ゆうパケット"];
/** 支店のご注文方法指定画面の配送方法は店頭受取・スムーズ店頭受取だけ（2026-12-03 開発環境）。試験支店にはスマレジの店舗の設定が無く、店頭受取注文スマレジ連携の対象外 */
const 支店の配送 = ["店頭受取"];
/** 印つきの顧客グループに選ぶ支払方法（外部の決済へ移らないもの）。本店用はゆうパック・ゆうパケットに使える2つ、支店用は店頭受取に使う店頭支払も */
const グループの支払方法 = { 本店: ["郵便振替", "銀行振込"], 支店: ["郵便振替", "銀行振込", "店頭支払"] } as const;
const 支払 = ["銀行振込", "郵便振替", "店頭支払"];

const B0503_REG: Actor = { 名前: rcFixed("B05-03登録者"), account: { loginId: rcFixed("b0503_reg").toLowerCase(), password: "Passw0rd!B0503reg" } };
const B0503_APR: Actor = { 名前: rcFixed("B05-03承認者"), account: { loginId: rcFixed("b0503_apr").toLowerCase(), password: "Passw0rd!B0503apr" } };

type 受注の定め = { 呼び名: string; 店: "本店" | "支店"; 数量: number; 送料?: number; 値引き?: number };
type 定め = { シードID: string; 番号: string; 受注: 受注の定め[]; 金額を整える: boolean };
const 四つ = (n: string, 数量: number[], 金額?: number[]): 受注の定め[] => ["A", "B", "C", "D"].map((k, i) => ({
  呼び名: `${n}${k}`, 店: i < 2 ? "本店" : "支店", 数量: 数量[i], ...(金額 ? { 送料: 金額[i], 値引き: 金額[i] } : {}),
}));
/** シード表の「状態・属性」（A・Bが本店、C・Dが支店。005 は商品小計 1,000・2,000・3,000・4,000円、送料・値引き 100〜400円） */
const 定め一覧: 定め[] = [
  { シードID: "S-B05-03-MIXED-001", 番号: "001", 受注: 四つ("001", [1, 1, 1, 1]), 金額を整える: false },
  { シードID: "S-B05-03-MIXED-002", 番号: "002", 受注: 四つ("002", [1, 1, 1, 1]), 金額を整える: false },
  { シードID: "S-B05-03-MIXED-005", 番号: "005", 受注: 四つ("005", [1, 2, 3, 4], [100, 200, 300, 400]), 金額を整える: true },
];

export type 予定の回 = { 予定ms: number; 予定: string; 実行日: string };
export type 作った受注 = {
  呼び名: string; 店: "本店" | "支店"; 受注ID: string; 注文番号: string; 支店ID: string; 配送方法: string; 支払方法: string; 整理番号: string;
  状態: string; 作成日時: string; 小計: number; 送料: number; 手数料: number; 値引き: number; 支払合計: number;
};
export type B0503の記録 = {
  シードID: string; 番号: string; 段階: "作成中" | "作成済み"; 起動のPID: number; 実行の印: string;
  作成開始: string; 作成完了?: string; 作成完了ms?: number; 回: 予定の回; 本店ID: string; 支店ID: string;
  会員: { 本店用?: string; 支店用?: string }; 受注: 作った受注[]; 採番の前: { 支店ID: string; 値: number | null }[];
};
export type B0503の状態 = { 今回作った: boolean; 記録: B0503の記録 & { 作成完了ms: number }; ファイル: string };
const 状態 = new Map<string, B0503の状態>();

/** 印つきの顧客グループの支払方法を、渡した支払方法だけにする（違うときだけ登録する）。名前で ID を引き、1つに定まらなければ止める */
async function 支払方法をそろえる(page: Page, 名称: string, 支払方法: readonly string[]): Promise<{ 直した: boolean; 前: string[]; 後: string[] }> {
  const g = new M08CustomerGroupPage(page);
  await g.open();
  await g.名称リンクを押してIDを読む(名称);
  const opts = await g.支払方法の選択肢();
  const ids = 支払方法.map((n) => {
    const m = opts.filter((o) => o.名前 === n);
    if (m.length !== 1) throw new Error(`顧客グループ「${名称}」の支払方法の欄に「${n}」が ${m.length} 個（1つのはず）`);
    return m[0].id;
  }).sort((a, b) => Number(a) - Number(b));
  const 前 = opts.filter((o) => o.選択).map((o) => o.名前);
  if (JSON.stringify(await g.選択中の支払方法ID()) === JSON.stringify(ids)) return { 直した: false, 前, 後: ids };
  await g.支払方法を選ぶ(ids);
  const r = await g.登録する();
  if (!r.sent) throw new Error(`顧客グループ「${名称}」の支払方法の登録: ブラウザの入力チェックが送信を止めた`);
  await g.open();
  await g.名称リンクを押してIDを読む(名称);
  const 後 = await g.選択中の支払方法ID();
  if (JSON.stringify(後) !== JSON.stringify(ids)) throw new Error(`顧客グループ「${名称}」の支払方法が ${後.join("・")} のまま（${ids.join("・")} のはず）`);
  return { 直した: true, 前, 後 };
}

export function B0503の準備(シードID: string): B0503の状態 {
  const s = 状態.get(シードID);
  if (!s) throw new Error(`${シードID} のシードをまだ作っていない`);
  return s;
}

/** 毎日 0:00（日本時間）の回のうち、ms から60分以上あとのいちばん近い回 */
function 次の回(ms: number): 予定の回 {
  const t = ms + 予定までの最短ms;
  let c = Math.floor(t / 日ms) * 日ms + 15 * 3_600_000; // 日本時間の 0:00 は UTC の前日 15:00
  if (c < t) c += 日ms;
  return { 予定ms: c, 予定: 日本時間の文(c), 実行日: 日本時間の文(c).slice(0, 10) };
}

function 使える記録(d: 定め, issue: (m: string) => void): { ファイル: string; 記録: B0503の記録 } | null {
  const all = 記録のファイル一覧(置き場).filter((f) => path.basename(f).startsWith(`${d.番号}_`))
    .map((f) => ({ ファイル: f, 記録: 記録を読む<B0503の記録>(f) })).filter((x): x is { ファイル: string; 記録: B0503の記録 } => x.記録 !== null);
  const 途中 = all.filter((x) => x.記録.段階 === "作成中");
  if (途中.some((x) => x.記録.起動のPID === process.ppid)) {
    throw new Error(`B05-03 ${d.番号}: 同じ起動の前のワーカーが作る途中で止まった（${途中.map((x) => x.ファイル).join("・")}）。作り直すと重なるので止める`);
  }
  for (const x of 途中) issue(`前の起動が作る途中で止まった記録 ${path.basename(x.ファイル)} は使わない（作りかけの会員・受注は E2E の印つきのまま残る）`);
  const 済み = all.filter((x) => x.記録.段階 === "作成済み" && typeof x.記録.作成完了ms === "number" && Date.now() < x.記録.回.予定ms + 2 * 日ms)
    .sort((a, b) => (b.記録.作成完了ms ?? 0) - (a.記録.作成完了ms ?? 0));
  return 済み[0] ?? null;
}

// ---- 1回の流しで1度だけ用意するもの（顧客グループ・商品・試験支店の入庫の管理者） ----
type 共通 = { 店内: string; 支店店内: string; 本店の商品ID: string; 支店の商品ID: string; 本店の店名: string };
let 共通の用意: Promise<共通> | null = null;
function 共通を用意する(browser: Browser, issue: (m: string) => void): Promise<共通> {
  if (!共通の用意) {
    共通の用意 = (async () => {
      // 落ちるとワーカーが起き直し、この変数も実行の印も消える。同じ起動（process.ppid）の前のワーカーが用意したものは使い回す
      const ファイル = path.join(置き場, `common_${process.ppid}.json`);
      const 前 = 記録を読む<共通>(ファイル);
      if (前) {
        issue(`同じ起動の前のワーカーが用意した顧客グループ（ID ${前.店内}・${前.支店店内}）と商品（商品ID ${前.本店の商品ID}・${前.支店の商品ID}）を使い回した`);
        return 前;
      }
      const 店内名 = rcFixed("B05-03店内注文専用"), 支店店内名 = rcFixed("B05-03支店店内注文専用");
      const g = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
        page.setDefaultTimeout(60_000);
        const a = await 顧客グループを用意する(page, 店内名, { 店内注文専用: true, 支店店内注文専用: false });
        const pa = await 支払方法をそろえる(page, 店内名, グループの支払方法.本店);
        const b = await 顧客グループを用意する(page, 支店店内名, { 店内注文専用: false, 支店店内注文専用: true });
        const pb = await 支払方法をそろえる(page, 支店店内名, グループの支払方法.支店);
        for (const [名, x, 名前] of [[店内名, pa, グループの支払方法.本店], [支店店内名, pb, グループの支払方法.支店]] as const) {
          if (x.直した) issue(`顧客グループ「${名}」の支払方法を ${x.前.join("・") || "なし"} から ${名前.join("・")}（ID ${x.後.join("・")}）にして登録した`
            + "（配送方法は、顧客グループに許された支払方法から決まる。支払方法の無い顧客グループの会員は、ご注文方法指定画面に配送方法が出ない）");
        }
        return { a, b };
      });
      issue(`顧客グループ「${店内名}」（ID ${g.a.id}・店内注文専用アカウント）と「${支店店内名}」（ID ${g.b.id}・支店店内注文専用アカウント）を${g.a.作った || g.b.作った ? "登録した" : "前の流しで作ったものを使った"}（名前に固定の印）`);
      const 本店名 = await 本店の店名(browser);
      const [本店品] = await 商品を作って入庫する(browser, "S-B05-03-MIXED", [{ 商品コード: rc("B0503-HONTEN"), 商品名: rc("B05-03店内注文商品-本店"), 価格: "1000", 入庫数: 40 }], issue);
      await ensureActor(browser, B0503_REG, { 所属店舗ID: 試験支店ID, 編集可能店舗ID: [試験支店ID], email: "b0503_reg@example.test" });
      await ensureActor(browser, B0503_APR, { 所属店舗ID: 試験支店ID, 編集可能店舗ID: [試験支店ID], email: "b0503_apr@example.test" });
      const [支店品] = await 商品を作って入庫する(browser, "S-B05-03-MIXED", [{ 商品コード: rc("B0503-BRANCH"), 商品名: rc("B05-03店内注文商品-支店"), 価格: "1000", 入庫数: 40 }], issue,
        { 店舗名: 試験支店.店名, 登録者: B0503_REG, 承認者: B0503_APR });
      issue(`商品を作って入庫した: 本店の在庫 40（商品ID ${本店品.productId}・${本店品.商品コード}）、試験支店の在庫 40（商品ID ${支店品.productId}・${支店品.商品コード}）。どちらも販売価格1,000円`);
      const c: 共通 = { 店内: g.a.id, 支店店内: g.b.id, 本店の商品ID: 本店品.productId, 支店の商品ID: 支店品.productId, 本店の店名: 本店名 };
      記録を書く(ファイル, c);
      return c;
    })();
  }
  return 共通の用意;
}

const 会員 = (番号: string, 店: "本店" | "支店"): FrontMember => ({
  姓: "試験", 名: 店 === "本店" ? "本店" : "支店", セイ: "シケン", メイ: 店 === "本店" ? "ホンテン" : "シテン",
  メール: `${rc(`b0503-${番号}-${店 === "本店" ? "h" : "b"}`)}@example.com`, パスワード: "Passw0rd!B0503",
});

async function 作る(browser: Browser, d: 定め, ファイル: string, issue: (m: string) => void): Promise<B0503の状態["記録"]> {
  const 回 = 次の回(Date.now());
  const r: B0503の記録 = {
    シードID: d.シードID, 番号: d.番号, 段階: "作成中", 起動のPID: process.ppid, 実行の印: RUN_MARK, 作成開始: new Date().toISOString(), 回,
    本店ID: B0503_本店ID, 支店ID: 試験支店ID, 会員: {}, 受注: [], 採番の前: [],
  };
  if (!記録を新しく作る(ファイル, r)) throw new Error(`${d.シードID}: 記録 ${ファイル} がもうある（同じ時刻に作り始めた）`);
  issue(`予定の回を ${回.予定} の cron に決め、受注の作成日時を前日（${日をずらす(回.実行日, -1)}）の12:00にする`);
  const c = await 共通を用意する(browser, issue);
  for (const 店 of ["本店", "支店"] as const) {
    const m = 会員(d.番号, 店);
    await 会員を登録して待つ(browser, m);
    const id = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      const 会員ID = await 会員IDを一覧から読む(page, m.メール);
      await 会員の顧客グループを選ぶ(page, 会員ID, 店 === "本店" ? c.店内 : c.支店店内);
      return 会員ID;
    });
    r.会員[店 === "本店" ? "本店用" : "支店用"] = id;
    記録を書く(ファイル, r);
    const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
    try {
      await hideDebugToolbar(context);
      const page = await context.newPage();
      page.setDefaultTimeout(60_000);
      await frontLogin(page, m);
      await clearCart(page, () => undefined);
      for (const o of d.受注.filter((x) => x.店 === 店)) {
        const 前の最大 = B0503の会員の最大受注ID(id);
        const x = await 店内注文を確定する(page, {
          base: 店 === "本店" ? "" : 試験支店.ページ, 商品ID: 店 === "本店" ? c.本店の商品ID : c.支店の商品ID, 数量: o.数量,
          配送方法の候補: 店 === "本店" ? 本店の配送 : 支店の配送, 支払方法の候補: 支払, what: `${d.シードID}: 受注${o.呼び名}`,
        });
        // 店内注文の会員の完了画面はTC注文番号（店頭注文番号）だけを出すので、受注は会員の新しい受注を DB で引く（読むだけ）
        const 新 = B0503の会員の新しい受注(id, 前の最大);
        if (x.注文番号 && x.注文番号 !== 新.注文番号) throw new Error(`${d.シードID}: 受注${o.呼び名} の完了画面のご注文番号 ${x.注文番号} と DB の受注の注文番号 ${新.注文番号} が違う`);
        const 受注ID = 新.受注ID;
        r.受注.push({
          呼び名: o.呼び名, 店, 受注ID, 注文番号: 新.注文番号, 支店ID: "", 配送方法: x.配送方法, 支払方法: x.支払方法, 整理番号: x.TC注文番号 ?? "",
          状態: "", 作成日時: "", 小計: NaN, 送料: NaN, 手数料: NaN, 値引き: NaN, 支払合計: NaN,
        });
        記録を書く(ファイル, r);
      }
    } finally {
      await context.close();
    }
    issue(`${店}用の会員（会員ID ${id}・顧客グループ ${店 === "本店" ? c.店内 : c.支店店内}）で${店 === "本店" ? "本店" : "試験支店"}のフロントから2回注文した`);
  }
  // 管理画面の受注編集で、送料・値引き（005）と、ステータス（注文受領でなければ注文受領へ）を整える
  const 店名 = (店: "本店" | "支店") => (店 === "本店" ? c.本店の店名 : 試験支店.店名);
  for (const o of r.受注) {
    const 定 = d.受注.find((x) => x.呼び名 === o.呼び名)!;
    const 今 = B0503の受注([o.受注ID])[0];
    const 金額を直す = d.金額を整える && 定.送料 !== undefined;
    if (!金額を直す && 今?.状態 === "注文受領") continue;
    // 支店の受注は、試験支店を編集できる試験用の管理者で開く（受注一覧の店舗の欄で試験支店を選ぶ）
    const 開く = (page: Page) => 受注編集を受注IDで開く(page, { 受注ID: o.受注ID, 注文番号: o.注文番号, 店名: 店名(o.店), what: `${d.シードID}: 受注${o.呼び名}` });
    await withAdminSession(browser, o.店 === "本店" ? SETUP_ADMIN : B0503_REG.account, async (page) => {
      page.setDefaultTimeout(60_000);
      const p = new OrderEditPage(page);
      await 開く(page);
      if (金額を直す) {
        const 手数料 = 今 && 今.手数料 !== 0 ? "0" : undefined;
        if (手数料 !== undefined) issue(`受注${o.呼び名}: 手数料が ${今?.手数料} 円だったので0にした（お支払い合計を正本の値にするため。正本の外の補い）`);
        await new OrderItemsEdit(page).金額欄({ 送料: String(定.送料), 値引き: String(定.値引き), ...(手数料 !== undefined ? { 手数料 } : {}) });
        for (const w of await p.受注情報を登録する((m) => issue(`受注${o.呼び名}の受注情報の登録の確認「${m}」`))) issue(`受注${o.呼び名}の受注情報の登録の警告「${w}」`);
        await 開く(page);
      }
      if (B0503の受注([o.受注ID])[0]?.状態 !== "注文受領") {
        issue(`受注${o.呼び名}のステータスが「${B0503の受注([o.受注ID])[0]?.状態}」だったので、受注編集で注文受領へ変えた（シード表の手順）`);
        await p.ステータスを選ぶ("注文受領");
        await p.ステータスを変更する((m) => issue(`受注${o.呼び名}のステータス変更の確認「${m}」`));
      }
    });
  }
  // 作成日時（試験実行日前日 12:00）を DB で移す（E2E の会員の受注だけ）
  const 作成日時 = `${日をずらす(回.実行日, -1)} 12:00:00`;
  for (const o of r.受注) B0503の作成日時を移す(o.受注ID, RUN_MARK, 作成日時);
  // 読み直して控える（読むだけ）
  const 違い: string[] = [];
  const ws = B0503の整理番号(r.受注.map((o) => o.受注ID));
  const os = B0503の受注(r.受注.map((o) => o.受注ID));
  for (const o of r.受注) {
    const w = ws.filter((x) => x.受注ID === o.受注ID);
    const v = os.find((x) => x.受注ID === o.受注ID);
    if (w.length !== 1) 違い.push(`受注${o.呼び名}（${o.受注ID}）の店頭注文番号が ${w.length} 件（1件のはず）`);
    if (!v) { 違い.push(`受注${o.呼び名}（${o.受注ID}）が読めない`); continue; }
    if (o.整理番号 && w[0] && Number(o.整理番号) !== Number(w[0].整理番号)) 違い.push(`受注${o.呼び名} の完了画面のTC注文番号 ${o.整理番号} と DB の店頭注文番号 ${w[0].整理番号} が違う`);
    Object.assign(o, { 支店ID: v.支店ID, 整理番号: w[0]?.整理番号 ?? "", 状態: v.状態, 作成日時: v.作成日時, 小計: v.小計, 送料: v.送料, 手数料: v.手数料, 値引き: v.値引き, 支払合計: v.支払合計, 配送方法: v.配送方法 });
    const 支店のはず = o.店 === "本店" ? B0503_本店ID : 試験支店ID;
    if (v.支店ID !== 支店のはず || w[0]?.支店ID !== 支店のはず) 違い.push(`受注${o.呼び名} の店舗が ${v.支店ID}・整理番号の店舗が ${w[0]?.支店ID}（${支店のはず} のはず）`);
    if (v.状態 !== "注文受領" || v.削除 || v.作成日時 !== 作成日時) 違い.push(`受注${o.呼び名} が ${v.状態}${v.削除 ? "・削除" : ""}・作成日時 ${v.作成日時}（注文受領・${作成日時} のはず）`);
    if (o.店 === "本店" && v.配送方法.includes("店頭受取")) 違い.push(`本店の受注${o.呼び名} の配送方法が ${v.配送方法}（店頭受取はスマレジへ送られる）`);
    const 定 = d.受注.find((x) => x.呼び名 === o.呼び名)!;
    if (d.金額を整える && (v.小計 !== 定.数量 * 1000 || v.送料 !== 定.送料 || v.値引き !== 定.値引き || v.支払合計 !== 定.数量 * 1000)) {
      違い.push(`受注${o.呼び名} の金額が 小計 ${v.小計}・送料 ${v.送料}・手数料 ${v.手数料}・値引き ${v.値引き}・支払合計 ${v.支払合計}（小計・支払合計 ${定.数量 * 1000}・送料・値引き ${定.送料} のはず）`);
    }
  }
  r.採番の前 = B0503の採番([B0503_本店ID, 試験支店ID], Date.now()).map((x) => ({ 支店ID: x.支店ID, 値: x.値 }));
  記録を書く(ファイル, r);
  if (違い.length) throw new Error(`${d.シードID}: 作ったデータがシード表と違う: ${違い.join("／")}（記録 ${ファイル} は作成中のまま）`);
  issue(`受注と店頭注文番号: ${r.受注.map((o) => `${o.呼び名} 受注ID ${o.受注ID}・${o.店 === "本店" ? "本店" : "試験支店"}・整理番号 ${o.整理番号}・${o.配送方法}・${o.支払方法}・支払合計 ${o.支払合計}`).join("／")}。`
    + `採番カウンタ: ${r.採番の前.map((x) => `店舗 ${x.支店ID} は ${x.値}`).join("・")}`);
  if (Date.now() > 回.予定ms - 作り終えの余裕ms) throw new Error(`${d.シードID}: 作り終えたのが予定の回 ${回.予定} の直前（${作り終えの余裕ms / 60_000}分を切った）。記録 ${ファイル} は作成中のまま（使わない）`);
  r.段階 = "作成済み";
  r.作成完了ms = Date.now();
  r.作成完了 = 日本時間の文(r.作成完了ms);
  記録を書く(ファイル, r);
  return r as B0503の状態["記録"];
}

function defineB0503Seed(シードID: string): void {
  const d = 定め一覧.find((x) => x.シードID === シードID);
  if (!d) throw new Error(`${シードID} の定めが無い`);
  defineSeed(シードID, { needs: ["S-B05-03-BATCH-ENV", "S-B05-03-STORES", "S-B05-03-COUNTER"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(シードID, m);
    test.info().setTimeout(Math.max(test.info().timeout, 30 * 60_000));
    const 前 = 使える記録(d, issue);
    if (前) {
      状態.set(シードID, { 今回作った: false, 記録: 前.記録 as B0503の状態["記録"], ファイル: 前.ファイル });
      issue(`確かめの回: 準備の回（${前.記録.作成完了} に作り終えた。予定の回 ${前.記録.回.予定}。記録 ${path.basename(前.ファイル)}）で作った会員・受注を使い回した（作り直さない）`);
    } else {
      const stamp = new Date(Date.now() + 9 * 3600_000).toISOString().replace(/[-:T]/g, "").slice(0, 14);
      const ファイル = path.join(置き場, `${d.番号}_${stamp}.json`);
      const r = await 作る(browser, d, ファイル, issue);
      状態.set(シードID, { 今回作った: true, 記録: r, ファイル });
      issue(`準備の回: 記録 ${path.basename(ファイル)} に残した（${r.作成完了} に作り終えた）。予定の回は ${r.回.予定} の cron`);
    }
    const r = 状態.get(シードID)!.記録;
    for (const o of r.受注) {
      notes.set(`〔受注ID-B0503-${o.呼び名}〕`, o.受注ID);
      notes.set(`〔店頭注文番号-B0503-${o.呼び名}〕`, o.整理番号);
    }
  });
}

function 前提を確かめる(シードID: string): void {
  const 予定 = cronの予定(B0503_COMMAND);
  if (予定.length !== 1) throw new Error(`バッチサーバーの crontab に店頭注文番号初期化（${B0503_COMMAND}）の行が ${予定.length} 行（1行のはず）: ${予定.join(" / ")}`);
  reportSeedIssue(シードID, `≪共有の設定≫ バッチ設定・実行コンソール設定・業務時刻帯は書き換えない。バッチは手で起動せず、バッチサーバーの cron（crontab の行「${予定[0]}」。読むだけ）が流すのを待つ（依頼者 2026-12-03）。`
    + "正本の「専用試験DB」「定期実行=停止」「実行中件数0」は、共有の開発環境の DB と cron の回に読み替えた");
}
defineSeed("S-B05-03-BATCH-ENV", async ({ seed }) => { 前提を確かめる(seed.シードID); });
defineSeed("S-B05-03-STORES", async ({ seed, notes }) => {
  reportSeedIssue(seed.シードID, `本店は店舗ID ${B0503_本店ID}。支店は作らず、試験支店（店舗ID ${試験支店ID}・支店URL ${試験支店.支店URL}）に読み替えた（2026-11-13 店舗は作らない）`);
  notes.set("〔店舗ID-B0503-共有〕", 試験支店ID);
});
defineSeed("S-B05-03-COUNTER", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "≪共有の設定≫ 採番カウンタは店舗ごとにあり、ほかの方の店内注文も使うので、57 に書き換えない。準備の回の注文のあとの値を記録に残し、確かめの回は cron の回のあとの値を見る");
});

// coverage.mjs が define…Seed の第1引数の文字列でシードの作り方を数えるので、1つずつ書く
defineB0503Seed("S-B05-03-MIXED-001");
defineB0503Seed("S-B05-03-MIXED-002");
defineB0503Seed("S-B05-03-MIXED-005");
