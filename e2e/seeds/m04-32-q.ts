/**
 * M04-32 在庫編集承認一覧の「公開側へ届く」ケース（103）のシード。正本: cases/M04-32_seed_data.tsv
 *  - S-M04-32-QE-ENV: 公開側のブラウザの環境（日本語・PC・ログアウト・ユニサーチ試験環境へ接続可）。検索サービスの接続の設定は書き換えない（共有の設定）。公開側のブラウザはケースの新しいブラウザで代える
 *  - S-M04-32-QE-SALE-103: 支店のSALE中の商品（在庫5を入庫して承認）に、申請者が在庫編集で廃棄 -5 を登録し、未承認のまま残す
 *
 * 作り方は M04-21 052（seeds/m04-21-q.ts）と同じ部品を使う。違いは、廃棄を在庫変更CSVでなく在庫編集で登録すること・仕入単価100（シード表のとおり）。
 * 読み替え（reportSeedIssue と、ケースの「正本の外の補い」に残す）:
 *  - 店舗は作らない（依頼者決定）。支店「QE0432-001支店」・支店URL「qe0432s001」は、開発環境の使い回しの「試験支店」で読む。
 *  - 所属は所属のマスタに既にある「試験所属A」で読む（所属は足さない）。権限はシステム管理者（承認権限あり）。
 *  - 商品コード・商品名には実行の印を付ける（決め打ちの値は印つき）。申請者・承認者のログインIDは正本のまま（あれば使い、無ければ作る）。
 */
import { Browser, expect } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 所属がある } from "../db/m04_21_x";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { 規格のセールを設定する, タグを付けて商品を登録する } from "../pages/admin/f01_02_setup";
import { savePublishedClass } from "../pages/admin/f03_07_restock";
import { classRowsFromProductEdit, openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { fillStockEdit, searchStockByCode, stockInRow, submitStockEdit } from "../pages/admin/m04_02_rc_stock";
import { expectNoProductCodes, readSupplyGoodsCategoryId, uploadGoodsLines } from "../pages/admin/m04_17_seed_ops";
import { 試験支店, 試験支店の店舗ID } from "../pages/admin/reuse_store";
import { 人, 人の, 入庫して承認する, 管理者を用意する, 試験所属 } from "./m04-21-q";

export { 試験所属 };

/** 固定のSALEタグ（アプリがセールに使うタグ。F01-02・M04-21 052 のシードと同じ番号） */
const SALE_TAG_ID = "8";

/** 申請者の在庫編集（廃棄/廃棄(破損)）を登録する（承認はしない）。登録の前の在庫・後の在庫を確かめる */
async function 廃棄を申請する(browser: Browser, seedId: string, v: { 店名: string; code: string; 数: number; 前の在庫: number; 申請者: 人; 承認者: 人 }, issue: (m: string) => void): Promise<number> {
  let 後の在庫 = NaN;
  await withAdminSession(browser, v.申請者.account, async (page) => {
    page.setDefaultTimeout(60_000);
    const list = await searchStockByCode(page, { 商品コード: v.code, 店舗: v.店名, 在庫区分: "EC-CUBE" });
    const row = list.row(v.code, v.店名, "EC-CUBE");
    await expect(row, `${seedId}: 在庫検索一覧の対象の行は1件`).toHaveCount(1);
    expect(await stockInRow(row), `${seedId}: 廃棄の申請の前の ${v.店名}・EC-CUBE の在庫`).toBe(v.前の在庫);
    // 在庫編集の画面は本文の描画が10秒を超えて遅れることがある（M04-13 097 で実測。seeds/m04-21-q.ts の入庫と同じ待ち）
    await row.locator("td.col-name a").click();
    await expect(page.locator("form#stock_approval_form"), `${seedId}: 在庫編集の画面`).toBeVisible({ timeout: 90_000 });
    await page.waitForLoadState("load");
    await fillStockEdit(page, { 在庫変動区分: "廃棄/廃棄(破損)", 在庫変動理由: "試験データ", 在庫増減数: String(-v.数), 承認通知先: v.承認者.名前 });
    await submitStockEdit(page, `${seedId} の在庫編集（廃棄 -${v.数}）`, issue);
    const after = await searchStockByCode(page, { 商品コード: v.code, 店舗: v.店名, 在庫区分: "EC-CUBE" });
    後の在庫 = await stockInRow(after.row(v.code, v.店名, "EC-CUBE"));
  });
  return 後の在庫;
}

// ---------------------------------------------------------------- 共通

defineSeed("S-M04-32-QE-ENV", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "検索サービス（ユニサーチ）の接続の設定は書き換えない（共有の設定）。公開側のブラウザはケースの新しいブラウザ（日本語・PC・ログアウト）で代える");
});

