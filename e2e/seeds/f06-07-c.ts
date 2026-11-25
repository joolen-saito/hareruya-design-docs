/**
 * F06-07 購入履歴詳細 の画面シード（-c。2026-11-16。見送っていた 028・040・043）。正本: cases/F06-07_seed_data.tsv
 *
 * - 注文・会員は seeds/f06-07-b.ts と同じ作り方（フロントの会員登録 → 会員がフロントで注文）。メールアドレスの前半・商品コード・商品名には実行の印を付ける。
 * - 028・043（3商品の注文）: 日本語商品A・English Product B・廃番商品C を、グッズ商品CSV登録で作り（商品名・商品コードは正本の名前に印）、在庫を入庫して承認し、
 *   会員が3商品を1回の注文で買う。廃番商品C は、注文の明細と商品規格との関連だけを DB で外す（E2E が作った注文の明細の行だけ。db/f06_07_c.ts）。
 *   English Product B は英語の商品規格（言語 English）の商品にする。注文時単価（1,000・1,500・500円）は商品の販売価格で入れる。
 *   シード表の固定の注文ID・注文番号・会員ID・商品IDは、画面が振る番号に読み替える（ケースは呼び名で引く）。
 * - 040（QF）: 管理者 qf-f0607-admin・スマレジ連携の成功応答は作らない（全権限の管理者で受注情報編集を操作する。スマレジ連携は環境のまま）。会員・注文は
 *   フロントの会員登録と注文で作り、管理画面で入金済みにする（出荷日は未設定のまま）。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { 明細の商品規格の関連を外す } from "../db/f06_07_c";
import { 注文の受注ID } from "../db/f06_07_k";
import { getSeed } from "../lib/catalog";
import { Notes } from "../lib/notes";
import { rc } from "../lib/run_marker";
import { defineSeed, reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { 商品を作って入庫する } from "../pages/admin/f04_setup";
import { ステータスを変える, 受注を開く } from "../pages/admin/f06_07_order";
import { 本店の店名 } from "../pages/admin/m05_admin_member";
import { 会員が商品を注文する, 会員が注文する } from "../pages/front/m05_front_order";
import { markedMail, 本会員を作る } from "./f06-member";
import { mailOf, passwordOf } from "./f06-07";

/** 3商品の注文の、商品コード・商品名（実行の印つき） */
export const 三商品 = (番号: string) => ({
  A: { コード: rc(`F0607-${番号}-A`), 名前: rc(`日本語商品A-${番号}`), 価格: "1000", 言語: undefined },
  B: { コード: rc(`F0607-${番号}-B`), 名前: rc(`English Product B-${番号}`), 価格: "1500", 言語: "英語" as "英語" | undefined },
  C: { コード: rc(`F0607-${番号}-C`), 名前: rc(`廃番商品C-${番号}`), 価格: "500", 言語: undefined },
});
export const 作った注文: Map<string, { 注文ID: string; 注文番号: string; 商品IDs: Record<"A" | "B" | "C", string> }> = new Map();

function 控える(notes: Notes, seedId: string, 呼び名: string, 値: string): void {
  const s = getSeed(seedId);
  if (Notes.labelsIn(s["状態・属性"] + s.投入方法).includes(呼び名)) notes.set(呼び名, 値);
}

