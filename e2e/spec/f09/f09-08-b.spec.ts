/**
 * F09-08 デッキ一括購入のうち、限定公開用の値・プレイヤーを持たない会員の見送りケース（2026-11-16 に足した）。正本: cases/F09-08_test_cases.tsv
 * 前提は seeds/f09-08.ts（末尾）。限定公開用の値・プレイヤーを外すことは、E2E が作ったデッキ・会員の行だけを DB で書いたもの。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { デッキの一覧, 永続化の値 } from "../../db/f09_08_x";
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

// 059: 一括購入でカートに追加しても、規格・商品・デッキの値と更新日時、デッキの一覧が変わらない（DB）。デッキの件数は共有の環境全体で数えるので、1本だけで流す
caseTest("IT-F09-08-059", async (ctx) => {
  const p = new DeckBulkPage(ctx.page);
  const 規格 = ctx.notes.get("〔規格ID-F0908-059〕"), 商品 = ctx.notes.get("〔商品ID-F0908-059〕"), デッキID = デッキ(ctx, "059");
  let 前一覧 = デッキの一覧();
  let 後一覧 = 前一覧;
  let 前 = 永続化の値(規格, 商品, デッキID);
  let 後 = 前;
  await ctx.step(1, async () => { 前一覧 = デッキの一覧(); 前 = 永続化の値(規格, 商品, デッキID); });
  await ctx.step(2, async () => { await p.開く(デッキID); });
  await ctx.step(3, async () => {
    await p.選ぶ(p.言語, "日本語のみ"); await p.選ぶ(p.状態, "NM"); await p.選ぶ(p.通常Foil, "通常カードのみ"); await p.選ぶ(p.優先条件, "安いカード優先");
  });
  await ctx.step(4, async () => { await p.ネットワークの記録を始める(); await p.カートに追加を押す(); note("開発者ツールのネットワーク表示の代わりに、テストがカードリストの確認の要求と応答を記録した（応答は中身を変えずに画面へ渡した）"); });
  let 処理結果 = "";
  await ctx.step(5, async () => { 処理結果 = p.確認の応答[p.確認の応答.length - 1]?.本文?.success ? "成功" : "失敗"; });
  await ctx.step(6, async () => { 後一覧 = デッキの一覧(); 後 = 永続化の値(規格, 商品, デッキID); });
  note(`シード表の更新日時 2026-01-01 00:00:00 は、E2E が作った商品・規格・デッキの行に DB で書いた。デッキの件数・IDの一覧は、削除されていないデッキ全部（前 ${前一覧.件数} 件・後 ${後一覧.件数} 件）`);
  await ctx.expected(async () => {
    expect.soft(処理結果, "カードリストの確認の応答の処理結果（成功）").toBe("成功");
    expect.soft(後.在庫, "規格の在庫数（5のまま）").toBe("5");
    expect.soft(後.販売価格.replace(/\.0+$/, ""), "規格の販売価格（300円のまま）").toBe("300");
    expect.soft(後.規格の更新日時, "規格の更新日時（2026-01-01 00:00:00のまま）").toBe("2026-01-01 00:00:00");
    expect.soft(後.商品の更新日時, "商品の更新日時（2026-01-01 00:00:00のまま）").toBe("2026-01-01 00:00:00");
    expect.soft(後.商品名, "商品名（F0908-059-P1のまま）").toBe(印つき("F0908-059-P1"));
    expect.soft(後.デッキの更新日時, "デッキの更新日時（2026-01-01 00:00:00のまま）").toBe("2026-01-01 00:00:00");
    expect.soft(後一覧, "デッキの件数とデッキIDの一覧（手順1で控えたものと同じ）").toEqual(前一覧);
  });
});
