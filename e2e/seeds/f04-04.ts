/**
 * F04-04 決済〜購入完了の画面シード。正本: cases/F04-04_seed_data.tsv
 *
 * 作り方（シード表の投入方法の順）:
 * - 会員: シード表は「管理画面の会員登録画面で登録」と定めるが、管理画面の会員は編集の画面しか無く新規登録の経路が無い
 *   （/customer/{id}/edit だけ）。フロントの会員登録で作り、本登録のメールは受け口で読む（依頼者決定 2026-10-31）。顧客グループは既定の通常。
 * - 商品: グッズ商品CSV登録（F04 の部品 商品を作って入庫する）→ 商品規格一覧で取込で作られた規格を開き、部門は先頭・公開で登録 → 在庫編集で入庫
 *   （TAGS 系は在庫変更CSV登録）し、別のメンバーが承認する。
 * - 専用ブラウザ: シードの中のブラウザで会員としてログインし、カートに入れ、ご注文方法指定画面を開いて支払方法を選ぶ（購入処理中の受注ができる）。
 *   そのブラウザの Cookie を控え、ケースの開始時にケースのブラウザへ移す（同じセッションの購入処理中の受注を引き継ぐ）。受注IDは管理画面の受注情報検索で控える。
 * - PB 系（040〜046・054・055）: 在庫の登録者 f0404pb-admin・承認者 f0404pb-apr（ケースの手順が使うログインID。印を付けず、あれば使う）。
 *   会員はフロント（本店）にログインしてカートに入れるだけ（ご注文方法指定画面は開かない）。ケースの手順でログインし直すと、カートは会員に引き継がれる。
 *
 * シードでの解釈（記録にも書く）:
 * - 決め打ちの商品コード・商品名・会員のメールの前半に実行の印を付ける（依頼者決定 2026-10-28）。パスワードには付けない。
 * - 管理画面の会員登録で入れる「任意のパスワード」は Passw0rd-F0404（PB 系はシード表の値）。お名前は「試験 太郎」（PB 系はシード表の値）。
 * - 商品カテゴリ(ID)は、F04 の部品のとおり、グッズの既存のカテゴリ（流し直しのセッションが番号2で探す形に直した部品）。
 * - 「グッズ商品CSVの原価単価」は取り込まれない列（アプリの列定義が dummy）なので、総原価は入庫の仕入単価から決まる。
 * - 管理者の権限はシステム管理者（在庫管理・会員管理・在庫編集承認を含む）。名前は F0404PB管理者・F0404PB承認者。
 */
import fs from "node:fs";
import path from "node:path";
import { Browser, BrowserContext, Cookie, chromium, test } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN, STATE_DIR } from "../config/env";
import { 購入完了フリーエリアのブロックID } from "../db/f04_04";
import { 会員の累計を整える, 在庫無制限にする } from "../db/f04_04_w";
import { 処理中受注ID一覧, 表示中の支払方法名, 表示中の配送方法名 } from "../db/f04_02";
import { rc } from "../lib/run_marker";
import { getSeed } from "../lib/catalog";
import { defineSeed, reportSeedIssue, SeedCtx } from "../lib/seeds";
import { hideDebugToolbar, withAdminSession } from "../lib/session";
import { 会員を登録して待つ, 管理者, 商品を作って入庫する, 商品の定め, 作った商品, 処理中の受注IDを読む, 本店の店名 } from "../pages/admin/f04_setup";
import { openClassListByName, publishImportedClass } from "../pages/admin/m04_02_rc_stock";
import { addToCart, clearCart, frontLogin } from "../pages/admin/m04_19_order_shortage";
import { 会員IDを一覧から読む } from "../pages/admin/m05_11_order_edit";
import { ensureMember } from "../pages/admin/member";
import { CheckoutPage } from "../pages/front/f04_04_checkout";
import { ブロック管理 } from "../pages/admin/m09_07_block";
import { FrontMember } from "../pages/front/member_entry";

