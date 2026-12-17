/**
 * F05-06 ネット買取 買取手続き〜完了（フロント）のうち、見送っていたケース（2026-11-16 に足した）。正本: cases/F05-06_test_cases.tsv
 * 前提は seeds/f05-06.ts。003・010 は S-F05-06-SETTINGS（共有の設定）を使うので1本だけで流す（tools/solo_cases.mjs が選ぶ）。
 * 試験用ブラウザごとの準備（ログインと買取カートへの追加）は、ケースの事前準備としてケースの冒頭で行う（カートはブラウザに紐づく）。
 */
import { Browser, Page, test } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { adminUrl, hideDebugToolbar, loginAdmin } from "../../lib/session";
import { openEditFromResult, readEdit, searchCustomer } from "../../pages/admin/f06_customer";
import { M08CustomerEditPage } from "../../pages/admin/m08_customer_edit";
import { 保持したまま開き直した状態にする } from "../../pages/front/f06_03_modal_login";
import { PurchaseFlowPage, 記入の値, 通常申込入力値 } from "../../pages/front/f05_06_purchase";
import { F0506_010の口座, F0506_PD_ADMIN, f0506会員, f0506商品 } from "../../seeds/f05-06";

type Step = CaseCtx["step"];
const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const ログインの注記 = "事前準備の「ログイン済み・買取カートに入っている」は、ケースの冒頭（手順1の前）で、会員ログイン画面でログインし、買取商品詳細の画面から数量ぶん買取カートへ追加して用意した"
  + "（500円未満の商品は「カートに追加」ボタンが出ないので、ボタンが送る追加の要求を画面のスクリプトから送った）";
const 印の注記 = "商品コード・商品名・メールアドレスは実行ごとの印を付けた値で作ってあり、画面の表示も印を付けた値と比べた。氏名・住所は正本の値のまま";
/** 正常申込カート（S-F05-06-CART-BASE の商品A×1・B×2・C×1） */
const 正常申込カート: [string, number][] = [["A", 1], ["B", 2], ["C", 1]];

async function 準備する(page: Page, seedId: string, 商品: [string, number][]): Promise<PurchaseFlowPage> {
  const flow = new PurchaseFlowPage(page);
  const m = f0506会員(seedId);
  await flow.会員ログインする(m.メール, m.パスワード);
  for (const [キー, 数量] of 商品) { const p = f0506商品(キー); await flow.カートへ追加する(p.商品ID, p.規格ID, 数量); }
  note(ログインの注記);
  note(印の注記);
  return flow;
}

async function 記入画面へ(flow: PurchaseFlowPage): Promise<void> {
  await flow.カートを開く();
  await flow.買取手続きへを押す();
  await expect(flow.記入画面の印, "買取依頼内容の記入画面").toBeVisible();
}

/** 管理画面にログインする別のブラウザ（ブラウザB） */
async function ブラウザBで(browser: Browser, fn: (page: Page) => Promise<void>): Promise<void> {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await fn(page);
  } finally { await context.close(); }
}

// ---- 003 自動ログイン記憶の状態で買取ログイン画面を開く ----

caseTest("IT-F05-06-003", async ({ page, browser, step, expected }) => {
  const m = f0506会員("S-F05-06-REMEMBER-003");
  const r = await 保持したまま開き直した状態にする(browser, page.context(), m.メール, m.パスワード);
  const flow = new PurchaseFlowPage(page);
  for (const [キー, 数量] of 正常申込カート) { const p = f0506商品(キー); await flow.カートへ追加する(p.商品ID, p.規格ID, 数量); }
  note(`事前準備の自動ログイン記憶の状態は、別のブラウザで自動ログインのチェックを入れて会員ログインし、ブラウザを閉じても残る Cookie（${r.移した.join("・")}）だけをこのブラウザへ移して作った（セッションの Cookie ${r.消えた.join("・") || "なし"} は移していない）。`
    + "買取カートはブラウザのセッションに紐づくので、シード表の順（カートを入れてからセッションの Cookie を消す）でなく、記憶の状態にしてから商品A×1・B×2・C×1 を買取カートへ入れた");
  note(印の注記);
  let メール欄 = "";
  await step(1, async () => {
    await flow.買取ログイン画面を開く();
    メール欄 = await page.locator('input[name="login_email"]').first().inputValue().catch(() => "（メール欄が無い）");
  });
  note(`開いた画面: ${flow.パス}`);
  await expected(async () => {
    expect.soft(flow.パス, "開いた画面（買取ログイン画面）").toBe("/purchase/login");
    expect.soft(メール欄, "ログインメール欄に初期表示された値（記憶ログインの会員のメールアドレス）").toBe(m.メール);
  });
});

