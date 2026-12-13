/**
 * M03-02 商品登録編集の連携試験（QA群）のシード。正本: cases/M03-02_seed_data.tsv（066・068が使う）。
 * 2026-12-11 ECCUBE_HARERUYA-3941 の再実施（課題 2645 のあと）のために作った。
 *
 * 共有の開発環境で、人の手動テストが同じ名前の管理者・商品コード（QA-M0302-003・005 など）を先に使っている。人の行には触れないので、
 * - 管理者のログインID・名前には決まった印（rcFixed）、商品コード・商品名には実行の印（rc）を付けて読み替える。パスワードは正本どおり。
 * - 商品ID・規格IDは、シード表の呼び名（〔商品ID-M0302-QA003〕など）に、画面で控えた番号を入れる。
 * 正本の外で補ったこと（シードの問題として各シードの注記に出す）:
 * - QA-MASTERS: カテゴリ「QA群カテゴリ0302」（「サプライ・グッズ」の子）は作らず、グッズ商品CSVが受け付ける「サプライ・グッズ」のカテゴリ（番号2）を使う。
 *   購入グループ「QA群購入グループ0302」は作らず、既存の購入グループの先頭を使う。販売割引率「QA群割引率0302」は正本どおり DB へ直接設定する
 *   （2026-12-10 依頼者決定。印つきの1件を足して使い回す・全状態 100%）。
 * - QA-TOPHIDE-068: 入庫の仕入単価は正本に無いので 100 とした。「最新入荷アイテム」タグの他の商品が29件以下という条件は、共有の環境では満たせない
 *   （人の商品に付いたタグは外さない）。件数は注記に出す。
 */
import { expect } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { QA群割引率を用意する, タグの名称, 最新入荷タグの商品数, 商品の在庫の合計 } from "../db/m03_02_qa";
import { rc, rcFixed } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { Notes } from "../lib/notes";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { 割引率を選んで登録する } from "../pages/admin/m03_02_qa";
import { savePublishedClass } from "../pages/admin/f03_07_restock";
import { classRowsFromProductEdit, openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { 商品編集で選んで登録する } from "../pages/admin/product_edit_select";
import { expectNoProductCodes, readSupplyGoodsCategoryId } from "../pages/admin/m04_17_seed_ops";
import { StockListPage } from "../pages/admin/stock_edit";
import { フィードを送る, 索引への反映を待つ } from "../pages/admin/unisearch_feed";
import { F0101TopPage } from "../pages/front/f01_01_top";
import { 管理者を用意する, 人の, 入庫して承認する } from "./m04-21-q";

/** 正本のログインID・パスワード。ログインIDと名前には、人の手動テストの管理者と重ならないよう決まった印を付ける */
export const QA管理者 = 人の(rcFixed("qa-m0302-admin"), rcFixed("M03-02連携試験管理者(QA群)"), "Passw0rd-QA0302");
export const QA承認者 = 人の(rcFixed("qa-m0302-approver"), rcFixed("M03-02連携試験在庫承認者(QA群)"), "Passw0rd-QA0302A");

/** 実行の印を付けた、シードの商品コード・商品名（ケースの文の値も同じ値で読む） */
export const QA商品 = {
  "003": { code: rc("QA-M0302-003"), nameJp: rc("QA群最近確認-M0302-003"), nameEn: rc("QA Recent 003") },
  "005": { code: rc("QA-M0302-005"), nameJp: rc("QA群新着公開確認-M0302-005"), nameEn: rc("QA TopHide 005") },
};

const labelOf = (kind: string, n: string) => `〔${kind}-M0302-QA${n}〕`;
const CATEGORY_LABEL = "〔カテゴリID-M0302-QA共有〕";

defineSeed("S-M03-02-QA-ADM", async ({ browser, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, (page) => 管理者を用意する(page, QA管理者, "1"));
  await withAdminSession(browser, QA管理者.account, async () => undefined);
  reportSeedIssue(seed.シードID, `ログインID・名前は、人の手動テストの同名の管理者と重ならないよう決まった印を付けた「${QA管理者.account.loginId}」「${QA管理者.名前}」で作った（パスワードは正本どおり。システム管理者・本店所属）。ログインできることを確かめた`);
});

defineSeed("S-M03-02-QA-APPROVER", { needs: ["S-M03-02-QA-ADM"] }, async ({ browser, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, (page) => 管理者を用意する(page, QA承認者, "1"));
  await withAdminSession(browser, QA承認者.account, async () => undefined);
  reportSeedIssue(seed.シードID, `ログインID・名前は決まった印を付けた「${QA承認者.account.loginId}」「${QA承認者.名前}」で作った（パスワードは正本どおり。システム管理者・本店所属）。ログインできることを確かめた`);
});

let QA割引率の名前 = "";

defineSeed("S-M03-02-QA-MASTERS", async ({ browser, seed, notes }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  let categoryId = "";
  await withAdminSession(browser, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); categoryId = await readSupplyGoodsCategoryId(page); });
  notes.set(CATEGORY_LABEL, categoryId);
  issue(`カテゴリ「QA群カテゴリ0302」（「サプライ・グッズ」の子）は作らず、グッズ商品CSVが受け付ける「サプライ・グッズ」のカテゴリ（ID ${categoryId}）を使い、${CATEGORY_LABEL}に控えた`);
  issue("購入グループ「QA群購入グループ0302」は作らず、グッズ商品CSV登録の既存の購入グループ（一覧の先頭）を使った");
  const d = QA群割引率を用意する(`${seed.シードID}`);
  QA割引率の名前 = d.名前;
  issue(`販売割引率「QA群割引率0302」は、正本どおり DB へ直接設定した（2026-12-10 依頼者決定）。名前に印を付けた「${d.名前}」（番号 ${d.番号}・全状態 100%）を${d.足した ? "1件足した" : "前の実行で足したものを使い回した"}`);
});