export const PB_ADM: 管理者 = { 名前: "F0404PB管理者", account: { loginId: "f0404pb-admin", password: "Passw0rd-PB0404" } };
export const PB_APR: 管理者 = { 名前: "F0404PB承認者", account: { loginId: "f0404pb-apr", password: "Passw0rd-PB0404A" } };
const PW = "Passw0rd-F0404";

export type 準備 = { 会員: FrontMember; 会員ID: string; 商品: 作った商品[]; cookies: Cookie[]; 受注ID: string };
const 準備済み = new Map<string, 準備>();
/** シードが作った会員・商品・専用ブラウザの Cookie・受注ID */
export function 準備の(seedId: string): 準備 {
  const s = 準備済み.get(seedId);
  if (!s) throw new Error(`${seedId} はまだ作っていない`);
  return s;
}
/** ケースのブラウザを、シードの専用ブラウザと同じ状態（ログイン・購入処理中の受注）にする */
export async function 専用ブラウザにする(context: BrowserContext, seedId: string): Promise<void> {
  const s = 準備の(seedId);
  if (s.cookies.length === 0) throw new Error(`${seedId} の専用ブラウザの Cookie が無い`);
  await context.clearCookies();
  await context.addCookies(s.cookies);
}

type 商品の作り方 = { コード: string; 数量: number; 価格?: string; 入庫数: number; 入庫方法: "在庫編集" | "在庫変更CSV"; 仕入単価: string; 在庫変動理由?: string; CSVの値?: Record<string, string>; 商品IDの呼び名?: string;
  /** 在庫無制限にする（規格の画面に入力欄が無いので、画面で作った規格に DB で書き足す。依頼者決定 2026-11-10） */
  無制限?: boolean };
type 作り方 = {
  メール: string; パスワード?: string; 姓?: string; 名?: string; セイ?: string; メイ?: string;
  商品: 商品の作り方[];
  /** 専用ブラウザでご注文方法指定画面を開き、この支払方法を選ぶ（購入処理中の受注を作る）。省略するとカートに入れるだけ */
  開く?: { 支払方法: string };
  /** 商品をカートに入れない（会員だけ） */
  カートなし?: boolean;
  PB?: boolean;
  会員IDの呼び名?: string;
  受注IDの呼び名?: string;
  /** 会員の累計購入回数・累計購入金額（画面に入力欄が無いので DB で書き足す） */
  累計?: { 回数: number; 金額: number };
};

let PB管理者を用意した = false;
async function PB管理者を用意する(browser: Browser): Promise<void> {
  if (PB管理者を用意した) return;
  const shop = await 本店の店名(browser);
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const a of [PB_ADM, PB_APR]) {
      await ensureMember(page, {
        名前: a.名前, 所属店舗: shop, ログインID: a.account.loginId, メールアドレス: `${a.account.loginId}@example.test`,
        パスワード: a.account.password, 権限: "システム管理者", デフォルト検索表示店舗: shop, 編集可能店舗: [shop],
      });
    }
  });
  PB管理者を用意した = true;
}