async function 三商品の注文を作る(browser: Browser, seedId: string, 番号: string, notes: Notes, 前半: string): Promise<void> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const メール = markedMail(前半);
  const パスワード = passwordOf(番号);
  const 会員ID = await 本会員を作る(browser, { 姓: "結合", 名: "花子", セイ: "ケツゴウ", メイ: "ハナコ", 前半, パスワード });
  const p = 三商品(番号);
  const made = await 商品を作って入庫する(browser, seedId, (["A", "B", "C"] as const).map((k) => ({
    商品コード: p[k].コード, 商品名: p[k].名前, 価格: p[k].価格, 入庫数: 10, 入庫方法: "在庫編集" as const, 在庫変動理由: "結合テスト用", 言語: p[k].言語,
  })), issue);
  const 注文番号 = await 会員が商品を注文する(browser, { メール, パスワード }, made.map((m) => ({ 商品ID: m.productId, 数量: 1 })), seedId);
  const 注文ID = 注文の受注ID(注文番号);
  明細の商品規格の関連を外す(`${seedId}: 廃番商品Cの明細と商品規格の関連を外す`, 注文ID, p.C.コード, メール);
  作った注文.set(番号, { 注文ID, 注文番号, 商品IDs: { A: made[0].productId, B: made[1].productId, C: made[2].productId } });
  控える(notes, seedId, `〔会員ID-F0607-${番号}〕`, 会員ID);
  控える(notes, seedId, `〔注文ID-F0607-${番号}〕`, 注文ID);
  控える(notes, seedId, `〔注文番号-F0607-${番号}〕`, 注文番号);
  issue(`会員 ${メール} が、日本語商品A（${p.A.名前}・1,000円）・English Product B（${p.B.名前}・英語の規格・1,500円）・廃番商品C（${p.C.名前}・500円）を1回の注文で買った（注文ID ${注文ID}・注文番号 ${注文番号}）。廃番商品C は注文の明細と商品規格との関連を DB で外した（E2E の注文の明細の行だけ）。シード表の固定の注文ID・商品IDは、画面が振った番号に読み替えた。ケースの商品名は、3商品の商品名に実行の印を付けたもの`);
}

defineSeed("S-F06-07-ADM", async ({ seed }) => { reportSeedIssue(seed.シードID, "F06-07 試験管理者は新しく作らず、全権限の管理者（SETUP_ADMIN）で代える（管理者IDは控えない）"); });
defineSeed("S-F06-07-CASE-028", async ({ browser, notes, seed }) => { await 三商品の注文を作る(browser, seed.シードID, "028", notes, "f0607-a-028"); });
defineSeed("S-F06-07-MIXLINK-043", async ({ browser, notes, seed }) => { await 三商品の注文を作る(browser, seed.シードID, "043", notes, "dpf0607-043"); });

// 040: 銀行振込・宅配便・入金済み・出荷日未設定の注文1件
export const QF注文: { 注文ID?: string; 注文番号?: string } = {};
defineSeed("S-F06-07-QF-ADM", async ({ seed }) => { reportSeedIssue(seed.シードID, "管理者 qf-f0607-admin は新しく作らず、全権限の管理者（SETUP_ADMIN）で受注情報編集を操作する"); });
defineSeed("S-F06-07-QF-SMAREGI", async ({ seed }) => { reportSeedIssue(seed.シードID, "スマレジ連携の応答は作れない（外部の環境）。出荷完了に変えるとき、スマレジ連携は環境のまま動く（ケースはスマレジの結果を確かめない）"); });
defineSeed("S-F06-07-QF-ORDER-040", async ({ browser, notes, seed }) => {
  const 前半 = "qf-f0607-001";
  const パスワード = "Passw0rd-QF0607";
  await 本会員を作る(browser, { 姓: "結合", 名: "花子", セイ: "ケツゴウ", メイ: "ハナコ", 前半, パスワード });
  const 注文番号 = await 会員が注文する(browser, { メール: mailOf(前半), パスワード }, seed.シードID);
  const shop = await 本店の店名(browser);
  const 注文ID = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const { 注文ID } = await 受注を開く(page, 注文番号, shop);
    await ステータスを変える(page, 注文ID, "入金済み");
    return 注文ID;
  });
  QF注文.注文ID = 注文ID; QF注文.注文番号 = 注文番号;
  控える(notes, seed.シードID, "〔注文番号-F0607-QF001〕", 注文番号);
  reportSeedIssue(seed.シードID, `会員 ${mailOf(前半)} がフロントで商品1点を注文し（注文番号 ${注文番号}・注文ID ${注文ID}）、管理画面で入金済みにした。商品名・商品コード（QF-F0607-001）・配送方法・支払方法は、手元の販売中の商品1点と、注文の部品の既定のもの（出荷日は未設定）。会員のメールアドレスの前半に実行の印を付けた`);
});
