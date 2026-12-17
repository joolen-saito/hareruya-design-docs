/**
 * F02-03 支店のグローバルナビ（PC版）。正本: cases/F02-03_test_cases.tsv
 * 050（2026-12-02 追加）: 印つきのカードセットと商品を作って索引に載せ、表示用HTMLは印つきのカードセットに DB で書く。「連携試験支店」は支店A。
 * カードセット（003〜006）・カテゴリ（034〜038）は、共有のマスタへ足さず、環境にある既存のカードセット・カテゴリ・商品で代える（各ケースの注記）。
 */
import { Browser, Page, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { expect, caseTest } from "../../lib/case";
import { SETUP_ADMIN } from "../../config/env";
import { withAdminSession } from "../../lib/session";
import { 登録済みのカードセットの名前 } from "../../pages/admin/f02_03_cart_setup";
import { FrontProductList } from "../../pages/front/f03_01_product_list";
import { LoginPage } from "../../pages/front/f06_03_login";
import { BranchNavPage } from "../../pages/front/f02_03_nav";
import { 詳細検索モーダルが閉じ切るのを待つ } from "../../pages/front/f03_03_detail_search";
import { CategoryPage, createByCsv, purgeCategories } from "../../pages/admin/category";
import { キャッシュを削除する } from "../../pages/admin/f03_04_category";
import { RUN_MARK, rc } from "../../lib/run_marker";
import { registerRestore } from "../../lib/shared_restore";
import { FIXTURES, カートのブラウザたち, 会員055パスワード, 会員055メール, 会員パスワード, 会員メール, 支店A, 支店B, 支店B039, 支店B056, 空白なし, 画像の支店を用意する, 登録のそろった支店 } from "../../seeds/f02-03";
import type { 試験支店 } from "../../lib/store_pick";
import { 地図URLのある店舗を探す } from "../../lib/store_pick";
import { 検索の試験データを読む, 連携の試験データを読む, 連携の値050 } from "../../seeds/f02-03";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const 画像の注記 = () => note("ご当地晴れる屋くんの画像は、正本がファイル名（branch-a.png・branch-b.png）だけを定めるため、色の違う小さな画像を試験用に作って使った（正本の外の補い）");

/** 試験会員でログインする（事前準備の「ログイン済みの状態」） */
async function ログインしておく(page: import("@playwright/test").Page, メール: string, パスワード: string): Promise<void> {
  const login = new LoginPage(page);
  await login.ログイン画面を開く("本店");
  await login.ログインする(メール, パスワード);
}

caseTest("IT-F02-03-001", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  const r: Record<string, string> = {};
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { r.A上 = await n.テキスト(n.ヘッダの支店名()); r.A下 = await n.テキスト(n.フッタの支店名()); });
  await step(3, async () => { await n.支店トップを開く(支店B.支店URL); });
  await step(4, async () => { r.B上 = await n.テキスト(n.ヘッダの支店名()); r.B下 = await n.テキスト(n.フッタの支店名()); });
  await expected(async () => {
    expect.soft(r.A上, "支店Aの画面上部の支店名").toBe(支店A.店名);
    expect.soft(r.A下, "支店Aの画面下部の支店名").toBe(支店A.店名);
    expect.soft(r.B上, "支店Bの画面上部の支店名").toBe(支店B.店名);
    expect.soft(r.B下, "支店Bの画面下部の支店名").toBe(支店B.店名);
  });
});

caseTest("IT-F02-03-002", async ({ page, browser, step, expected }) => {
  const 画像の店 = await 画像の支店を用意する(browser);
  const n = new BranchNavPage(page);
  const bytes: Record<string, Buffer | null> = {};
  await step(1, async () => { await n.支店トップを開く(画像の店.A.支店URL); bytes.A = await n.ご当地晴れる屋くんのバイト列(); });
  await step(2, async () => { await n.支店トップを開く(画像の店.B.支店URL); bytes.B = await n.ご当地晴れる屋くんのバイト列(); });
  await expected(async () => {
    const a = fs.readFileSync(path.join(FIXTURES, "branch-a.png")), b = fs.readFileSync(path.join(FIXTURES, "branch-b.png"));
    expect.soft(bytes.A !== null && bytes.A.equals(a), "支店Aに表示された画像が、支店A用の画像（branch-a.png）と同じか").toBe(true);
    expect.soft(bytes.B !== null && bytes.B.equals(b), "支店Bに表示された画像が、支店B用の画像（branch-b.png）と同じか").toBe(true);
  });
  画像の注記();
});

caseTest("IT-F02-03-007", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.詳細検索ボタン().click({ timeout: 30_000 }); await page.waitForTimeout(1000); });
  await expected(async () => {
    await expect.soft(n.詳細検索モーダル(), "詳細検索モーダル").toHaveClass(/is-visible/);
  });
});

caseTest("IT-F02-03-008", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await expect(n.ヘッダの支店名(), "画面上部").toBeVisible(); });
  await expected(async () => {
    await expect.soft(n.ポイントの数字(), "ポイントの表示（表示されない）").toHaveCount(0);
    await expect.soft(n.ポイントの導線(), "ポイントの導線（表示されない）").toHaveCount(0);
  });
});

caseTest("IT-F02-03-009", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await ログインしておく(page, 会員メール(), 会員パスワード);
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  const v: string[] = [];
  await step(2, async () => { for (const t of await n.ポイントの数字().allInnerTexts()) v.push(t.replace(/\s+/g, " ").trim()); });
  await expected(async () => {
    expect.soft(v.length, "ポイント欄の数").toBeGreaterThan(0);
    expect.soft(v.every((t) => t === "1,200"), "ポイント欄の数字（すべて1,200）").toBe(true);
  });
});

caseTest("IT-F02-03-010", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await ログインしておく(page, 会員メール(), 会員パスワード);
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.押して遷移する(n.ポイントの導線()); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "移った先の画面（マイページ）").toMatch(/\/mypage\/?$/);
  });
});

caseTest("IT-F02-03-011", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.押して遷移する(n.ログインの導線()); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "移った先の画面（ログイン画面）").toMatch(/\/mypage\/login$/);
  });
});

caseTest("IT-F02-03-012", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await ログインしておく(page, 会員メール(), 会員パスワード);
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.押して遷移する(n.マイページの導線()); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "移った先の画面（マイページ）").toMatch(/\/mypage\/?$/);
  });
});

caseTest("IT-F02-03-013", async ({ page, browser, step, expected }) => {
  const n = new BranchNavPage(page);
  await ログインしておく(page, 会員メール(), 会員パスワード);
  let ログイン済み = 0, 未ログイン = 0;
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); ログイン済み = (await n.ログアウトの導線().first().isVisible()) ? 1 : 0; });
  await step(2, async () => {
    const ctx = await browser.newContext({ baseURL: page.url(), ignoreHTTPSErrors: true });
    try {
      const p2 = await ctx.newPage();
      const n2 = new BranchNavPage(p2);
      await n2.支店トップを開く(支店A.支店URL);
      未ログイン = await n2.ログアウトの導線().count();
    } finally { await ctx.close(); }
  });
  await expected(async () => {
    expect.soft(ログイン済み, "会員ログイン済みの画面のログアウトの導線の数").toBeGreaterThan(0);
    expect.soft(未ログイン, "会員未ログインの画面のログアウトの導線の数").toBe(0);
  });
});

caseTest("IT-F02-03-014", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await step(1, async () => { await n.支店のログイン画面を開く(支店A.支店URL); });
  await step(2, async () => { await n.押して遷移する(n.ヘッダのロゴ()); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname.replace(/\/$/, ""), "移った先の画面（支店ECTOP）").toBe(`/ja/${支店A.支店URL}`);
  });
});

