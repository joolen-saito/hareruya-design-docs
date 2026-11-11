/**
 * F02-04（支店のスマホ版ナビゲーション）の画面シード。正本: cases/F02-04_seed_data.tsv
 *
 * - 環境設定（S-F02-04-ENV・CD-ENV）・専用ブラウザ（S-F02-04-BROWSER-nnn・CD-BROWSER-037）: 作る操作が無い。
 *   専用ブラウザは、ケースの新しいブラウザ（画面幅390×844・ログアウト・カート0個）で代える。共有の設定は書き換えない。
 * - 店舗（BRANCH-A・BRANCH-B・CD-BRANCH-A）: 管理画面の店舗登録で登録する（店舗があれば内容を確かめて使う。pages/admin/f02_03_store.ts）。
 *   正本の外で決めたこと: 支店URLは f0204a・f0204b・f0204cda、店舗名の英語表記は半角英字とスペースだけ（アプリの入力規則）、
 *   住所は「東京都｜新宿区テスト｜1-1」「大阪府｜大阪市テスト｜2-2」に分けて登録（画面で連結して表示される文字は正本の住所と同じ）、
 *   ご当地晴れる屋くんの画像は正本がファイル名だけを定めるため e2e/fixtures/f02-04/ に色の違う小さな画像を置いた。
 * - カードセット（CARDSETS）: 管理画面のカードセット登録。名称に実行の印を付ける（依頼者決定 2026-10-28「印つきデータは何でも」）。
 * - カテゴリ（CATEGORIES）: カテゴリ登録CSVで第一階層と子を登録。名称に実行の印を付ける。
 * - 会員（MEMBER-nnn）: フロントの会員情報登録で登録し、メールのURLで本会員にする。管理画面のポイント履歴追加で保有ポイントを入れる。
 *   メールの前半に実行の印。会員ID・レコードIDは画面が振る。
 * - カート（CART-nnn）: 商品（グッズ商品）を画面で作り、在庫を入れ、新しいブラウザで支店Aの商品詳細画面から数量を入れてカートへ入れる。
 *   そのブラウザのクッキーをケースのブラウザへ移して使う（シード表の「専用ブラウザのサイトデータを消去し、商品画面から投入」と同じ作り）。
 *
 * 作らないシード: SEARCH-007・L-*（ユニサーチ反映・連携試験）。ケース007・031は実装しない。
 */
import { Browser } from "@playwright/test";
import path from "node:path";
import { SETUP_ADMIN } from "../config/env";
import { rc } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { defineSeed } from "./current_seed";
import { withAdminSession } from "../lib/session";
import { ensureBranch, 支店の入力 } from "../pages/admin/f02_03_store";
import { カート商品の定義, カート用商品を作る } from "../pages/admin/f02_03_cart_setup";
import { ポイントを付与する } from "../pages/admin/m05_11_order_edit";
import { 支店のゲストカートを作る, 試験カート } from "../pages/front/f02_03_cart";
import { ensureCardset } from "../pages/admin/product_masters";
import { createByCsv, createTopByCsv } from "../pages/admin/category";
import { キャッシュを削除する } from "../pages/admin/f03_04_category";
import { BranchSpPage } from "../pages/front/f02_04_branch_sp";
import { 本会員を作る, markedMail } from "./f06-member";

/** スマホの端末（spec の test.use と同じ値） */
export const スマホ = {
  viewport: { width: 390, height: 844 },
  screen: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  isMobile: true,
  hasTouch: true,
  userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
};

/**
 * 管理画面・会員登録・カートの投入は PC の画面で行う。spec の test.use（スマホの端末）は browser.newContext にも引き継がれ、
 * 管理画面がスマホの画面幅で開いて押せないことがある（F02-02 の前例）。newContext に PC の端末の印を重ねた Browser を返す。
 */
export function PC版(browser: Browser): Browser {
  const pc = {
    viewport: { width: 1280, height: 900 }, screen: { width: 1280, height: 900 }, isMobile: false, hasTouch: false, deviceScaleFactor: 1,
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  };
  return new Proxy(browser, {
    get(target, prop) {
      if (prop === "newContext") return (o: object = {}) => target.newContext({ ...pc, ...o });
      const v = (target as unknown as Record<string | symbol, unknown>)[prop];
      return typeof v === "function" ? (v as (...a: unknown[]) => unknown).bind(target) : v;
    },
  });
}

