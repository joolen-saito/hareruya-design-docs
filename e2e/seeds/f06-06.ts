/**
 * F06-06 購入履歴一覧の画面シード。正本: cases/F06-06_seed_data.tsv
 *
 * - 会員: フロントの会員情報登録で登録し、本登録のメールのURLを開いて本会員にする。管理画面の会員検索一覧で会員IDを控える。
 *   メールアドレスの前半に実行の印を付ける（依頼者決定 2026-10-28）。
 * - 注文（SORT・PAGE-11・NONE）: 会員が1件ずつフロントで注文し（E2E が作って入庫した印つきのグッズ商品1点）、管理画面の受注情報編集で「入金済み」へ変更する。注文番号と注文IDを控える。
 *   以前は DB から選んだ既存の販売中の商品（ほかの方の商品。開発環境では商品ID 1962 のカード）を使っていたが、開発環境ではカートの「購入手続きへ」が
 *   お知らせなしでカートへ戻され（購入フローの警告）、注文へ進めなかった（2026-11-13 の IT-F06-06-005・006。2026-11-12 の 023 はカートへの追加が 404）。
 *   正本の外の補い: シード表は配送方法「ゆうパック」・支払方法「銀行振込」を選ぶと定めるが、手元の環境の共通の注文の部品（M05 のフロント注文）は銀行振込以外で
 *   外部の決済画面へ移らない支払方法（代金引換など）を選ぶ。購入履歴一覧に出る項目（注文番号・件数・並び）はこの違いに依らない。
 * - 注文が11件・51件のシード（PAGE-11-004〜006・PAGE-51-007・008）は、1件目だけ画面で作り、残りを DB で写して足す（2026-12-01。db/f06_06_bulk.ts）。
 *   12001件（PAGE-12001-009）は残りを DB の連番で写し、ケースの終わりに写した注文だけを消す。商品・在庫を作る再購入のシード（REPURCHASE・OTHER-CUSTOMER）は、このセッションでは実装しない。
 */
import { Browser, test } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../config/env";
import { Notes } from "../lib/notes";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { OrderEditPage } from "../pages/admin/m05_11_order_edit";
import { 本店の店名 } from "../pages/admin/m05_admin_member";
import { 商品を作って入庫する } from "../pages/admin/f04_setup";
import { resultCustomerId, searchCustomer } from "../pages/admin/f06_customer";
import { 会員が注文する } from "../pages/front/m05_front_order";
import { registerFrontMember } from "../pages/front/member_entry";
import { getSeed } from "../lib/catalog";
import { registerRestore } from "../lib/shared_restore";
import { 注文を写して足す, 注文を連番で写して足す, 大量の注文の目印, 目印の注文の件数, 写した注文を消す } from "../db/f06_06_bulk";

export const mailOf = (前半: string): string => `${rc(前半)}@example.test`;

async function 会員を作る(browser: Browser, メール: string, パスワード: string): Promise<string> {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    await registerFrontMember(await context.newPage(), { 姓: "試験会員", 名: "購入履歴", セイ: "シケンカイイン", メイ: "コウニュウリレキ", メール, パスワード });
  } finally { await context.close(); }
  const id = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    await searchCustomer(page, メール);
    return resultCustomerId(page, メール);
  });
  if (!id) throw new Error(`登録した会員 ${メール} を会員一覧で探せない`);
  return id;
}

/** 注文に使う商品（この実行で1度だけ作る印つきのグッズ商品。SORT 3件×2・PAGE-11 11件×3 の注文に足りる在庫を入れる） */
let 注文の商品: Promise<string> | null = null;
function 注文の商品ID(browser: Browser, seedId: string): Promise<string> {
  if (!注文の商品) {
    注文の商品 = 商品を作って入庫する(browser, seedId, [{ 商品コード: rc("F0606-HIST-ITEM"), 商品名: rc("F06-06購入履歴試験商品"), 価格: "1000", 入庫数: 200, 入庫方法: "在庫編集" }],
      (m) => reportSeedIssue(seedId, m)).then((made) => made[0].productId);
    注文の商品.catch(() => { 注文の商品 = null; });
  }
  return 注文の商品;
}

/** 注文を n 件、1件ずつ作る。それぞれ管理画面で入金済みへ変更する。(注文番号, 注文ID) を作った順に返す */
async function 注文を作る(browser: Browser, メール: string, パスワード: string, n: number, what: string): Promise<{ 番号: string; ID: string }[]> {
  const shop = await 本店の店名(browser);
  const 商品ID = await 注文の商品ID(browser, what);
  reportSeedIssue(what, `注文の商品は、既存の販売中の商品（ほかの方の商品）でなく、E2E が作って入庫した印つきのグッズ商品（商品ID ${商品ID}）にした`);
  const out: { 番号: string; ID: string }[] = [];
  for (let i = 1; i <= n; i++) {
    const 番号 = await 会員が注文する(browser, { メール, パスワード }, `${what}の${i}件目`, { 商品ID });
    const ID = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      const p = new OrderEditPage(page);
      await p.openByOrderNo(番号, shop);
      const id = /\/order\/(\d+)\/edit/.exec(page.url())?.[1] ?? "";
      await p.ステータスを選ぶ("入金済み");
      await p.ステータスを変更する(() => undefined);
      return id;
    });
    out.push({ 番号, ID });
  }
  return out;
}

/** シード表が「控える」と書いた呼び名だけ控える */
function 控える(notes: Notes, seedId: string, 呼び名: string, 値: string): void {
  const s = getSeed(seedId);
  if (Notes.labelsIn(s["状態・属性"] + s.投入方法).includes(呼び名)) notes.set(呼び名, 値);
}

