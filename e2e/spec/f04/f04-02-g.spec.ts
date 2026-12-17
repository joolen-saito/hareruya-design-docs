/**
 * F04-02 ご注文方法指定の続き（-g）。見直しで書けるようになったケース（共有の設定は書き換えず、成り立っていることをシードがDBの参照で確かめる）。
 * 正本: cases/F04-02_test_cases.tsv。シードでの解釈は seeds/f04-02-g.ts。
 */
import { test, Page } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import {
  カートの商品の数, 会員の保有ポイント, 受注の配送先, 受注の注文者住所3, 受注の配送方法名, 受注の保存金額,
} from "../../db/f04_02";
import { frontLogin } from "../../pages/admin/m04_19_order_shortage";
import {
  支払方法の入力, 支払方法を選ぶ, 再読み込みする, 注文するを押す, 確定チェックを選ぶ, 選択肢の名前, 配送方法の入力, 配送方法を選ぶ,
} from "../../pages/front/f04_02_choice";
import { ShoppingPointArea } from "../../pages/front/f04_02_point";
import { ShoppingPage } from "../../pages/front/f04_shopping";
import { 同梱の状態の } from "../../seeds/f04-02-e";
import { G状態の } from "../../seeds/f04-02-g";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const login = async (page: Page, seedId: string) => { await frontLogin(page, G状態の(seedId).会員); };
const 六種類 = ["コンビニ決済", "クレジットカード決済", "郵便振替", "銀行振込", "店頭支払", "代金引換"];
const 並べる = (a: string[]) => [...a].sort();

// ---------------------------------------------------------------- 011 海外住所の注文確定
caseTest("IT-F04-02-011", async ({ page, notes, step, expected }) => {
  const seed = "S-F04-02-OVERSEAS-011";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  const 受注ID = notes.get("〔受注ID-F0402-011〕");
  let 注文者住所3 = ""; let 配送先住所3 = "";
  await step(1, async () => { await sp.買い物かごから開く(); });
  await step(2, async () => { await 確定チェックを選ぶ(page); });
  await step(3, async () => { await 注文するを押す(page); });
  await step(4, async () => { 注文者住所3 = 受注の注文者住所3(受注ID); 配送先住所3 = 受注の配送先(受注ID).住所3; });
  await expected(async () => {
    expect.soft(注文者住所3, "確定した受注の注文者情報の住所3").toBe("Suite 402");
    expect.soft(配送先住所3, "確定した受注の配送先情報の住所3").toBe("Dock 7");
  });
});

// ---------------------------------------------------------------- 支店（TC大阪）
caseTest("IT-F04-02-013", async ({ page, step, expected }) => {
  const seed = "S-F04-02-BRANCH-013";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  await step(1, async () => { await sp.買い物かごから開く(G状態の(seed).店舗ページ); });
  await expected(async () => {
    await expect.soft(sp.お届け先の欄, "お届け先欄が表示されない").toBeHidden();
    await expect.soft(sp.新しいお届け先を登録するボタン.filter({ visible: true }), "配送先の新規登録の操作が表示されない").toHaveCount(0);
    await expect.soft(sp.お届け先情報を変更するボタン.filter({ visible: true }), "配送先の変更の操作が表示されない").toHaveCount(0);
  });
});

caseTest("IT-F04-02-023", async ({ page, step, expected }) => {
  const seed = "S-F04-02-BRANCH-023";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  let 配送方法: string[] = [];
  await step(1, async () => { await sp.買い物かごから開く(G状態の(seed).店舗ページ); });
  await step(2, async () => { await expect(sp.配送方法の欄, "配送方法指定欄").toBeVisible({ timeout: 30_000 }); 配送方法 = await sp.配送方法の名前(); });
  await expected(async () => {
    expect.soft(配送方法, "配送方法指定欄の選択肢（店舗受取だけ）").toEqual(["店舗受取"]);
    await expect.soft(page.locator('select[name$="[shipping_delivery_date]"]').filter({ visible: true }), "配送希望日時指定が表示されない").toHaveCount(0);
    await expect.soft(page.locator('select[name$="[DeliveryTime]"]').filter({ visible: true }), "お届け時間が表示されない").toHaveCount(0);
  });
});