caseTest("IT-F02-03-015", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await step(1, async () => { await n.支店のログイン画面を開く(支店A.支店URL); });
  await step(2, async () => { await n.押して遷移する(n.フッタのロゴ()); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname.replace(/\/$/, ""), "移った先の画面（支店ECTOP）").toBe(`/ja/${支店A.支店URL}`);
  });
});

caseTest("IT-F02-03-039", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  const r: Record<string, string> = {};
  const 読む = async (k: string) => {
    r[`${k}郵便`] = await n.テキスト(n.店舗情報の郵便番号()); r[`${k}住所`] = await n.テキスト(n.店舗情報の住所());
    r[`${k}電話`] = await n.テキスト(n.店舗情報の電話());
    // 営業時間の行が画面に無いとき（店舗に営業時間が出ない）も時間切れで止めず、空として読んで期待結果の確かめで「表示されていない」と示す
    r[`${k}営業`] = (await n.店舗情報の営業時間().count()) > 0 ? await n.テキスト(n.店舗情報の営業時間()) : "";
  };
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); await 読む("A"); });
  // 支店Bは、営業時間を含む全項目が登録済みの元からある支店を、流すときに選ぶ（店舗ID 5006 は 12/1 に営業時間が空になり比べる値にならなかった。2026-12-02 直す）
  const 支店B店 = 登録のそろった支店([支店A.id]) ?? 支店B039;
  await step(2, async () => { note(`支店Bは、営業時間を含む全項目が登録されている元からある店舗（${支店B店.店名}）で表した（福岡店は店舗営業時間が未登録で、比べる値にならない。店舗の登録値は書き換えない）`);
    await n.支店トップを開く(支店B店.支店URL); await 読む("B"); });
  await expected(async () => {
    for (const [k, s] of [["A", 支店A], ["B", 支店B店]] as const) {
      expect.soft(r[`${k}郵便`], `支店${k}の郵便番号`).toContain(s.郵便番号);
      expect.soft(空白なし(r[`${k}住所`]), `支店${k}の住所`).toContain(空白なし(`${s.都道府県}${s.住所1}${s.住所2}`));
      // 画面は登録した値をそのまま出すので、店舗に登録されている値（店舗は作らず、元からある店舗の登録値を読む）と比べる
      expect.soft(r[`${k}電話`], `支店${k}の電話番号`).toContain(s.電話番号);
      expect.soft(空白なし(r[`${k}営業`]), `支店${k}の営業時間`).toContain(空白なし(s.営業時間));
    }
  });
});

caseTest("IT-F02-03-040", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  // 地図URLの入った既存の店舗に読み替える（支店Aの成田店には登録が無い）。比べる値を、操作の前に読んで決める
  const 店 = 地図URLのある店舗を探す([], "支店A（GOOGLE MAP URL の入った店舗）");
  note(`支店Aは、店舗の登録に Google map埋め込みURL の入った既存の店舗「${店.店名}」（店舗ID ${店.id}・支店URL ${店.支店URL}）に読み替えた（店舗は作らず、登録値は読むだけ）。期待する新しいタブのアドレスは、その店舗の登録値「${店.地図URL}」`);
  await step(1, async () => { await n.支店トップを開く(店.支店URL); });
  let tab: import("@playwright/test").Page | null = null;
  await step(2, async () => { tab = await n.押して新しいタブを開く(n.地図のリンク()); });
  await expected(async () => {
    expect.soft(tab?.url() ?? "", "新しいタブで開いたアドレス（店舗ごとに設定されているGOOGLE MAPのURL）").toBe(店.地図URL);
  });
});

/** 支店ECTOPのフッタのリンクを押して、移った先の画面のアドレスを確かめる */
function フッタのリンク先(名前: string, 先: RegExp): import("../../lib/case").CaseBody {
  return async ({ page, step, expected }) => {
    const n = new BranchNavPage(page);
    let 応答 = 0;
    await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
    await step(2, async () => {
      // 移った先のアドレスが合っていても、画面が無い（404 など）なら遷移先の画面は表示されていないので、画面の応答も控える
      const onResp = (r: import("@playwright/test").Response) => { if (r.request().isNavigationRequest() && r.request().frame() === page.mainFrame()) 応答 = r.status(); };
      page.on("response", onResp);
      try { await n.押して遷移する(n.フッタのリンク(名前)); } finally { page.off("response", onResp); }
      note(`移った先の画面: アドレス「${new URL(page.url()).pathname}」・応答 ${応答}`);
    });
    await expected(async () => {
      expect.soft(new URL(page.url()).pathname, `移った先の画面（${名前}）のアドレス`).toMatch(先);
      expect.soft(応答 > 0 && 応答 < 400, `移った先の画面が表示された（応答 ${応答}。404 などのエラーの画面でない）`).toBe(true);
    });
  };
}
caseTest("IT-F02-03-041", フッタのリンク先("当サイトについて", /\/rules$/));
// 042: プライバシーポリシー → 会員規約画面（設計書 13-2）。会員規約画面のアドレスは正本・設計書に無いので、
// F02-02-048 と同じく、移った先の画面の見出しに「会員規約」を含むことで確かめる（アドレスは注記に残す）
caseTest("IT-F02-03-042", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  let 見出し = "";
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => {
    await n.押して遷移する(n.フッタのリンク("プライバシーポリシー"));
    見出し = ((await page.locator(".ec-pageHeader h1, main h1, h1:not(.p-hareruya-header__logo)").first().innerText({ timeout: 10_000 }).catch(() => "")) ?? "").trim();
    note(`移った先の画面: アドレス「${new URL(page.url()).pathname}」・画面の見出し「${見出し}」`);
  });
  await expected(async () => {
    expect.soft(見出し, "会員規約画面へ遷移した（画面の見出し）").toContain("会員規約");
  });
});
caseTest("IT-F02-03-043", フッタのリンク先("特定商取引法に基づく表記", /transaction_notation$/));
caseTest("IT-F02-03-044", フッタのリンク先("お問い合わせ", /\/contact$/));

caseTest("IT-F02-03-052", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await expect(n.カートのリンク(), "カートの導線").toBeVisible(); });
  await step(3, async () => { await n.マウスオーバーする(n.カートのリンク()); await page.waitForTimeout(800); });
  await expected(async () => {
    await expect.soft(n.カートの商品数(), "カートの商品数（表示されない）").toHaveCount(0);
    await expect.soft(n.カートの商品概要(), "マウスオーバーで表示される商品概要（表示されない）").toHaveCount(0);
  });
});

caseTest("IT-F02-03-055", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await ログインしておく(page, 会員055メール(), 会員055パスワード);
  const v: string[] = [];
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { for (const t of await n.ポイントの数字().allInnerTexts()) v.push(t.replace(/\s+/g, " ").trim()); });
  await expected(async () => {
    expect.soft(v.length, "ポイント欄の数（非表示にならない）").toBeGreaterThan(0);
    expect.soft(v.every((t) => t === "0"), "ポイント欄の数字（すべて0）").toBe(true);
  });
});