// ---- 006・074・075 カートの数量 ----

/** 「買取手続きへ」を押し、画面が移り終わるまで待つ（カートが空になるとカートへ戻る） */
async function 手続きへ進む(flow: PurchaseFlowPage): Promise<void> {
  await flow.お知らせを閉じる();
  await Promise.all([flow.page.waitForNavigation({ waitUntil: "load", timeout: 60_000 }).catch(() => undefined), flow.page.locator(".js-purchase-cart-proceed").click()]);
  await flow.page.waitForLoadState("load");
  if (/\/purchase\/login/.test(flow.page.url())) await flow.page.waitForURL(/\/purchase\/(fill|cart)(\?.*)?$/, { timeout: 15_000 }).catch(() => undefined);
  await flow.page.waitForLoadState("load");
}

caseTest("IT-F05-06-006", async ({ page, step, expected }) => {
  const flow = await 準備する(page, "S-F05-06-MEMBER-006", [["Q-A-006", 2], ["Q-B-006", 2]]);
  const A = f0506商品("Q-A-006"); const B = f0506商品("Q-B-006");
  await step(1, async () => { await flow.カートを開く(); await expect(flow.数量欄(A.商品名), "買取カートの F0506-Q-A-006 の数量").toHaveValue("2"); });
  await step(2, async () => {
    // 数量の欄は数字だけを受け付ける入力欄なので、「abc」は欄の型を文字に変えてから入れる（送られる値は「abc」）
    await flow.数量欄(A.商品名).evaluate((n) => { (n as HTMLInputElement).type = "text"; });
    await flow.数量を入れる(A.商品名, "abc");
    await flow.数量を入れる(B.商品名, "0");
    await 手続きへ進む(flow);
  });
  note("数量の欄は数字だけを受け付ける入力欄（ブラウザは「abc」を入れられない）ので、欄の型を文字に変えてから「abc」を入れた（送られる数量は「abc」）");
  let 残り: string[] = []; const 移った先 = flow.パス;
  await expected(async () => {
    await flow.カートを開く();
    残り = (await flow.カートの行.locator("a.p-hareruya-cart-item__name").allInnerTexts()).map((t) => t.trim());
    note(`記入画面へ進めたあとの画面 ${移った先}。開き直した買取カートの商品: ${残り.join("・") || "なし"}`);
    expect.soft(残り.filter((t) => t.includes(A.商品名)), "買取カートから F0506-Q-A-006（数量 abc）が取り除かれる").toEqual([]);
    expect.soft(残り.filter((t) => t.includes(B.商品名)), "買取カートから F0506-Q-B-006（数量 0）が取り除かれる").toEqual([]);
  });
});