caseTest("IT-F04-02-047", async ({ page, step, expected }) => {
  const seed = "S-F04-02-BRANCH-047";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  let 支払: string[] = [];
  await step(1, async () => { await sp.買い物かごから開く(G状態の(seed).店舗ページ); });
  await step(2, async () => { 支払 = await 選択肢の名前(page, 支払方法の入力); });
  await expected(async () => {
    expect(支払, "支払方法の選択肢（店頭支払だけ）").toEqual(["店頭支払"]);
  });
});

caseTest("IT-F04-02-137", async ({ page, step, expected }) => {
  const seed = "S-F04-02-CBBRANCHRNG-137";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  let 支払: string[] = []; let 欄の文 = ""; let ポイント欄 = 0;
  await step(1, async () => { await sp.買い物かごから開く(G状態の(seed).店舗ページ); });
  await step(2, async () => {
    支払 = await 選択肢の名前(page, 支払方法の入力);
    欄の文 = ((await page.locator("section:has(input[name='_shopping_order[Payment]'])").first().innerText({ timeout: 20_000 })) ?? "").replace(/\s+/g, " ");
    ポイント欄 = await page.locator("[data-js-point-interaction]").filter({ visible: true }).count();
  });
  await expected(async () => {
    expect.soft(支払, "支払方法の選択肢（店頭支払だけ）").toEqual(["店頭支払"]);
    expect.soft(欄の文.includes("ポイント残高"), "お支払い方法欄に「ポイント残高」が表示される").toBe(false);
    expect.soft(欄の文.includes("ポイント使用"), "お支払い方法欄に「ポイント使用」が表示される").toBe(false);
    expect.soft(欄の文.includes("使用ポイント"), "お支払い方法欄に「使用ポイント」が表示される").toBe(false);
    expect.soft(ポイント欄, "ポイントの欄の表示数").toBe(0);
  });
});

// ---------------------------------------------------------------- 配送方法
caseTest("IT-F04-02-024", async ({ page, step, expected }) => {
  const seed = "S-F04-02-OVERSEAS-024";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  let 配送方法: string[] = [];
  await step(1, async () => { await sp.買い物かごから開く(); });
  await step(2, async () => { await expect(sp.配送方法の欄, "配送方法指定欄").toBeVisible({ timeout: 30_000 }); 配送方法 = await sp.配送方法の名前(); });
  await expected(async () => {
    expect.soft(並べる(配送方法), "配送方法の選択肢（EMS と Small packet だけ）").toEqual(["EMS", "Small packet"]);
  });
});

caseTest("IT-F04-02-039", async ({ page, notes, step, expected }) => {
  const seed = "S-F04-02-AUTO-ADDRESS-039";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  const 受注ID = notes.get("〔受注ID-F0402-039〕");
  let 切替前 = ""; let 配送方法 = "";
  await step(1, async () => { await sp.買い物かごから開く(); 切替前 = 受注の配送方法名(受注ID); });
  await step(2, async () => { await sp.お届け先を選ぶ("国内住所"); });
  await step(3, async () => { 配送方法 = 受注の配送方法名(受注ID); });
  await expected(async () => {
    expect.soft(切替前, "国内住所へ変える前に選んでいた配送方法").toBe("EMS");
    expect.soft(配送方法, "国内住所を選んだあとの受注の配送方法（選択可能な先頭のゆうパック）").toBe("ゆうパック");
  });
});

