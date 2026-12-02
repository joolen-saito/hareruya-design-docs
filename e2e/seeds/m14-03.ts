/**
 * M14-03 カード検索（一括削除）のシードの作り方（画面操作）。正本: cases/M14-03_seed_data.tsv（IT-M14-03-002 の分だけ）
 *
 * 読み替え（シードの注記に残す）:
 *  - カード名(日)・(英)・デッキ名・アーキタイプ名は、実行ごとの印を付けた値にした（前の実行の残りと取り違えないため）。
 *  - フォーマット「M1403-FG-FMT」は、正本どおり名前で探し、無ければ画面で登録する（既存の行は書き換えない）。
 *  - アーキタイプは、デッキ登録で必須のため、この実行用に印つきの名前で画面から登録した。
 *  - シード表の「管理画面から登録できないマスタ値をDBシードで用意する」は行わない。カードの必須の選択値は、
 *    カード詳細(登録・編集・削除)のシード（S-M14-04-MASTER）が画面で用意した値を使った。
 */
import { SETUP_ADMIN } from "../config/env";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { rc } from "../lib/run_marker";
import { Account, withAdminSession } from "../lib/session";
import { ensureFormatByName } from "../pages/admin/m14_card";
import { アーキタイプを登録する, デッキを登録する } from "../pages/admin/m12_deck_seed";
import { カードに紐づく商品の数, デッキの明細 } from "../db/m14_04_card";
import { 商品を論理削除する } from "../db/f06_12_x";
import { 商品の公開ステータス, 未削除の紐づく商品の数 } from "../db/m14_03";
import { 画面でカードを作る } from "./m14-04";
import { ensureAnalysisAdmin } from "./m12-common";
import { readExistingGoodsChildCategoryId } from "../pages/admin/m03_01_goods_csv";
import { registerGoodsCsv } from "../pages/admin/m03_01_goods_register";
import { openProductEditByCode } from "../pages/admin/m03_23_seed_products";
import { assignCardOnProductEdit } from "../pages/admin/product_card_assign";

export const M1403FG_ADMIN: Account = { loginId: "m1403fg_admin", password: "Passw0rd-FGM1403" };
const FMT = "M1403-FG-FMT";

defineSeed("S-M14-03-FGADM", async ({ browser }) => {
  await ensureAnalysisAdmin(browser, { 名前: "M14-03試験管理者", account: M1403FG_ADMIN, メール: "m1403fg_admin@example.test" });
});

defineSeed("S-M14-03-FGENV", { needs: ["S-M14-04-MASTER"] }, async ({ browser, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await ensureFormatByName(page, { 名日: FMT, 名英: FMT, コード: "", 並び順: "9031" }, seed.シードID, (m) => reportSeedIssue(seed.シードID, m));
  });
  reportSeedIssue(seed.シードID, "本店の日本語ページは試験環境の標準設定をそのまま使った。アーキタイプは、デッキ登録のシードで実行の印つきの名前で登録した。");
});

/** カード名(日)・(英)の検索語（実行の印つき） */
export const FG002語 = () => rc("M1403-FG002-Card");

defineSeed("S-M14-03-FGDECK-002", { needs: ["S-M14-04-MASTER", "S-M14-03-FGENV"] }, async ({ browser, notes, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const 英の正本 = "M1403-FG002-Card";
    const 日 = rc(英の正本), 英 = rc(英の正本);
    const c = await 画面でカードを作る(page, { 日, 英, マナ: "0", 詳細数: 1 }, seed.シードID);
    const アーキタイプ = await アーキタイプを登録する(page, { 名日: "M1403-FG-ARC", 名英: "M1403-FG-ARC", フォーマット: FMT }, issue);
    const デッキID = await デッキを登録する(page, {
      デッキタイプ: "ユーザーデッキ", フォーマット: FMT, アーキタイプ名: アーキタイプ, 公開: "非公開",
      イベント名日: "M1403-FG002-Deck", イベント名英: "M1403-FG002-Deck", 開催日: "2026/01/01 00:00", メイン: [{ 枚数: 1, カード名: 英の正本 }],
    }, issue);
    const 明細 = デッキの明細(デッキID).filter((r) => r.カードID === c.カードID);
    if (明細.length !== 1) throw new Error(`${seed.シードID}: デッキID ${デッキID} に、カードID ${c.カードID} のデッキ明細が1件でない（${明細.length}件）`);
    if (カードに紐づく商品の数(c.カードID) !== 0) throw new Error(`${seed.シードID}: カードID ${c.カードID} に商品が紐づいている`);
    notes.set("〔カードID-M1403-002〕", c.カードID);
    notes.set("〔デッキID-M1403-002〕", デッキID);
    issue(`カード名(日)・(英)は実行の印つき（${日}・${英}）。デッキ名は画面のイベント名の欄に印つきで入れた（${rc("M1403-FG002-Deck")}）。開催日はシード表に無いので 2026/01/01 00:00 にした`);
    issue("デッキ名「M1403-FG002-Deck」の欄は、デッキ登録画面の名前の欄（イベント名）に入れた。デッキ一覧でのデッキIDの確認は、登録後の編集画面のアドレスの番号で代えた");
  });
});

/** IT-M14-03-007 のカード名(日)・(英)の検索語（実行の印つき）。カード名はこの語に -A・-B を付けたもの */
export const FG007語 = () => rc("M1403-FG007");