caseTest("IT-F02-03-056", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  const 店 = 地図URLのある店舗を探す([], "支店B-056（GOOGLE MAP URL の入った店舗）");
  note(`試験支店B-056は、店舗の登録に Google map埋め込みURL の入った既存の店舗「${店.店名}」（店舗ID ${店.id}・支店URL ${店.支店URL}）に読み替えた（店舗は作らず、登録値は読むだけ）。期待する新しいタブのアドレスは、その店舗の登録値「${店.地図URL}」`);
  await step(1, async () => { await n.支店トップを開く(店.支店URL); });
  let tab: import("@playwright/test").Page | null = null;
  await step(2, async () => { tab = await n.押して新しいタブを開く(n.地図のリンク()); });
  await expected(async () => {
    expect.soft(tab?.url() ?? "", "新しいタブで開いたアドレス（店舗ごとに設定されているGOOGLE MAPのURL）").toBe(店.地図URL);
  });
});

// =====================================================================
// 以下、2026-11-10 の方針（既存データ・画面で作ったデータへの読み替え）で足したケース
// =====================================================================

const T = 15_000;

/** カートのシードが作ったブラウザの状態（クッキー）を、このケースのブラウザへ移す（事前準備の「ブラウザセッションを…へ関連付ける」の代え） */
async function カートのブラウザにする(page: Page, seedId: string): Promise<void> {
  const cart = カートのブラウザたち.get(seedId);
  if (!cart) throw new Error(`${seedId} のブラウザの状態が無い`);
  await page.context().addCookies(cart.cookies);
  note(`「ブラウザセッションを${seedId.replace("S-F02-03-", "")}へ関連付ける」は、シードがカートへ入れたブラウザのクッキーをこのケースのブラウザへ移して代えた（セッション識別子はDBで直接設定する作業のため）`);
}
const 追加順の注記 = () => note("カート明細の追加日時（正本はDBで2026-09-01 10:00・10:05に設定）は、シードがカートへ入れた順で代えた。カートの一覧はカート明細の番号順（＝入れた順）に並ぶ");

// ---- カードセット選択（003・004）: 共有のマスタ（カードセット）へ試験セットを足さず、既存のカードセットで代える ----

const カードセットの注記 = () => note("カードセットは共有のマスタなので「試験セットA・B」を登録せず、環境にある既存のカードセットで代えた（メニューの先頭の2件を試験セットA・Bに読み替える。登録済みのカードセットは管理画面の商品マスターの選択肢で確かめる）");

caseTest("IT-F02-03-003", async ({ page, browser, step, expected }) => {
  const n = new BranchNavPage(page);
  カードセットの注記();
  let 選択肢: { 名前: string; 値: string }[] = [];
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カードセットメニューを開く(); 選択肢 = await n.カードセットの選択肢(); });
  await expected(async () => {
    const 登録済み = await withAdminSession(browser, SETUP_ADMIN, (p) => 登録済みのカードセットの名前(p));
    expect.soft(選択肢.length, "カードセット選択メニューの選択肢の数（2件以上）").toBeGreaterThanOrEqual(2);
    for (const o of 選択肢.slice(0, 2)) expect.soft(登録済み.includes(o.名前), `選択肢「${o.名前}」がカードセット管理に登録されている`).toBe(true);
  });
});

caseTest("IT-F02-03-004", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  カードセットの注記();
  await n.支店トップを開く(支店A.支店URL);
  const 選択肢 = await n.カードセットの選択肢();
  if (選択肢.length < 2) throw new Error(`カードセット選択メニューの選択肢が ${選択肢.length} 件しかない（2件以上必要）`);
  const [A, B] = 選択肢;
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カードセットを選ぶ(A.値); });
  await step(3, async () => { await n.カードセットを選ぶ(B.値); });
  await expected(async () => {
    await expect.soft(n.カードセットの表示(), `選択中のカードセットの表示（「${B.名前}」）`).toHaveText(B.名前, { timeout: T });
    await expect.soft(n.カードセットの値(), `選択中のカードセットの値（「${B.名前}」のID）`).toHaveValue(B.値, { timeout: T });
    expect.soft(A.値 === (await n.カードセットの値().inputValue()), `「${A.名前}」は選択されていない`).toBe(false);
  });
});

// ---- 商品検索（005・006）: ユニサーチは画面で作った商品がすぐ出ないので、すでに出ている既存の商品で代える ----

const 検索の注記 = () => note("検索は外部の検索索引（ユニサーチ）から出る。画面で作った商品はすぐには出ないので「検索対象カード」などを登録せず、支店Aの商品一覧にすでに出ている既存の商品・カードセットで代えた");

/** 支店Aの商品一覧（カードセット指定は任意）の先頭の商品の表示名（既存の商品。ユニサーチにすでに載っているもの） */
async function 既存の商品名(page: Page, カードセットID?: string): Promise<string> {
  const name = await 既存の商品名か空(page, カードセットID);
  if (!name) throw new Error(`支店Aの商品一覧${カードセットID ? `（カードセット ${カードセットID}）` : ""}に、検索語に使える既存の商品が出ていない`);
  return name;
}
async function 既存の商品名か空(page: Page, カードセットID?: string): Promise<string | undefined> {
  const list = new FrontProductList(page);
  await list.open(`/ja/${支店A.支店URL}`, `/products/search${カードセットID ? `?cardset=${カードセットID}` : ""}`);
  await list.結果を待つ();
  const cards = await list.カードを読む();
  return cards.map((c) => c.表示名).find((t) => t !== "" && t.length <= 40);
}

/** 支店Aの商品一覧の先頭の商品の、索引の商品名（カードの画像の説明＝装飾のない商品名）と、画面の表示名。既存の商品（ユニサーチにすでに載っているもの） */
async function 既存の商品の索引の名前(page: Page): Promise<{ 商品名: string; 表示名: string }> {
  const list = new FrontProductList(page);
  await list.open(`/ja/${支店A.支店URL}`, "/products/search");
  await list.結果を待つ();
  const c = (await list.カードを読む()).find((x) => x.商品名 !== "" && x.商品名.length <= 40);
  if (!c) throw new Error("支店Aの商品一覧に、検索語に使える既存の商品（装飾のない商品名が40文字以内）が出ていない");
  return { 商品名: c.商品名, 表示名: c.表示名 };
}

caseTest("IT-F02-03-005", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  検索の注記();
  // 検索語は、画面の表示名（装飾つき）でなく、索引の商品名（装飾のない商品名）そのもの。サジェストの応答を記録して、候補が返らない原因を切り分ける
  const { 商品名, 表示名 } = await 既存の商品の索引の名前(page);
  note(`検索語（商品名）は既存の商品の索引の商品名「${商品名}」で代えた（画面の表示名は「${表示名}」）`);
  const 応答: string[] = [];
  const onResp = async (r: import("@playwright/test").Response) => {
    if (!/suggest/i.test(r.url()) || r.request().resourceType() === "document") return;
    const body = await r.text().catch(() => "");
    応答.push(`${r.status()} ${decodeURIComponent(r.url()).replace(/^https?:\/\/[^/]+/, "")} → ${body.replace(/\s+/g, " ").slice(0, 160)}`);
  };
  page.on("response", onResp);
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.商品検索に入れる(商品名); });
  await expected(async () => {
    await expect.soft(n.検索の候補(), `商品名サジェストに「${商品名}」が表示される`).toContainText(商品名, { timeout: 30_000 });
  });
  page.off("response", onResp);
  note(`入力のたびのサジェストの応答（${応答.length}件）: ${応答.slice(-3).join(" ／ ") || "なし"}`);
});