export const FIXTURES = path.resolve(__dirname, "../fixtures/f02-04");
export const 支店A: 支店の入力 = {
  店名: "テスト支店A", 店名カナ: "テストシテンエー", 店名英語: "Test Branch Alpha", 支店URL: "f0204a", 店名略称3文字: "F4A", ショップ名略称: "テスト支店A",
  郵便番号: "160-0022", 都道府県: "東京都", 住所1: "新宿区テスト", 住所2: "1-1", 電話番号: "03-1111-2222",
  地図URL: "https://replace-dev.hareruyamtg.com:8443/maps/f0204-a", 営業時間: "10:00-20:00", 画像: path.join(FIXTURES, "branch-a-hareruya.png"),
};
export const 支店B: 支店の入力 = {
  店名: "テスト支店B", 店名カナ: "テストシテンビー", 店名英語: "Test Branch Bravo", 支店URL: "f0204b", 店名略称3文字: "F4B", ショップ名略称: "テスト支店B",
  郵便番号: "530-0001", 都道府県: "大阪府", 住所1: "大阪市テスト", 住所2: "2-2", 電話番号: "06-3333-4444",
  地図URL: "https://replace-dev.hareruyamtg.com:8443/maps/f0204-b", 営業時間: "11:00-19:00", 画像: path.join(FIXTURES, "branch-b-hareruya.png"),
};
export const 支店CDA: 支店の入力 = {
  店名: "テスト支店CD-A", 店名カナ: "テストシテンシーディーエー", 店名英語: "Test Branch Charlie Delta", 支店URL: "f0204cda", 店名略称3文字: "F4C", ショップ名略称: "テスト支店CD-A",
  郵便番号: "160-0022", 都道府県: "東京都", 住所1: "新宿区テスト", 住所2: "1-1", 電話番号: "03-1111-2222",
  地図URL: "https://replace-dev.hareruyamtg.com:8443/maps/f0204-cda", 営業時間: "10:00-20:00", 画像: path.join(FIXTURES, "branch-cd-hareruya.png"),
};

defineSeed("S-F02-04-ENV", async () => { /* 環境。共有の設定は書き換えない。最初の手順の画面が確かめる */ });
defineSeed("S-F02-04-CD-ENV", async () => { /* 同上 */ });
/** 専用ブラウザ。ケースの新しいブラウザ（画面幅390×844・ログアウト・カート0個）で代える */
const defineBrowserSeed = (seedId: string): void => defineSeed(seedId, async () => { /* 作る操作が無い */ });
defineBrowserSeed("S-F02-04-BROWSER-001");
defineBrowserSeed("S-F02-04-BROWSER-002");
defineBrowserSeed("S-F02-04-BROWSER-003");
defineBrowserSeed("S-F02-04-BROWSER-004");
defineBrowserSeed("S-F02-04-BROWSER-005");
defineBrowserSeed("S-F02-04-BROWSER-008");
defineBrowserSeed("S-F02-04-BROWSER-009");
defineBrowserSeed("S-F02-04-BROWSER-013");
defineBrowserSeed("S-F02-04-BROWSER-014");
defineBrowserSeed("S-F02-04-BROWSER-015");
defineBrowserSeed("S-F02-04-BROWSER-016");
defineBrowserSeed("S-F02-04-BROWSER-017");
defineBrowserSeed("S-F02-04-BROWSER-018");
defineBrowserSeed("S-F02-04-BROWSER-019");
defineBrowserSeed("S-F02-04-BROWSER-020");
defineBrowserSeed("S-F02-04-BROWSER-021");
defineBrowserSeed("S-F02-04-BROWSER-022");
defineBrowserSeed("S-F02-04-BROWSER-023");
defineBrowserSeed("S-F02-04-BROWSER-025");
defineBrowserSeed("S-F02-04-BROWSER-032");
defineBrowserSeed("S-F02-04-BROWSER-033");
defineBrowserSeed("S-F02-04-BROWSER-036");
defineSeed("S-F02-04-CD-BROWSER-037", async () => { /* 同上 */ });

