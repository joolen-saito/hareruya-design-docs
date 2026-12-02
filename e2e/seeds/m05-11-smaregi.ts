/**
 * M05-11 受注情報編集のスマレジ取引の受注（006・007・032・140）のシード（2026-12-01）。正本: cases/M05-11_seed_data.tsv
 *
 * シード表は「DBシードでスマレジ取引・受注・店頭受取注文番号・スマレジ受信履歴を関連付けて登録する」。依頼者の方針（2026-12-01
 * 「E2E のコードからの DB 直接書き込みは実装してよい」・lib/db_write.ts 経由・実行の印つきの行だけ）に従い、次のように作る:
 * - 受注は、E2E が作った商品（商品コードに実行の印）を試験会員がフロントで注文して作る（画面）。
 * - スマレジ取引ID（印つき）は、統合受注（SMG）にあたる受注へ DB で書き足す（スマレジの取引通知は開発環境から送れない）。
 * - EC受注時注文番号・店頭受取注文番号の受注は、同じ会員の別の受注を作り、移行先受注ID（next_order_id）に統合受注の受注IDを DB で書く。
 *   アプリは「移行先受注IDが統合受注を指す受注の注文番号」を、統合受注の注文番号の後ろの括弧内に並べる（OrderRepository::applyOtcSmaregiLinkedDisplayData）。
 * - スマレジ受信履歴は、統合受注を受注情報編集で1回登録してできた手動変更履歴の登録経路を、DB で smaregi（更新者なし）にする。
 * - 受注番号（SMG-1001・EC-1001・PICK-1001・PICK-1002・M0511-140-SMG・M0511-140-EC）は、注文番号の欄が11文字までで実行の印を付けられないので、
 *   画面が振った注文番号に読み替える（シード表に呼び名が無いので notes に控えず、このファイルの変数で渡す）。
 * - 受注ID（205119002・205110140）は使わない（画面が振った番号）。
 */
import { Browser } from "@playwright/test";
import { 受注ID, 受注を整える } from "../db/m05_01_order_write";
import { 手動変更履歴をスマレジ受信にする } from "../db/m05_11_smaregi";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { OrderEditPage } from "../pages/admin/m05_11_order_edit";
import { 会員が注文する, 会員を用意する } from "../pages/front/m05_11_order";
import { defineSeed } from "./current_seed";
import { M0511_ADMIN_A, 店舗Aの店名, 試験会員 } from "./m05-11";
import { 商品IDの控え, 商品を用意する } from "./m05-11-f";

export type スマレジの受注 = { 統合: string; EC: string; 店頭受取: string[]; 取引ID: string };
const 作った = new Map<string, スマレジの受注>();
export function スマレジの受注(seedId: "S-M05-11-SMAREGI-READ" | "S-M05-11-HISTSM-140"): スマレジの受注 {
  const r = 作った.get(seedId);
  if (!r) throw new Error(`${seedId} がまだ受注を作っていない`);
  return r;
}

async function 作る(browser: Browser, seedId: string, s: { 番号: string; 店頭受取の数: number; 取引ID: string; スマレジ受信履歴: boolean }): Promise<void> {
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const code = `SMG-ITM-${s.番号}`;
  await 商品を用意する(browser, seedId, [{ code, name: `スマレジ取引確認商品${s.番号}`, 入庫: [{ 数量: 20, 仕入単価: "100" }] }]);
  const m = 試験会員(`m0511-smg-${s.番号}`);
  await 会員を用意する(browser, m);
  const 注文 = async () => (await 会員が注文する(browser, m, [{ 商品ID: 商品IDの控え(code), 数量: 1 }], seedId)).注文番号;
  // 先に注文した受注ほど受注IDが小さい（括弧内は受注IDの順）。EC受注時注文番号 → 店頭受取注文番号 → 統合受注（スマレジ取引）の順に作る
  const EC = await 注文();
  const 店頭受取: string[] = [];
  for (let i = 0; i < s.店頭受取の数; i++) 店頭受取.push(await 注文());
  const 統合 = await 注文();
  const 統合ID = 受注ID(統合);
  受注を整える(統合ID, { スマレジ取引ID: s.取引ID });
  for (const no of [EC, ...店頭受取]) 受注を整える(受注ID(no), { 引渡し後の受注ID: 統合ID });
  // 統合受注を受注情報編集で1回登録する（手動変更履歴が1件できる）
  const shop = await 店舗Aの店名(browser);
  await withAdminSession(browser, M0511_ADMIN_A, async (page) => {
    const p = new OrderEditPage(page);
    await p.openByOrderNo(統合, shop);
    await p.受注情報を登録する(() => undefined);
  });
  if (s.スマレジ受信履歴) {
    const n = 手動変更履歴をスマレジ受信にする(統合ID);
    if (n !== 1) throw new Error(`${seedId}: 統合受注 ${統合} の手動変更履歴が ${n} 件（1件をスマレジ受信の履歴にする）`);
  }
  作った.set(seedId, { 統合, EC, 店頭受取, 取引ID: s.取引ID });
  issue(`受注は試験会員（${m.メール}）がフロントで注文して作った（商品コードは実行の印つきの ${rc(code)}）。受注番号は画面が振った番号に読み替えた（注文番号の欄は11文字までで、印つきの固定の番号は入らない）: `
    + `統合受注（スマレジ取引）${統合}・EC受注時注文番号 ${EC}${店頭受取.length ? `・店頭受取注文番号 ${店頭受取.join("・")}` : ""}`);
  issue(`スマレジ取引ID「${s.取引ID}」（実行の印つき）を統合受注へDBで書き足し、EC受注時・店頭受取の受注の移行先受注IDに統合受注の受注ID ${統合ID} をDBで書いた（スマレジの取引通知は開発環境から送れない）`);
  issue(s.スマレジ受信履歴
    ? "統合受注を受注情報編集で1回登録し、できた手動変更履歴の登録経路をDBでスマレジ受信（更新者なし）にした（スマレジ受信履歴1件）"
    : "統合受注を受注情報編集で1回登録した（手動変更履歴1件）");
}

defineSeed("S-M05-11-SMAREGI-READ", { needs: ["S-M05-11-ENV", "S-M05-11-ADM-A"] }, async ({ browser, seed }) => {
  await 作る(browser, seed.シードID, { 番号: "006", 店頭受取の数: 2, 取引ID: rc("TRX-M0511-01"), スマレジ受信履歴: true });
});

defineSeed("S-M05-11-HISTSM-140", { needs: ["S-M05-11-ENV", "S-M05-11-ADM-A"] }, async ({ browser, seed }) => {
  await 作る(browser, seed.シードID, { 番号: "140", 店頭受取の数: 0, 取引ID: rc("TRX-M0511-140"), スマレジ受信履歴: false });
});