/** 支店Aの商品一覧を条件（アドレスの引数）で開き、出た商品（商品IDと名前）と「商品数」の表示を読む */
async function 一覧の結果(page: Page, 条件: string): Promise<{ 商品: { 商品ID: string; 名前: string }[]; 件数: number | null }> {
  const list = new FrontProductList(page);
  await list.open(`/ja/${支店A.支店URL}`, `/products/search?${条件}`);
  await list.結果を待つ();
  const cards = await list.カードを読む();
  return { 商品: cards.map((c) => ({ 商品ID: c.商品ID, 名前: c.商品名 || c.表示名 })), 件数: await list.商品数の値() };
}
/** 「商品数」の表示と出た商品の数が合う（ページ送りの先に残りが無い）ときだけ、全部を読めたとする */
const 全部読めた = (r: { 商品: unknown[]; 件数: number | null }) => r.件数 !== null && r.件数 === r.商品.length;

caseTest("IT-F02-03-006", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  // 試験セットA・B と3商品は、S-F02-03-SEARCH・S-F02-03-UNISEARCH のシードが画面で作り、検索サービスの索引への反映を待ったもの（名前は実行の印つき）
  const d = 検索の試験データを読む();
  note(`試験セットAは「${d.セットA.名}」（カードセットID ${d.セットA.ID}）、試験セットBは「${d.セットB.名}」（${d.セットB.ID}）。検索語「検索対象カード」は、実行の印つきの商品名「${d.対象.商品名}」。` +
    `商品は、検索対象カード「${d.対象.商品名}」（商品ID ${d.対象.商品ID}・試験セットA）、検索対象外カード「${d.対象外.商品名}」（${d.対象外.商品ID}・試験セットA）、検索対象カード別セット「${d.別セット.商品名}」（${d.別セット.商品ID}・試験セットB）`);
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => {
    if (!(await n.カードセットの選択肢()).some((c) => c.値 === d.セットA.ID)) throw new Error(`カードセット選択メニューに試験セットA「${d.セットA.名}」（${d.セットA.ID}）が出ていない`);
    await n.カードセットを選ぶ(d.セットA.ID);
  });
  await step(3, async () => { await n.商品検索に入れる(d.対象.商品名); });
  const list = new FrontProductList(page);
  await step(4, async () => { await n.押して遷移する(n.検索ボタン()); await list.結果を待つ(); });
  await expected(async () => {
    const u = new URL(page.url());
    expect.soft(u.searchParams.get("cardset"), "絞り込みのカードセット（試験セットA）").toBe(d.セットA.ID);
    expect.soft(u.searchParams.get("product"), "絞り込みの検索語（検索対象カード）").toBe(d.対象.商品名);
    const 出た = (await list.カードを読む()).map((c) => c.商品ID);
    expect.soft(出た, `試験セットAと検索語「検索対象カード」の両方に当たる商品（${d.対象.商品ID}）だけが出る`).toEqual([d.対象.商品ID]);
    expect.soft(出た, `別のカードセットの同じ語の商品（検索対象カード別セット ${d.別セット.商品ID}）は出ない`).not.toContain(d.別セット.商品ID);
    expect.soft(出た, `同じカードセットの別の語の商品（検索対象外カード ${d.対象外.商品ID}）は出ない`).not.toContain(d.対象外.商品ID);
    await expect.soft(list.カード(d.対象.商品ID), `検索対象カード（商品ID ${d.対象.商品ID}）のカード`).toBeVisible();
  });
});

// ---- 連携（050。2026-12-02 追加）: カードセットの表示用HTMLが商品一覧より上に出る ----
// 支店「連携試験支店」は支店A。カードセット・商品は S-F02-03-L-CARDSET-050・L-PRODUCT-050 のシードが印つきで作り、検索サービスの索引への反映を待ったもの。
caseTest("IT-F02-03-050", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  const list = new FrontProductList(page);
  const d = 連携の試験データを読む();
  const v = 連携の値050();
  note(`支店「連携試験支店」は支店A（${支店A.店名}）。カードセット「連携試験セット001」は実行の印つきの「${v.カードセット名}」（カードセットID ${d.カードセットID}）、` +
    `商品「連携商品001」は「${v.商品名}」（商品ID ${d.商品.商品ID}）として作った`);
  let 位置: { html: number | null; 一覧: number | null; 見える: boolean } = { html: null, 一覧: null, 見える: false };
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => {
    if (!(await n.カードセットの選択肢()).some((c) => c.値 === d.カードセットID)) throw new Error(`カードセット選択メニューに「${v.カードセット名}」（${d.カードセットID}）が出ていない`);
    await n.カードセットを選ぶ(d.カードセットID);
  });
  await step(3, async () => { await n.商品検索に入れる(v.商品名); });
  await step(4, async () => {
    await n.押して遷移する(n.検索ボタン());
    await list.結果を待つ();
    note(`商品一覧に出た商品: ${(await list.カードを読む()).map((c) => `${c.商品名}（${c.商品ID}）`).join("、") || "なし"}`);
  });
  await step(5, async () => {
    const html = page.getByText(v.表示用HTML, { exact: false }).first();
    位置 = { html: await list.上端の位置(html), 一覧: await list.上端の位置(list.結果領域), 見える: (await html.count()) > 0 && await html.isVisible() };
    note(`表示用HTML「${v.表示用HTML}」の上端 ${位置.html ?? "（画面に無い）"}・商品一覧の上端 ${位置.一覧 ?? "（無い）"}（ページの上端からの位置）`);
  });
  await expected(async () => {
    expect.soft(new URL(page.url()).searchParams.get("cardset"), `絞り込みのカードセット（${v.カードセット名}）`).toBe(d.カードセットID);
    expect.soft(位置.見える, `カードセットの表示用HTML「${v.表示用HTML}」が表示されている`).toBe(true);
    expect.soft(位置.html !== null && 位置.一覧 !== null && 位置.html < 位置.一覧, "表示用HTMLが商品一覧より上にある").toBe(true);
  });
});

// ---- カート（016〜019・022〜031・051・053・054・058） ----

caseTest("IT-F02-03-016", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await expected(async () => {
    await expect.soft(n.カートのドロップダウン(), "カート内の商品一覧").toBeVisible({ timeout: T });
    await expect.soft(n.カートの商品概要(), "カート内の商品の数（2商品）").toHaveCount(2, { timeout: T });
    await expect.soft(n.カートの商品("試験Foilカード"), "「試験Foilカード」").toBeVisible({ timeout: T });
    await expect.soft(n.カートの商品("試験サプライ"), "「試験サプライ」").toBeVisible({ timeout: T });
  });
});

caseTest("IT-F02-03-017", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await page.mouse.move(100, 700, { steps: 5 }); await page.waitForTimeout(800); });
  await expected(async () => {
    await expect.soft(n.カートのドロップダウン(), "カートの商品一覧が開いていない（非表示）").not.toHaveClass(/is-active/, { timeout: T });
  });
});

caseTest("IT-F02-03-018", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  追加順の注記();
  await カートのブラウザにする(page, "S-F02-03-CART-BASE");
  let 並び: string[] = [];
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { 並び = await n.カートの商品名の並び(); });
  await expected(async () => {
    expect.soft(並び, "カート内の商品の表示順（追加日時の昇順）").toEqual(["【Foil】試験Foilカード", "試験サプライ"]);
  });
});

caseTest("IT-F02-03-019", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE");
  let バッジ = "", 合計 = "";
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { バッジ = await n.テキスト(n.カートの商品数()); });
  await step(3, async () => { await n.カートを開く(); 合計 = await n.テキスト(n.カートの合計数の表示()); });
  await expected(async () => {
    expect.soft(バッジ, "カートの商品数").toBe("4");
    expect.soft(合計, "商品一覧内の合計商品数").toBe("4");
  });
});

