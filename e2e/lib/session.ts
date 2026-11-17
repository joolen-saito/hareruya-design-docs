/** 管理画面へのログイン。ケースの「新しいブラウザセッションで…ログイン」は、テストごとの新しいコンテキストで行う */
import { Browser, BrowserContext, Page, expect } from "@playwright/test";
import { 店舗登録画面 } from "./store_create_ban";
import { 生きたブラウザ } from "./live_browser";
import { ADMIN_BASE_URL, ADMIN_ROUTE, BASE_URL } from "../config/env";

export type Account = { loginId: string; password: string };

export const adminUrl = (p = "") => `${ADMIN_BASE_URL}/${ADMIN_ROUTE}${p}`;

/**
 * 開発用のデバッグ表示（画面下のツールバー）は、ボタンを覆って押せなくする。試験の対象ではないので隠す。
 * 無い環境では何も起きない。
 */
export async function hideDebugToolbar(context: BrowserContext): Promise<void> {
  // ツールバーの中身は別の要求で読み込まれる。その要求を止めれば表示されない
  await context.route("**/_wdt/**", (route) => route.abort());
}

/**
 * ログインの送信のあと、アプリはダッシュボードへ移す。ダッシュボードは売上の集計などの重い処理をし、共有の開発環境では
 * 30秒以上返らないことがある（2026-11-12。ほかの管理画面は1秒以内）。テストはログインのたびにダッシュボードを開いていて、
 * それ自体が環境の負荷になりうる。そこでログインの間だけ、ダッシュボードへの移動をブラウザの中で新着情報管理の一覧へ差し替え、
 * サーバーにダッシュボードを要求しない（ログイン後にダッシュボードの中身を確かめるテストは無い）。
 * E2E_LOGIN_SKIP_DASHBOARD=0 で、ダッシュボードへ移る元の動きに戻す。
 */
const skipDashboard = process.env.E2E_LOGIN_SKIP_DASHBOARD !== "0";
const isLoginPost = (u: URL): boolean => u.toString().split("?")[0] === adminUrl("/login");
const isDashboardUrl = (loc: string): boolean => {
  const url = new URL(loc, adminUrl("/login"));
  const base = new URL(adminUrl(""));
  return url.host === base.host && url.pathname.replace(/\/+$/, "") === base.pathname.replace(/\/+$/, "");
};

export async function loginAdmin(page: Page, account: Account): Promise<void> {
  await page.goto(adminUrl("/login"));
  // 待ち時間を付ける（付けないと、入力欄の無い画面でテスト全体の時間切れ＝30分まで待つ。2026-11-13 M03-13 の 051）
  await page.locator("#login_id").fill(account.loginId, { timeout: 60_000 });
  await page.locator("#password").fill(account.password, { timeout: 60_000 });
  // ログインの送信の応答（ダッシュボードへの転送）を受け取り、転送先だけを新着情報管理の一覧に書き換えて返す（Cookie などの見出しはそのまま）。
  // ブラウザが自動でたどる転送の先は差し替えられないので、送信の応答の側で書き換える
  const toNews = async (route: import("@playwright/test").Route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const res = await route.fetch({ maxRedirects: 0 });
    const headers = res.headers();
    if (res.status() >= 300 && res.status() < 400 && headers.location && isDashboardUrl(headers.location)) {
      return route.fulfill({ response: res, headers: { ...headers, location: adminUrl("/content/news") } });
    }
    return route.fulfill({ response: res });
  };
  if (skipDashboard) await page.route(isLoginPost, toNews);
  try {
    const [res] = await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded" }),
      page.getByRole("button", { name: "ログイン" }).click(),
    ]);
    const why = `管理画面にログインできない（${account.loginId}）`;
    let status = res?.status() ?? 0;
    // 新着情報管理の一覧を開く権限の無い管理者（権限を絞った試験管理者など）は、その画面にログイン後の表示が出ない。
    // そのときは、アプリのもとの行き先（ダッシュボード）を開き直す（2026-11-13 M04-31 の 031）
    const onNews = new URL(page.url()).pathname.endsWith("/content/news");
    const header = async () => (await page.locator("header, nav").first().innerText({ timeout: 15_000 }).catch(() => ""));
    if (skipDashboard && onNews && (status >= 400 || !(await header()).includes("様"))) {
      const again = await page.goto(adminUrl("/"), { waitUntil: "domcontentloaded", timeout: 120_000 });
      status = again?.status() ?? 0;
    }
    expect(status, `${why}: 応答が異常`).toBeLessThan(400);
    await expect(page, why).not.toHaveURL(/\/login/);
    // ログイン後の画面だけにある表示（画面上部の「○○ 様」）
    await expect(page.locator("header, nav").first(), why).toContainText("様");
  } finally {
    if (skipDashboard) await page.unroute(isLoginPost, toNews).catch(() => undefined);
  }
}

