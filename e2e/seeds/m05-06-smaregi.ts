/**
 * M05-06 メール一括送信の「スマレジ受注」（S-M05-06-ORDERS-014 の3件目）を作る部品。正本: cases/M05-06_seed_data.tsv
 * 2026-12-08 依頼者「おすすめで」（判断待ち10番）: 送信履歴を消す前提は、E2E が作った受注の送信履歴だけを lib/db_write で消す（M08-08 と同じ）。
 *
 * 読み替え（正本の外の補い。エビデンスの注記に出す）:
 * - 正本はスマレジ受注（受注 950613014・配送 960613014・注文番号 05060013-014・会員 970613014）を DB へ直接登録する。
 *   E2E は DB に受注を足さず、スマレジ試験環境の API で、E2E の会員（スマレジ 次郎）の店頭購入の取引を登録して、アプリにスマレジ受注を作らせる
 *   （A05-04 の店頭購入と同じ作り方）。番号はアプリが振ったもので読む。
 * - 会員はフロントの新規会員登録で本会員にし、アプリがスマレジ試験環境へ会員を登録するのを待つ（スマレジ会員番号が付く）。
 * - 取引の商品は、グッズ商品CSV登録で作った商品を商品規格の画面でスマレジ連携「連携する」にし（スマレジ商品コードに実行の印）、
 *   本店・在庫場所スマレジに在庫編集（入庫1）と承認で在庫を入れる（取引の在庫の変動で在庫が負にならないように）。
 * - アプリが作るスマレジ受注の対応状況は「出荷完了」（正本は「新規受付」）。メール一括送信の送信先は対応状況によらない。
 */
