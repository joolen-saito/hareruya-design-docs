/**
 * A17-02 関連記事取得API の、項目表で実施不可だった 001〜006・008・009・011・024・025（-b。2026-12-02）。正本: cases/A17-02_test_cases.tsv
 * 依頼者（2026-12-02）「実施結果が実施不可…を再度確認して開発環境でe2eテストを実施して」。シードは seeds/a17-02-b.ts。
 * 007・012〜023（a17-02.spec.ts）と同じ読み替え: WP投稿IDは正本の値に 800000000 を足した値で作り・開き・確かめる（0 は 0 のまま）。
 * 関連付ける先は、ほかの記事に関連付けられていない既存の行。ケースの「ブラウザでGETを開く」は、API サーバーの同じパスをページで開いて応答を読む。
 * 005 の「連番ID 501」は、基準記事の実際の連番ID（DB が振った値）に読み替える。
 */
import { test } from "@playwright/test";
import { expect, caseTest, CaseCtx } from "../../lib/case";
import { 関連記事を開く, 型, 応答 } from "../../pages/api/a17_02_related";
import { 投稿ID } from "../../db/a17_02";
import { 投稿IDの記事の数, 足した記事の連番ID } from "../../db/a17_02_b";
import "../../seeds/a17-02";
import "../../seeds/a17-02-b";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 見る = (r: 応答) => note(`応答: 状態 ${r.状態}・本文 ${r.文字.length > 1500 ? `${r.文字.slice(0, 1500)}…（${r.文字.length}文字）` : r.文字}`);
const 読み替え = "WP投稿IDは実在の記事とぶつからないよう、正本の値に 800000000 を足した値で読む（0 は 0 のまま）。関連付ける先（デッキ・アーキタイプ・カード・イベント詳細）の番号は、ほかの記事に関連付けられていない既存の行に読み替えた";
const 旗 = ["hasSameDeck", "hasSameArchetype", "hasSameCard", "hasSameEventDetail"] as const;
const 旗の文字 = (x: Record<string, unknown> | undefined): string => 旗.map((k) => String(x?.[k])).join(",");

/** 404・「Not Found」を含む API の応答JSON */
function 見つからない(r: 応答): void {
  expect.soft(r.状態, "HTTPステータス").toBe(404);
  expect.soft(r.本文 !== null && typeof r.本文 === "object", "応答が JSON").toBe(true);
  expect.soft(r.文字.includes("Not Found"), `応答JSONに「Not Found」を含む（本文 ${r.文字.slice(0, 200)}）`).toBe(true);
}

// ── 001 認証情報なしで 200 ──
caseTest("IT-A17-02-001", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  await step(1, async () => { note(読み替え); note("新しいブラウザのコンテキスト（ログインしていない・Cookie なし）で開いた"); r = await 関連記事を開く(page, 投稿ID(1043), null); 見る(r); });
  await step(2, async () => { note(`HTTPステータス ${r.状態}`); });
  await expected(async () => { expect.soft(r.状態, "認証情報なしの HTTPステータス").toBe(200); });
});

// ── 002 4件の配列で、各要素の4つの旗が文字型の 1/0 ──
caseTest("IT-A17-02-002", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  await step(1, async () => { note(読み替え); r = await 関連記事を開く(page, 投稿ID(1043), null); 見る(r); });
  await step(2, async () => { note(`要素: ${(r.配列 ?? []).map((x) => `${x.wpPostId}=${旗の文字(x as Record<string, unknown>)}`).join("・")}`); });
  await expected(async () => {
    const a = r.配列 ?? [];
    expect.soft(r.配列 !== null, "応答が配列のJSON").toBe(true);
    expect.soft(a.length, "応答の要素数").toBe(4);
    const 期待: [number, string][] = [[1101, "1,0,0,0"], [1102, "0,1,0,0"], [1103, "0,0,1,0"], [1104, "0,0,0,1"]];
    for (const [正本, 旗の値] of 期待) {
      const x = a.find((y) => y.wpPostId === 投稿ID(正本)) as Record<string, unknown> | undefined;
      expect.soft(x, `WP投稿ID ${投稿ID(正本)}（正本 ${正本}）の要素がある`).toBeDefined();
      expect.soft(旗の文字(x), `WP投稿ID ${投稿ID(正本)} の hasSameDeck・hasSameArchetype・hasSameCard・hasSameEventDetail`).toBe(旗の値);
      expect.soft(旗.map((k) => 型(x?.[k])), `WP投稿ID ${投稿ID(正本)} の4つの値の型（文字型）`).toEqual(旗.map(() => "文字列"));
    }
  });
});

// ── 003 基準記事自身・共有なし・種別違い・WP投稿ID 0 は含まれない ──
caseTest("IT-A17-02-003", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  await step(1, async () => { note(読み替え); r = await 関連記事を開く(page, 投稿ID(1043), null); 見る(r); });
  await step(2, async () => { note(`応答の WP投稿ID: ${(r.配列 ?? []).map((x) => x.wpPostId).join("、")}`); });
  await expected(async () => {
    const ids = (r.配列 ?? []).map((x) => x.wpPostId);
    expect.soft(r.配列 !== null, "応答が配列のJSON").toBe(true);
    for (const [v, 名] of [[投稿ID(1043), "基準記事自身"], [投稿ID(1105), "共有対象がない記事"], [投稿ID(1106), "WP種別IDが異なる記事"], [0, "WP投稿IDが0の記事"]] as const) {
      expect.soft(ids.includes(v), `${名}（WP投稿ID ${v}）が応答に含まれない`).toBe(false);
    }
  });
});