// 020・021（2026-11-30 追加）: 送料無料条件（金額・共有の設定）はシードがケースの間だけ10000円にし、ケースの終わりに元へ戻す（seeds/f02-03.ts）
const 送料無料の欄 = (page: Page) => page.locator(".p-hareruya-header__cart-dropdown-shipping");
const 送料無料の注記 = () => note("送料無料条件（金額）は全員で使う共有の設定のため、シードで書き換える前に元の値を控え、ケースの終わりに店舗基本設定の画面で元へ戻す");

caseTest("IT-F02-03-020", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE");
  let 残り = "";
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => {
    await expect(送料無料の欄(page), "送料無料までの金額の欄").toBeVisible({ timeout: T });
    残り = await n.テキスト(送料無料の欄(page));
  });
  await expected(async () => {
    送料無料の注記();
    expect.soft(空白なし(残り), "送料無料までの残り金額（合計6000円・条件10000円）").toBe("あと¥4,000で送料無料");
  });
});

caseTest("IT-F02-03-021", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-THRESHOLD");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await expect(n.カートの商品("F0203-THRESHOLD"), "カートの商品「F0203-THRESHOLD」").toBeVisible({ timeout: T }); });
  await expected(async () => {
    送料無料の注記();
    await expect.soft(送料無料の欄(page), "送料無料までの金額の欄（表示されない）").toHaveCount(0, { timeout: T });
  });
});

caseTest("IT-F02-03-022", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await expect(n.カートの商品("試験Foilカード"), "「試験Foilカード」の商品概要").toBeVisible({ timeout: T }); });
  await expected(async () => {
    const item = n.カートの商品("試験Foilカード");
    await expect.soft(item.locator(".c-hareruya-label--language"), "カード商品の言語コード").toHaveText("JP", { timeout: T });
    await expect.soft(item.locator(".p-hareruya-header__cart-item-condition"), "カード商品の状態").toHaveText("NM", { timeout: T });
    await expect.soft(item.locator(".p-hareruya-header__cart-item-name-text"), "商品名").toHaveText("【Foil】試験Foilカード", { timeout: T });
  });
});

caseTest("IT-F02-03-023", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await expect(n.カートの商品("試験サプライ"), "「試験サプライ」の商品概要").toBeVisible({ timeout: T }); });
  await expected(async () => {
    const item = n.カートの商品("試験サプライ");
    await expect.soft(item.locator(".c-hareruya-label--language"), "カード言語（表示されない）").toHaveCount(0);
    await expect.soft(item.locator(".p-hareruya-header__cart-item-condition"), "状態（表示されない）").toHaveCount(0);
  });
});

caseTest("IT-F02-03-024", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  追加順の注記();
  await カートのブラウザにする(page, "S-F02-03-CART-BASE-024");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await n.カートの商品("試験Foilカード-024").locator("[data-cart-item-delete]").click({ timeout: T }); });
  await expected(async () => {
    await expect.soft(n.カートの商品("試験Foilカード-024"), "「試験Foilカード-024」（カート内から削除）").toHaveCount(0, { timeout: T });
    await expect.soft(n.カートの商品("試験サプライ-024"), "「試験サプライ-024」（残る）").toHaveCount(1, { timeout: T });
    await expect.soft(n.カートの商品概要(), "カート内の商品の数").toHaveCount(1, { timeout: T });
    // 残った商品が画像で読めるよう、撮る間はカートの商品一覧を開いたままにする
    await n.カートの一覧を開いたまま保つ();
  });
});

caseTest("IT-F02-03-025", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE-025");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await n.カートの商品("試験Foilカード-025").locator("[data-cart-item-decrement]").click({ timeout: T }); });
  await expected(async () => {
    await expect.soft(n.カートの商品("試験Foilカード-025").locator(".p-hareruya-header__cart-item-quantity-input"), "「試験Foilカード-025」の商品数").toHaveValue("1", { timeout: T });
  });
});

caseTest("IT-F02-03-026", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-ONE");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await expect(n.カートの商品("数量下限商品").locator("[data-cart-item-decrement]"), "「数量下限商品」のマイナスボタン").toBeVisible({ timeout: T }); });
  await expected(async () => {
    await expect.soft(n.カートの商品("数量下限商品").locator("[data-cart-item-decrement]"), "「数量下限商品」のマイナスボタン（押せない）").toBeDisabled({ timeout: T });
  });
});

caseTest("IT-F02-03-028", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE-028");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await n.カートの商品("試験Foilカード-028").locator("[data-cart-item-increment]").click({ timeout: T }); });
  await expected(async () => {
    await expect.soft(n.カートの商品("試験Foilカード-028").locator(".p-hareruya-header__cart-item-quantity-input"), "「試験Foilカード-028」の商品数").toHaveValue("3", { timeout: T });
  });
});

caseTest("IT-F02-03-029", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-FULL");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await expect(n.カートの商品("在庫上限商品").locator("[data-cart-item-increment]"), "「在庫上限商品」のプラスボタン").toBeVisible({ timeout: T }); });
  await expected(async () => {
    await expect.soft(n.カートの商品("在庫上限商品").locator("[data-cart-item-increment]"), "「在庫上限商品」のプラスボタン（押せない）").toBeDisabled({ timeout: T });
  });
});

caseTest("IT-F02-03-030", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートのリンクを押して遷移する(); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "移った先の画面（カート）").toMatch(/\/cart\/?$/);
  });
});

caseTest("IT-F02-03-031", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await n.押して遷移する(n.カートページへの導線()); });
  await expected(async () => {
    expect.soft(new URL(page.url()).pathname, "移った先の画面（カート）").toMatch(/\/cart\/?$/);
  });
});

caseTest("IT-F02-03-051", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-BASE-051");
  let バッジ = "", 合計 = "";
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { バッジ = await n.テキスト(n.カートの商品数()); });
  await step(3, async () => { await n.カートを開く(); 合計 = await n.テキスト(n.カートの合計数の表示()); });
  await expected(async () => {
    expect.soft(バッジ, "カートの商品数").toBe("1");
    expect.soft(合計, "商品一覧内の合計商品数").toBe("1");
  });
});

caseTest("IT-F02-03-053", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  追加順の注記();
  await カートのブラウザにする(page, "S-F02-03-CART-MIX-053");
  note("「在庫なし商品-053」の在庫0は、カートへ入れたあとにDBで、この実行で作った商品の在庫の行だけを0にして作った（シード表は出庫-1の承認）");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => {
    await expect(n.カートの商品("在庫なし商品-053"), "「在庫なし商品-053」の商品概要").toBeVisible({ timeout: T });
    await expect(n.カートの商品("在庫あり商品-053"), "「在庫あり商品-053」の商品概要").toBeVisible({ timeout: T });
  });
  await expected(async () => {
    const 無 = n.カートの商品("在庫なし商品-053"), 有 = n.カートの商品("在庫あり商品-053");
    await expect.soft(無.locator("[data-cart-item-decrement]"), "在庫なしのマイナスボタン（表示されない）").toHaveCount(0);
    await expect.soft(無.locator(".p-hareruya-header__cart-item-quantity-input"), "在庫なしの商品数（表示されない）").toHaveCount(0);
    await expect.soft(無.locator("[data-cart-item-increment]"), "在庫なしのプラスボタン（表示されない）").toHaveCount(0);
    await expect.soft(有.locator("[data-cart-item-decrement]"), "在庫ありのマイナスボタン").toBeVisible({ timeout: T });
    await expect.soft(有.locator(".p-hareruya-header__cart-item-quantity-input"), "在庫ありの商品数").toHaveValue("2", { timeout: T });
    await expect.soft(有.locator("[data-cart-item-increment]"), "在庫ありのプラスボタン").toBeVisible({ timeout: T });
  });
});