function 数量を変える(seedId: string, 新: string) {
  return async ({ page, step, expected }: CaseCtx): Promise<void> => {
    const flow = await 準備する(page, seedId, [["DPQ-A", 2], ["DPQ-B", 2]]);
    const A = f0506商品("DPQ-A");
    await step(1, async () => { await flow.カートを開く(); await expect(flow.数量欄(A.商品名), "買取カートの F0506-DPQ-A の数量").toHaveValue("2"); });
    let 行: { 商品コード: string; 数量: string }[] = []; let 通知: string[] = [];
    await step(2, async () => {
      await flow.数量を入れる(A.商品名, 新);
      await 手続きへ進む(flow);
      if (flow.パス === "/purchase/fill") 行 = await flow.注文の商品();
      通知 = (await page.getByText(/数量が上限を超えています|点までです/).filter({ visible: true }).allInnerTexts()).map((t) => t.trim()).filter(Boolean);
    });
    note(`記入画面の商品: ${行.map((r) => `${r.商品コード} ×${r.数量}`).join("・") || "なし"}。画面の通知: ${通知.join(" / ") || "なし"}`);
    await expected(async () => {
      expect.soft(flow.パス, "移った先の画面（買取依頼内容の記入画面）").toBe("/purchase/fill");
      const a = 行.find((r) => r.商品コード.includes(A.商品コード));
      expect.soft(a ? a.数量.replace(/[^\d]/g, "") : "（記入画面に無い）", `記入画面の F0506-DPQ-A の数量（取り除かれず ${新}）`).toBe(新);
      if (新 === "5") expect.soft(通知, "上限超過の通知（「数量が上限を超えています」など）が表示されない").toEqual([]);
    });
  };
}
caseTest("IT-F05-06-074", 数量を変える("S-F05-06-DP-MEMBER-074", "1"));
caseTest("IT-F05-06-075", 数量を変える("S-F05-06-DP-MEMBER-075", "5"));

// ---- 008 買取価格の無い商品 ----

caseTest("IT-F05-06-008", async ({ page, step, expected }) => {
  const flow = await 準備する(page, "S-F05-06-MEMBER-008", [["PRICED", 1], ["NOPRICE", 1]]);
  const P = f0506商品("PRICED"); const N = f0506商品("NOPRICE");
  await step(1, async () => { await flow.カートを開く(); });
  let 行: { 商品コード: string }[] = [];
  await step(2, async () => { await 手続きへ進む(flow); if (flow.パス === "/purchase/fill") 行 = await flow.注文の商品(); });
  note(`事前準備の買取カートは、F0506-NOPRICE の買取価格を DB で空にしたあとに、ボタンが送る追加の要求で入れた。記入画面の商品: ${行.map((r) => r.商品コード).join("・") || "なし"}`);
  await expected(async () => {
    expect.soft(flow.パス, "移った先の画面（買取依頼内容の記入画面）").toBe("/purchase/fill");
    expect.soft(行.some((r) => r.商品コード.includes(P.商品コード)), "買取価格のある F0506-PRICED は表示される").toBe(true);
    expect.soft(行.some((r) => r.商品コード.includes(N.商品コード)), "買取価格の無い F0506-NOPRICE が表示対象から取り除かれる").toBe(false);
  });
});

// ---- 010 前回の口座・登録番号の初期表示 ----

caseTest("IT-F05-06-010", async ({ page, step, expected }) => {
  const flow = await 準備する(page, "S-F05-06-MEMBER-010", 正常申込カート);
  let 口座: Awaited<ReturnType<PurchaseFlowPage["口座の入力値"]>> | null = null; let 番号 = "";
  await step(1, async () => { await 記入画面へ(flow); });
  await step(2, async () => { 口座 = await flow.口座の入力値(); });
  await step(3, async () => { await flow.事業者を選ぶ(true); 番号 = await flow.登録番号の欄.inputValue(); });
  note("会員・口座・過去の買取の固定の番号は、シードが画面の申込で作ったものに読み替えた（1回目が旧口座・T0000000000001、2回目が新口座・T5060000000001）");
  await expected(async () => {
    const n = F0506_010の口座.新;
    expect.soft(口座, "振込口座情報の初期表示（新銀行・新支店・貯蓄・2222222・シンメイギ）").toEqual({ 銀行名: n.銀行名, 支店名: n.支店名, 口座番号: n.口座番号, 口座名義: n.口座名義, 口座種別: n.口座種別 });
    expect.soft(番号, "登録番号の初期表示（最新の T5060000000001）").toBe(n.登録番号);
  });
});

// ---- 071 ログイン状態だけが失効したあとに申込む ----

