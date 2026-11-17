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
 * ログインのあとに開くダッシュボードは、画面を出したあとに売上の集計（アドレスの末尾 /sale_chart）を裏で読みに行く。
 * その応答が返る前に次の画面へ移ると、裏の要求が「次の画面が発行した送信用のトークン（CSRF）」の入る前のセッションを書き戻し、
 * 次の画面の登録・検索の送信が、エラーの表示なしに同じ画面へ戻る（応答 200）。アプリのセッションの置き場（Redis）は要求ごとの排他をしない。
 * 2026-11-12 の調べ（開発環境の事前準備で止まった未判定596件の trace）: 最後のブラウザでこの裏の要求が中断されていた回の多く（約190件）で、
 * その直後の最初の登録・検索の送信が 200 で同じ画面に戻っていた。裏の要求が終わってから進んだブラウザでは、最初の登録の送信は266件中253件が成功（302）し、中断されたブラウザでは158件中109件が200で戻っていた。
 * そこで、ダッシュボードに着いたら、裏の要求が終わるまで待ってから次へ進む（来なければ15秒で先へ進む）。
 */
function dashboardBackgroundDone(page: Page): Promise<unknown> {
  return page
    .waitForResponse((r) => new URL(r.url()).pathname.endsWith("/sale_chart"), { timeout: 15_000 })
    .then((r) => r.finished())
    .catch(() => null);
}

/**
 * 管理画面のログイン画面を開き、ログインIDの欄が出るまで待つ。
 * 2026-11-13 10:15 ごろ、開発環境の GET /admin/login が「応答 200・本文 0 バイト」の白い画面を返し、
 * ログインIDの欄を30分待ち続けてテストの時間切れになった（M08-01-017・F05-04-013）。
 * 欄が60秒で出なければ開き直し（最大3回、間に15秒）、それでも出なければ環境の問題として止める。
 */
async function ログイン画面を開く(page: Page): Promise<void> {
  const 欄 = page.locator("#login_id");
  let 最後 = "";
  for (let k = 0; k < 4; k++) {
    if (k > 0) await page.waitForTimeout(15_000);
    const res = await page.goto(adminUrl("/login"), { timeout: 120_000 }).catch((e: Error) => { 最後 = e.message.split("\n")[0]; return null; });
    if (res) 最後 = `応答 ${res.status()}`;
    if (await 欄.waitFor({ state: "visible", timeout: 60_000 }).then(() => true, () => false)) return;
  }
  throw new Error(`管理画面のログイン画面にログインIDの欄が出ない（4回開いた。最後は ${最後}）。開発環境の応答の問題で、手順の前で止めた`);
}

export async function loginAdmin(page: Page, account: Account): Promise<void> {
  await ログイン画面を開く(page);
  await page.locator("#login_id").fill(account.loginId);
  await page.locator("#password").fill(account.password);
  const background = dashboardBackgroundDone(page);
  let [res] = await Promise.all([
    page.waitForNavigation({ waitUntil: "domcontentloaded" }),
    page.getByRole("button", { name: "ログイン" }).click(),
  ]);
  const why = `管理画面にログインできない（${account.loginId}）`;
  // ログインの送信（302）は通ったのに、移った先のダッシュボード（/admin/）だけが一時的に 500 を返すことがある
  // （2026-11-12 18:25 ごろ M10-04・M09-07 など約20件）。ダッシュボードを最大3回開き直す
  for (let k = 0; k < 3 && (res?.status() ?? 0) >= 500 && new RegExp(`/${ADMIN_ROUTE}/?$`).test(new URL(page.url()).pathname); k++) {
    await page.waitForTimeout(5_000);
    res = await page.goto(adminUrl("/"), { waitUntil: "domcontentloaded", timeout: 120_000 });
  }
  expect(res?.status() ?? 0, `${why}: 応答が異常`).toBeLessThan(400);
  await expect(page, why).not.toHaveURL(/\/login/);
  // ログイン後の画面だけにある表示（画面上部の「○○ 様」）
  await expect(page.locator("header, nav").first(), why).toContainText("様");
  // ダッシュボードに着いたときだけ、裏の売上の集計が終わるのを待つ（上の説明）
  if (new RegExp(`/${ADMIN_ROUTE}/?$`).test(new URL(page.url()).pathname)) await background;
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
        && (await page.locator("header, nav").first().innerText().catch(() => "")).includes("様");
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
