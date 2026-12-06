/**
 * 保守用の確かめ（ケースではない。読むだけ。データは変えない）。2026-12-04。
 * M04-31 037・095 が「1ページあたり表示件数」を選ぶところで止まった（選んでも要求がサーバーに届かない）。
 * 棚卸計画編集画面の表示件数の選択欄は onchange 属性（HTML に直接書いたスクリプト）で画面を切り替える作り。
 * 管理画面の CSP は script-src に nonce を含むため、ブラウザは 'unsafe-inline' を無視し、onchange 属性を止める見込み。
 * E2E が作った棚卸計画（E2E_CHECK_PLAN_ID）の編集画面を開き、コンソールの CSP の違反と、選んだあとに画面が切り替わるかを読む。
 */
import { test } from "@playwright/test";
import { BASE_URL, SETUP_ADMIN } from "../../config/env";
import { adminUrl, hideDebugToolbar, loginAdmin } from "../../lib/session";

test("棚卸計画編集画面の表示件数の選択で画面が切り替わるか（CSP）", async ({ browser }) => {
  test.setTimeout(300_000);
  const id = process.env.E2E_CHECK_PLAN_ID ?? "";
  if (!/^\d+$/.test(id)) throw new Error("E2E_CHECK_PLAN_ID（E2E が作った棚卸計画の番号）を与える");
  const ctx = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true });
  try {
    await hideDebugToolbar(ctx);
    const page = await ctx.newPage();
    page.setDefaultTimeout(60_000);
    const logs: string[] = [];
    page.on("console", (m) => { if (m.type() === "error" || /Content Security Policy|Refused/.test(m.text())) logs.push(`[console ${m.type()}] ${m.text().slice(0, 300)}`); });
    page.on("pageerror", (e) => logs.push(`[pageerror] ${String(e).slice(0, 300)}`));
    await loginAdmin(page, SETUP_ADMIN);
    const res = await page.goto(adminUrl(`/product/stock/inventory_plan/${id}`));
    await page.waitForLoadState("load");
    const csp = res?.headers()["content-security-policy"] ?? "(なし)";
    console.log(`開いた: ${page.url()}・HTTP ${res?.status()}`);
    console.log(`CSP: ${csp}`);
    const sel = page.locator(".card-body select.form-select.w-auto");
    console.log(`選択欄の onchange 属性: ${await sel.getAttribute("onchange")}`);
    const value = await sel.locator("option").filter({ hasText: /^\s*10件\s*$/ }).first().getAttribute("value");
    console.log(`10件の値: ${value}`);
    const before = page.url();
    await sel.selectOption(value ?? "");
    let moved = false;
    for (let i = 0; i < 15 && !moved; i++) { await page.waitForTimeout(1000); moved = page.url() !== before; }
    console.log(`選んだあと15秒以内に画面が切り替わったか: ${moved}・いまのアドレス: ${page.url()}`);
    console.log(`コンソールのエラー（${logs.length}件）:`);
    for (const l of logs) console.log(`  ${l}`);
  } finally { await ctx.close(); }
});