async function 作る({ browser, seed, notes }: SeedCtx, a: 作り方): Promise<void> {
  const seedId = seed.シードID;
  const issue = (m: string) => reportSeedIssue(seedId, m);
  const shop = await 本店の店名(browser);
  const m: FrontMember = {
    姓: a.姓 ?? "試験", 名: a.名 ?? "太郎", セイ: a.セイ ?? "シケン", メイ: a.メイ ?? "タロウ",
    メール: `${rc(a.メール)}@example.test`, パスワード: a.パスワード ?? PW,
    詳細: { 郵便番号1: "100", 郵便番号2: "0001", 都道府県: "東京都", 住所1: "千代田区千代田", 住所2: "1-1", 電話: ["03", "1234", "5678"] },
  };
  await 会員を登録して待つ(browser, m);
  // 共有の開発環境では、フロントで登録した直後の会員が会員一覧の検索にすぐ出ないことがある（2026-11-11 の 044・055）。見つからないときは間をおいて最大で約1分読み直す
  const 会員ID = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    for (let i = 0; ; i++) {
      try { return await 会員IDを一覧から読む(page, m.メール); } catch (e) {
        if (i >= 5 || !/の会員が 0 人/.test(String(e))) throw e;
        await page.waitForTimeout(10_000);
      }
    }
  });
  if (a.会員IDの呼び名) {
    if (notes.has(a.会員IDの呼び名)) issue(`${a.会員IDの呼び名} はほかのシードが先に控えている（正本の呼び名の重複）。このケースはシードの会員を直接使う`);
    else notes.set(a.会員IDの呼び名, 会員ID);
  }

  let 商品: 作った商品[] = [];
  if (a.商品.length) {
    if (a.PB) await PB管理者を用意する(browser);
    const defs: 商品の定め[] = a.商品.map((p) => ({
      商品コード: rc(p.コード), 商品名: rc(p.コード), 価格: p.価格 ?? "1000", 入庫数: p.入庫数, 入庫方法: p.入庫方法,
      仕入単価: p.仕入単価, 在庫変動理由: p.在庫変動理由, CSVの値: p.CSVの値,
    }));
    商品 = await 商品を作って入庫する(browser, seedId, defs, issue, a.PB ? { 登録者: PB_ADM, 承認者: PB_APR } : {});
    // 商品規格一覧で、取込で作られた規格を開き、部門は先頭・公開ステータスは公開で登録する（シード表の手順）
    await withAdminSession(browser, SETUP_ADMIN, async (page) => {
      page.setDefaultTimeout(60_000);
      for (const p of 商品) {
        await openClassListByName(page, p.商品名);
        await publishImportedClass(page, p.商品コード, `${seedId}: ${p.商品コード} の商品規格`, issue);
      }
    });
    for (const [i, p] of a.商品.entries()) if (p.無制限) 在庫無制限にする(`${seedId}: ${p.コード} を在庫無制限にする`, 商品[i].商品コード);
    a.商品.forEach((p, i) => { if (p.商品IDの呼び名) notes.set(p.商品IDの呼び名, 商品[i].productId); });
  }

  if (a.累計) 会員の累計を整える(`${seedId}: 会員の累計購入回数・金額`, m.メール, a.累計.回数, a.累計.金額);

  // 専用ブラウザ（会員としてログインし、カートに入れる。開くときはご注文方法指定画面で支払方法を選ぶ）
  let cookies: Cookie[] = [];
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(context);
    const page = await context.newPage();
    page.setDefaultTimeout(60_000);
    await frontLogin(page, m);
    if (!a.カートなし) {
      await clearCart(page, (d) => issue(`カートを空にするときの確認「${d}」`));
      for (const [i, p] of a.商品.entries()) await addToCart(page, 商品[i].productId, p.数量, `${seedId}: ${p.コード} をカートに入れる`);
      if (a.開く) {
        const c = new CheckoutPage(page);
        await c.買い物かごから開く();
        await c.支払方法を選ぶ(a.開く.支払方法);
      }
    }
    cookies = await context.cookies();
  } finally { await context.close(); }

  let 受注ID = "";
  if (a.開く) {
    受注ID = await withAdminSession(browser, SETUP_ADMIN, (page) => 処理中の受注IDを読む(page, m.メール, shop, seedId));
    if (!処理中受注ID一覧(会員ID).includes(受注ID)) throw new Error(`${seedId}: 受注情報検索で見つけた受注 ${受注ID} が会員の購入処理中の受注に無い`);
    if (a.受注IDの呼び名) notes.set(a.受注IDの呼び名, 受注ID);
  }
  準備済み.set(seedId, { 会員: m, 会員ID, 商品, cookies, 受注ID });
}

