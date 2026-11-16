/**
 * F09-06 デッキリスト詳細のうち、フォーマット未設定・旧デッキIDの入口の見送りケース（2026-11-16 に足した）。正本: cases/F09-06_test_cases.tsv
 * 前提は seeds/f09-06.ts（末尾）。フォーマット未設定・旧デッキIDは、画面で作ったデッキの行だけを DB で書いたもの。
 */
import { test } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { DeckShowPage } from "../../pages/front/f09_06_deck_show";
import { 情報欄 } from "../../pages/front/m15_05_deck_show";
import { N, 旧デッキID } from "../../seeds/f09-06";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const デッキID = (ctx: CaseCtx, 記号: string) => ctx.notes.get(`〔デッキID-F0906-${記号}〕`);

caseTest("IT-F09-06-029", async (ctx) => {
  const { page, step, expected } = ctx;
  const v = new DeckShowPage(page);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  let status = 0; let info: Record<string, string> = {};
  await step(1, async () => { status = (await v.開く(デッキID(ctx, "029")))?.status() ?? 0; });
  await step(2, async () => { info = await 情報欄(page); });
  note(`情報欄: ${Object.entries(info).map(([k, x]) => `${k}=${x || "（空）"}`).join(" / ") || "なし"}`);
  await expected(async () => {
    expect.soft(status, "デッキリスト詳細の応答（エラーにならない）").toBe(200);
    expect.soft("フォーマット" in info, "情報欄にフォーマットの欄がある").toBe(true);
    expect.soft(info["フォーマット"] ?? "（欄が無い）", "フォーマットの欄（空）").toBe("");
    expect.soft(errors, "画面のスクリプトのエラー").toEqual([]);
  });
});

/** 旧URLの入口を、転送を追わずに開いて、最初の応答の状態と転送先を読む */
async function 旧URLを開く(ctx: CaseCtx, 旧: string): Promise<{ 状態: number; 転送先: string }> {
  const r = await ctx.page.request.get(`${BASE_URL}/ja/deck/${旧}/old/`, { maxRedirects: 0 });
  return { 状態: r.status(), 転送先: r.headers()["location"] ?? "" };
}
const 詳細のパス = (id: string) => new RegExp(`/deck/${id}/show/?$`);

caseTest("IT-F09-06-051", async (ctx) => {
  let r = { 状態: 0, 転送先: "" };
  await ctx.step(1, async () => { r = await 旧URLを開く(ctx, 旧デッキID("051")); });
  await ctx.step(2, async () => { note(`最初の応答: ${r.状態}・転送先 ${r.転送先 || "なし"}`); await ctx.page.goto(`${BASE_URL}/ja/deck/${旧デッキID("051")}/old/`); });
  note(`旧デッキIDは正本の「F0906051OLD」に実行の印を付けた「${旧デッキID("051")}」。開発者ツールの代わりに、転送を追わない要求で応答の状態と転送先を読んだ`);
  await ctx.expected(async () => {
    expect.soft(r.状態, "最初の応答のHTTPステータス").toBe(301);
    expect.soft(new URL(r.転送先 || "about:blank", BASE_URL).pathname, "転送先（デッキID 〔デッキID-F0906-051〕 のデッキリスト詳細）").toMatch(詳細のパス(デッキID(ctx, "051")));
  });
});

caseTest("IT-F09-06-054", async (ctx) => {
  const a = デッキID(ctx, "054A"); const b = デッキID(ctx, "054B");
  let r = { 状態: 0, 転送先: "" };
  await ctx.step(1, async () => { r = await 旧URLを開く(ctx, b); });
  await ctx.step(2, async () => { note(`最初の応答: ${r.状態}・転送先 ${r.転送先 || "なし"}`); await ctx.page.goto(`${BASE_URL}/ja/deck/${b}/old/`); });
  note("開発者ツールの代わりに、転送を追わない要求で応答の状態と転送先を読んだ。デッキAの旧デッキIDは、デッキBの現デッキIDの値を DB で入れた");
  await ctx.expected(async () => {
    const path = new URL(r.転送先 || "about:blank", BASE_URL).pathname;
    expect.soft(r.状態, "最初の応答のHTTPステータス").toBe(301);
    expect.soft(path, "転送先（デッキAのデッキリスト詳細）").toMatch(詳細のパス(a));
    expect.soft(詳細のパス(b).test(path), "デッキBへは転送されない").toBe(false);
  });
});

function 転送先が404(ケース: "063" | "064") {
  return async (ctx: CaseCtx): Promise<void> => {
    const id = デッキID(ctx, ケース);
    let r = { 状態: 0, 転送先: "" }; let 転送先の状態 = 0; let 名前が出る = true;
    await ctx.step(1, async () => { r = await 旧URLを開く(ctx, 旧デッキID(ケース)); });
    await ctx.step(2, async () => { note(`最初の応答: ${r.状態}・転送先 ${r.転送先 || "なし"}`); });
    await ctx.step(3, async () => {
      const res = await ctx.page.goto(new URL(r.転送先 || `/ja/deck/${旧デッキID(ケース)}/old/`, BASE_URL).toString());
      転送先の状態 = res?.status() ?? 0;
      名前が出る = (await ctx.page.getByText(N(ケース, "デッキ"), { exact: true }).count()) > 0;
    });
    note(`旧デッキIDは正本の値に実行の印を付けた「${旧デッキID(ケース)}」。開発者ツールの代わりに、転送を追わない要求で最初の応答を読み、転送先はブラウザで開いた`);
    await ctx.expected(async () => {
      expect.soft(r.状態, "最初の応答のHTTPステータス").toBe(301);
      expect.soft(new URL(r.転送先 || "about:blank", BASE_URL).pathname, `転送先（デッキID ${id} のデッキリスト詳細）`).toMatch(詳細のパス(id));
      expect.soft(転送先の状態, "転送先の応答のHTTPステータス").toBe(404);
      expect.soft(名前が出る, `デッキ名「${N(ケース, "デッキ")}」を含むデッキリスト詳細画面が表示されない`).toBe(false);
    });
  };
}
caseTest("IT-F09-06-063", 転送先が404("063"));
caseTest("IT-F09-06-064", 転送先が404("064"));
