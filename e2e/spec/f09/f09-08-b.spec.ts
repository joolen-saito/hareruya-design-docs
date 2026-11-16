/**
 * F09-08 デッキ一括購入のうち、限定公開用の値・プレイヤーを持たない会員の見送りケース（2026-11-16 に足した）。正本: cases/F09-08_test_cases.tsv
 * 前提は seeds/f09-08.ts（末尾）。限定公開用の値・プレイヤーを外すことは、E2E が作ったデッキ・会員の行だけを DB で書いたもの。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { LoginPage } from "../../pages/front/f06_03_login";
import { DeckBulkPage } from "../../pages/front/f09_08_deck_bulk";
import { F0908の共通パスワード, 印つき, 印つきのメール } from "../../seeds/f09-08";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const デッキ = (ctx: CaseCtx, n: string) => ctx.notes.get(`〔デッキID-F0908-${n}〕`);

async function ログインする(ctx: CaseCtx, 正本のメール: string): Promise<void> {
  const l = new LoginPage(ctx.page);
  await l.ログイン画面を開く();
  await l.ログインする(印つきのメール(正本のメール), F0908の共通パスワード);
  expect(await l.ログイン画面である(), "ログインのあと会員ログイン画面にとどまっていない").toBe(false);
}

function 限定公開(n: "008" | "009", 値: string, 載る: boolean) {
  return async (ctx: CaseCtx): Promise<void> => {
    const p = new DeckBulkPage(ctx.page);
    let 欄 = "";
    await ctx.step(1, async () => { await p.開く(デッキ(ctx, n), `display_token=${encodeURIComponent(値)}`); });
    await ctx.step(2, async () => { 欄 = await p.カードリスト(); });
    note(`限定公開用の値は、アドレスの問い合わせ（display_token=${値}。画面の作り）で渡した。カードリスト欄: ${欄.replace(/\n/g, " / ") || "（空）"}`);
    await ctx.expected(async () => {
      if (!載る) { expect.soft(欄, "カードリスト欄の内容（空）").toBe(""); return; }
      expect.soft(欄.includes(印つき(`F0908-${n}-EN`)), `カードリスト欄に英語カード名「${印つき(`F0908-${n}-EN`)}」が載る`).toBe(true);
      expect.soft(欄.includes(印つき(`F0908-${n}-日本名`)), `カードリスト欄に日本語カード名「${印つき(`F0908-${n}-日本名`)}」が載らない`).toBe(false);
    });
  };
}
caseTest("IT-F09-08-008", 限定公開("008", "F0908-008-WRONG", false));
caseTest("IT-F09-08-009", 限定公開("009", "F0908-009-TKN", true));

function プレイヤーなし(n: "068" | "070", メール: string, デッキID: (ctx: CaseCtx) => string) {
  return async (ctx: CaseCtx): Promise<void> => {
    const p = new DeckBulkPage(ctx.page);
    let 欄 = "";
    await ctx.step(1, async () => { await ログインする(ctx, メール); });
    await ctx.step(2, async () => { await p.開く(デッキID(ctx)); });
    await ctx.step(3, async () => { 欄 = await p.カードリスト(); });
    note(`プレイヤーを持たない会員は、会員登録と同時に作られたプレイヤーを DB でこの会員から外したもの。ログインIDは実行の印つき（${印つきのメール(メール)}）`);
    await ctx.expected(async () => { expect.soft(欄, "カードリスト欄の内容（空）").toBe(""); });
  };
}
caseTest("IT-F09-08-068", プレイヤーなし("068", "f0908-068@example.test", () => "9080068"));
caseTest("IT-F09-08-070", プレイヤーなし("070", "f0908-070-b@example.test", (ctx) => デッキ(ctx, "070")));