import { Browser, expect } from "@playwright/test";
import * as sm from "../db/a01_01_smaregi";
import { 受注の送信履歴を消す } from "../db/m05_06";
import { 受注の配送先ID } from "../db/m05_09";
import { RUN_MARK, rc } from "../lib/run_marker";
import * as api from "../lib/smaregi_api";
import { withAdminSession } from "../lib/session";
import { F04承認者, F04登録者, 管理者を用意する } from "../pages/admin/f04_setup";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { classRowsFromProductEdit, openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { openClassEdit, openClassList } from "../pages/admin/m03_30_products";
import { 連携するにして登録する } from "../pages/admin/m03_30_smaregi";
import { approveOne, fillStockEdit, searchApprovals, searchStockByCode, stockInRow, submitStockEdit } from "../pages/admin/m04_02_rc_stock";
import { readSupplyGoodsCategoryId } from "../pages/admin/m04_17_seed_ops";
import { StockListPage } from "../pages/admin/stock_edit";
import { スマレジ会員番号を待つ, スマレジの商品IDを待つ, 受注ができるのを待つ } from "./a05-04-smaregi";
import { markedMail, 本会員を作る } from "./f06-member";

const 本店の端末ID = "7";
const 販売価格 = 1000;

export type スマレジ受注 = { 会員ID: string; メール: string; 注文番号: string; 受注ID: string; 配送ID: string; 氏名: string; 取引ID: string; 状態: string };

/** E2E の会員の店頭購入の取引をスマレジ試験環境に登録し、アプリが作ったスマレジ受注を返す */
export async function スマレジ受注を作る(
  browser: Browser, seedId: string,
  o: { 前半: string; 姓: string; 名: string; セイ: string; メイ: string; パスワード: string; 号: string },
  issue: (m: string) => void,
): Promise<スマレジ受注> {
  const スマレジ店舗ID = sm.本店のスマレジ店舗ID();
  if (!スマレジ店舗ID) throw new Error(`${seedId}: 店舗ID 1 にスマレジの店舗ID が対応付けられていない`);
  // 会員
  const メール = markedMail(o.前半);
  const 会員ID = await 本会員を作る(browser, { 姓: o.姓, 名: o.名, セイ: o.セイ, メイ: o.メイ, 前半: o.前半, パスワード: o.パスワード, 電話番号: "0312345678" });
  const 会員番号 = await スマレジ会員番号を待つ(seedId, メール);
  const スマレジ会員ID = await api.会員IDの(会員番号);
  if (!スマレジ会員ID) throw new Error(`${seedId}: スマレジ試験環境に会員番号 ${会員番号} の会員が無い（1件で見つからない）`);
  issue(`${seedId}: 会員 ${o.姓} ${o.名}（${メール}・会員ID ${会員ID}）をフロントの新規会員登録で本会員にし、アプリがスマレジ試験環境に会員を登録した（スマレジの会員ID ${スマレジ会員ID}・会員番号 ${会員番号}）`);
  // 商品（スマレジ連携する）と在庫
  await 管理者を用意する(browser);
  const 商品コード = rc(`M0506-SMA-${o.号}`);
  const スマレジ商品コード = `M0506S${o.号}${RUN_MARK}`.slice(0, 20);
  let 本店名 = "";
  let 商品規格ID = "";
  await withAdminSession(browser, F04登録者.account, async (page) => {
    page.setDefaultTimeout(120_000);
    本店名 = await new StockListPage(page).shopNameById("1");
    await registerGoodsCsv(page, {
      what: `${seedId}: グッズ商品CSV登録（スマレジ受注の商品）`, fileName: `${rc(`m0506-${o.号}-sma-goods`)}.csv`, categoryId: await readSupplyGoodsCategoryId(page),
      lines: [{
        code: 商品コード, nameJp: `M05-06スマレジ受注商品${o.号}`, nameEn: `M0506 Smaregi Item ${o.号}`,
        values: { "基準価格": String(販売価格), "販売価格": String(販売価格), "買取価格": "100", "原価単価": "10", "地域別販売制限": "0", "スマレジ連携フラグ": "0", "スマレジ商品コード": "", "部門ID": "" },
      }],
      onWarning: (w) => issue(`${seedId}: グッズ商品CSV登録の警告「${w}」`),
    });
    const 商品ID = await openProductEditByCode(page, 商品コード);
    const rows = await classRowsFromProductEdit(page, 商品ID);
    if (rows.length !== 1 || rows[0].商品コード !== 商品コード) throw new Error(`${seedId}: 取込直後の商品規格が、商品コード ${商品コード} の1件でない: ${JSON.stringify(rows)}`);
    商品規格ID = rows[0].商品規格ID;
    await openClassList(page, 商品ID);
    await openClassEdit(page, 商品ID, 商品規格ID);
    const 表示 = await 連携するにして登録する(page, { 商品コード: スマレジ商品コード }, `${seedId}: ${商品コード} のスマレジ連携`, issue);
    if (表示 !== スマレジ商品コード) throw new Error(`${seedId}: 登録後のスマレジ商品コードが「${表示}」（入れた値「${スマレジ商品コード}」）`);
  });
  const k = await スマレジの商品IDを待つ(seedId, 商品コード);
  await withAdminSession(browser, F04登録者.account, async (page) => {
    page.setDefaultTimeout(120_000);
    const list = await searchStockByCode(page, { 商品コード, 店舗: 本店名, 在庫区分: "スマレジ" });
    const row = list.row(商品コード, 本店名, "スマレジ");
    expect(await stockInRow(row), `${seedId}: 入庫の前の ${本店名}・スマレジの在庫`).toBe(0);
    await row.locator("td.col-name a").click();
    await expect(page.locator("form#stock_approval_form"), `${seedId}: 在庫編集の画面`).toBeVisible({ timeout: 90_000 });
    await page.waitForLoadState("load");
    await fillStockEdit(page, { 在庫変動区分: "入庫/その他", 在庫変動理由: "M05-06試験用", 在庫増減数: "1", 仕入単価: "10", 承認通知先: F04承認者.名前 });
    await submitStockEdit(page, `${seedId} の ${商品コード} の在庫編集（入庫1・仕入単価10）`, issue);
  });
  await withAdminSession(browser, F04承認者.account, async (page) => {
    page.setDefaultTimeout(180_000);
    await searchApprovals(page, { 店舗: 本店名, 登録者: F04登録者.名前 });
    await approveOne(page, "在庫編集", `${seedId} の ${商品コード} の在庫編集の承認`, issue);
  });
  const 在庫 = sm.本店の在庫(商品規格ID, "スマレジ").在庫;
  if (在庫 !== 1) throw new Error(`${seedId}: ${商品コード} の店舗ID 1・在庫場所スマレジの在庫が ${在庫}（1 のはず）`);
  issue(`${seedId}: スマレジ受注の商品 ${商品コード} をグッズ商品CSV登録で作り、商品規格の画面でスマレジ連携「連携する」・スマレジ商品コード ${スマレジ商品コード} にした（スマレジの商品ID ${k.スマレジ商品ID}）。`
    + `本店・在庫場所スマレジに ${F04登録者.名前} が在庫編集（入庫1）を登録し、${F04承認者.名前} が承認した`);
  // 店頭購入の取引 → アプリがスマレジ受注を作る
  const 取引ID = await api.取引を登録する({
    店舗ID: スマレジ店舗ID, 端末ID: 本店の端末ID, 明細: [{ 商品ID: k.スマレジ商品ID, 単価: 販売価格, 数: 1 }],
    メモ: `E2E 結合テスト ${seedId} スマレジ受注 ${RUN_MARK}`, 会員ID: スマレジ会員ID, 付与: 0, 使用: 0,
  });
  const 受注 = await 受注ができるのを待つ(seedId, 取引ID);
  const 配送 = 受注の配送先ID(受注.受注ID);
  if (配送.length !== 1) throw new Error(`${seedId}: スマレジ受注 ${受注.受注ID} の配送が ${配送.length} 件（1件のはず）`);
  if (!受注.注文番号) throw new Error(`${seedId}: スマレジ受注 ${受注.受注ID} に注文番号が無い`);
  if (受注.会員ID !== 会員ID) throw new Error(`${seedId}: スマレジ受注 ${受注.受注ID} の会員が ${受注.会員ID || "なし"}（${会員ID} のはず）`);
  const n = 受注の送信履歴を消す(seedId, 受注.受注ID, メール);
  issue(`${seedId}: スマレジ受注は、DB へ書かずに、スマレジ試験環境の API で会員 ${スマレジ会員ID} の店頭購入の取引（${商品コード} を1個・単価 ${販売価格}）を登録して、アプリに作らせた`
    + `（取引ID ${取引ID}・受注ID ${受注.受注ID}・注文番号 ${受注.注文番号}・配送ID ${配送[0]}・対応状況「${受注.状態}」。正本の番号 950613014・960613014・05060013-014・970613014 と対応状況「新規受付」はアプリが振った値で読む）。`
    + `この受注の送信履歴 ${n} 件を DB で消して0件にした（E2E の受注の行だけ）`);
  return { 会員ID, メール, 注文番号: 受注.注文番号, 受注ID: 受注.受注ID, 配送ID: 配送[0], 氏名: `${o.姓} ${o.名}`, 取引ID, 状態: 受注.状態 };
}