defineSeed("S-M03-02-QA-TAGS", async ({ seed }) => {
  for (const [id, name] of [["1", "最新入荷アイテム"], ["5", "目玉買取商品"]]) {
    const got = タグの名称(id);
    if (got !== name) throw new Error(`${seed.シードID}: タグID ${id} の名称が「${name}」でない（実際: ${got}）。共有のマスタは書き換えない`);
  }
  reportSeedIssue(seed.シードID, "タグ「最新入荷アイテム」（タグID 1）と「目玉買取商品」（タグID 5）が登録済みであることを確かめた（共有のマスタは書き換えない）");
});

defineSeed("S-M03-02-QA-ENV", async ({ browser, seed }) => {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    const page = await context.newPage();
    const res = await page.goto(`${BASE_URL}/ja/`, { waitUntil: "domcontentloaded" });
    expect(res?.status() ?? 0, "本店の日本語版サイトのTOPが開けない").toBeLessThan(400);
  } finally { await context.close(); }
  reportSeedIssue(seed.シードID, "本店の日本語版サイトが開けることを確かめた。ユニサーチ接続先の設定・鍵ファイルは共有の設定なので書き換えず、フィード作成が始まること（ケースの手順）で確かめる");
});

type 作る = { n: "003" | "005"; tag: boolean; 在庫: number };