caseTest("IT-F05-06-071", async ({ page, browser, step, expected }) => {
  const m = f0506会員("S-F05-06-LOGINLOST-071");
  const flow = await 準備する(page, "S-F05-06-LOGINLOST-071", [["L", 2]]);
  const L = f0506商品("L");
  await step(1, async () => { await 記入画面へ(flow); });
  await step(2, async () => { await flow.入力する(通常申込入力値); });
  let 未ログイン = false; let 残った = "";
  await step(3, async () => {
    await ブラウザBで(browser, async (admin) => {
      await loginAdmin(admin, SETUP_ADMIN);
      const e = new M08CustomerEditPage(admin);
      expect(await e.open(m.会員ID), "会員登録（編集）画面の応答").toBe(200);
      const 新 = `${m.パスワード}x`;
      await e.set("plain_password][first", 新);
      await e.set("plain_password][second", 新);
      await e.登録する("続行");
    });
    const tab2 = new PurchaseFlowPage(await page.context().newPage());
    await tab2.カートを開く();
    残った = await tab2.数量欄(L.商品名).inputValue().catch(() => "（行が無い）");
    await tab2.page.goto(`${BASE_URL}/ja/mypage/`, { timeout: 60_000 });
    await tab2.page.waitForLoadState("load");
    未ログイン = /\/mypage\/login/.test(tab2.page.url());
    await tab2.page.close();
    expect(未ログイン, "別タブでマイページを開くとログイン画面になる（未ログイン）").toBe(true);
    expect(残った, "別タブの買取カートに F0506L-A が数量2のまま残る").toBe("2");
  });
  note("ログイン状態だけの失効は、シード表の方法のとおり、別のブラウザで管理画面の会員登録（編集）からこの会員のパスワードを別の値に変えて行った。未ログインになったことは、同じブラウザの別タブでマイページを開いてログイン画面に移ることで確かめた");
  await step(4, async () => { await flow.申込みを押す(); });
  await step(5, async () => { await flow.モーダルの申込みを押す(); });
  await expected(async () => {
    expect.soft(flow.パス, "移った先の画面（買取ログイン画面）").toBe("/purchase/login");
  });
});

// ---- 072・084〜087 職業・生年月日 ----

/** 手順4〜7: ブラウザBで管理画面の会員検索一覧から会員登録編集を開き、職業と生年月日を読む */
async function 管理画面で職業と生年月日を読む(browser: Browser, step: Step, メール: string, 最初: number): Promise<{ 職業: string; 生年月日: string }> {
  let out = { 職業: "", 生年月日: "" };
  await ブラウザBで(browser, async (admin) => {
    await step(最初, async () => { await loginAdmin(admin, F0506_PD_ADMIN); await admin.goto(adminUrl("/customer"), { timeout: 60_000 }); await admin.waitForLoadState("load"); });
    await step(最初 + 1, async () => { await searchCustomer(admin, メール); });
    await step(最初 + 2, async () => { await openEditFromResult(admin, メール); });
    await step(最初 + 3, async () => {
      const v = await readEdit(admin);
      out = { 職業: v.職業, 生年月日: [v.生年月日年, v.生年月日月, v.生年月日日].join("-") };
    });
  });
  return out;
}

async function 申込んで完了(flow: PurchaseFlowPage, step: Step, 入力: number, 値: 記入の値): Promise<void> {
  await step(入力, async () => { await flow.入力する(値); await flow.申込みを押す(); });
  await step(入力 + 1, async () => { await flow.モーダルの申込みを押す(); expect(flow.パス, "買取依頼完了の画面").toBe("/purchase/complete"); });
}

const 欄の出方 = async (flow: PurchaseFlowPage) => ({ 職業: await flow.職業の欄.count() > 0 && await flow.職業の欄.first().isVisible(), 生年月日: await flow.生年月日の欄.count() > 0 && await flow.生年月日の欄.first().isVisible() });