caseTest("IT-F02-03-054", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CART-NOFOIL-054");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await expect(n.カートの商品("試験カード-054"), "「試験カード-054」の商品概要").toBeVisible({ timeout: T }); });
  await expected(async () => {
    await expect.soft(n.カートの商品("試験カード-054").locator(".p-hareruya-header__cart-item-name-text"), "商品名（【Foil】を付けない）").toHaveText("試験カード-054", { timeout: T });
  });
});

caseTest("IT-F02-03-058", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  await カートのブラウザにする(page, "S-F02-03-CBCART-058");
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await n.カートを開く(); });
  await step(3, async () => { await expect(n.カートの商品("カート商品F0203-CB058-A"), "「カート商品F0203-CB058-A」の商品概要").toBeVisible({ timeout: T }); });
  await expected(async () => {
    await expect.soft(n.カートの商品("カート商品F0203-CB058-A").locator(".p-hareruya-header__cart-item-name-text"), "商品名（【Foil】が付かない）").toHaveText("カート商品F0203-CB058-A", { timeout: T });
  });
});

// ---- 外部サイトへのリンク（045・046） ----

function 外部リンク(名前: string, 先: string): import("../../lib/case").CaseBody {
  return async ({ page, step, expected }) => {
    const n = new BranchNavPage(page);
    let 開いた先 = "";
    await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
    await step(2, async () => { 開いた先 = await n.押して新しいタブのアドレスを読む(n.フッタのリンク(名前)); });
    await expected(async () => {
      expect.soft(開いた先.replace(/[?#].*$/, "").replace(/\/+$/, ""), `新しいタブで開いたアドレス（${名前}）`).toBe(先);
    });
  };
}
caseTest("IT-F02-03-045", 外部リンク("晴れる屋X", "https://x.com/hareruya_mtg"));
caseTest("IT-F02-03-046", 外部リンク("晴れる屋Channel", "https://www.youtube.com/channel/UC1l7GtlvAmCOXRlxjImbWvw"));

// ---- カテゴリ（034〜038）: 共有のカテゴリへ子を足さず、環境にある既存のカテゴリで代える ----

const カテゴリの注記 = () => note("カテゴリは共有のマスタ（最新セット・スタンダードなどの既存カテゴリ）へ試験用の子カテゴリを足さず、環境にある既存のカテゴリのツリーで代えた（表示されているカテゴリが、メニューのツリーに出ることを確かめる）");

/** カテゴリバーのボタンにマウスを乗せ、ドロップダウンの1列目の項目が出るのを待つ */
async function カテゴリを開く(n: BranchNavPage, type: string): Promise<void> {
  await n.マウスオーバーする(n.カテゴリバーのボタン(type));
  await expect(n.カテゴリの項目(type, 1).first(), `「${type}」のカテゴリの1列目`).toBeVisible({ timeout: 30_000 });
}

type 管理のカテゴリ = { id: string; 親: string; 名前: string; フロント非表示: boolean; 支店非表示: boolean; 検索パラメータ: string };

/** 管理画面（カテゴリ登録/編集）の「CSVダウンロード」で、登録されたカテゴリの一覧を読む */
async function 管理画面のカテゴリ(browser: Browser): Promise<管理のカテゴリ[]> {
  return withAdminSession(browser, SETUP_ADMIN, async (p) => {
    const c = new CategoryPage(p);
    await c.openTop();
    return (await c.downloadCsv()).map((r) => ({
      id: r["カテゴリID"] ?? "", 親: (r["親カテゴリID"] ?? "") === "0" ? "" : (r["親カテゴリID"] ?? ""), 名前: r["カテゴリ名(日)"] ?? "",
      フロント非表示: r["フロント非表示フラグ"] === "1", 支店非表示: r["支店非表示フラグ"] === "1", 検索パラメータ: (r["検索パラメータ"] ?? "").trim(),
    }));
  });
}

/** 支店のツリーに出るべきカテゴリ（フロント非表示でも支店非表示でもない） */
const 支店に表示できる = (r: 管理のカテゴリ) => !r.フロント非表示 && !r.支店非表示;
const 表示できる子 = (rows: 管理のカテゴリ[], 親: string) => rows.filter((r) => r.親 === 親 && 支店に表示できる(r));

/**
 * ツリーの項目と、管理画面で登録されたカテゴリを照らす。開発環境はほかの方も使うので、ツリーを読む前と後の2回読み、
 * 2回とも支店に表示できるカテゴリは「出るべき」、2回とも支店に表示しないカテゴリは「出てはいけない」とする（間に変わったものは数えない）。
 * 欠け: 出るべきなのにツリーに無い。余分: 出てはいけないのにツリーにある（フロント非表示で検索パラメータを持つ子は、
 * 表示する親の下では出る設計なので、余分に数えない）。支店非表示: 支店非表示なのにツリーにある。
 */
function ツリーと照らす(前: 管理のカテゴリ[], 後: 管理のカテゴリ[], ツリー: { id: string; 名前: string }[], 範囲: (rows: 管理のカテゴリ[]) => 管理のカテゴリ[]) {
  const a = 範囲(前), b = 範囲(後);
  const 両方 = (f: (r: 管理のカテゴリ) => boolean) => a.filter((r) => f(r) && b.some((x) => x.id === r.id && f(x)));
  const 出る = new Set(ツリー.map((c) => c.id));
  const 名 = (r: 管理のカテゴリ) => `${r.名前}（カテゴリID ${r.id}）`;
  return {
    欠け: 両方(支店に表示できる).filter((r) => !出る.has(r.id)).map(名),
    余分: 両方((r) => !支店に表示できる(r) && !(r.フロント非表示 && !r.支店非表示 && r.検索パラメータ !== "" && r.親 !== "")).filter((r) => 出る.has(r.id)).map(名),
    支店非表示: 両方((r) => r.支店非表示).filter((r) => 出る.has(r.id)).map(名),
  };
}
const ツリーの照合の注記 = () => note("出るべきカテゴリは、管理画面（カテゴリ登録/編集）の「CSVダウンロード」で読んだ登録内容（フロント非表示でも支店非表示でもないカテゴリ）とし、ツリーの項目とカテゴリIDで照らした。開発環境はほかの方も使うので、ツリーを読む前と後の2回読み、両方で同じ設定のカテゴリだけを数えた");

caseTest("IT-F02-03-034", async ({ page, browser, step, expected }) => {
  const n = new BranchNavPage(page);
  カテゴリの注記();
  ツリーの照合の注記();
  let 一列目: { id: string; 名前: string }[] = [], 二列目: { id: string; 名前: string }[] = [];
  let 親: { id: string; 名前: string } | undefined;
  let 前: 管理のカテゴリ[] = [];
  const 子の表示 = new Map<string, { 名前: string; 見える: boolean }>();
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => {
    前 = await 管理画面のカテゴリ(browser);
    await カテゴリを開く(n, "all");
    一列目 = await n.カテゴリの項目のIDと名前("all", 1);
    // 管理画面で支店に表示できる子を持つ第一階層のうち、ツリーの1列目で最初に並ぶものにマウスを乗せて、子のツリーを出す
    親 = 一列目.find((c) => 表示できる子(前, c.id).length > 0);
    if (!親) throw new Error("ツリーの第一階層に、管理画面で支店に表示できる子カテゴリを持つカテゴリが無い");
    const 親の項目 = n.カテゴリの項目のID("all", 1, 親.id);
    await 親の項目.scrollIntoViewIfNeeded();
    await n.マウスオーバーする(親の項目);
    await expect(n.カテゴリの項目("all", 2).first(), "子カテゴリの列").toBeVisible({ timeout: 30_000 });
    二列目 = await n.カテゴリの項目のIDと名前("all", 2);
    // 子カテゴリがツリーに見えているかは、ツリーを開いている間（手順2の中）に確かめる（期待結果の確かめで管理画面のCSVを読み直す間にドロップダウンが閉じるため）
    for (const c of 表示できる子(前, 親.id).slice(0, 8)) 子の表示.set(c.id, { 名前: c.名前, 見える: await n.カテゴリの項目のID("all", 2, c.id).isVisible().catch(() => false) });
    await n.ツリーを開いたまま保つ("all");
  });
  await expected(async () => {
    const 後 = await 管理画面のカテゴリ(browser);
    const 第一階層 = ツリーと照らす(前, 後, 一列目, (rows) => rows.filter((r) => r.親 === ""));
    expect.soft(一列目.length, "カテゴリツリーの第一階層の項目数（1件以上）").toBeGreaterThan(0);
    expect.soft(第一階層.欠け, "管理画面で支店に表示できる第一階層のカテゴリが、すべてツリーの第一階層に出る（出ないカテゴリ）").toEqual([]);
    expect.soft(第一階層.余分, "管理画面で支店に表示しない（フロント非表示・支店非表示の）第一階層のカテゴリは、ツリーに出ない（出たカテゴリ）").toEqual([]);
    const 子 = ツリーと照らす(前, 後, 二列目, (rows) => rows.filter((r) => r.親 === 親!.id));
    expect.soft(子.欠け, `第一階層「${親!.名前}」にマウスを乗せて出る子カテゴリに、管理画面で支店に表示できる子カテゴリがすべて出る（出ないカテゴリ）`).toEqual([]);
    expect.soft(子.支店非表示, `第一階層「${親!.名前}」の子カテゴリのうち、支店非表示のものはツリーに出ない（出たカテゴリ）`).toEqual([]);
    for (const c of 表示できる子(後, 親!.id).filter((c) => 子の表示.has(c.id))) {
      expect.soft(子の表示.get(c.id)!.見える, `子カテゴリ「${c.名前}」がツリーに出る（ツリーを開いている間に確かめた）`).toBe(true);
    }
    note(`ツリーの第一階層（${一列目.length}件）: ${一列目.map((c) => c.名前).join("、")}`);
    note(`第一階層「${親!.名前}」（カテゴリID ${親!.id}）にマウスを乗せて出た子カテゴリ（${二列目.length}件）: ${二列目.map((c) => c.名前).join("、")}`);
    await 詳細検索モーダルが閉じ切るのを待つ(page);
  });
});

caseTest("IT-F02-03-035", async ({ page, browser, step, expected }) => {
  const n = new BranchNavPage(page);
  // 正本の事前準備②「最新セット（カテゴリID 1）の子に最新セット試験、その子に最新セット子A」。孫を持つ子が既存のデータに無いことがあるので、
  // 印つきの名前で2階層を足し、ケースの終わりに必ず画面から削除して戻す（共有のカテゴリには印の無いデータを残さない）
  const 子名 = rc("最新セット試験"), 孫名 = rc("最新セット子A");
  note("カテゴリ「最新セット」（カテゴリID 1）の子「最新セット試験」とその子「最新セット子A」は、共有のマスタに印の無いデータを足さないよう、実行の印を付けた名前でカテゴリ登録CSVから作り、ケースの終わりに画面から削除して戻した（カテゴリナビ表示キャッシュは作ったあと・戻したあとに削除した）");
  let 子ID = "", 孫ID = "";
  const 戻す = async () => {
    await withAdminSession(browser, SETUP_ADMIN, async (p) => {
      p.setDefaultTimeout(60_000);
      // 子を持つカテゴリは消せないので、孫 → 子の順に消す
      await purgeCategories(p, (r) => r["カテゴリ名(日)"] === 孫名, "IT-F02-03-035 の印つきカテゴリ（孫）", () => undefined);
      await purgeCategories(p, (r) => r["カテゴリ名(日)"] === 子名, "IT-F02-03-035 の印つきカテゴリ（子）", () => undefined);
      await キャッシュを削除する(p, "IT-F02-03-035", () => undefined);
    });
  };
  const 残りがない = async () => withAdminSession(browser, SETUP_ADMIN, async (p) => {
    const c = new CategoryPage(p);
    await c.openTop();
    return !(await c.downloadCsv()).some((r) => [子名, 孫名].includes(r["カテゴリ名(日)"] ?? ""));
  });
  registerRestore("IT-F02-03-035 が足した最新セットの子・孫カテゴリ", { 子名, 孫名 }, 戻す, 残りがない);
  await withAdminSession(browser, SETUP_ADMIN, async (p) => {
    p.setDefaultTimeout(60_000);
    const stamp = Date.now();
    子ID = await createByCsv(p, { nameJp: 子名, nameEn: `Latest set test ${RUN_MARK}`, parentId: "1" }, `f0203-035-child-${stamp}.csv`, () => undefined);
    孫ID = await createByCsv(p, { nameJp: 孫名, nameEn: `Latest set child A ${RUN_MARK}`, parentId: 子ID }, `f0203-035-grand-${stamp}.csv`, () => undefined);
    await キャッシュを削除する(p, "IT-F02-03-035", () => undefined);
  });
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  let 一列目: string[] = [], 二列目: string[] = [], 三列目: string[] = [];
  await step(2, async () => {
    await カテゴリを開く(n, "latest-set");
    一列目 = await n.カテゴリの項目の名前("latest-set", 1);
    await expect(n.カテゴリの項目("latest-set", 2).first(), "最新セットの子カテゴリの列").toBeVisible({ timeout: 30_000 });
    二列目 = await n.カテゴリの項目の名前("latest-set", 2);
    // 子カテゴリ（最新セット試験）にマウスを乗せ、その子（最新セット子A）の列を出す。ツリーを開いたまま（マウスを乗せたまま）撮る
    const 子の項目 = n.カテゴリの項目のID("latest-set", 2, 子ID);
    await 子の項目.scrollIntoViewIfNeeded().catch(() => undefined);
    await n.マウスオーバーする(子の項目);
    await expect(n.カテゴリの項目("latest-set", 3).first(), "子カテゴリの子カテゴリ（ツリーの3列目）").toBeVisible({ timeout: 30_000 });
    三列目 = await n.カテゴリの項目の名前("latest-set", 3);
  });
  await expected(async () => {
    expect.soft(一列目.length, "最新セットのカテゴリ（1件）").toBe(1);
    expect.soft(二列目, "最新セットの子カテゴリに「最新セット試験」が出る").toContain(子名);
    expect.soft(三列目, "「最新セット試験」の子カテゴリに「最新セット子A」が出る（ツリーの3列目）").toContain(孫名);
  });
});

caseTest("IT-F02-03-036", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  カテゴリの注記();
  let 名前: string[] = [];
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { 名前 = (await n.カテゴリバーの全ボタン().allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()); });
  await expected(async () => {
    for (const f of ["スタンダード", "パイオニア", "モダン", "レガシー", "統率者", "その他"]) {
      expect.soft(名前.includes(f), `フォーマットメニューの項目「${f}」`).toBe(true);
    }
    for (const type of ["standard", "pioneer", "modern", "legacy", "commander", "others"]) {
      await expect.soft(n.カテゴリバーのボタン(type), `カテゴリバーの項目（${type}）が見える`).toBeVisible();
    }
    await 詳細検索モーダルが閉じ切るのを待つ(page);
  });
});