async function 商品を作る(browser: import("@playwright/test").Browser, seedId: string, notes: Notes, v: 作る): Promise<{ 商品ID: string; 規格ID: string }> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const p = QA商品[v.n];
  let 商品ID = "", 規格ID = "", 本店名 = "";
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const categoryId = notes.get(CATEGORY_LABEL);
    notes.set(CATEGORY_LABEL, categoryId);
    await expectNoProductCodes(page, [p.code], seedId);
    await registerGoodsCsv(page, {
      what: `${seedId} のグッズ商品CSV登録`, fileName: `${seedId.toLowerCase()}-${Date.now()}.csv`, categoryId,
      lines: [{ code: p.code, nameJp: p.nameJp, nameEn: p.nameEn }],
      common: { "サイズ": "10", "重量": "20", "販売制限数": "5", "地域別販売制限": "0", "基準価格": "500", "販売価格": "500", "買取価格": "100", "スマレジ連携フラグ": "0" },
      onWarning: issue,
    });
    商品ID = await openProductEditByCode(page, p.code);
    // 正本: 割引率に「QA群割引率0302」を選び（タグを選択で「最新入荷アイテム」を選び）「商品を登録」。必須の欄が空なら先頭を選ぶ部品を通し、そのあと割引率を選び直す
    await 商品編集で選んで登録する(page, 商品ID, { タグを付ける: v.tag ? ["1"] : [] }, `${seedId}: 商品 ${商品ID}`, issue);
    await 割引率を選んで登録する(page, 商品ID, QA割引率の名前, `${seedId}: 商品 ${商品ID}`, issue);
    const rows = await classRowsFromProductEdit(page, 商品ID);
    if (rows.length !== 1) throw new Error(`${seedId}: 商品コード ${p.code} の取込直後の商品規格が1件でない（${rows.length}件）`);
    規格ID = rows[0].商品規格ID;
    await savePublishedClass(page, { productId: 商品ID, classId: 規格ID }, `${seedId}: 商品規格 ${規格ID}（部門は先頭・公開）`, issue);
    本店名 = await new StockListPage(page).shopNameById("1");
  });
  notes.set(labelOf("商品ID", v.n), 商品ID);
  notes.set(labelOf("規格ID", v.n), 規格ID);
  issue(`商品コード「${p.code}」・商品名「${p.nameJp}」は正本の値に実行の印を付けた（人の手動テストが同じ商品コードを使っている。英名は「${p.nameEn}」）。商品ID ${商品ID}・規格ID ${規格ID}。必須の部門は先頭の選択肢・公開ステータスは公開`);
  if (v.在庫 > 0) {
    await 入庫して承認する(browser, seedId, { 店名: 本店名, code: p.code, 数: v.在庫, 単価: 100, 申請者: QA管理者, 承認者: QA承認者 }, issue);
    issue(`本店の在庫 ${v.在庫}: 在庫検索一覧から在庫編集（入庫/その他・理由「試験データ」・増減数 ${v.在庫}・仕入単価 100〔正本に無いので補った〕・承認通知先は承認者）を登録し、承認者が在庫編集承認一覧で承認した（承認の後の在庫はこの入庫の ${v.在庫}）`);
  } else {
    issue(`在庫は入れていない（正本のシードに在庫の記載が無い。DB の本店の在庫の合計: ${商品の在庫の合計(p.code) ?? "（行なし）"}）`);
  }
  return { 商品ID, 規格ID };
}

defineSeed("S-M03-02-QA-RECENT-066", { needs: ["S-M03-02-QA-ADM", "S-M03-02-QA-MASTERS"] }, async ({ browser, seed, notes }) => {
  await 商品を作る(browser, seed.シードID, notes, { n: "003", tag: false, 在庫: 0 });
  reportSeedIssue(seed.シードID, "試験ブラウザは新しいセッション（閲覧履歴の Cookie なし）で始めるので、ケース側のブラウザがそれを満たす");
});

defineSeed("S-M03-02-QA-TOPHIDE-068", { needs: ["S-M03-02-QA-ADM", "S-M03-02-QA-APPROVER", "S-M03-02-QA-MASTERS", "S-M03-02-QA-TAGS", "S-M03-02-QA-ENV"] }, async ({ browser, seed, notes }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await 商品を作る(browser, seed.シードID, notes, { n: "005", tag: true, 在庫: 5 });
  const p = QA商品["005"];
  const 件数 = 最新入荷タグの商品数();
  issue(`正本の「タグ「最新入荷アイテム」を付けた他の商品は29件以下」は、共有の環境では満たせない（このシードの商品を含めて、タグ「最新入荷アイテム」の付いた商品が ${件数} 件。人の商品のタグは外さない）。ケースの手順2で、TOPに表示されたかの事実から判定する`);
  // 正本: ユニサーチフィード作成を実行し、反映が完了するまで待つ（上限15分）。TOPに出ないときも止めず、事実はケースの手順2で読む
  try {
    await フィードを送る(browser);
    await 索引への反映を待つ(browser, async (ctx) => {
      const page = await ctx.newPage();
      const top = new F0101TopPage(page);
      await top.本店TOPを開く("ja");
      const names = await top.商品名の一覧(top.欄("最新入荷アイテム"));
      return { ok: names.some((n) => n.includes(p.nameJp)), 様子: `最新入荷アイテム欄 ${names.length} 件（${p.nameJp} ${names.some((n) => n.includes(p.nameJp)) ? "あり" : "なし"}）` };
    }, { 上限ミリ秒: 15 * 60_000, 何を: "TOPの最新入荷アイテム欄への反映" });
    issue("ユニサーチフィード作成を実行し、本店TOPの「最新入荷アイテム」欄にこの商品が出ることを確かめた");
  } catch (e) {
    issue(`ユニサーチフィード作成のあと、15分以内に本店TOPの「最新入荷アイテム」欄にこの商品が出ることを確かめられなかった（${String((e as Error).message).slice(0, 300)}）。ケースの手順2で表示の事実を読む`);
  }
});