// ---- 環境（確かめるだけ。共有の設定は書き換えない） ----
defineSeed("S-F04-04-REF", async () => {
  const 表示中 = 表示中の支払方法名();
  if (!表示中.includes("銀行振込")) throw new Error(`支払方法「銀行振込」が表示中でない（表示中: ${表示中.join("、")}）。共有の設定は書き換えない`);
});
defineSeed("S-F04-04-PB-ENV", async () => {
  const 支払 = 表示中の支払方法名(); const 配送 = 表示中の配送方法名();
  if (!支払.includes("郵便振替")) throw new Error(`支払方法「郵便振替」が表示中でない（表示中: ${支払.join("、")}）。共有の設定は書き換えない`);
  if (!配送.includes("ゆうパック")) throw new Error(`配送方法「ゆうパック」が表示中でない（表示中: ${配送.join("、")}）。共有の設定は書き換えない`);
});
defineSeed("S-F04-04-PB-ADM", async ({ browser }) => { await PB管理者を用意する(browser); });
defineSeed("S-F04-04-PB-APR", async ({ browser }) => { await PB管理者を用意する(browser); });

// ---- 会員だけ（003） ----
defineSeed("S-F04-04-NO-ORDER-003", async (ctx) => {
  await 作る(ctx, { メール: "f0404-no-order-003", 商品: [], カートなし: true, 会員IDの呼び名: "〔会員ID-F0404-003〕" });
});

// ---- 銀行振込で購入処理中の受注まで作る ----
const 銀行振込 = { 支払方法: "銀行振込" };
const 在庫編集 = (コード: string, 数量: number, 入庫数: number, 仕入単価: string, CSVの値?: Record<string, string>): 商品の作り方 =>
  ({ コード, 数量, 入庫数, 入庫方法: "在庫編集", 仕入単価, 在庫変動理由: "結合テスト用", CSVの値 });
const 通常 = (n: string, メール: string, 商品: 商品の作り方[], extra: Partial<作り方> = {}) =>
  defineSeed(n, async (ctx) => {
    const k = n.slice(-3);
    // シード表が商品IDの呼び名を定めるものは、作った商品の商品IDを控える。商品1つは〔商品ID-F0404-<番号>〕、
    // 商品2つ以上は〔商品ID-F0404-<番号>A〕〔…B〕（シード表のどの列に書かれていても見る。2026-11-20 048〜050・060 で控え漏れ）
    const 表 = JSON.stringify(getSeed(n));
    const 呼び名の = (i: number): string => (商品.length === 1 ? `〔商品ID-F0404-${k}〕` : `〔商品ID-F0404-${k}${"ABCDEFGH"[i]}〕`);
    const 商品2 = 商品.map((p, i) => (!p.商品IDの呼び名 && 表.includes(呼び名の(i)) ? { ...p, 商品IDの呼び名: 呼び名の(i) } : p));
    await 作る(ctx, { メール, 商品: 商品2, 開く: 銀行振込, 会員IDの呼び名: `〔会員ID-F0404-${k}〕`, 受注IDの呼び名: `〔受注ID-F0404-${k}〕`, ...extra });
  });
通常("S-F04-04-NORMAL-021", "f0404-normal-021", [在庫編集("F0404-NORMAL-021", 3, 10, "500")]);
通常("S-F04-04-NORMAL-022", "f0404-normal-022", [在庫編集("F0404-NORMAL-022", 3, 10, "0")]);
通常("S-F04-04-NORMAL-027", "f0404-normal-027", [在庫編集("F0404-NORMAL-027", 3, 10, "0")]);
通常("S-F04-04-MAIL-039", "f0404-mail-039", [在庫編集("F0404-MAIL-039", 3, 10, "0")]);
通常("S-F04-04-EXACT-047", "f0404-exact-047", [在庫編集("F0404-EXACT-047", 3, 3, "0", { "販売制限数": "3" })]);
通常("S-F04-04-NORMAL-025", "f0404-normal-025", [在庫編集("F0404-NORMAL-025", 3, 10, "0")]);
通常("S-F04-04-CBCHKSTOCK-061", "cbf0404-stock-061", [在庫編集("CBF0404-STOCK-061", 2, 3, "0", { "販売制限数": "3" })]);
const タグつき = (コード: string, タグ: string | null, 呼び名: string): 商品の作り方 =>
  ({ コード, 数量: 1, 入庫数: 100, 入庫方法: "在庫変更CSV", 仕入単価: "100", 在庫変動理由: "シード作成", CSVの値: タグ ? { "売上分析タグ(ID)": タグ } : undefined, 商品IDの呼び名: 呼び名 });