// ── 004 デッキ・アーキタイプ・カード・イベント詳細の順 ──
caseTest("IT-A17-02-004", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  await step(1, async () => { note(読み替え); r = await 関連記事を開く(page, 投稿ID(1043), null); 見る(r); });
  await step(2, async () => { note(`要素の順: ${(r.配列 ?? []).map((x) => x.wpPostId).join(" → ")}`); });
  await expected(async () => {
    expect.soft((r.配列 ?? []).map((x) => x.wpPostId), "関連記事の順（デッキ一致・アーキタイプ一致・カード一致・イベント詳細一致）").toEqual([1101, 1102, 1103, 1104].map(投稿ID));
  });
});

// ── 005 連番IDで開いても関連記事は返らず 404 ──
caseTest("IT-A17-02-005", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  let 連番 = "";
  await step(1, async () => {
    連番 = 足した記事の連番ID("base", 0) ?? "";
    if (!連番) throw new Error("この実行で足した基準記事が見つからない");
    supplement(`正本の連番ID 501 は、基準記事（WP投稿ID ${投稿ID(1043)}）の実際の連番ID ${連番} に読み替えた。WP投稿IDが ${連番} の記事は ${投稿IDの記事の数(連番)} 件`);
  });
  await step(2, async () => { r = await 関連記事を開く(page, Number(連番), null); 見る(r); });
  await step(3, async () => { note(`HTTPステータス ${r.状態}`); });
  await expected(async () => {
    expect.soft(投稿IDの記事の数(連番), `前提: WP投稿IDが ${連番} の記事は無い`).toBe(0);
    見つからない(r);
  });
});

// ── 006 limit=2 で2件 ──
caseTest("IT-A17-02-006", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  await step(1, async () => { note(読み替え); r = await 関連記事を開く(page, 投稿ID(1043), 2); 見る(r); });
  await step(2, async () => { note(`応答の要素数 ${r.配列?.length ?? "（配列でない）"}`); });
  await expected(async () => {
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    expect.soft(r.配列?.length, "limit=2 の応答の要素数").toBe(2);
  });
});

// ── 008 同じWP投稿IDは1回だけ ──
caseTest("IT-A17-02-008", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  await step(1, async () => { note(読み替え); r = await 関連記事を開く(page, 投稿ID(1200), null); 見る(r); });
  await step(2, async () => { note(`応答の WP投稿ID: ${(r.配列 ?? []).map((x) => x.wpPostId).join("、")}`); });
  await expected(async () => {
    const ids = (r.配列 ?? []).map((x) => x.wpPostId);
    expect.soft(r.状態, "HTTPステータス").toBe(200);
    for (const 正本 of [1201, 1202]) expect.soft(ids.filter((v) => v === 投稿ID(正本)).length, `WP投稿ID ${投稿ID(正本)}（正本 ${正本}）が応答に現れる回数`).toBe(1);
  });
});

// ── 009 関連記事が無ければ 404 ──
caseTest("IT-A17-02-009", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  await step(1, async () => { note(読み替え); r = await 関連記事を開く(page, 投稿ID(1300), null); 見る(r); });
  await step(2, async () => { note(`HTTPステータス ${r.状態}`); });
  await expected(async () => {
    expect.soft((r.配列 ?? []).length, "関連記事が返らない（応答の配列の要素数）").toBe(0);
    見つからない(r);
  });
});

// ── 011 デッキとカードを共有する1件 ──
caseTest("IT-A17-02-011", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  await step(1, async () => { note(読み替え); r = await 関連記事を開く(page, 投稿ID(1311), null); 見る(r); });
  await step(2, async () => { note(`要素: ${(r.配列 ?? []).map((x) => `${x.wpPostId}=${旗の文字(x as Record<string, unknown>)}`).join("・")}`); });
  await expected(async () => {
    const a = r.配列 ?? [];
    expect.soft(a.map((x) => x.wpPostId), "応答の要素（WP投稿ID）").toEqual([投稿ID(1312)]);
    expect.soft(旗の文字(a[0] as Record<string, unknown> | undefined), "hasSameDeck・hasSameArchetype・hasSameCard・hasSameEventDetail").toBe("1,0,1,0");
    expect.soft(旗.map((k) => 型((a[0] as Record<string, unknown> | undefined)?.[k])), "4つの値の型（文字型）").toEqual(旗.map(() => "文字列"));
  });
});

// ── 024 種別の違う候補だけなら 404 ──
caseTest("IT-A17-02-024", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  await step(1, async () => { note(読み替え); r = await 関連記事を開く(page, 投稿ID(50240), null); 見る(r); });
  await step(2, async () => { note(`HTTPステータス ${r.状態}`); });
  await expected(async () => {
    expect.soft((r.配列 ?? []).map((x) => x.wpPostId).includes(投稿ID(50241)), `WP種別IDが異なる候補（WP投稿ID ${投稿ID(50241)}）が返らない`).toBe(false);
    見つからない(r);
  });
});

// ── 025 基準と同じWP投稿ID・WP投稿ID 0 の候補だけなら 404 ──
caseTest("IT-A17-02-025", async ({ page, step, expected }: CaseCtx) => {
  let r!: 応答;
  await step(1, async () => { note(読み替え); r = await 関連記事を開く(page, 投稿ID(50250), null); 見る(r); });
  await step(2, async () => { note(`HTTPステータス ${r.状態}`); });
  await expected(async () => {
    const ids = (r.配列 ?? []).map((x) => x.wpPostId);
    expect.soft(ids.includes(投稿ID(50250)) || ids.includes(0), "基準と同じWP投稿IDの記事・WP投稿IDが0の記事が応答に含まれない").toBe(false);
    見つからない(r);
  });
});
