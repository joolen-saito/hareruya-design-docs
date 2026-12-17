/**
 * 共有の設定を戻す処理（registerRestore）は、テストの時間切れのあとにも走る。そのときテストのブラウザ（browser）は先に閉じられており、
 * 「browser.newContext: Target page, context or browser has been closed」で戻せなかった（2026-11-16 23:03・2026-11-17 01:12 F01-01 057・059。
 * 共有のフォーマットのランキング表示が外れたまま残った）。
 * 閉じていたら、戻すためだけのブラウザを開いて使う。閉じたあと、ケースの終わりの戻しが済んだら runRestores が closeFallbackBrowser で閉じる。
 */
import { Browser, chromium } from "@playwright/test";

let fallback: Browser | null = null;

export async function 生きたブラウザ(browser: Browser): Promise<Browser> {
  if (browser.isConnected()) return browser;
  if (!fallback || !fallback.isConnected()) fallback = await chromium.launch({ args: ["--lang=ja-JP"] });
  return fallback;
}

export async function closeFallbackBrowser(): Promise<void> {
  const b = fallback;
  fallback = null;
  if (b) await b.close().catch(() => undefined);
}
