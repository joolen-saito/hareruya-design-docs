/**
 * A17-01 記事情報取得API（WPの投稿IDで記事を1件取得）の 001〜008・019（2026-12-02）。正本: cases/A17-01_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/a17-01.ts（記事を E2E の行として DB に足す）。
 * 読み替え（A17-02 と同じ）: WPの投稿IDは正本の値に 800000000 を足した値で作り・開き・確かめる（999999005 は正本のまま）。
 * 記事ID・関連付ける先の番号は、DB が振った番号・既存の行の番号に読み替える。URL は正本の URL に目印を付けた値。
 * ケースの「ブラウザでGETを開く」は、API サーバーの同じパスをページで開いて応答を読む（pages/api/a17_01_article.ts）。
 * 012〜018（入れ子のカード・アーキタイプ・デッキ・イベント詳細の項目と値）は、このファイルでは書いていない。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { 記事を開く, 記事の応答 } from "../../pages/api/a17_01_article";
import { 投稿ID } from "../../db/a17_02";
import { 記事の関連付け先 } from "../../db/a17_01";
import "../../seeds/a17-01";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 見る = (r: 記事の応答) => note(`${r.URL} の応答: 状態 ${r.状態}・種類「${r.種類}」・本文 ${r.文字.length > 1200 ? `${r.文字.slice(0, 1200)}…（${r.文字.length}文字）` : r.文字}`);
const 読み替え = (正本: number) => supplement(`WPの投稿ID ${正本} は、実在の記事とぶつからないよう正本の値に 800000000 を足した ${投稿ID(正本)} で作り、開いた`);
type 物 = Record<string, unknown>;
const 物か = (v: unknown): v is 物 => v !== null && typeof v === "object" && !Array.isArray(v);
const 番号の並び = (v: unknown, 鍵: string): string[] => (Array.isArray(v) ? v.filter(物か).map((x) => String(x[鍵])) : []);

/** 手順1（開く）・手順2（状態を見る）。正本の投稿IDを読み替えて開く（読み替えない は 999999005 のような0件の確かめの値） */
async function 開いて見る(ctx: CaseCtx, 正本の投稿ID: number, 読み替えない = false): Promise<記事の応答> {
  let r!: 記事の応答;
  await ctx.step(1, async () => { if (!読み替えない) 読み替え(正本の投稿ID); r = await 記事を開く(ctx.page, "/article.json", 読み替えない ? 正本の投稿ID : 投稿ID(正本の投稿ID)); 見る(r); });
  await ctx.step(2, async () => { note(`HTTPステータス ${r.状態}`); });
  return r;
}

/** 404 で、本文が code=404・message="Not Found" の2項目だけの JSON */
function 見つからない(r: 記事の応答): void {
  expect.soft(r.状態, "HTTPステータス").toBe(404);
  const b = 物か(r.本文) ? r.本文 : null;
  expect.soft(b ? Object.keys(b).sort() : r.文字.slice(0, 200), "応答本文の項目（code と message の2項目だけ）").toEqual(["code", "message"]);
  expect.soft(b?.code, "code").toBe(404);
  expect.soft(b?.message, "message").toBe("Not Found");
}

caseTest("IT-A17-01-001", async (ctx: CaseCtx) => {
  const r = await 開いて見る(ctx, 14659001);
  await ctx.expected(async () => { expect.soft(r.状態, "認証情報を指定しない要求の HTTPステータス").toBe(200); });
});

caseTest("IT-A17-01-002", async (ctx: CaseCtx) => {
  const r = await 開いて見る(ctx, 14659002);
  await ctx.expected(async () => {
    const b = 物か(r.本文) ? r.本文 : {};
    supplement(`記事ID 83002 は DB が振った ${ctx.notes.get("〔記事ID-A1701-002〕")} に、URL は目印つきの ${ctx.notes.get("〔記事のURL-A1701-002〕")} に読み替えた`);
    expect.soft(物か(r.本文), "応答が記事1件の JSON（オブジェクト）").toBe(true);
    expect.soft(String(b.article_id), "article_id").toBe(ctx.notes.get("〔記事ID-A1701-002〕"));
    expect.soft(b.wp_post_id, "wp_post_id").toBe(投稿ID(14659002));
    expect.soft(b.wp_type_id, "wp_type_id").toBe(1);
    expect.soft(b.url, "url").toBe(ctx.notes.get("〔記事のURL-A1701-002〕"));
  });
});