caseTest("IT-F04-02-082", async ({ page, step, expected }) => {
  const seed = "S-F04-02-PICKUP-HIDE-082";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  const 見える = { 店頭受取: true, スムーズ店頭受取: true };
  await step(1, async () => { await sp.買い物かごから開く(); });
  await step(2, async () => { await expect(sp.お届け先の欄, "お届け先欄が表示されている").toBeVisible({ timeout: 30_000 }); });
  await step(3, async () => { await 配送方法を選ぶ(page, "店頭受取"); });
  await step(4, async () => { await 再読み込みする(page); 見える.店頭受取 = await sp.お届け先の欄.isVisible(); });
  await step(5, async () => { await 配送方法を選ぶ(page, "スムーズ店頭受取"); });
  await step(6, async () => { await 再読み込みする(page); 見える.スムーズ店頭受取 = await sp.お届け先の欄.isVisible(); });
  await expected(async () => {
    expect.soft(見える.店頭受取, "配送方法が店頭受取のとき、お届け先欄が表示される").toBe(false);
    expect.soft(見える.スムーズ店頭受取, "配送方法がスムーズ店頭受取のとき、お届け先欄が表示される").toBe(false);
  });
});

caseTest("IT-F04-02-086", async ({ page, step, expected }) => {
  const seed = "S-F04-02-SAMEDAY-HIDE-086";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  const 当日 = (p: Page) => p.locator('input[name="_shopping_order[pickup_today]"]').first().isVisible();
  const 見える = { ゆうパケット: true, ゆうパック: true };
  await step(1, async () => { await sp.買い物かごから開く(); });
  await step(2, async () => { 見える.ゆうパケット = await 当日(page); });
  await step(3, async () => { await 配送方法を選ぶ(page, "ゆうパック"); });
  await step(4, async () => { await 再読み込みする(page); 見える.ゆうパック = await 当日(page); });
  await expected(async () => {
    expect.soft(見える.ゆうパケット, "配送方法がゆうパケットのとき、当日中に受け取りますチェックボックスが表示される").toBe(false);
    expect.soft(見える.ゆうパック, "配送方法がゆうパックのとき、当日中に受け取りますチェックボックスが表示される").toBe(false);
  });
});

// ---------------------------------------------------------------- 支払方法の選択肢
caseTest("IT-F04-02-048", async ({ page, step, expected }) => {
  const seed = "S-F04-02-EC-048";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  let 支払: string[] = [];
  await step(1, async () => { await sp.買い物かごから開く(); });
  await step(2, async () => { 支払 = await 選択肢の名前(page, 支払方法の入力); });
  await expected(async () => {
    expect.soft(並べる(支払), "支払方法の選択肢（6種類）").toEqual(並べる(六種類));
  });
});

caseTest("IT-F04-02-133", async ({ page, step, expected }) => {
  const seed = "S-F04-02-CBPAYIN-133";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  const pt = new ShoppingPointArea(page);
  let 支払: string[] = [];
  await step(1, async () => { await sp.買い物かごから開く(); });
  await step(2, async () => { await 配送方法を選ぶ(page, "ゆうパック"); });
  await step(3, async () => { await pt.選ぶ("ためる"); });
  await step(4, async () => { await 再読み込みする(page); 支払 = await 選択肢の名前(page, 支払方法の入力); });
  await expected(async () => {
    expect.soft(並べる(支払), "お支払い方法の選択肢（6種類）").toEqual(並べる(六種類));
  });
});

/** 同梱を選んだあとの支払方法が、郵便振替と銀行振込の2つだけになることを確かめる（085・138） */
function 同梱の支払(seedId: string, ポイントをためる: boolean) {
  return async ({ page, step, expected }: CaseCtx) => {
    await frontLogin(page, 同梱の状態の(seedId).会員);
    const sp = new ShoppingPage(page);
    const pt = new ShoppingPointArea(page);
    let 支払: string[] = [];
    await step(1, async () => { await sp.買い物かごから開く(); });
    await step(2, async () => { await 配送方法を選ぶ(page, "同梱"); });
    if (ポイントをためる) await step(3, async () => { await pt.選ぶ("ためる"); });
    await step(ポイントをためる ? 4 : 3, async () => { await 再読み込みする(page); 支払 = await 選択肢の名前(page, 支払方法の入力); });
    await expected(async () => {
      expect.soft(並べる(支払), "お支払い方法の選択肢（郵便振替と銀行振込の2つだけ）").toEqual(並べる(["郵便振替", "銀行振込"]));
    });
  };
}
caseTest("IT-F04-02-085", 同梱の支払("S-F04-02-BUNDLE-PAY-085", false));
caseTest("IT-F04-02-138", 同梱の支払("S-F04-02-CBBUNDLEIN-138", true));