// ---- 店舗 ----
defineSeed("S-F02-04-BRANCH-A", async ({ browser, notes, seed }) => {
  await withAdminSession(PC版(browser), SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    notes.set("〔店舗ID-F0204-A〕", await ensureBranch(page, 支店A, (m) => reportSeedIssue(seed.シードID, m)));
  });
});
defineSeed("S-F02-04-BRANCH-B", async ({ browser, notes, seed }) => {
  await withAdminSession(PC版(browser), SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    notes.set("〔店舗ID-F0204-B〕", await ensureBranch(page, 支店B, (m) => reportSeedIssue(seed.シードID, m)));
  });
});
defineSeed("S-F02-04-CD-BRANCH-A", async ({ browser, notes, seed }) => {
  await withAdminSession(PC版(browser), SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    notes.set("〔店舗ID-F0204-CDA〕", await ensureBranch(page, 支店CDA, (m) => reportSeedIssue(seed.シードID, m)));
  });
});

// ---- カードセット ----
export const カードセット名 = (正本の名前: string): string => rc(正本の名前);

defineSeed("S-F02-04-CARDSETS", { needs: ["S-F02-04-BRANCH-A"] }, async ({ browser, seed, notes }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 組 = [["テストセットA", "F0204-SET-A"], ["テストセットB", "F0204-SET-B"]] as const;
  await withAdminSession(PC版(browser), SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    for (const [名前, コード] of 組) {
      notes.set(`〔カードセットID-F0204-${名前.slice(-1)}〕`, await ensureCardset(page, カードセット名(名前), カードセット名(名前), rc(コード), issue));
    }
  });
  issue("カードセットは、管理画面のカードセット登録で名称・略称に実行の印を付けて登録した（リリース日は登録当日）。支店サイトの表示対象にする設定は画面に無いので、登録したカードセットが支店Aのカードセット選択メニューに出ることで確かめた");
  const ctx = await PC版(browser).newContext({ ignoreHTTPSErrors: true, ...スマホ });
  try {
    const nav = new BranchSpPage(await ctx.newPage());
    await nav.支店トップを開く(支店A.支店URL);
    await nav.押す(nav.カードセット選択メニュー(), "カードセット選択メニュー");
    const 出ている = await nav.選択肢に出ているカードセット();
    for (const [名前] of 組) {
      if (!出ている.includes(カードセット名(名前))) throw new Error(`登録したカードセット「${カードセット名(名前)}」が、支店Aのカードセット選択メニューに出ない`);
    }
  } finally { await ctx.close(); }
});

// ---- カテゴリ ----
export const カテゴリ名 = (正本の名前: string): string => rc(正本の名前);

defineSeed("S-F02-04-CATEGORIES", { needs: ["S-F02-04-BRANCH-A"] }, async ({ browser, seed }) => {
  const issue = (m: string) => reportSeedIssue(seed.シードID, m);
  const 親 = カテゴリ名("テストカテゴリA"), 子 = カテゴリ名("テストカテゴリA-1");
  await withAdminSession(PC版(browser), SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    const 親ID = await createTopByCsv(page, { nameJp: 親, nameEn: "F0204 Test Category A", frontHide: "0", branchHide: "0" }, `f0204-cat-a-${Date.now()}.csv`, issue);
    await createByCsv(page, { nameJp: 子, nameEn: "F0204 Test Category A-1", parentId: 親ID, frontHide: "0", branchHide: "0" }, `f0204-cat-a1-${Date.now()}.csv`, issue);
  });
  issue("カテゴリは、カテゴリ登録CSVで第一階層と子を登録した（フロント非表示フラグ0・支店非表示フラグ0）。名称に実行の印を付けた");
  // カテゴリの表示はキャッシュされることがあるので、支店Aのカテゴリモーダルに出ないときだけキャッシュを削除する
  const 見える = async (): Promise<boolean> => {
    const ctx = await PC版(browser).newContext({ ignoreHTTPSErrors: true, ...スマホ });
    try {
      const nav = new BranchSpPage(await ctx.newPage());
      await nav.支店トップを開く(支店A.支店URL);
      await nav.カテゴリモーダルを開く();
      return await nav.カテゴリモーダルに出るまで待つ(親, 15_000);
    } finally { await ctx.close(); }
  };
  if (!(await 見える())) {
    await withAdminSession(PC版(browser), SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); await キャッシュを削除する(page, seed.シードID, issue); });
    issue("登録したカテゴリが支店Aのカテゴリモーダルにすぐ出なかったので、管理画面のキャッシュ管理でキャッシュを削除した");
    if (!(await 見える())) issue("キャッシュを削除しても、登録したカテゴリが支店Aのカテゴリモーダルに出なかった（ケースで確かめる）");
  }
});

// ---- 会員 ----
export const 会員 = (n: string) => ({ メール: () => markedMail(`f0204-member-${n}`), パスワード: `F0204PASS${n}` });
export const 会員036 = { メール: () => markedMail("dpf0204-036"), パスワード: "Passw0rd-F0204036" };

