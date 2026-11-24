import { defineConfig, devices } from "@playwright/test";
import { BASE_URL } from "./config/env";

// 「早く諦める」の回（lib/seed_give_up.ts）。tools/pw_run.sh が与えていなければ、この起動を1回とする。
// 設定はワーカーでも読み直されるが、ワーカーは親の環境変数を受け継ぐので、同じ起動の中では同じ値になる
process.env.E2E_SEED_RUN_ID ||= `pw-${new Date().toISOString().replace(/[-:.]/g, "")}-${process.pid}`;

/**
 * 結合テストケース（integration_test/casegen/all_test_cases.tsv）を実行する。
 * テストデータは画面から作るので、1ケースの時間は長い。機能ごとに分けて流す（npx playwright test spec/m13）。
 */
export default defineConfig({
  testDir: "./spec",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  // シードを画面から作る時間を含む（イベント31件を登録するケースがある）
  timeout: 900_000,
  expect: { timeout: 10_000 },
  // エビデンス（手順ごとの画面・確かめの合否）は evidence/ に書き出す（lib/evidence_reporter.ts）
  reporter: [["list"], ["html", { open: "never" }], ["./lib/evidence_reporter.ts"]],
  // ≪共有の設定≫（店舗ID 1・13 の高額商品閾値）を M04-33・M04-34 が書き換えたまま残していれば、起動の終わりに決まった値へ戻す。印が無ければ何もしない（2026-11-15）
  globalTeardown: "./lib/teardown_shared_thresholds.ts",
  use: {
    baseURL: BASE_URL,
    ignoreHTTPSErrors: true,
    locale: "ja-JP",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // 1回の操作（入力・押す など）の時間切れ。無かったので、無い入力欄を待ちつづけて10分以上止まった（2026-11-21 M03-10 の 022・F04-03）。
    // 開発環境は1画面に1分を超えることがあるので、長めに3分。画面の読み込みの待ち（navigation）はこの設定の外
    actionTimeout: 180_000,
  },
  // --lang=ja-JP: 日付の入力欄（input type=date）の表示はブラウザの起動時の言語に従う（locale では変わらない）。
  // 無いと「10/27/2026」「mm/dd/yyyy」と英語の形で写る（M12-09）。locale は navigator.language・Accept-Language 用
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], acceptDownloads: true, locale: "ja-JP", launchOptions: { args: ["--lang=ja-JP"] } } }],
});