/**
 * 1回の起動（プロセス）の中で、管理者ごとのログイン状態（Cookie）を覚えておく（依頼者決定 2026-11-11「シードの使い回しを進めて」）。
 * シードの準備は1件の中で管理画面に7回ほどログインし直し、1回あたり約7秒（ログイン画面＋送信＋ダッシュボード）かかっていた。
 * 覚えた状態で開くときは、軽い管理画面（新着情報管理の一覧。約1秒・画面上部にログイン中の名前が出る）を開き、
 * ログイン画面へ移されたら（自動ログアウト・パスワードの変更など）その場でこれまでどおりログインする。
 * ログインし直したときは続きの処理がダッシュボードから始まり、使い回したときは新着情報管理の一覧から始まる（どちらも管理画面のログイン後の画面）。
 * E2E_ADMIN_SESSION_REUSE=0 で、毎回ログインする元の動きに戻す。
 */
const adminStates = new Map<string, Awaited<ReturnType<BrowserContext["storageState"]>>>();
const reuseAdminSession = process.env.E2E_ADMIN_SESSION_REUSE !== "0";

/** シードを画面から作るための、別のブラウザセッション（ケースのセッションを汚さない） */
export async function withAdminSession<T>(testBrowser: Browser, account: Account, fn: (page: Page, context: BrowserContext) => Promise<T>): Promise<T> {
  // ケースの終わりの戻し（時間切れのあと）では、テストのブラウザが閉じている。そのときは戻すためのブラウザで開く（lib/live_browser.ts）
  const browser = await 生きたブラウザ(testBrowser);
  const saved = reuseAdminSession ? adminStates.get(account.loginId) : undefined;
  // 管理画面はいつも PC の画面で開く。spec の test.use（スマホの端末）は browser.newContext にも引き継がれ、管理画面がスマホの幅で開いて
  // 検索欄が一覧の行を覆った（2026-11-14 F02-02 のシードの在庫編集）。値は Desktop Chrome の既定と同じなので、PC の spec では何も変わらない
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true,
    viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, isMobile: false, hasTouch: false, ...(saved ? { storageState: saved } : {}) });
  try {
    await hideDebugToolbar(context);
    // 店舗の新規作成は禁止（lib/store_create_ban.ts）。店舗登録画面への通信そのものを遮断する（部品の止めを通らない経路の保険）
    await context.route(店舗登録画面, (r) => r.abort("blockedbyclient"));
    const page = await context.newPage();
    let loggedIn = false;
    if (saved) {
      const res = await page.goto(adminUrl("/content/news"), { timeout: 60_000 }).catch(() => null);
      loggedIn = !!res && res.ok() && !/\/login/.test(new URL(page.url()).pathname)
        // 待ち時間を付ける（画面上部の無い画面でテスト全体の時間切れまで待っていた。2026-11-13 M03-13 の 021）。読めなければログインし直す
        && (await page.locator("header, nav").first().innerText({ timeout: 15_000 }).catch(() => "")).includes("様");
    }
    if (!loggedIn) {
      if (saved) await context.clearCookies();
      await loginAdmin(page, account);
    }
    const out = await fn(page, context);
    if (reuseAdminSession) adminStates.set(account.loginId, await context.storageState());
    return out;
  } catch (e) {
    adminStates.delete(account.loginId);
    throw e;
  } finally {
    await context.close();
  }
}