// ---------------------------------------------------------------- 103

export type M0432QE103 = { 支店ID: string; 支店名: string; 支店URL: string; 申請者: 人; 承認者: 人; 商品ID: string; 商品コード: string; 商品名: string; 廃棄後の在庫: number };
let qe103: M0432QE103 | null = null;
export function m0432QE103(): M0432QE103 {
  if (!qe103) throw new Error("S-M04-32-QE-SALE-103 をまだ作っていない");
  return qe103;
}

defineSeed("S-M04-32-QE-SALE-103", async ({ browser, seed, notes }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  if (!所属がある(試験所属)) throw new Error(`所属のマスタに「${試験所属}」が無い（所属のマスタは足さない）`);
  const 支店ID = 試験支店の店舗ID();
  const 支店名 = 試験支店.店名, 支店URL = 試験支店.支店URL;
  const code = rc("QE0432-001-CODE"), name = rc("QE0432-001-NAME");
  const ap = 人の("qe0432-001-ap", "QE0432-001申請者", "Passw0rd-QE0432001");
  const ar = 人の("qe0432-001-ar", "QE0432-001承認者", "Passw0rd-QE0432001");
  let 商品ID = "";
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const p of [ap, ar]) await 管理者を用意する(page, p, 支店ID);
    await expectNoProductCodes(page, [code], seed.シードID);
    await uploadGoodsLines(page, {
      what: `${seed.シードID} のグッズ商品CSV登録`, fileName: `${seed.シードID.toLowerCase()}-${Date.now()}.csv`, categoryId: await readSupplyGoodsCategoryId(page), onIssue: issue,
      lines: [{ 商品コード: code, 商品名: name, 基準価格: "1", 販売価格: "1", 買取価格: "1" }],
    });
    商品ID = await openProductEditByCode(page, code);
    const rows = await classRowsFromProductEdit(page, 商品ID);
    if (rows.length !== 1) throw new Error(`${code} の取込直後の商品規格が1件でない`);
    await savePublishedClass(page, { productId: 商品ID, classId: rows[0].商品規格ID }, `${name} の取り込みで作られた規格`, issue);
    await タグを付けて商品を登録する(page, 商品ID, SALE_TAG_ID, null, `${seed.シードID}: ${code}`, issue);
    await 規格のセールを設定する(page, 商品ID, rows[0].商品規格ID, { フラグ: true, 販売価格: "1" }, `${seed.シードID}: ${code} のセール`, issue);
  });
  notes.set("〔商品ID-M0432-001〕", 商品ID);
  notes.set("〔支店ID-M0432-001〕", 支店ID);
  for (const p of [ap, ar]) await withAdminSession(browser, p.account, async () => undefined);
  await 入庫して承認する(browser, seed.シードID, { 店名: 支店名, code, 数: 5, 単価: 100, 申請者: ap, 承認者: ar }, issue);
  const 廃棄後の在庫 = await 廃棄を申請する(browser, seed.シードID, { 店名: 支店名, code, 数: 5, 前の在庫: 5, 申請者: ap, 承認者: ar }, issue);
  // シード表の「登録した結果の0である」を確かめる（正本の前提。0 でなければシードの作成で止める）
  expect(廃棄後の在庫, `${seed.シードID}: 廃棄の申請（未承認）のあとの ${支店名}・EC-CUBE の在庫は0`).toBe(0);
  qe103 = { 支店ID, 支店名, 支店URL, 申請者: ap, 承認者: ar, 商品ID, 商品コード: code, 商品名: name, 廃棄後の在庫 };
  issue(`支店「QE0432-001支店」（支店URL qe0432s001）は、店舗を作らない決まりのため、使い回しの試験支店「${支店名}」（店舗ID ${支店ID}・支店URL ${支店URL}）で読み替えた`);
  issue(`固定セールタグ（タグID ${SALE_TAG_ID}）・セールフラグ1・販売価格1円。申請者「${ap.名前}」・承認者「${ar.名前}」は所属「${試験所属}」・システム管理者・編集可能店舗は試験支店`);
  issue(`この支店のEC-CUBE在庫は、5を入庫（仕入単価100）して承認したあと、申請者が在庫編集で「廃棄/廃棄(破損)」・在庫増減数-5を登録した結果の${廃棄後の在庫}（廃棄の申請は未承認のまま）`);
  issue("「この支店で在庫を持つ商品はこの1件だけ」は、共有の試験支店のため保証できない（ほかの機能の商品が残っていることがある）。ケースは自分の商品の表示だけを確かめる");
});
