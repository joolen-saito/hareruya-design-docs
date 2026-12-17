/**
 * A15-09 デッキ情報登録 の 016（デッキの登録が、商品の金額・税・ポイント・在庫に影響しない。2026-12-02 足した）。正本: cases/A15-09_test_cases.tsv
 * シードは seeds/a15-09-s.ts。要求の送り方・トークンの受け取り方は a15-09-r.spec.ts と同じ（ログインの API でトークンを受け取る）。
 */
import { test } from "@playwright/test";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { 非影響の値, 非影響の値を読む } from "../../db/a15_09_s";
import { ログインする } from "../../pages/api/a15_18_deck_update_import";
import { デッキを登録する, 応答 } from "../../pages/api/a15_09_deck_register";
import { 所有者の定め } from "../../seeds/a15-09";
import "../../seeds/a15-09-s";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };

caseTest("IT-A15-09-016", async (ctx: CaseCtx) => {
  const 規格 = ctx.notes.get("〔商品規格ID-A1509-016〕");
  const 顧客 = ctx.notes.get("〔顧客ID-A1509-共有〕");
  let 前!: 非影響の値, 後!: 非影響の値;
  let r!: 応答;
  await ctx.step(1, async () => { 前 = 非影響の値を読む(規格, 顧客); note(`登録前: 商品規格 ${規格}・顧客 ${顧客} の ${JSON.stringify(前)}`); });
  await ctx.step(2, async () => {
    const { token, 応答: login } = await ログインする(ctx.page, 所有者の定め.メール, 所有者の定め.パスワード);
    supplement("所有者の有効なトークンは、ログインの API を呼んで受け取った（値は記録しない）。要求の番号はシードが控えた番号に読み替えた");
    if (!token) throw new Error(`ログインの API がトークンを返さない（HTTP ${login.ステータス}）`);
    r = await デッキを登録する(ctx.page, token, {
      deck_name: "結合試験デッキA1509-016", format_id: Number(ctx.notes.get("〔フォーマットID-A1509-共有〕")), archetype_id: Number(ctx.notes.get("〔アーキタイプID-A1509-共有〕")),
      scope_id: 1, cards: [{ card_id: Number(ctx.notes.get("〔カードID-A1509-共有B〕")), board_id: 1, count: 1 }],
    });
    note(`POST /api/deck・応答 HTTP ${r.ステータス}・本文 ${r.本文.slice(0, 300)}`);
  });
  await ctx.step(3, async () => { 後 = 非影響の値を読む(規格, 顧客); note(`登録後: ${JSON.stringify(後)}`); });
  await ctx.expected(async () => {
    expect.soft(r.ステータス, "デッキ情報登録の応答（正常な要求が受け付けられた）").toBe(200);
    expect.soft(前, "登録前の値（シードどおり 販売価格1000・ポイント200・在庫30）").toMatchObject({ 販売価格: expect.stringMatching(/^1000(\.0+)?$/), ポイント: "200", 在庫: "30" });
    expect.soft(後, "デッキ登録の前後で金額・税・ポイント・在庫数量が変わらない").toEqual(前);
  });
});
