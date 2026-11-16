/**
 * M05-11 受注情報編集のシード（-r: 削除済み担当者の欠品）。正本: cases/M05-11_seed_data.tsv
 *
 * S-M05-11-DELETED-READ（投入方法はDBシード）を画面で作る（依頼者の方針 2026-11-10: 画面で作れるものは画面で）:
 * - 印つきの商品を会員が数量2で注文し（seeds/m05-11-f.ts の型）、
 * - メンバー管理で表示名「削除済担当者」の管理者（ログインIDは実行の印つき）を登録し、その管理者でログインして受注情報編集画面で欠品数量1を登録し（欠品担当者＝その管理者）、
 * - メンバー管理でその管理者を削除する。
 * シードでの解釈: 受注番号 M0511-DELETED・受注ID・担当者ID は画面が振る値で代える（ケースは振られた注文番号の受注を開く）。
 */
import { SETUP_ADMIN } from "../config/env";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { Account, withAdminSession } from "../lib/session";
import { createMember } from "../pages/admin/member";
import { OrderEditPage, 明細行 } from "../pages/admin/m05_11_order_edit";
import { メンバーを削除する } from "../pages/admin/m05_20_standby";
import { expect } from "@playwright/test";
import { 商品注文のシード } from "./m05-11-f";
import { 店舗Aの店名 } from "./m05-11";

/** S-M05-11-DELETED-READ の受注（画面が振った注文番号）と欠品の商品コード。シードの中で決まる */
export const 削除済担当者の受注 = { 注文番号: "", 商品コード: "M0511-DELETED-ITM" };
export const 削除済担当者の名前 = "削除済担当者";

商品注文のシード("S-M05-11-DELETED-READ", {
  番号: "DELETED", メール前半: "m0511-deleted", 商品: [{ code: "M0511-DELETED-ITM", name: "欠品担当確認商品", 入庫: [{ 数量: 10, 仕入単価: "100" }] }],
  注文: [{ code: "M0511-DELETED-ITM", 数量: 2 }], 注文番号をnotesに控える: false,
  最後に: async (browser, seedId, { 注文番号 }) => {
    const shop = await 店舗Aの店名(browser);
    const mark = RUN_MARK.toLowerCase();
    const account: Account = { loginId: `m0511del${mark}`, password: "Passw0rd!M0511Del" };
    const 管理者ID = await withAdminSession(browser, SETUP_ADMIN, (page) => createMember(page, {
      名前: 削除済担当者の名前, 所属店舗: shop, ログインID: account.loginId, メールアドレス: `m0511del-${mark}@example.test`, パスワード: account.password,
      権限: "システム管理者", デフォルト検索表示店舗: shop, 編集可能店舗: [shop],
    }));
    const code = rc(削除済担当者の受注.商品コード);
    await withAdminSession(browser, account, async (page) => {
      const p = new OrderEditPage(page);
      await p.openByOrderNo(注文番号, shop);
      await 明細行(page, code).locator("button.btn-stockout").click({ timeout: 20_000 });
      const box = 明細行(page, code).locator('input[name$="[stockout]"]');
      await expect(box, "欠品数量の入力欄").toBeVisible();
      await box.fill("1");
      await p.受注情報を登録する((m) => reportSeedIssue(seedId, `欠品登録のダイアログを受け入れた: ${m}`));
    });
    await withAdminSession(browser, SETUP_ADMIN, (page) => メンバーを削除する(page, 管理者ID));
    削除済担当者の受注.注文番号 = 注文番号;
    reportSeedIssue(seedId, `受注（注文番号 ${注文番号}。正本の M0511-DELETED の代わり）に、メンバー管理で登録した「${削除済担当者の名前}」（管理者ID ${管理者ID}・ログインID ${account.loginId}）でログインして欠品数量1を登録し、その管理者をメンバー管理で削除した（DBでは作っていない）`);
  },
});