caseTest("IT-F02-03-037", async ({ page, browser, step, expected, capture }) => {
  const n = new BranchNavPage(page);
  カテゴリの注記();
  ツリーの照合の注記();
  const フォーマット: [string, string][] = [["standard", "スタンダード"], ["pioneer", "パイオニア"], ["modern", "モダン"], ["legacy", "レガシー"], ["commander", "統率者"]];
  const 子: Record<string, { 起点: { id: string; 名前: string }[]; 子: { id: string; 名前: string }[] }> = {};
  let 前: 管理のカテゴリ[] = [];
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => {
    前 = await 管理画面のカテゴリ(browser);
    for (const [type] of フォーマット) {
      await n.ツリーの開閉を戻す();
      await カテゴリを開く(n, type);
      await expect(n.カテゴリの項目(type, 2).first(), `「${type}」の子カテゴリの列`).toBeVisible({ timeout: 30_000 });
      子[type] = { 起点: await n.カテゴリの項目のIDと名前(type, 1), 子: await n.カテゴリの項目のIDと名前(type, 2) };
    }
  });
  await expected(async () => {
    const 後 = await 管理画面のカテゴリ(browser);
    for (const [type, 名] of フォーマット) {
      const t = 子[type];
      expect.soft(t.子.length, `フォーマット「${名}」にツリー表示される子カテゴリの数（1件以上）`).toBeGreaterThan(0);
      expect.soft(t.起点.length, `フォーマット「${名}」のツリーの起点（1件）`).toBe(1);
      const 起点 = t.起点[0];
      if (!起点) continue;
      const r = ツリーと照らす(前, 後, t.子, (rows) => rows.filter((x) => x.親 === 起点.id));
      expect.soft(r.欠け, `フォーマット「${名}」（${起点.名前}）に登録された、支店に表示できる子カテゴリがすべてツリーに出る（出ないカテゴリ）`).toEqual([]);
      expect.soft(r.支店非表示, `フォーマット「${名}」（${起点.名前}）の子カテゴリのうち、支店非表示のものはツリーに出ない（出たカテゴリ）`).toEqual([]);
      note(`フォーマット「${名}」のツリー: 起点「${起点.名前}」（カテゴリID ${起点.id}）、子カテゴリ（${t.子.length}件）: ${t.子.map((c) => c.名前).join("、")}`);
      // フォーマットごとに、ツリーを開いた画面を撮る（開いた子カテゴリを赤枠で示す）
      await n.ツリーの開閉を戻す();
      await カテゴリを開く(n, type);
      await expect(n.カテゴリの項目(type, 2).first(), `「${type}」の子カテゴリの列`).toBeVisible({ timeout: 30_000 });
      for (const c of 表示できる子(後, 起点.id).filter((c) => 表示できる子(前, 起点.id).some((x) => x.id === c.id)).slice(0, 6)) {
        await expect.soft(n.カテゴリの項目のID(type, 2, c.id), `フォーマット「${名}」に登録された子カテゴリ「${c.名前}」がツリーに出る`).toBeVisible();
      }
      await n.ツリーを開いたまま保つ(type);
      await 詳細検索モーダルが閉じ切るのを待つ(page);
      await capture(`フォーマット「${名}」のツリー`);
    }
  });
});

