/**
 * A05-04 スマレジ受信処理（スマレジの取引から EC-CUBE の受注・ポイントへの反映）のケースのシード。
 * 正本: cases/A05-04_seed_data.tsv。依頼者決定 2026-11-24「スマレジ試験環境を使う」、2026-12-07「スマレジの行はおすすめで進める」。
 *
 * 作るもの（正本どおり画面で）:
 * - 会員: フロントの新規会員登録 → 本登録のメールの URL → 管理画面の会員一覧で会員ID を控える（seeds/f06-member.ts）。
 * - 商品: グッズ商品CSV登録 → 規格を開き登録 → 在庫編集（入庫/その他・在庫増減数10・仕入単価500）を申請し承認する。
 * - 保有ポイント: 管理画面の会員のポイント履歴追加（キャンペーン、特別対応）で入れる。
 *
 * 読み替え（reportSeedIssue とケースの「正本の外の補い」に残す）:
 * - 正本は「スマレジAPI試験環境へ取引を登録する」をシードで行い、ケースの手順で Webhook を送る。スマレジ試験環境は取引を登録するとすぐに
 *   Webhook を開発環境へ送るので、シードでは取引を登録しない。ケースの手順2で取引を登録する（A01-01 と同じ）。
 * - 会員のスマレジ会員ID（正本の「SMR-A0504-CB061」など）: 本会員にするとアプリがスマレジ試験環境に会員を登録し、選手情報にスマレジ会員番号を書く。
 *   その会員（スマレジの会員ID）を取引の会員にする。DB へ「SMR-…」を書くことはしない（スマレジに無い会員ID の取引は登録できない）。
 * - 「会員が ECCUBE に見つからない」（正本の会員ID「SMR-A0504-CB080-X」）: 本会員にしてアプリがスマレジに登録した会員を取引の会員にし、
 *   EC-CUBE の選手情報からスマレジ会員番号を外す（DB。E2E の会員の行だけ。seeds/f06-member.ts と同じ）。どの選手にも結び付かないスマレジの会員になる。
 * - 商品は、スマレジ連携フラグ「連携する」で登録する（正本は0）。アプリは取引の明細の商品をスマレジの商品ID で EC-CUBE の商品規格に結び付け、
 *   見つからなければ受注を作らない（SmaregiOrderFactory）。スマレジに無い商品の取引も登録できない。連携しないと店頭購入の受注を作れない。
 *   在庫10は、連携した規格の店舗ID 1・在庫場所スマレジに入れる（A01-01 と同じ）。
 * - 保有ポイント（正本は DB への直接の設定）: 管理画面のポイント履歴追加（キャンペーン）で入れる（画面で入れられる。取引ID の付かない履歴になる）。
 * - 在庫編集の申請者は「A05-04在庫申請者」（シード表に行が無い。A01-01 と同じ形で作る）、承認者は S-A05-04-DASH の管理者。
 * - 商品コード・スマレジ商品コードは実行の印を付けた値で作り、ケースの文の値も同じく読む（案A）。
 */