defineSeed("S-M14-03-FGSTALE-007", { needs: ["S-M14-04-MASTER"] }, async ({ browser, notes, seed }) => {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    // カードIDは登録した順に大きくなる。A、Bの順に1件ずつ登録し、途中でほかのカードを登録しない
    for (const 付 of ["A", "B"]) {
      const 名 = `${FG007語()}-${付}`;
      const c = await 画面でカードを作る(page, { 日: 名, 英: 名, マナ: "0", 詳細数: 1 }, seed.シードID);
      if (カードに紐づく商品の数(c.カードID) !== 0) throw new Error(`${seed.シードID}: カードID ${c.カードID} に商品が紐づいている`);
      notes.set(`〔カードID-M1403-007${付}〕`, c.カードID);
    }
  });
  reportSeedIssue(seed.シードID, `カード名(日)・(英)は実行の印つき（${FG007語()}-A・${FG007語()}-B。検索語は印つきの ${FG007語()}）`);
});

// ---- 003 商品が紐づくカードは一括削除で消えない ----
/** IT-M14-03-003 のカード名(日)・(英)・検索語（実行の印つき） */
export const FG003語 = () => rc("M1403-FG003-Card");

type 商品つきの定め = { シードID: string; キー: string; 語: string; 論理削除: boolean };
/** カードを画面で作り、グッズ商品をCSVで登録してカード指定で紐づける（003・004）。論理削除なら、その商品だけ DB で「廃止」にする（004） */
async function 商品つきのカードを作る(browser: import("@playwright/test").Browser, notes: { set: (k: string, v: string) => void }, d: 商品つきの定め): Promise<void> {
  const issue = (m: string) => reportSeedIssue(d.シードID, m);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const c = await 画面でカードを作る(page, { 日: d.語, 英: d.語, マナ: "0", 詳細数: 1 }, d.シードID);
    if (c.詳細IDs.length !== 1) throw new Error(`${d.シードID}: カードID ${c.カードID} のカード詳細が ${c.詳細IDs.length} 件（1件のはず）`);
    const code = rc(`M1403-FG${d.キー}-P`), 商品名 = rc(`M1403-FG${d.キー}-Product`);
    await registerGoodsCsv(page, {
      what: `${d.シードID} のグッズ商品CSV登録`, fileName: `m1403_fg${d.キー}_goods.csv`, categoryId: await readExistingGoodsChildCategoryId(page),
      lines: [{ code, nameJp: 商品名, nameEn: 商品名, values: { "基準価格": "100", "販売価格": "100", "買取価格": "10", "原価単価": "10", "地域別販売制限": "0", "スマレジ連携フラグ": "0" } }],
      onWarning: (w) => issue(`グッズ商品CSV登録の警告「${w}」`), uploadWaitMs: 120_000,
    });
    const 商品ID = await openProductEditByCode(page, code);
    await assignCardOnProductEdit(page, { productId: 商品ID, cardNameJp: d.語, cardDetailId: c.詳細IDs[0], productNameJp: 商品名, productNameEn: 商品名 }, issue);
    const n = カードに紐づく商品の数(c.カードID);
    if (n !== 1) throw new Error(`${d.シードID}: カードID ${c.カードID} に紐づく商品が ${n} 件（1件のはず）`);
    if (d.論理削除) {
      商品を論理削除する(`${d.シードID}: 商品 ${商品ID} を論理削除済みにする`, 商品ID, code);
      if (商品の公開ステータス(商品ID) !== "3") throw new Error(`${d.シードID}: 商品 ${商品ID} が論理削除済み（廃止）になっていない`);
      if (未削除の紐づく商品の数(c.カードID) !== 0) throw new Error(`${d.シードID}: カードID ${c.カードID} に未削除の商品が紐づいている`);
      issue(`DBで商品〔商品ID-M1403-${d.キー}〕（${商品ID}）の商品公開ステータスを「廃止」（このアプリの商品の論理削除の印）にした（画面の「完全に削除」は物理削除で、論理削除済みの状態は画面で作れないため。実行の印つきの商品だけ）`);
    }
    notes.set(`〔カードID-M1403-${d.キー}〕`, c.カードID);
    notes.set(`〔カード詳細ID-M1403-${d.キー}〕`, c.詳細IDs[0]);
    notes.set(`〔商品ID-M1403-${d.キー}〕`, 商品ID);
    issue(`カード名(日)・(英)は実行の印つき（${d.語}）。商品コード・商品名も印つき（${code}・${商品名}）`);
    issue(`読み替え: このアプリの商品とカード詳細の紐づきは、商品登録編集の「カード指定」で付く商品のカード詳細だけで、「商品サブID」の行は無い。シード表の「商品サブID 6140${d.キー === "003" ? "3003" : "3004"} を DB で設定」は行わず、画面のカード指定で〔商品ID-M1403-${d.キー}〕を〔カード詳細ID-M1403-${d.キー}〕に紐づけた。商品カテゴリの付け替え・割引率は、カード指定の画面の必須項目の扱いに任せた`);
  });
}

defineSeed("S-M14-03-FGPROD-003", { needs: ["S-M14-04-MASTER", "S-M14-03-FGENV"] }, async ({ browser, notes, seed }) => {
  await 商品つきのカードを作る(browser, notes, { シードID: seed.シードID, キー: "003", 語: FG003語(), 論理削除: false });
});

// ---- 004 論理削除済みの商品だけが紐づくカードは一括削除で消える ----
/** IT-M14-03-004 のカード名(日)・(英)・検索語（実行の印つき） */
export const FG004語 = () => rc("M1403-FG004-Card");

defineSeed("S-M14-03-FGPROD-004", { needs: ["S-M14-04-MASTER", "S-M14-03-FGENV"] }, async ({ browser, notes, seed }) => {
  await 商品つきのカードを作る(browser, notes, { シードID: seed.シードID, キー: "004", 語: FG004語(), 論理削除: true });
});
