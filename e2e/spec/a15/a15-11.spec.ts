/**
 * A15-11 デッキ情報削除API（DELETE /api/deck/{id}）の 003・004・008・009（2026-12-02）。正本: cases/A15-11_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/a15-11.ts（読み替えはそちらの冒頭）。
 * 「開発者ツールで要求を送り Network で応答を見る」の代わりに、試験ブラウザから API へ要求を送り、HTTP ステータスと応答本文を読む。
 * 書いていないケース: 001・002・006・017・018（使用シードの文に「削除」の語があり、消してよい一覧に載るまで流せない。判断待ち1番）、
 *   005・006（プレイヤーの無い会員のトークン。判断待ち2番）、007・010（デッキID 159999 が無いことの確かめ。シードの文に「削除」の語）、011（受注・在庫・ポイントの非影響。別に書く）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { デッキの削除日時 } from "../../db/a15_11";
import { ログインする, 署名を1文字変える } from "../../pages/api/a15_17_deck_import";
import { デッキを削除する, 削除の応答 } from "../../pages/api/a15_11_deck_delete";
import { A1511のパスワード, A1511のメール } from "../../seeds/a15-11";
import "../../seeds/a15-11";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 代わり = "開発者ツールの代わりに、試験ブラウザからデッキ情報削除 API（DELETE /api/deck/{id}）へ要求を送り、応答の HTTP ステータスと本文を読んだ";
const 見る = (r: 削除の応答) => note(`応答 HTTP ${r.ステータス}・本文 ${r.本文.slice(0, 300)}`);

async function トークン(ctx: CaseCtx, 前: string): Promise<string> {
  const { token, 応答 } = await ログインする(ctx.page, A1511のメール(前), A1511のパスワード);
  supplement("所有者の有効なトークンは、ログインの API を呼んで受け取った（値は記録しない）");
  if (!token) throw new Error(`ログインの API がトークンを返さない（HTTP ${応答.ステータス}）`);
  return token;
}

caseTest("IT-A15-11-003", async (ctx: CaseCtx) => {
  let r!: 削除の応答;
  await ctx.step(1, async () => { supplement(代わり); });
  await ctx.step(2, async () => { r = await デッキを削除する(ctx.page, undefined, ctx.notes.get("〔デッキID-A1511-003〕")); 見る(r); });
  await ctx.step(3, async () => { note(`HTTP ${r.ステータス}`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(401);
    expect.soft(r.json !== null && "code" in r.json, "JSON の本文にコードがある").toBe(true);
    expect.soft(r.json?.message, "メッセージ").toBe("Access Token is incorrect");
  });
});

caseTest("IT-A15-11-004", async (ctx: CaseCtx) => {
  let t = "";
  let r!: 削除の応答;
  await ctx.step(1, async () => { t = 署名を1文字変える(await トークン(ctx, "owner.a1511-004")); note("有効なトークンの末尾（署名）の1文字を変えた"); });
  await ctx.step(2, async () => { r = await デッキを削除する(ctx.page, t, ctx.notes.get("〔デッキID-A1511-004〕")); 見る(r); });
  await ctx.step(3, async () => { note(`HTTP ${r.ステータス}`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(401);
    expect.soft(r.json !== null && "code" in r.json, "JSON の本文にコードがある").toBe(true);
    expect.soft(r.json?.message, "メッセージ").toBe("Access Token is incorrect");
  });
});

caseTest("IT-A15-11-008", async (ctx: CaseCtx) => {
  let r!: 削除の応答;
  await ctx.step(1, async () => { supplement(代わり); });
  await ctx.step(2, async () => { r = await デッキを削除する(ctx.page, await トークン(ctx, "owner.a1511-008"), ctx.notes.get("〔デッキID-A1511-008〕")); 見る(r); });
  await ctx.step(3, async () => { note(`HTTP ${r.ステータス}`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "HTTP ステータス").toBe(401);
    expect.soft(r.json?.message, "メッセージ").toBe("Authentication failed");
  });
});

caseTest("IT-A15-11-009", async (ctx: CaseCtx) => {
  let r!: 削除の応答;
  const id = () => ctx.notes.get("〔デッキID-A1511-009〕");
  await ctx.step(1, async () => { r = await デッキを削除する(ctx.page, await トークン(ctx, "owner.a1511-009"), id()); 見る(r); });
  await ctx.step(2, async () => { note(`デッキ ${id()} の削除日時: ${デッキの削除日時(id()) ?? "値なし"}`); });
  await ctx.expected(async () => {
    expect.soft(デッキの削除日時(id()), `所有者Bのデッキ ${id()} の削除日時（値なしのまま）`).toBeNull();
  });
});