通常("S-F04-04-TAGS-034", "f0404-tags-034", [タグつき("F0404-TAG-A-034", "31", "〔商品ID-F0404-034A〕"), タグつき("F0404-TAG-B-034", "32,33", "〔商品ID-F0404-034B〕")]);
通常("S-F04-04-TAGMIX-053", "f0404-tags-053", [タグつき("F0404-TAG-A-053", "31", "〔商品ID-F0404-053A〕"), タグつき("F0404-TAG-B-053", null, "〔商品ID-F0404-053B〕")]);

// ---- PB 系（在庫の連携の確認。カートに入れるだけ） ----
const PB品 = (コード: string, 数量: number, 仕入単価 = "500"): 商品の作り方 =>
  ({ コード, 数量, 価格: "2000", 入庫数: 10, 入庫方法: "在庫編集", 仕入単価, 在庫変動理由: "結合テスト用", CSVの値: { "サイズ": "100", "重量": "100", "販売制限数": "3" } });
const PB = (n: string, メール: string, パスワード: string, 姓: string, 商品: 商品の作り方[], extra: Partial<作り方> = {}) =>
  defineSeed(n, { needs: ["S-F04-04-PB-ADM", "S-F04-04-PB-APR"] }, async (ctx) => {
    await 作る(ctx, { メール, パスワード, 姓, 名: "太郎", セイ: "ザイコレンケイ", メイ: "タロウ", 商品, PB: true, ...extra });
  });
PB("S-F04-04-PB-STOCK-040", "f0404pb-001", "Passw0rd!001", "在庫連携F0404PB001", [PB品("F0404PB-001", 3)]);
PB("S-F04-04-PB-HIST-041", "f0404pb-002", "Passw0rd!002", "在庫連携F0404PB002", [PB品("F0404PB-002", 3)]);
PB("S-F04-04-PB-CUM-042", "f0404pb-003", "Passw0rd-003", "累計連携F0404PB003", [PB品("F0404PB-003", 3)], { セイ: "ルイケイレンケイ", 会員IDの呼び名: "〔会員ID-F0404-003〕" });
PB("S-F04-04-DPSTOCK-043", "dpf0404-043", "Passw0rd-F0404043", "在庫連携F0404DP043", [PB品("F0404DP-043", 1)]);
PB("S-F04-04-DPHIST-044", "dpf0404-044", "Passw0rd-F0404044", "在庫連携F0404DP044", [PB品("F0404DP-044", 1)]);
PB("S-F04-04-DPSTOCK-045", "dpf0404-045", "Passw0rd-F0404045", "在庫連携F0404DP045", [PB品("F0404DP-045A", 1), PB品("F0404DP-045B", 2, "400")]);
PB("S-F04-04-DPHIST-046", "dpf0404-046", "Passw0rd-F0404046", "在庫連携F0404DP046", [PB品("F0404DP-046A", 1), PB品("F0404DP-046B", 2, "400")]);
PB("S-F04-04-DPSTOCK-054", "dpf0404-054", "Passw0rd-F0404054", "在庫連携F0404DP054", [PB品("F0404DP-054", 3)]);
PB("S-F04-04-DPHIST-055", "dpf0404-055", "Passw0rd-F0404055", "在庫連携F0404DP055", [PB品("F0404DP-055", 3)]);