import { Browser, expect } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import * as sm from "../db/a01_01_smaregi";
import * as a5 from "../db/a05_04_smaregi";
import { 所属がある } from "../db/m04_21_x";
import { getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { rc, RUN_MARK } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import * as api from "../lib/smaregi_api";
import { ポイント履歴を追加する } from "../pages/admin/b05_06_point";
import { 日付の文字列 } from "../pages/admin/f06_05_setup";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { classRowsFromProductEdit, openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { openClassEdit, openClassList } from "../pages/admin/m03_30_products";
import { 連携するにして登録する } from "../pages/admin/m03_30_smaregi";
import { approveOne, fillStockEdit, searchApprovals, searchStockByCode, stockInRow, submitStockEdit } from "../pages/admin/m04_02_rc_stock";
import { readSupplyGoodsCategoryId } from "../pages/admin/m04_17_seed_ops";
import { StockListPage } from "../pages/admin/stock_edit";
import { 商品を作って入庫する, 本店の店名 } from "../pages/admin/f04_setup";
import { 会員が注文する } from "../pages/front/m05_11_order";
import { OrderEditPage } from "../pages/admin/m05_11_order_edit";
import { 受注情報編集を開く, 配送方法を選ぶ } from "../pages/admin/m05_09_delivery_slips";
import { ゲスト購入にする } from "../db/m05_11_write";
import { FrontMember } from "../pages/front/member_entry";
import { markedMail, 本会員を作る } from "./f06-member";
import { 人, 人の, 管理者を用意する, 試験所属 } from "./m04-21-q";
import { スマレジ連携を外す } from "../db/f06_21_prep";

/** スマレジ試験環境の、店舗ID 1 に対応する店舗の端末（A01-01 と同じ） */
export const 本店の端末ID = "7";
/** 取引のメモ（スマレジ側で E2E の取引と分かるように） */
export const 取引のメモ = (what: string) => `E2E 結合テスト ${what} ${RUN_MARK}`;
/** 販売価格（グッズ商品CSV登録の販売価格。取引の単価に使う。正本の販売単価1000） */
export const 販売価格 = 1000;

export const A0504状態確認者: 人 = 人の("a0504_dash", "A05-04状態確認者", "Passw0rd-A0504DASH");
export const A0504在庫申請者: 人 = 人の("a0504_stock", "A05-04在庫申請者", "Passw0rd-A0504STOCK");

export type 作った商品 = { 記号: string; 正本のコード: string; 商品コード: string; 商品ID: string; 商品規格ID: string; スマレジ商品コード: string; スマレジ商品ID: string };
export type 作った会員 = { メール: string; 会員ID: string; スマレジ会員番号: string; スマレジ会員ID: string; 外した: boolean; ポイント: number };
/** 事前の店頭購入の取引（取消・打消のケースの元の取引）と、アプリがその取引から作った受注 */
export type 先の取引 = { 取引ID: string; 受注ID: string; 付与: number; 使用: number };
/** 店頭受取・スムーズ店頭受取の受注（フロントで注文し、アプリ（cron）がスマレジへ商品として載せたもの） */
export type 受取の受注 = {
  呼び名: string; 受注ID: string; 注文番号: string; 配送: string; 注文日: string; 状態: string;
  スマレジコード: string; スマレジ商品ID: string; 商品コード: string;
  /** 商品の販売価格（取引の明細の単価） */
  価格: number;
};
export type 作ったもの = { スマレジ店舗ID: string; 会員: 作った会員; 商品: 作った商品[]; 先の取引?: 先の取引; 受取: 受取の受注[] };

const 作った = new Map<string, 作ったもの>();
/** ケースから: シードが作ったもの（ケース番号で引く） */
export function 作ったものの(号: string): 作ったもの {
  const v = 作った.get(号);
  if (!v) throw new Error(`A05-04 ${号} のシードをまだ作っていない`);
  return v;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function 控える(notes: Notes, seedId: string, 呼び名: string, 値: string): void {
  const 定め文 = getSeed(seedId)["状態・属性"] + getSeed(seedId).投入方法;
  if (定め文.includes(呼び名) && 値) notes.set(呼び名, 値);
}

// ---------------------------------------------------------------- 共有のシード

defineSeed("S-A05-04-API", async ({ seed }) => {
  const スマレジ店舗ID = sm.本店のスマレジ店舗ID();
  if (!スマレジ店舗ID) throw new Error("店舗ID 1 にスマレジの店舗ID が対応付けられていない");
  reportSeedIssue(seed.シードID, "契約ID・Webhook の送信元IP・非同期処理ワーカー・店舗設定は、開発環境とスマレジ試験環境の今の設定をそのまま使った（共有の設定は書き換えない）。"
    + `契約ID「contract-a0504」は開発環境のアプリに設定された契約で読む。店舗ID 1 はスマレジの店舗ID ${スマレジ店舗ID} に対応付けられている。`
    + "「取引情報取得APIはケース専用取引IDごとの応答を返す」は、スマレジ試験環境にケースで取引を登録して代える（応答を用意する仕組みは無い）");
});

defineSeed("S-A05-04-DASH", async ({ browser, seed }) => {
  if (!所属がある(試験所属)) throw new Error(`所属のマスタに「${試験所属}」が無い（所属は足さない）`);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (const p of [A0504状態確認者, A0504在庫申請者]) await 管理者を用意する(page, p, "1");
  });
  for (const p of [A0504状態確認者, A0504在庫申請者]) await withAdminSession(browser, p.account, async () => undefined);
  reportSeedIssue(seed.シードID, `非同期処理の状態確認者は正本のログインID（${A0504状態確認者.account.loginId}）で登録した（あれば使う）。権限はシステム管理者、所属は既存の「${試験所属}」、所属店舗・編集可能店舗は店舗ID 1`);
  reportSeedIssue(seed.シードID, `在庫編集の申請者として「${A0504在庫申請者.名前}」（${A0504在庫申請者.account.loginId}）を同じ形で用意した（シード表に行が無い。承認は状態確認者が行う）`);
});

// ---------------------------------------------------------------- ケース専用（会員・商品）

export async function スマレジ会員番号を待つ(seedId: string, メール: string): Promise<string> {
  const start = Date.now();
  for (;;) {
    const s = a5.選手の(メール);
    if (s.スマレジ会員番号) return s.スマレジ会員番号;
    if (Date.now() - start > 180_000) throw new Error(`${seedId}: 会員 ${メール} の選手情報にスマレジ会員番号が 180 秒たっても入らない`);
    await sleep(5000);
  }
}

export async function スマレジの商品IDを待つ(seedId: string, 商品コード: string): Promise<sm.規格> {
  const start = Date.now();
  for (;;) {
    const k = sm.規格の(商品コード);
    if (k.スマレジ商品ID) return k;
    const 失敗 = sm.商品の連携の処理(k.商品規格ID).filter((j) => j.状態 === "failed");
    if (失敗.length) throw new Error(`${seedId}: ${商品コード} のスマレジへの商品の登録が失敗した: ${JSON.stringify(失敗)}`);
    if (Date.now() - start > 180_000) throw new Error(`${seedId}: ${商品コード} のスマレジ商品ID が 180 秒たっても入らない（処理: ${JSON.stringify(sm.商品の連携の処理(k.商品規格ID))}）`);
    await sleep(3000);
  }
}

/** 会員のポイントのスマレジへの送り（管理画面のポイント履歴追加が積む）が終わるまで待つ（最長3分。終わらなければ注記して進む） */
async function ポイントの送りを待つ(seedId: string, スマレジ会員ID: string, より後: number, issue: (m: string) => void): Promise<void> {
  const start = Date.now();
  for (;;) {
    const c = a5.会員あての呼出(スマレジ会員ID, より後).filter((x) => x.種類 === "customer_point_update");
    if (c.length) {
      issue(`${seedId}: 管理画面のポイント履歴追加で、アプリがスマレジ試験環境の会員 ${スマレジ会員ID} へポイントを送った（${c.map((x) => `${x.送り方} ${x.宛先}・応答 ${x.応答}・${x.中身}`).join("、")}）`);
      return;
    }
    if (Date.now() - start > 180_000) {
      issue(`${seedId}: 管理画面のポイント履歴追加のあと、スマレジ試験環境の会員 ${スマレジ会員ID} へのポイントの送りが 180 秒たっても記録に無い（取引の登録は進める）`);
      return;
    }
    await sleep(5000);
  }
}

/** 取引からアプリが受注を作り、取引の処理が終わるまで待つ（最長5分） */
export async function 受注ができるのを待つ(seedId: string, 取引ID: string): Promise<a5.受注> {
  const start = Date.now();
  for (;;) {
    const tx = sm.取引の処理(取引ID);
    const o = a5.取引の受注(取引ID);
    const 終わった = tx.length > 0 && tx.every((j) => j.状態 === "completed" || j.状態 === "failed");
    if (終わった && o.length === 1) return o[0];
    if (終わった && tx.some((j) => j.状態 === "failed")) throw new Error(`${seedId}: 事前の店頭購入の取引 ${取引ID} の処理が失敗した: ${JSON.stringify(tx)}`);
    if (Date.now() - start > 300_000) throw new Error(`${seedId}: 事前の店頭購入の取引 ${取引ID} の受注が 300 秒たってもできない（受注 ${o.length} 件・処理 ${JSON.stringify(tx)}）`);
    await sleep(5000);
  }
}

/** アプリ（cron。10分ごと）が店頭受取の受注をスマレジへ商品・在庫として載せるまで待つ（最長25分） */
async function スマレジに載るのを待つ(seedId: string, 受注ID: string): Promise<a5.受注> {
  const start = Date.now();
  for (;;) {
    const o = a5.受注の(受注ID);
    if (o.スマレジコード && o.スマレジ商品登録済み && o.スマレジ在庫登録済み) return o;
    if (o.スマレジ連携エラー) throw new Error(`${seedId}: 受注ID ${受注ID} のスマレジへの登録がエラー（${受注の文(o)}）`);
    if (Date.now() - start > 1_500_000) throw new Error(`${seedId}: 受注ID ${受注ID} が 25 分たってもスマレジに載らない（${受注の文(o)}）`);
    await sleep(15_000);
  }
}

const 受注の文 = (o: a5.受注) => `受注ID ${o.受注ID}・注文番号 ${o.注文番号 || "空"}・ステータス ${o.状態}・配送 ${o.配送方法.join("、") || "なし"}・`
  + `スマレジコード ${o.スマレジコード || "未設定"}・商品登録 ${o.スマレジ商品登録済み ? "済" : "未"}・在庫登録 ${o.スマレジ在庫登録済み ? "済" : "未"}・移行先受注データID ${o.移行先受注ID || "未設定"}`;

/** 店頭受取の商品を作って入庫し、会員がフロントで注文し、アプリがスマレジに載せるまで待つ */
async function 受取の受注を作る(browser: Browser, seedId: string, d: 定め, 会員: { メール: string; パスワード: string }, notes: Notes, issue: (m: string) => void): Promise<受取の受注[]> {
  const r = d.受取!;
  const 本店名 = await 本店の店名(browser);
  const 作った受取商品 = await 商品を作って入庫する(browser, seedId, r.商品.map((p) => ({
    商品コード: rc(p.正本のコード), 商品名: rc(`A0504-CB${d.号}商品${p.記号}`), 価格: String(p.価格 ?? 販売価格), 入庫数: 10, 入庫方法: "在庫編集" as const,
    仕入単価: "500", 在庫変動理由: "A05-04試験用",
  })), issue, { 店舗名: 本店名, 登録者: A0504在庫申請者, 承認者: A0504状態確認者 });
  issue(`${seedId}: 店頭受取の注文の商品（${作った受取商品.map((p) => p.商品コード).join("、")}）は、スマレジ連携フラグ0のグッズ商品CSV登録で作り、`
    + `${A0504在庫申請者.名前} が本店・EC-CUBE の在庫編集（入庫/その他・10・仕入単価500）を登録し ${A0504状態確認者.名前} が承認した。`
    + "規格の画面での登録（部門・公開）は行っていない（取り込みで公開の規格ができ、フロントで買える）");
  const m: FrontMember = { 姓: "試験", 名: `A0504-CB${d.号}`, セイ: "シケン", メイ: "カイイン", メール: 会員.メール, パスワード: 会員.パスワード };
  const out: 受取の受注[] = [];
  for (const o of r.注文) {
    const i = r.商品.findIndex((p) => p.記号 === o.記号);
    const p = 作った受取商品[i];
    // スムーズ店頭受取の支払方法はクレジットカード決済・支払いなし（全額ポイント）だけで、E2E はカード決済を通せない。
    // 店頭受取（店頭支払）で注文し、管理画面の受注情報編集で配送方法をスムーズ店頭受取に変える（M05-22 と同じ作り方）
    const フロントの配送 = o.配送 === "スムーズ店頭受取" ? "店頭受取" : o.配送;
    const 結果 = await 会員が注文する(browser, m, [{ 商品ID: p.productId, 数量: 1 }], `${seedId}: ${o.配送}の注文${o.呼び名}`, { 配送: フロントの配送, 支払候補: ["店頭支払"] });
    if (結果.配送方法 !== フロントの配送) throw new Error(`${seedId}: 配送方法「${フロントの配送}」を選べなかった（選んだのは「${結果.配送方法}」）`);
    const 受注ID = a5.注文番号の受注ID(結果.注文番号);
    控える(notes, seedId, `〔受注番号-A0504-${d.号}${o.呼び名}〕`, 結果.注文番号);
    控える(notes, seedId, `〔受注データID-A0504-${d.号}${o.呼び名}〕`, 受注ID);
    const 価格 = r.商品[i].価格 ?? 販売価格;
    out.push({ 呼び名: o.呼び名, 受注ID, 注文番号: 結果.注文番号, 配送: o.配送, 注文日: "", 状態: "", スマレジコード: "", スマレジ商品ID: "", 商品コード: p.商品コード, 価格 });
    issue(`${seedId}: 会員がフロントで ${p.商品コード}（${価格}円）を1個、配送方法「${結果.配送方法}」・支払方法「${結果.支払方法}」で注文した（注文番号 ${結果.注文番号}・受注ID ${受注ID}）`);
    if (o.配送 === "スムーズ店頭受取") {
      await withAdminSession(browser, SETUP_ADMIN, async (page) => {
        page.setDefaultTimeout(60_000);
        await 受注情報編集を開く(page, 受注ID);
        await 配送方法を選ぶ(page, o.配送);
        await page.waitForTimeout(1500);
        const warnings = await new OrderEditPage(page).受注情報を登録する((msg) => issue(`${seedId}: ${結果.注文番号}: 受注情報の登録の確認「${msg}」`));
        for (const w of warnings) issue(`${seedId}: ${結果.注文番号}: 受注情報の登録の警告「${w}」`);
      });
      const now = a5.受注の(受注ID);
      if (now.配送方法.join("、") !== o.配送) throw new Error(`${seedId}: 受注情報編集のあとの配送方法が「${now.配送方法.join("、")}」（${o.配送} のはず）`);
      issue(`${seedId}: スムーズ店頭受取の支払方法はクレジットカード決済・支払いなし（全額ポイント）だけで E2E はカード決済を通せないので、店頭受取・店頭支払で注文し、`
        + `試験管理者が管理画面の受注情報編集で配送方法をスムーズ店頭受取に変えて登録した（対応状況は変えない。${受注の文(now)}）`);
    }
    if (o.付与ポイント !== undefined) {
      const g0 = a5.受注の(受注ID).ポイント発生;
      if (g0 !== o.付与ポイント) {
        a5.付与ポイントを書く(受注ID, o.付与ポイント);
        const g = a5.受注の(受注ID).ポイント発生;
        if (g !== o.付与ポイント) throw new Error(`${seedId}: 受注 ${結果.注文番号} の付与ポイントが ${g}（書き足したのに ${o.付与ポイント} にならない）`);
        issue(`${seedId}: 受注 ${結果.注文番号} の付与ポイント ${o.付与ポイント} は DB で書き足した（E2E の受注の行だけ。アプリが付けた値は ${g0}）。店頭支払の受注はアプリが付与ポイントを0にし`
          + "（ec-cube-enterprise の PointProcessor）、スムーズ店頭受取の支払はクレジットカード決済・支払いなしだけで E2E はカード決済を通せないため、"
          + `付与ポイントのあるスムーズ店頭受取の受注は画面で作れない（正本の付与ポイントは販売価格 ${価格}円の1%）`);
      } else {
        issue(`${seedId}: 受注 ${結果.注文番号} の付与ポイントは ${g0}（アプリが付けた値のまま。店頭支払の受注はアプリが付与ポイントを0にする）`);
      }
    }
    if (o.ゲスト) {
      ゲスト購入にする(受注ID);
      const g = a5.受注の(受注ID);
      if (g.会員ID) throw new Error(`${seedId}: 受注 ${結果.注文番号} の会員が外れていない（会員ID ${g.会員ID}）`);
      issue(`${seedId}: 非会員（ゲスト購入）の受注は、会員で注文したあと受注の注文者の会員を外して作った（DB。この実行の印つきの商品の受注だけ。フロントにゲスト購入の導線が無いため）`);
    }
  }
  const start = Date.now();
  for (const x of out) {
    const o = await スマレジに載るのを待つ(seedId, x.受注ID);
    const id = await api.商品IDの(o.スマレジコード);
    if (!id) throw new Error(`${seedId}: スマレジ試験環境に商品コード ${o.スマレジコード} の商品が無い（1件で見つからない）`);
    Object.assign(x, { 注文日: o.注文日, 状態: o.状態, スマレジコード: o.スマレジコード, スマレジ商品ID: id });
    issue(`${seedId}: 受注ID ${x.受注ID} を、アプリ（10分ごとの cron）がスマレジ試験環境へ商品として載せた（スマレジコード ${o.スマレジコード}・スマレジの商品ID ${id}・`
      + `待った時間 ${Math.round((Date.now() - start) / 1000)} 秒）。正本のスマレジコード「29050${d.号}…」の DB への設定は行わず、アプリが振った値で読む。いまのステータス ${o.状態}`);
  }
  if (r.同じスマレジコード) {
    const [先頭, ...残り] = out;
    for (const x of 残り) {
      const 元のコード = x.スマレジコード;
      a5.スマレジコードを書く(x.受注ID, 先頭.スマレジコード);
      const o = a5.受注の(x.受注ID);
      if (o.スマレジコード !== 先頭.スマレジコード) throw new Error(`${seedId}: 受注ID ${x.受注ID} のスマレジコードが ${o.スマレジコード}（${先頭.スマレジコード} のはず）`);
      Object.assign(x, { スマレジコード: 先頭.スマレジコード, スマレジ商品ID: 先頭.スマレジ商品ID });
      issue(`${seedId}: 「商品コードに対応する注文が複数件」は、受注ID ${x.受注ID} のスマレジコード（アプリが振った ${元のコード}）を受注ID ${先頭.受注ID} と同じ ${先頭.スマレジコード} に書き換えて作った`
        + `（DB。この実行の印つきの商品の受注だけ。新しいアプリはスマレジコードを受注ごとに振るので画面で作れない）。アプリがスマレジに載せた ${元のコード} の商品は使わない`);
    }
  }
  return out;
}

type 定め = {
  号: string;
  /** 連携: スマレジ会員番号のある会員。外す: 本会員にしたあと EC-CUBE の選手情報からスマレジ会員番号を外す（会員が見つからない） */
  会員: "連携" | "外す";
  /** 保有ポイント（無ければ入れない） */
  ポイント?: number;
  /** 店頭購入の商品（正本の商品コード） */
  商品: { 記号: string; 正本のコード: string }[];
  /**
   * 事前の店頭購入（取消・打消のケースの元の取引。正本の「受注をスマレジ取引ID・ステータス出荷完了・配送方法店頭受取とする」と
   * 「取引ID の購入によるポイント履歴」を、取引を登録してアプリに作らせる）。売ったあとの会員: 外す＝選手情報からスマレジ会員番号を外す、結ぶ＝書き戻す
   */
  先の販売?: { 付与: number; 使用: number; 売ったあとの会員?: "外す" | "結ぶ" };
  /**
   * 店頭受取・スムーズ店頭受取の受注（正本どおりフロントで注文する）。商品はスマレジ連携しない商品（正本どおり）で、
   * 本店・EC-CUBE の在庫10を在庫編集で入れる。注文は書いた順に注文する（先の注文ほど注文日が古い）
   */
  受取?: {
    /** 価格: 販売価格（既定は 販売価格）。付与ポイントはアプリが販売価格の1%で付ける */
    商品: { 記号: string; 正本のコード: string; 価格?: number }[];
    /** 付与ポイント: 注文のあと受注のポイント発生（付与ポイント）をこの値にする（違えば DB で書き足す。店頭支払はアプリが0にする）。ゲスト: 注文のあと受注の会員を外す（非会員の受注） */
    注文: { 配送: "店頭受取" | "スムーズ店頭受取"; 記号: string; 呼び名: string; 付与ポイント?: number; ゲスト?: boolean }[];
    /** 2件目以降の受注のスマレジコードを1件目と同じにする（商品コードに対応する注文が複数） */
    同じスマレジコード?: boolean;
  };
  /** スマレジ試験環境の会員の保有ポイント（アプリの送りのあとで置き換える） */
  スマレジのポイント?: number;
};

/** ケース専用のシード（会員・商品）。名前は coverage が作り方として数える形（define…Seed・第1引数がシードID） */
function defineA0504Seed(seedId: string, d: 定め): void {
  defineSeed(seedId, { needs: ["S-A05-04-DASH"] }, async ({ browser, notes }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const スマレジ店舗ID = sm.本店のスマレジ店舗ID();
    if (!スマレジ店舗ID) throw new Error(`${seedId}: 店舗ID 1 にスマレジの店舗ID が対応付けられていない`);
    // 会員
    const 前半 = `cba0504-${d.号}`;
    const メール = markedMail(前半);
    const 会員ID = await 本会員を作る(browser, {
      姓: "試験", 名: `A0504-CB${d.号}`, セイ: "シケン", メイ: "カイイン", 前半, パスワード: `Passw0rd-CBA0504${d.号}`, 電話番号: "0312345678",
    });
    控える(notes, seedId, `〔会員データID-A0504-${d.号}〕`, 会員ID);
    const スマレジ会員番号 = await スマレジ会員番号を待つ(seedId, メール);
    const スマレジ会員ID = await api.会員IDの(スマレジ会員番号);
    if (!スマレジ会員ID) throw new Error(`${seedId}: スマレジ試験環境に会員番号 ${スマレジ会員番号} の会員が無い（1件で見つからない）`);
    issue(`${seedId}: 会員 ${メール}（会員ID ${会員ID}）を本会員にし、アプリがスマレジ試験環境に会員を登録した（スマレジの会員ID ${スマレジ会員ID}・会員番号 ${スマレジ会員番号}）。正本のスマレジ会員ID「SMR-A0504-CB${d.号}」はこの会員で読む`);
    let 外した = false;
    if (d.会員 === "外す") {
      スマレジ連携を外す(メール);
      外した = true;
      const s = a5.選手の(メール);
      if (s.スマレジ会員番号) throw new Error(`${seedId}: 選手情報のスマレジ会員番号が外れていない（${s.スマレジ会員番号}）`);
      if (d.先の販売?.売ったあとの会員 === "結ぶ") {
        issue(`${seedId}: 「取引ID の購入によるポイント履歴は0件」を作るため、事前の店頭購入の前に EC-CUBE の選手情報からスマレジ会員番号 ${スマレジ会員番号} を外した`
          + `（DB。E2E の会員の行だけ。会員が見つからない取引はポイントを反映しない）。売ったあとに書き戻す`);
      } else {
        issue(`${seedId}: 会員がEC-CUBEに見つからない状態は、EC-CUBE の選手情報からスマレジ会員番号 ${スマレジ会員番号} を外して作った（DB。E2E の会員の行だけ）。`
          + `取引の会員はスマレジの会員ID ${スマレジ会員ID}（正本の「SMR-A0504-CB${d.号}-X」）で、どの選手にも結び付かない`);
      }
    }
    // 保有ポイント
    if (d.ポイント !== undefined) {
      const 前 = a5.保有ポイント(会員ID);
      if (前 !== 0) throw new Error(`${seedId}: 新しい会員の保有ポイントが ${前}（0 のはず）`);
      const より後 = a5.呼出の番号の最大();
      await withAdminSession(browser, A0504状態確認者.account, async (page) => {
        page.setDefaultTimeout(120_000);
        const r = await ポイント履歴を追加する(page, 会員ID, { 注文番号: "", 増減量: d.ポイント!, 備考: "キャンペーン", 発行日: 日付の文字列(new Date()) });
        issue(`${seedId}: 保有ポイント ${d.ポイント} は、管理画面の会員のポイント履歴追加（キャンペーン、特別対応・備考「${r.選んだ備考}」）で入れた（正本は DB への直接の設定）`);
      });
      const 後 = a5.保有ポイント(会員ID);
      if (後 !== d.ポイント) throw new Error(`${seedId}: ポイント履歴追加のあとの保有ポイントが ${後}（${d.ポイント} のはず）`);
      if (!外した) await ポイントの送りを待つ(seedId, スマレジ会員ID, より後, issue);
    }
    if (d.スマレジのポイント !== undefined) {
      await api.会員のポイントを置き換える(スマレジ会員ID, d.スマレジのポイント);
      issue(`${seedId}: スマレジ試験環境の会員 ${スマレジ会員ID} の保有ポイントを、スマレジの API（会員のポイントの更新）で ${d.スマレジのポイント} にした`
        + `（アプリが EC-CUBE の保有ポイント ${d.ポイント ?? 0} を送ったあと。スマレジの API は会員の保有ポイントを返さないので、ケースでは送った後の値を読めない）`);
      // スマレジでポイントを変えると、スマレジがポイントの取引（取引区分6・7）を作り、アプリが EC-CUBE の保有ポイントへ反映する（12/08 の 085 で 500→700 になった）。
      // 正本の「EC-CUBE 500・スマレジ 700」は、反映を待ってから EC-CUBE の保有ポイントを書き戻して作る（E2E の会員の行だけ）
      const ECの値 = d.ポイント ?? 0;
      const 待ち始め = Date.now();
      let 反映後 = a5.保有ポイント(会員ID);
      while (反映後 === ECの値 && Date.now() - 待ち始め < 300_000) {
        await sleep(10_000);
        反映後 = a5.保有ポイント(会員ID);
      }
      if (反映後 === ECの値) throw new Error(`${seedId}: スマレジのポイントの更新のあと5分待っても EC-CUBE の保有ポイントが ${反映後} のまま（アプリの反映が届かない。前提の作り方を見直す）`);
      if (反映後 !== d.スマレジのポイント) throw new Error(`${seedId}: スマレジのポイントの更新のあとの EC-CUBE の保有ポイントが ${反映後}（${d.スマレジのポイント} のはず）`);
      a5.保有ポイントを書く(メール, ECの値);
      await sleep(30_000);
      const 書いた後 = a5.保有ポイント(会員ID);
      if (書いた後 !== ECの値) throw new Error(`${seedId}: EC-CUBE の保有ポイントを ${ECの値} に書き戻したあと、${書いた後} に変わった`);
      issue(`${seedId}: スマレジでポイントを変えると、スマレジがポイントの取引を作り、アプリが EC-CUBE の保有ポイントへ反映した（${ECの値}→${反映後}・`
        + `待った時間 ${Math.round((Date.now() - 待ち始め) / 1000)} 秒）。正本の「EC-CUBE ${ECの値}・スマレジ ${d.スマレジのポイント}」の食い違いは画面や API では作れないので、`
        + `EC-CUBE の保有ポイントを DB で ${ECの値} に書き戻した（E2E の会員の行だけ。正本も DB への直接の設定）。そのポイントの取引による購入型の履歴（受注に結び付かない）は残る`);
    }
    // 商品
    const 商品: 作った商品[] = [];
    let 本店名 = "";
    if (d.商品.length) await withAdminSession(browser, A0504在庫申請者.account, async (page) => {
      page.setDefaultTimeout(120_000);
      本店名 = await new StockListPage(page).shopNameById("1");
      const categoryId = await readSupplyGoodsCategoryId(page);
      const codes = d.商品.map((p) => ({ ...p, 商品コード: rc(p.正本のコード) }));
      await registerGoodsCsv(page, {
        what: `${seedId}: グッズ商品CSV登録`, fileName: `${rc(`a0504-${d.号}-goods`)}.csv`, categoryId,
        lines: codes.map((p) => ({
          code: p.商品コード, nameJp: `A0504-CB${d.号}商品${p.記号}`, nameEn: `A0504-CB${d.号} Product ${p.記号}`,
          values: { "基準価格": String(販売価格), "販売価格": String(販売価格), "買取価格": "100", "原価単価": "10", "地域別販売制限": "0", "スマレジ連携フラグ": "0", "スマレジ商品コード": "", "部門ID": "" },
        })),
        onWarning: (w) => issue(`${seedId}: グッズ商品CSV登録の警告「${w}」`),
      });
      for (const p of codes) {
        const 商品ID = await openProductEditByCode(page, p.商品コード);
        const rows = await classRowsFromProductEdit(page, 商品ID);
        if (rows.length !== 1 || rows[0].商品コード !== p.商品コード || rows[0].状態 !== "NM") {
          throw new Error(`${seedId}: 取込直後の商品規格が、商品コード ${p.商品コード}・NM の1件でない: ${JSON.stringify(rows)}`);
        }
        await openClassList(page, 商品ID);
        await openClassEdit(page, 商品ID, rows[0].商品規格ID);
        const 入力 = `A0504${d.号}${p.記号}${RUN_MARK}`.slice(0, 20);
        const 表示 = await 連携するにして登録する(page, { 商品コード: 入力 }, `${seedId}: ${p.商品コード} のスマレジ連携`, issue);
        if (表示 !== 入力) throw new Error(`${seedId}: 登録後のスマレジ商品コードが「${表示}」（入れた値「${入力}」）`);
        商品.push({ 記号: p.記号, 正本のコード: p.正本のコード, 商品コード: p.商品コード, 商品ID, 商品規格ID: rows[0].商品規格ID, スマレジ商品コード: 入力, スマレジ商品ID: "" });
      }
    });
    for (const p of 商品) {
      const k = await スマレジの商品IDを待つ(seedId, p.商品コード);
      p.スマレジ商品ID = k.スマレジ商品ID;
      issue(`${seedId}: ${p.商品コード} を、スマレジ連携フラグ「連携する」・スマレジ商品コード「${p.スマレジ商品コード}」（実行の印つき）で登録し、アプリがスマレジ試験環境へ商品を登録した`
        + `（スマレジの商品ID ${p.スマレジ商品ID}）。正本はスマレジ連携フラグ0（連携しないと店頭購入の受注を作れないため読み替え）`);
      // 在庫10（店舗ID 1・在庫場所スマレジ）: 申請者が在庫編集を登録し、状態確認者が承認する
      await withAdminSession(browser, A0504在庫申請者.account, async (page) => {
        page.setDefaultTimeout(120_000);
        const list = await searchStockByCode(page, { 商品コード: p.商品コード, 店舗: 本店名, 在庫区分: "スマレジ" });
        const row = list.row(p.商品コード, 本店名, "スマレジ");
        expect(await stockInRow(row), `${seedId}: 入庫の前の ${本店名}・スマレジの在庫`).toBe(0);
        await row.locator("td.col-name a").click();
        await expect(page.locator("form#stock_approval_form"), `${seedId}: 在庫編集の画面`).toBeVisible({ timeout: 90_000 });
        await page.waitForLoadState("load");
        await fillStockEdit(page, { 在庫変動区分: "入庫/その他", 在庫変動理由: "A05-04試験用", 在庫増減数: "10", 仕入単価: "500", 承認通知先: A0504状態確認者.名前 });
        await submitStockEdit(page, `${seedId} の ${p.商品コード} の在庫編集（入庫10・仕入単価500）`, issue);
      });
      await withAdminSession(browser, A0504状態確認者.account, async (page) => {
        page.setDefaultTimeout(180_000);
        await searchApprovals(page, { 店舗: 本店名, 登録者: A0504在庫申請者.名前 });
        await approveOne(page, "在庫編集", `${seedId} の ${p.商品コード} の在庫編集の承認`, issue);
      });
      const s = sm.本店の在庫(p.商品規格ID, "スマレジ");
      if (s.在庫 !== 10) throw new Error(`${seedId}: ${p.商品コード} の店舗ID 1・在庫場所スマレジの在庫が ${s.在庫}（10 のはず）`);
      issue(`${seedId}: ${p.商品コード} の在庫10は、店舗ID 1・在庫場所スマレジに ${A0504在庫申請者.名前} が在庫編集（入庫/その他・理由「A05-04試験用」・仕入単価500）を登録し、${A0504状態確認者.名前} が承認した`);
    }
    const 受取: 受取の受注[] = [];
    if (d.受取) 受取.push(...(await 受取の受注を作る(browser, seedId, d, { メール, パスワード: `Passw0rd-CBA0504${d.号}` }, notes, issue)));
    let 先: 先の取引 | undefined;
    if (d.先の販売) {
      const p = 商品[0];
      const 取引ID = await api.取引を登録する({
        店舗ID: スマレジ店舗ID, 端末ID: 本店の端末ID, 明細: [{ 商品ID: p.スマレジ商品ID, 単価: 販売価格, 数: 1 }], メモ: 取引のメモ(`${seedId} 事前の店頭購入`),
        会員ID: スマレジ会員ID, 付与: d.先の販売.付与, 使用: d.先の販売.使用,
      });
      const 受注 = await 受注ができるのを待つ(seedId, 取引ID);
      const 履歴 = a5.取引のポイント履歴(取引ID);
      const 点 = a5.保有ポイント(会員ID);
      issue(`${seedId}: 正本の「受注をスマレジ取引ID・ステータス「出荷完了」・配送方法店頭受取とする」「取引ID の購入によるポイント履歴」は、DB へ書かずに、`
        + `スマレジの API で事前の店頭購入の取引（会員ID ${スマレジ会員ID}${外した ? "（EC-CUBE の選手情報から会員番号を外した会員）" : ""}・付与ポイント ${d.先の販売.付与}・使用ポイント ${d.先の販売.使用}・`
        + `${p.商品コード} を1個）を登録して、アプリに作らせた（取引ID ${取引ID}）。アプリが作った受注: 受注ID ${受注.受注ID}・注文番号 ${受注.注文番号 || "空"}・ステータス ${受注.状態}・`
        + `配送 ${受注.配送方法.join("、") || "なし"}・会員ID ${受注.会員ID || "なし"}。この取引ID のポイント履歴: ${履歴.map((h) => `${h.種類}・${h.増減}・備考「${h.備考}」`).join("、") || "なし"}。保有ポイント ${点}`);
      if (受注.状態 !== "出荷完了") throw new Error(`${seedId}: 事前の店頭購入でアプリが作った受注のステータスが ${受注.状態}（出荷完了 のはず）。前提不成立`);
      if (!外した && 履歴.length === 0 && (d.先の販売.付与 || d.先の販売.使用)) throw new Error(`${seedId}: 事前の店頭購入の取引 ${取引ID} のポイント履歴が作られていない。前提不成立`);
      if (d.先の販売.売ったあとの会員 === "外す") {
        スマレジ連携を外す(メール);
        外した = true;
        issue(`${seedId}: 事前の店頭購入のあと、EC-CUBE の選手情報からスマレジ会員番号 ${スマレジ会員番号} を外した（DB。E2E の会員の行だけ）。取引の会員 ${スマレジ会員ID} は、どの選手にも結び付かない（正本の「SMR-A0504-CB${d.号}-X」）`);
      } else if (d.先の販売.売ったあとの会員 === "結ぶ") {
        a5.スマレジ会員番号を書く(メール, スマレジ会員番号);
        外した = false;
        issue(`${seedId}: 事前の店頭購入のあと、EC-CUBE の選手情報にスマレジ会員番号 ${スマレジ会員番号} を書き戻した（DB。E2E の会員の行だけ）。取引の会員 ${スマレジ会員ID} は、この会員に結び付く`);
      }
      控える(notes, seedId, `〔受注データID-A0504-${d.号}〕`, 受注.受注ID);
      控える(notes, seedId, `〔受注番号-A0504-${d.号}〕`, 受注.注文番号 || 受注.受注ID);
      if (!受注.注文番号) issue(`${seedId}: アプリが取引から作った受注には注文番号が無い（空）。〔受注番号-A0504-${d.号}〕は受注データID ${受注.受注ID} で読む`);
      先 = { 取引ID, 受注ID: 受注.受注ID, 付与: d.先の販売.付与, 使用: d.先の販売.使用 };
    } else {
      issue(`${seedId}: 正本の「スマレジAPI試験環境へ取引を登録する」は、シードでは行わない（登録するとすぐに Webhook が送られるため）。ケースの手順2で登録する`);
    }
    作った.set(d.号, {
      スマレジ店舗ID,
      会員: { メール, 会員ID, スマレジ会員番号, スマレジ会員ID, 外した, ポイント: a5.保有ポイント(会員ID) },
      商品,
      ...(先 ? { 先の取引: 先 } : {}),
      受取,
    });
  });
}

// ---------------------------------------------------------------- 店頭購入（061）・ポイント（076〜080）

defineA0504Seed("S-A05-04-CBSHOPM-061", { 号: "061", 会員: "連携", 商品: [{ 記号: "P", 正本のコード: "A0504-CB061-P" }] });
defineA0504Seed("S-A05-04-CBPTBOTH-076", { 号: "076", 会員: "連携", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB076-P" }] });
defineA0504Seed("S-A05-04-CBPTZERO-077", { 号: "077", 会員: "連携", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB077-P" }] });
defineA0504Seed("S-A05-04-CBPTGAIN-078", { 号: "078", 会員: "連携", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB078-P" }] });
defineA0504Seed("S-A05-04-CBPTUSE-079", { 号: "079", 会員: "連携", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB079-P" }] });
defineA0504Seed("S-A05-04-CBPTNOMEM-080", { 号: "080", 会員: "外す", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB080-P" }] });

// ---------------------------------------------------------------- 取消（070〜072）・打消（073〜075）

defineA0504Seed("S-A05-04-CBCANHIT-070", { 号: "070", 会員: "連携", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB070-P" }], 先の販売: { 付与: 100, 使用: 40 } });
defineA0504Seed("S-A05-04-CBCANNOMEM-071", { 号: "071", 会員: "連携", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB071-P" }], 先の販売: { 付与: 100, 使用: 40, 売ったあとの会員: "外す" } });
defineA0504Seed("S-A05-04-CBCANNOHIST-072", { 号: "072", 会員: "外す", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB072-P" }], 先の販売: { 付与: 100, 使用: 40, 売ったあとの会員: "結ぶ" } });
defineA0504Seed("S-A05-04-CBDISHIT-073", { 号: "073", 会員: "連携", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB073-P" }], 先の販売: { 付与: 100, 使用: 40 } });
defineA0504Seed("S-A05-04-CBDISNOMEM-074", { 号: "074", 会員: "連携", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB074-P" }], 先の販売: { 付与: 100, 使用: 40, 売ったあとの会員: "外す" } });
defineA0504Seed("S-A05-04-CBDISNOHIST-075", { 号: "075", 会員: "外す", ポイント: 1000, 商品: [{ 記号: "P", 正本のコード: "A0504-CB075-P" }], 先の販売: { 付与: 100, 使用: 40, 売ったあとの会員: "結ぶ" } });

// ---------------------------------------------------------------- 店頭受取・スムーズ店頭受取（063〜065・068）

defineA0504Seed("S-A05-04-CBSMOOTH-063", { 号: "063", 会員: "連携", 商品: [], 受取: { 商品: [{ 記号: "P", 正本のコード: "A0504-CB063-P" }], 注文: [{ 配送: "スムーズ店頭受取", 記号: "P", 呼び名: "" }] } });
defineA0504Seed("S-A05-04-CBPICKUP-064", { 号: "064", 会員: "連携", 商品: [], 受取: { 商品: [{ 記号: "P", 正本のコード: "A0504-CB064-P" }], 注文: [{ 配送: "店頭受取", 記号: "P", 呼び名: "" }] } });
defineA0504Seed("S-A05-04-CBPICKADD-065", { 号: "065", 会員: "連携", 商品: [{ 記号: "Q", 正本のコード: "A0504-CB065-Q" }], 受取: { 商品: [{ 記号: "P", 正本のコード: "A0504-CB065-P" }], 注文: [{ 配送: "店頭受取", 記号: "P", 呼び名: "" }] } });
defineA0504Seed("S-A05-04-CBMULTIADD-069", {
  号: "069", 会員: "連携", 商品: [{ 記号: "Q", 正本のコード: "A0504-CB069-Q" }],
  受取: { 商品: [{ 記号: "P", 正本のコード: "A0504-CB069-P" }, { 記号: "R", 正本のコード: "A0504-CB069-R" }], 注文: [{ 配送: "店頭受取", 記号: "P", 呼び名: "A", ゲスト: true }, { 配送: "店頭受取", 記号: "R", 呼び名: "B", ゲスト: true }] },
});

// ---------------------------------------------------------------- 注文への反映にともなうポイント（081・082・085）

defineA0504Seed("S-A05-04-CBODSEND1-081", {
  号: "081", 会員: "連携", ポイント: 500, 商品: [],
  受取: { 商品: [{ 記号: "P", 正本のコード: "A0504-CB081-P", 価格: 5000 }], 注文: [{ 配送: "スムーズ店頭受取", 記号: "P", 呼び名: "", 付与ポイント: 50 }] },
});
defineA0504Seed("S-A05-04-CBODSENDN-082", {
  号: "082", 会員: "連携", ポイント: 500, 商品: [],
  受取: {
    商品: [{ 記号: "P", 正本のコード: "A0504-CB082-P", 価格: 3000 }, { 記号: "R", 正本のコード: "A0504-CB082-R", 価格: 5000 }],
    注文: [{ 配送: "スムーズ店頭受取", 記号: "P", 呼び名: "A", 付与ポイント: 30 }, { 配送: "スムーズ店頭受取", 記号: "R", 呼び名: "B", 付与ポイント: 50 }],
    同じスマレジコード: true,
  },
});
defineA0504Seed("S-A05-04-CBODZERO-085", {
  号: "085", 会員: "連携", ポイント: 500, スマレジのポイント: 700, 商品: [],
  受取: { 商品: [{ 記号: "P", 正本のコード: "A0504-CB085-P" }], 注文: [{ 配送: "スムーズ店頭受取", 記号: "P", 呼び名: "", 付与ポイント: 0 }] },
});
defineA0504Seed("S-A05-04-CBMULTI-068", { 号: "068", 会員: "連携", 商品: [], 受取: { 商品: [{ 記号: "P", 正本のコード: "A0504-CB068-P" }, { 記号: "R", 正本のコード: "A0504-CB068-R" }], 注文: [{ 配送: "店頭受取", 記号: "P", 呼び名: "A" }, { 配送: "店頭受取", 記号: "R", 呼び名: "B" }] } });