caseTest("IT-A17-01-003", async (ctx: CaseCtx) => {
  const r = await 開いて見る(ctx, 14659003);
  await ctx.expected(async () => {
    const b = 物か(r.本文) ? r.本文 : {};
    const 先 = 記事の関連付け先(ctx.notes.get("〔記事ID-A1701-003〕"));
    supplement(`カードID 2165003・アーキタイプID 4644003・デッキID 208570003・イベント詳細ID 438809003 は、どの記事にも関連付けられていない既存の行（カード ${先.カード.join("")}・アーキタイプ ${先.アーキタイプ.join("")}・デッキ ${先.デッキ.join("")}・イベント詳細 ${先.イベント詳細.join("")}）に読み替えた`);
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(番号の並び(b.cards, "id"), "cards のカードの番号").toEqual(先.カード);
    expect.soft(番号の並び(b.archetypes, "archetype_id"), "archetypes のアーキタイプの番号").toEqual(先.アーキタイプ);
    expect.soft(番号の並び(b.decks, "deck_id"), "decks のデッキの番号").toEqual(先.デッキ);
    expect.soft(番号の並び(b.event_details, "event_detail_id"), "event_details のイベント詳細の番号").toEqual(先.イベント詳細);
  });
});

// ── 004 「/article」と「/article.json」が同じ ──
caseTest("IT-A17-01-004", async ({ page, step, expected }: CaseCtx) => {
  let a!: 記事の応答, b!: 記事の応答;
  await step(1, async () => { 読み替え(14659004); a = await 記事を開く(page, "/article.json", 投稿ID(14659004)); 見る(a); });
  await step(2, async () => { b = await 記事を開く(page, "/article", 投稿ID(14659004)); 見る(b); });
  await expected(async () => {
    expect.soft(b.状態, "「/article」の HTTPステータス（「/article.json」と同じ）").toBe(a.状態);
    expect.soft(b.本文, "「/article」の応答JSON（「/article.json」の記録と同じ）").toEqual(a.本文);
  });
});

caseTest("IT-A17-01-005", async (ctx: CaseCtx) => {
  const r = await 開いて見る(ctx, 999999005, true);
  await ctx.expected(async () => { expect.soft(r.状態, "HTTPステータス").toBe(404); 見つからない(r); });
});

caseTest("IT-A17-01-006", async (ctx: CaseCtx) => {
  const r = await 開いて見る(ctx, 14660006);
  await ctx.expected(async () => { expect.soft(r.状態, "HTTPステータス").toBe(404); 見つからない(r); });
});

caseTest("IT-A17-01-007", async (ctx: CaseCtx) => {
  const r = await 開いて見る(ctx, 14661007);
  await ctx.expected(async () => {
    const b = 物か(r.本文) ? r.本文 : {};
    const A = ctx.notes.get("〔記事ID-A1701-007A〕"), B = ctx.notes.get("〔記事ID-A1701-007B〕");
    supplement(`記事ID 85007（削除日時なし）・86007（削除日時あり）は、DB が振った ${A}・${B} に読み替えた`);
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(String(b.article_id), `削除日時がない記事（${A}）の情報1件が返る`).toBe(A);
    expect.soft(r.文字.includes(`"article_id":${B}`), `削除日時がある記事（${B}）の情報が含まれない`).toBe(false);
  });
});

caseTest("IT-A17-01-008", async (ctx: CaseCtx) => {
  const r = await 開いて見る(ctx, 14662008);
  await ctx.expected(async () => {
    expect.soft([200, 404].includes(r.状態), `HTTP 200 の正常応答・HTTP 404 の該当データなし応答のどちらでもない（実際は ${r.状態}）`).toBe(false);
  });
});

caseTest("IT-A17-01-019", async (ctx: CaseCtx) => {
  const r = await 開いて見る(ctx, 14667019);
  await ctx.expected(async () => { expect.soft(r.状態, "HTTPステータス").toBe(404); 見つからない(r); });
});