function 履歴のシード(seedId: string, 番号: string, 前半: string, パスワード: string, 件数: number, 呼び名: (i: number) => { 番号: string; ID: string }): void {
  defineSeed(seedId, async ({ browser, notes }) => {
    const メール = mailOf(前半);
    notes.set(`〔会員ID-F0606-${番号}〕`, await 会員を作る(browser, メール, パスワード));
    let orders: { 番号: string; ID: string }[];
    if (件数 <= 3) {
      orders = await 注文を作る(browser, メール, パスワード, 件数, seedId);
    } else {
      // 2026-12-01（依頼者の方針「E2E のコードからの DB 直接書き込みは実装してよい」）: 11件・51件を画面で1件ずつ作ると 11件で38分を超えて時間切れになった。
      // 1件目だけ画面で作り（入金済みまで）、残りは1件目を DB で写して足す（db/f06_06_bulk.ts）。1件目が注文ID最小で、写した順に大きくなる
      try { test.info().setTimeout(Math.max(test.info().timeout, 1_200_000)); } catch { /* テストの外では変えない */ }
      const [基] = await 注文を作る(browser, メール, パスワード, 1, seedId);
      orders = [基, ...注文を写して足す(基.ID, 基.番号, 件数 - 1)];
      reportSeedIssue(seedId, `シード作成時の問題（読み替え）: 注文 ${件数} 件のうち1件目（注文番号 ${基.番号}）だけを画面で作って入金済みにし、残りの ${件数 - 1} 件は1件目の注文（受注・配送先・明細）をDBで写して足した。`
        + `写した注文の注文番号は画面が振れないので、1件目の注文番号に「-02」などの連番を付けた値（${orders[1].番号} など）。どれも入金済みのEC注文で、注文IDは作った順に大きい`);
    }
    orders.forEach((o, i) => {
      const n = 呼び名(i);
      控える(notes, seedId, n.番号, o.番号);
      控える(notes, seedId, n.ID, o.ID);
    });
  });
}

const abc = ["A", "B", "C"];
履歴のシード("S-F06-06-SORT-003", "003", "sort-f0606-003", "Pw-F0606-003!", 3, (i) => ({ 番号: `〔注文番号-F0606-003${abc[i]}〕`, ID: `〔注文ID-F0606-003${abc[i]}〕` }));
履歴のシード("S-F06-06-SORT-023", "023", "sort-f0606-023", "Pw-F0606-023!", 3, (i) => ({ 番号: `〔注文番号-F0606-023${abc[i]}〕`, ID: `〔注文ID-F0606-023${abc[i]}〕` }));
for (const n of ["004", "005", "006"]) {
  履歴のシード(`S-F06-06-PAGE-11-${n}`, n, `page11-f0606-${n}`, `Pw-F0606-${n}!`, 11, (i) => {
    const k = String(i + 1).padStart(2, "0");
    return { 番号: `〔注文番号-F0606-${n}-${k}〕`, ID: `〔注文ID-F0606-${n}-${k}〕` };
  });
}
// 注文51件の会員（PAGE-11 と同じ作り方で51件。1件ずつ購入して入金済みにする）
for (const n of ["007", "008"]) {
  履歴のシード(`S-F06-06-PAGE-51-${n}`, n, `page51-f0606-${n}`, `Pw-F0606-${n}!`, 51, (i) => {
    const k = String(i + 1).padStart(2, "0");
    return { 番号: `〔注文番号-F0606-${n}-${k}〕`, ID: `〔注文ID-F0606-${n}-${k}〕` };
  });
}
// 注文12001件の会員（009。2026-12-01）: 1件目を画面で作って入金済みにし、残り12000件を DB の連番で写して足す。ケースの終わりに写した注文だけを消す
defineSeed("S-F06-06-PAGE-12001-009", async ({ browser, seed }) => {
  try { test.info().setTimeout(Math.max(test.info().timeout, 1_800_000)); } catch { /* テストの外では変えない */ }
  const メール = mailOf("page12001-f0606-009");
  const 会員ID = await 会員を作る(browser, メール, "Pw-F0606-009!");
  const [基] = await 注文を作る(browser, メール, "Pw-F0606-009!", 1, seed.シードID);
  const 目印 = 大量の注文の目印("009");
  registerRestore(`F06-06 009 の写した注文12000件（目印 ${目印}）`, { 目印, 基の注文番号: 基.番号 },
    async () => { if (目印の注文の件数(目印) > 0) 写した注文を消す(目印, 12_000); },
    async () => 目印の注文の件数(目印) === 0);
  const n = 注文を連番で写して足す(基.ID, 12_000, 目印);
  reportSeedIssue(seed.シードID, `シード作成時の問題（読み替え）: 会員（会員ID ${会員ID}。シード表の 606180001 は画面が振った値に読み替えた）はフロントの会員登録で作り、`
    + `注文1件目（注文番号 ${基.番号}）を画面で作って入金済みにし、残りの ${n} 件はDBで1件目の注文（受注・配送先・明細）を連番で写して足した（合計12001件。シード表の注文ID・注文番号 PAGE12001-… は11文字までの注文番号に入らないので「Q＋連番＋実行の印」の値）。`
    + "写した注文はケースの終わりに消す");
});

defineSeed("S-F06-06-NONE-018", async ({ browser, notes }) => {
  notes.set("〔会員ID-F0606-018〕", await 会員を作る(browser, mailOf("none-f0606-018"), "Pw-F0606-018!"));
});