function defineMemberSeed(seedId: string, n: string): void {
  defineSeed(seedId, { needs: ["S-F02-04-BRANCH-A"] }, async ({ browser, notes }) => {
    const pc = PC版(browser);
    const id = await 本会員を作る(pc, { 姓: "F0204試験", 名: "会員", セイ: "シケン", メイ: "カイイン", 前半: `f0204-member-${n}`, パスワード: 会員(n).パスワード });
    notes.set(`〔会員ID-F0204-${n}〕`, id);
    await withAdminSession(pc, SETUP_ADMIN, async (page) => { page.setDefaultTimeout(60_000); await ポイントを付与する(page, id, 1234); });
  });
}
defineMemberSeed("S-F02-04-MEMBER-013", "013");
defineMemberSeed("S-F02-04-MEMBER-014", "014");
defineMemberSeed("S-F02-04-MEMBER-018", "018");
defineMemberSeed("S-F02-04-MEMBER-019", "019");
defineMemberSeed("S-F02-04-MEMBER-020", "020");
defineSeed("S-F02-04-MEMBER-036", { needs: ["S-F02-04-BRANCH-A"] }, async ({ browser, notes }) => {
  // 保有ポイント0: ポイントは付与しない
  notes.set("〔会員ID-F0204-036〕", await 本会員を作る(PC版(browser), { 姓: "F0204試験", 名: "ゼロ", セイ: "シケン", メイ: "ゼロ", 前半: "dpf0204-036", パスワード: 会員036.パスワード }));
});

// ---- カート ----
/** カートのシードが作ったブラウザの状態（シードID → クッキー）。ケースは自分のブラウザへクッキーを移す */
export const カートのブラウザたち = new Map<string, 試験カート>();

type カートの商品 = { 定義: Omit<カート商品の定義, "商品コード"> & { コード: string }; 数量: number };

function defineCartSeed(seedId: string, items: カートの商品[]): void {
  defineSeed(seedId, { needs: ["S-F02-04-BRANCH-A"] }, async ({ browser }) => {
    const issue = (m: string) => reportSeedIssue(seedId, m);
    const pc = PC版(browser);
    const made = await カート用商品を作る(pc, seedId, items.map((i) => ({ ...i.定義, 商品コード: rc(i.定義.コード) })), issue);
    const cart = await 支店のゲストカートを作る(pc, seedId, 支店A.支店URL, items.map((i, k) => ({ 商品ID: made[k].商品ID, 数量: i.数量 })));
    const 合計 = items.reduce((a, i) => a + i.数量, 0);
    if (cart.商品数 !== 合計) throw new Error(`${seedId}: カートへ入れたあとの支店トップのカートの商品数が ${cart.商品数}（${合計} のはず）`);
    issue(`支店Aのカートへ${items.map((i) => `「${i.定義.商品名}」${i.数量}個`).join("・")}を入れた順に入れ、カートの商品数が ${合計} になったことを確かめた。このブラウザの状態（クッキー）をケースのブラウザへ移して使う`);
    issue("商品はグッズ商品CSV登録で作り（商品コードに実行の印）、商品登録編集で規格を公開にし、在庫10を入庫・承認した。支店Aの商品としてフロントの画面に出る");
    カートのブラウザたち.set(seedId, cart);
  });
}
const 商品 = (コード: string, 商品名: string): カートの商品["定義"] => ({ コード, 商品名, 価格: "1000", 在庫: 10 });

defineCartSeed("S-F02-04-CART-010", [
  { 定義: 商品("F0204CART010A", "カート商品甲010"), 数量: 2 },
  { 定義: 商品("F0204CART010B", "カート商品乙010"), 数量: 1 },
]);
defineCartSeed("S-F02-04-CART-011", [
  { 定義: 商品("F0204CART011A", "カート商品甲011"), 数量: 2 },
  { 定義: 商品("F0204CART011B", "カート商品乙011"), 数量: 1 },
]);
defineCartSeed("S-F02-04-CART-012", [
  { 定義: 商品("F0204CART012A", "カート商品甲012"), 数量: 2 },
  { 定義: 商品("F0204CART012B", "カート商品乙012"), 数量: 1 },
]);
defineCartSeed("S-F02-04-CART-035", [{ 定義: 商品("F0204-CART-035A", "カート商品-035"), 数量: 1 }]);