// ---- 手順で DB を書き換える・累計/在庫を確かめるケースのシード（2026-11-20） ----
// 価格はシード表の「購入金額1500・数量3」に合わせて500。販売制限数は商品ごとにシード表のとおり（CSVの列）。
const 商品w = (コード: string, 数量: number, o: { 入庫数: number; 制限?: string; 価格?: string; 無制限?: boolean; 仕入単価?: string }): 商品の作り方 =>
  ({ コード, 数量, 価格: o.価格, 入庫数: o.入庫数, 入庫方法: "在庫編集", 仕入単価: o.仕入単価 ?? "500", 在庫変動理由: "結合テスト用", CSVの値: o.制限 ? { "販売制限数": o.制限 } : undefined, 無制限: o.無制限 });
通常("S-F04-04-NORMAL-001", "f0404-normal-001", [商品w("F0404-NORMAL-001", 3, { 入庫数: 10, 制限: "3", 価格: "500" })]);
通常("S-F04-04-NORMAL-019", "f0404-normal-019", [商品w("F0404-NORMAL-019", 3, { 入庫数: 10, 制限: "3", 価格: "500" })], { 累計: { 回数: 2, 金額: 3000 } });
通常("S-F04-04-NORMAL-020", "f0404-normal-020", [商品w("F0404-NORMAL-020", 3, { 入庫数: 10, 制限: "3", 価格: "500" })]);
通常("S-F04-04-PAYMENT-MISMATCH-010", "f0404-pay-010", [商品w("F0404-PAY-010", 1, { 入庫数: 1, 無制限: true })]);
通常("S-F04-04-PAYMENT-MISMATCH-011", "f0404-pay-011", [商品w("F0404-PAY-011", 1, { 入庫数: 1, 無制限: true })]);
通常("S-F04-04-PRIVATE-012", "f0404-private-012", [商品w("F0404-PRIVATE-012", 1, { 入庫数: 1, 制限: "1" })]);
通常("S-F04-04-PRIVATE-013", "f0404-private-013", [商品w("F0404-PRIVATE-013", 1, { 入庫数: 1, 制限: "1" })]);
通常("S-F04-04-LIMIT-014", "f0404-limit-014", [商品w("F0404-LIMIT-014", 3, { 入庫数: 3, 制限: "3" })]);
通常("S-F04-04-LIMIT-015", "f0404-limit-015", [商品w("F0404-LIMIT-015", 3, { 入庫数: 3, 制限: "3" })]);
通常("S-F04-04-STOCK-ERROR-016", "f0404-stockerr-016", [商品w("F0404-STOCK-016", 3, { 入庫数: 3, 制限: "3" })], { 累計: { 回数: 2, 金額: 3000 } });
通常("S-F04-04-STOCK-ERROR-017", "f0404-stockerr-017", [商品w("F0404-STOCK-017", 3, { 入庫数: 3, 制限: "3" })], { 累計: { 回数: 2, 金額: 3000 } });
通常("S-F04-04-MIXED-048", "f0404-mixed-048", [商品w("F0404-MIX-A-048", 1, { 入庫数: 1, 無制限: true }), 商品w("F0404-MIX-B-048", 1, { 入庫数: 1, 無制限: true })]);
通常("S-F04-04-UNLIM-050", "f0404-unlim-050", [商品w("F0404-UNLIM-050", 3, { 入庫数: 1, 無制限: true })]);
通常("S-F04-04-CBCHKUNLIM-060", "cbf0404-unlim-060", [商品w("CBF0404-UNLIM-060", 2, { 入庫数: 1, 制限: "3", 無制限: true })]);
// 049: 在庫の登録者・承認者は PB の管理者（在庫検索の確認も PB の管理者）
通常("S-F04-04-MIXED-049", "f0404-mixed-049", [商品w("F0404-MIX-A-049", 1, { 入庫数: 10, 価格: "1000" }), 商品w("F0404-MIX-B-049", 1, { 入庫数: 1, 無制限: true })], { PB: true });