caseTest("IT-F05-06-072", async ({ page, browser, step, expected }) => {
  const seed = "S-F05-06-PD-MEMBER-072";
  const flow = await 準備する(page, seed, [["PD", 2]]);
  const p = f0506商品("PD");
  await step(1, async () => {
    await flow.カートを開く();
    await expect(flow.数量欄(p.商品名), "買取カートの結合PD連携カードAの数量").toHaveValue("2");
    await flow.買取手続きへを押す();
    await expect(flow.記入画面の印, "買取依頼内容の記入画面").toBeVisible();
    const 職 = (await flow.職業の欄.boundingBox())?.y ?? NaN; const 生 = (await flow.生年月日の欄.boundingBox())?.y ?? NaN; const 銀 = (await flow.銀行名の欄.boundingBox())?.y ?? NaN;
    expect.soft(職 < 銀, "職業の入力フォームがお振込口座情報より上に表示される").toBe(true);
    expect.soft(生 < 銀, "生年月日の入力フォームがお振込口座情報より上に表示される").toBe(true);
  });
  await 申込んで完了(flow, step, 2, { ...通常申込入力値, 職業: "会社員", 生年月日: ["1990", "1", "2"] });
  const v = await 管理画面で職業と生年月日を読む(browser, step, f0506会員(seed).メール, 4);
  note("会員のパスワードはシード表に無いので、試験用の値で登録した。検索は実行の印を付けたメールアドレスで行った");
  await expected(async () => {
    expect.soft(v.職業, "会員登録編集画面の職業").toBe("会社員");
    expect.soft(v.生年月日, "会員登録編集画面の生年月日（年-月-日）").toBe("1990-1-2");
  });
});

caseTest("IT-F05-06-084", async ({ page, step, expected }) => {
  const seed = "S-F05-06-DP-MEMBER-084";
  const flow = await 準備する(page, seed, [["PD", 1]]);
  const p = f0506商品("PD");
  await step(1, async () => { await 記入画面へ(flow); });
  await 申込んで完了(flow, step, 2, { ...通常申込入力値, 職業: "会社員", 生年月日: ["1990", "1", "2"] });
  let 出方 = { 職業: true, 生年月日: true };
  await step(4, async () => {
    await flow.カートへ追加する(p.商品ID, p.規格ID, 1);
    await 記入画面へ(flow);
    出方 = await 欄の出方(flow);
  });
  note("買取価格が500円未満の商品は買取商品詳細に「カートに追加」ボタンが出ないので、買取商品詳細を開き、ボタンが送る追加の要求（状態NM・数量1）を画面のスクリプトから送った");
  await expected(async () => {
    expect.soft(出方.職業, "2回目の記入画面に職業の入力フォームが表示されない").toBe(false);
    expect.soft(出方.生年月日, "2回目の記入画面に生年月日の入力フォームが表示されない").toBe(false);
  });
});

function 組合せ(n: "085" | "086" | "087", 出る: { 職業: boolean; 生年月日: boolean }, 入れる: Partial<記入の値>, 期待: { 職業: string; 生年月日: string }) {
  return async ({ page, browser, step, expected }: CaseCtx): Promise<void> => {
    const seed = `S-F05-06-CBMEM-${n}`;
    const flow = await 準備する(page, seed, [[`CB${n}`, 1]]);
    await step(1, async () => {
      await 記入画面へ(flow);
      const 今 = await 欄の出方(flow);
      expect.soft(今.職業, `職業の入力フォームが${出る.職業 ? "表示される" : "表示されない"}`).toBe(出る.職業);
      expect.soft(今.生年月日, `生年月日の入力フォームが${出る.生年月日 ? "表示される" : "表示されない"}`).toBe(出る.生年月日);
    });
    await 申込んで完了(flow, step, 2, { ...通常申込入力値, ...入れる });
    const v = await 管理画面で職業と生年月日を読む(browser, step, f0506会員(seed).メール, 4);
    note("検索は実行の印を付けたメールアドレスで行った");
    await expected(async () => {
      expect.soft(v.職業, "会員登録編集画面の職業").toBe(期待.職業);
      expect.soft(v.生年月日, "会員登録編集画面の生年月日（年-月-日）").toBe(期待.生年月日);
    });
  };
}
caseTest("IT-F05-06-085", 組合せ("085", { 職業: false, 生年月日: false }, {}, { 職業: "会社員", 生年月日: "1990-1-2" }));
caseTest("IT-F05-06-086", 組合せ("086", { 職業: false, 生年月日: true }, { 生年月日: ["1991", "3", "4"] }, { 職業: "会社員", 生年月日: "1991-3-4" }));
caseTest("IT-F05-06-087", 組合せ("087", { 職業: true, 生年月日: false }, { 職業: "会社員" }, { 職業: "会社員", 生年月日: "1990-1-2" }));
