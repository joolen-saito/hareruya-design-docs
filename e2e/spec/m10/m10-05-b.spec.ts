/**
 * M10-05 送料無料条件の組合せ（注文を確定して受注の送料を確かめる）006〜014。正本: cases/M10-05_test_cases.tsv
 * 共有の設定（本店の店舗基本設定・宅配便の都道府県別送料）はシードが控えて書き換え、ケースの終わりに基盤が戻す（seeds/m10-05-b.ts）。一人で流す回だけで流す。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { adminUrl, loginAdmin } from "../../lib/session";
import { お届け先の配送料 } from "../../db/m10_05_order";
import { frontLogin } from "../../pages/admin/m04_19_order_shortage";
import { OrderItemsEdit, メールで受注を開く } from "../../pages/admin/m05_11_order_edit";
import { カートに入れる, 確定する } from "../../pages/front/m05_11_order";
import { M1005L_ADMIN } from "../../seeds/m10-05";
import { 使う配送方法, 組合せの会員の, 組合せの店名 } from "../../seeds/m10-05-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };

// シードが共有の送料表（開発環境は 564 行）を書き換え、ケースの終わりに戻す。書き換え・戻し・会員と商品の準備で10分の制限を超えた
// （2026-12-03 の 006・007 が600秒で時間切れ）。シードの前に制限を30分にする（beforeEach はケースの事前準備より先に動く。M07-11 と同じ書き方）
test.beforeEach(async ({}, testInfo) => { testInfo.setTimeout(Math.max(testInfo.timeout, 1_800_000)); });

/** 管理画面を開き、ログイン画面に移されたとき（セッションが切れたとき）だけログインし直す。
 * ログイン済みのまま loginAdmin を呼ぶとログイン画面が出ず、ログインIDの欄を60秒待って止まった（2026-12-03 の 008〜011） */
async function 管理画面にログイン済みにする(page: import("@playwright/test").Page): Promise<void> {
  await page.goto(adminUrl("/"), { timeout: 60_000 });
  await page.waitForLoadState("load");
  if (/\/login/.test(new URL(page.url()).pathname)) {
    note("管理画面のセッションが切れていたので、事前準備①の管理者でログインし直した");
    await loginAdmin(page, M1005L_ADMIN);
  }
}

function 注文の送料(番号: string, 期待: number) {
  return async ({ page, notes, step, expected }: CaseCtx): Promise<void> => {
    const m = 組合せの会員の(番号);
    const 商品ID = notes.get(`〔商品ID-M1005-${番号}〕`);
    await loginAdmin(page, M1005L_ADMIN); // 事前準備①（管理画面にログイン済み）
    let 受注ID = "";
    let 画面の送料 = "";
    let 配送料: { お届け先ID: string; 配送料: number }[] = [];
    await step(1, async () => { await frontLogin(page, m); });
    await step(2, async () => { await カートに入れる(page, 商品ID, 4, `IT-M10-05-${番号}: 商品Aを数量4でカートに入れる`); });
    await step(3, async () => {
      const 宅配便 = 使う配送方法(); // 宅配便（この環境に無ければ、シードで送料表を書き換えたゆうパック）
      const r = await 確定する(page, 宅配便, `IT-M10-05-${番号}: 注文`, ["銀行振込"]);
      note(`ご注文手続きで選んだ配送方法「${r.配送方法}」・お支払方法「${r.支払方法}」。ご注文番号 ${r.注文番号}`);
      if (r.配送方法 !== 宅配便) throw new Error(`ご注文手続きの配送方法に「${宅配便}」が無く、「${r.配送方法}」が選ばれた（正本の手順どおりに注文できない）`);
    });
    await step(4, async () => {
      await 管理画面にログイン済みにする(page); // 事前準備①でログイン済み（フロントの操作の間に切れていればログインし直す）
      受注ID = (await メールで受注を開く(page, m.メール, 組合せの店名(番号), `IT-M10-05-${番号}`)).受注ID;
    });
    await step(5, async () => {
      const 欄 = new OrderItemsEdit(page).送料の欄;
      await 欄.scrollIntoViewIfNeeded();
      画面の送料 = (await 欄.inputValue()).trim();
    });
    await step(6, async () => { 配送料 = お届け先の配送料(受注ID); });
    await expected(async () => {
      expect.soft(Number(画面の送料.replace(/,/g, "")), `受注情報編集画面の送料の欄（${画面の送料}）`).toBe(期待);
      expect.soft(配送料.length, "受注のお届け先の件数").toBe(1);
      expect.soft(配送料[0]?.配送料, "データベースの受注のお届け先の配送料").toBe(期待);
    });
  };
}

caseTest("IT-M10-05-006", 注文の送料("006", 800));
caseTest("IT-M10-05-007", 注文の送料("007", 800));
caseTest("IT-M10-05-008", 注文の送料("008", 0));
caseTest("IT-M10-05-009", 注文の送料("009", 800));
caseTest("IT-M10-05-010", 注文の送料("010", 800));
caseTest("IT-M10-05-011", 注文の送料("011", 0));
caseTest("IT-M10-05-012", 注文の送料("012", 0));
caseTest("IT-M10-05-013", 注文の送料("013", 0));
caseTest("IT-M10-05-014", 注文の送料("014", 0));