// ---- 025: 購入完了画面用ブロック（全員が見る画面の文章）。ケースの開始時に書き換え、終わるたびに元へ戻す ----
// 依頼者決定 2026-11-14「画面の文章も作ってよい（流したあと元に戻す）」。全員が見るので夜の回に1本だけで流す。元のコードは控えのファイルにも残す。
const フリーエリアの控え = path.join(STATE_DIR, "f04_04_free_area_original.json");
defineSeed("S-F04-04-FREE-AREA", async ({ seed }) => {
  reportSeedIssue(seed.シードID, "購入完了画面用ブロック（ブロック管理の「購入完了 フリーエリア」・日本語）の文章は、ケースの開始時に書き換え、終わるたびに元のコードへ戻す（全員が見る画面のため夜の回に1本だけで流す）");
});

async function フリーエリアのコード(browser: Browser, what: string): Promise<{ ID: string; コード: string }> {
  const ID = 購入完了フリーエリアのブロックID();
  if (!ID) throw new Error(`${what}: ブロック管理に「購入完了 フリーエリア」のブロックが無い`);
  const コード = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const b = new ブロック管理(page);
    await b.編集を開く(ID, "ja");
    return b.コードを読む();
  });
  return { ID, コード };
}

async function フリーエリアに書く(browser: Browser, ID: string, コード: string, what: string): Promise<void> {
  await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const b = new ブロック管理(page);
    await b.編集を開く(ID, "ja");
    await b.コードを入れる(コード);
    const r = await b.登録して結果を読む();
    if (!r.成功) throw new Error(`${what}: ブロックを保存できない（${r.システムエラー ? "システムエラー" : r.入力エラー.join(" / ")}）`);
  });
}

/** 購入完了画面用ブロックの文章を 文章 にする（元のコードは控えのファイルに残す。前の回の控えがあれば、それが元のコード） */
export async function 購入完了フリーエリアを整える(browser: Browser, 文章: string): Promise<void> {
  const 今 = await フリーエリアのコード(browser, "購入完了フリーエリアを整える");
  if (!fs.existsSync(フリーエリアの控え)) {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(フリーエリアの控え, JSON.stringify(今));
  }
  if (今.コード !== 文章) await フリーエリアに書く(browser, 今.ID, 文章, "購入完了画面用ブロックの文章をケースの開始時の値にする");
}

/** 購入完了画面用ブロックを元のコードへ戻し、戻ったことを確かめる（戻せなかったときは文を返す）。控えは戻ったと確かめてから消す */
export async function 購入完了フリーエリアを戻す(browser: Browser): Promise<string> {
  if (!fs.existsSync(フリーエリアの控え)) return "";
  const 元 = JSON.parse(fs.readFileSync(フリーエリアの控え, "utf-8")) as { ID: string; コード: string };
  let 失敗 = "";
  for (let i = 0; i < 3; i++) {
    try {
      const 今 = await フリーエリアのコード(browser, "購入完了フリーエリアを戻す");
      if (今.コード === 元.コード) { fs.rmSync(フリーエリアの控え, { force: true }); return ""; }
      await フリーエリアに書く(browser, 元.ID, 元.コード, `購入完了画面用ブロックを元のコードへ戻す（${i + 1}回目）`);
    } catch (e) { 失敗 = (e as Error).message.split("\n")[0]; }
  }
  return `購入完了画面用ブロックを元のコードへ戻せていない（控え ${フリーエリアの控え}）${失敗 ? `・${失敗}` : ""}`;
}

// 戻しの保険（ケースの時間切れ・ブラウザの終了で、ケースの最後の戻しが届かなかったとき）。控えが残っていれば、専用のブラウザで元へ戻して確かめ、戻せなければこの回を失敗にする
// （spec の中に書くとほかのケースの「テストコードが変わった」になるので、シードの側に置く）
test.afterAll(async ({}, testInfo) => {
  if (!fs.existsSync(フリーエリアの控え)) return;
  testInfo.setTimeout(900_000);
  const own = await chromium.launch();
  try {
    const m = await 購入完了フリーエリアを戻す(own);
    if (m) throw new Error(m);
  } finally {
    await own.close().catch(() => undefined);
  }
});
