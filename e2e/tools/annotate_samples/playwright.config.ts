/**
 * エビデンスの赤い枠・文字（lib/annotate.ts）の見本を作る。手元の HTML（file://）だけを開く。アプリ・DB には繋がない。
 *
 *   cd e2e && npx playwright test -c tools/annotate_samples
 *   cd e2e && E2E_ANNOTATE=0 npx playwright test -c tools/annotate_samples   # 比べるための、印を書かない撮り方
 *
 * 見本の画像は ANNOTATE_SAMPLES_DIR（既定 test-results/annotate_samples/out）に書く。
 */
import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  outputDir: "../../test-results/annotate_samples/results",
  workers: 1,
  timeout: 120_000,
  expect: { timeout: 5_000 },
  reporter: [["list"]],
  // 本番の設定（playwright.config.ts）と同じ端末・言語
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], locale: "ja-JP", launchOptions: { args: ["--lang=ja-JP"] } } }],
});