caseTest("IT-F02-03-038", async ({ page, browser, step, expected }) => {
  const n = new BranchNavPage(page);
  カテゴリの注記();
  const 期待のカテゴリ = ["その他カード", "Secret Lair シリーズ一覧", "その他商品", "セット詰め合わせ", "サプライ・グッズ", "BOX/パック/未開封製品"];
  // 事前準備②（6つのカテゴリが登録済み）は、共有のマスタを書き換えないため環境の既存カテゴリで代えている。
  // 2026-11-13 の開発環境には「Secret Lair シリーズ一覧」「その他商品」「BOX/パック/未開封製品」が無く（「Secret Lair」はある）、
  // 画面の不具合でないのに不合格になった。最上位のカテゴリ（管理画面のカテゴリ登録/編集。読むだけ）に無い名前があれば、
  // 事前準備を満たさないので手順の前で止める（未判定）。
  const 最上位 = await withAdminSession(browser, SETUP_ADMIN, async (p) => {
    const c = new CategoryPage(p);
    await c.openTop();
    return (await c.rowValues()).map((r) => r.nameJp.replace(/\s+/g, ""));
  });
  const 無い = 期待のカテゴリ.filter((c) => !最上位.includes(c.replace(/\s+/g, "")));
  if (無い.length) throw new Error(`事前準備②を満たさない: 環境の最上位のカテゴリに「${無い.join("」「")}」が無い（共有のマスタなので E2E は足さない）`);
  let 名前: string[] = [];
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await カテゴリを開く(n, "others"); 名前 = await n.カテゴリの項目の名前("others", 1); });
  await expected(async () => {
    for (const c of 期待のカテゴリ) {
      expect.soft(名前.some((t) => t.replace(/\s+/g, "") === c.replace(/\s+/g, "")), `その他のツリーのカテゴリ「${c}」`).toBe(true);
    }
  });
});

// ---- 画面幅390px（059・060）: ブラウザの表示領域を幅390pxにして代える ----

const 狭い画面の注記 = () => note("専用ブラウザプロファイル（画面幅390px）は、ブラウザの表示領域を幅390pxにして代えた");

caseTest("IT-F02-03-059", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  狭い画面の注記();
  await page.setViewportSize({ width: 390, height: 844 });
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await expect(n.下のナビ(), "画面下部へ固定された並び").toBeVisible({ timeout: T }); });
  await expected(async () => {
    await expect.soft(n.商品検索の入力(), "ヘッダのキーワード検索").toBeVisible();
    await expect.soft(n.ヘッダのリンク("ログイン").locator("visible=true"), "ヘッダのログイン（表示されない）").toHaveCount(0);
    await expect.soft(n.ポイントの数字().locator("visible=true"), "ヘッダのポイント（表示されない）").toHaveCount(0);
    await expect.soft(n.下のナビのリンク("ログイン").locator("visible=true"), "画面下部の並びの「ログイン」").toHaveCount(1);
    await expect.soft(n.下のナビ().getByText(/ポイント|\d\s*pt/).locator("visible=true"), "画面下部の並びのポイント（表示されない）").toHaveCount(0);
    await expect.soft(n.下のナビのリンク("ログアウト").locator("visible=true"), "画面下部の並びのログアウト（表示されない）").toHaveCount(0);
  });
});

caseTest("IT-F02-03-060", async ({ page, step, expected }) => {
  const n = new BranchNavPage(page);
  狭い画面の注記();
  await ログインしておく(page, 会員メール(), 会員パスワード);
  await page.setViewportSize({ width: 390, height: 844 });
  await step(1, async () => { await n.支店トップを開く(支店A.支店URL); });
  await step(2, async () => { await expect(n.下のナビ(), "画面下部へ固定された並び").toBeVisible({ timeout: T }); });
  await expected(async () => {
    await expect.soft(n.商品検索の入力(), "ヘッダのキーワード検索").toBeVisible();
    await expect.soft(n.ポイントの数字().locator("visible=true"), "ヘッダのポイント（表示されない）").toHaveCount(0);
    await expect.soft(n.下のナビのリンク("マイページ").locator("visible=true"), "画面下部の並びの「マイページ」").toHaveCount(1);
    await expect.soft(n.下のナビ().getByText("1,200").locator("visible=true"), "画面下部の並びの保有ポイント1,200").toHaveCount(1);
    await expect.soft(n.下のナビのリンク("ログアウト").locator("visible=true"), "画面下部の並びのログアウトの導線").toHaveCount(1);
  });
});