// ---------------------------------------------------------------- 支払方法の変更の保存
caseTest("IT-F04-02-060", async ({ page, notes, step, expected }) => {
  const seed = "S-F04-02-EC-060";
  await login(page, seed);
  const sp = new ShoppingPage(page);
  const 受注ID = notes.get("〔受注ID-F0402-060〕");
  let 保存 = { 支払方法: "", 手数料: "" };
  await step(1, async () => { await sp.買い物かごから開く(); });
  await step(2, async () => { await 支払方法を選ぶ(page, "銀行振込"); await 支払方法を選ぶ(page, "郵便振替"); });
  await step(3, async () => { const r = 受注の保存金額(受注ID); 保存 = { 支払方法: r.支払方法, 手数料: r.手数料 }; });
  await expected(async () => {
    expect.soft(保存.支払方法, "受注の支払方法").toBe("郵便振替");
    expect.soft(Number(保存.手数料), "受注の手数料（円）").toBe(100);
  });
});

// ---------------------------------------------------------------- 注文確定（銀行振込・ポイント使用）
function 注文確定(seedId: string) {
  return async ({ page, step }: CaseCtx, 後: () => Promise<void> = async () => undefined) => {
    await login(page, seedId);
    const sp = new ShoppingPage(page);
    await step(1, async () => { await sp.買い物かごから開く(); });
    await step(2, async () => { await 確定チェックを選ぶ(page); });
    await step(3, async () => { await 注文するを押す(page); });
    await 後();
  };
}

caseTest("IT-F04-02-074", async (c) => {
  await 注文確定("S-F04-02-SUCCESS-074")(c);
  await c.expected(async () => {
    expect(new URL(c.page.url()).pathname, "遷移先の画面（購入完了）").toMatch(/\/shopping\/complete$/);
  });
});

caseTest("IT-F04-02-075", async (c) => {
  const s = "S-F04-02-SUCCESS-075";
  let 残り = -1;
  await 注文確定(s)(c, async () => {
    await c.step(4, async () => { const g = G状態の(s); 残り = カートの商品の数(g.会員ID, g.商品コード); });
  });
  await c.expected(async () => {
    expect(残り, "注文確定後、会員のカートに残る商品F0402-SUCCESS-075の明細の数").toBe(0);
  });
});

caseTest("IT-F04-02-076", async (c) => {
  const s = "S-F04-02-SUCCESS-076";
  let 保有 = -1;
  await 注文確定(s)(c, async () => {
    await c.step(4, async () => { 保有 = 会員の保有ポイント(G状態の(s).会員ID); });
  });
  await c.expected(async () => {
    expect(保有, "購入処理完了後の保有ポイント（1000から使用ポイント100が消費される）").toBe(900);
  });
});

caseTest("IT-F04-02-102", async (c) => {
  const s = "S-F04-02-POINT-ALL-102";
  let 保有 = -1;
  note("使用ポイント1000は、ご注文方法指定画面で「ポイントを使う」にして入れた（入力値が再読み込み後も残ることをシードで確かめた）");
  await 注文確定(s)(c, async () => {
    await c.step(4, async () => { 保有 = 会員の保有ポイント(G状態の(s).会員ID); });
  });
  await c.expected(async () => {
    expect(保有, "購入処理完了後の保有ポイント（1000から使用ポイント1000が消費される）").toBe(0);
  });
});

void 配送方法の入力;
