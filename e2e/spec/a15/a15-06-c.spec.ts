/**
 * A15-06 マスタ検索（デッキビルダーの API の GET /api/master/{name}）の 004・019・020 を、開発環境で流す（2026-12-02 依頼者「Dockerを使わずに開発環境で実施して」。019 は同じ日の「e2eを続けて」で足した）。
 * 正本: cases/A15-06_test_cases.tsv。a15-06.spec.ts と同じく、「ブラウザの開発者ツールで要求を送り、Network で応答を見る」の代わりに、
 * ブラウザで API のアドレスを開いて要求を送り、画面に出た応答本体（JSON）と HTTP ステータスを読む。
 *
 * 読み替え（ほかのフォーマットの「デッキビルダーで利用」を外さない。seeds/a15-06-c.ts）:
 * - 004 の「results にはデッキビルダー対象のフォーマット A・B だけが含まれる」は、「A・B が含まれ、対象外の C は含まれず、
 *   results のフォーマットの番号が、DB でデッキビルダー対象（削除されていない）の番号とちょうど同じ」で確かめる。
 * - 019・020 の親カテゴリは E2E の最上位カテゴリの下にあるので、results の中を入れ子までたどって探す（最上位のカテゴリを新しく作るのは判断待ち 2026-11-14）。
 * 009（デッキビルダー対象が0件）は、開発環境では前提を作れないので書かない。
 */
import { Page, test } from "@playwright/test";
import { API_BASE_URL } from "../../config/env";
import { デッキビルダー対象のフォーマットの番号 } from "../../db/a15_06_c";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { rc } from "../../lib/run_marker";
import "../../seeds/a15-06-c";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 開発者ツールの代わり = "開発者ツールの代わりに、ブラウザでマスタ検索 API（GET /api/master/{name}）のアドレスを開いて要求を送り、画面に出た応答本体（JSON）と HTTP ステータスを読んだ。送り先は API サーバー";

type 応答 = { ステータス: number; 本文: string; json: Record<string, unknown> | null };
type 要素 = Record<string, unknown>;

async function マスタを検索する(page: Page, 名前: string): Promise<応答> {
  await page.setExtraHTTPHeaders({});
  const res = await page.goto(`${API_BASE_URL}/api/master/${encodeURIComponent(名前)}`, { timeout: 60_000 });
  if (!res) throw new Error(`マスタ検索 API（name=${名前}）の応答が無い`);
  const 本文 = await res.text();
  let json: Record<string, unknown> | null = null;
  try { json = JSON.parse(本文) as Record<string, unknown>; } catch { /* JSON でない応答は本文で見る */ }
  note(`GET /api/master/${名前}・応答 HTTP ${res.status()}・${本文.slice(0, 300)}`);
  return { ステータス: res.status(), 本文, json };
}

const 結果の配列 = (r: 応答): 要素[] => (Array.isArray(r.json?.results) ? (r.json!.results as 要素[]) : []);
const 文字 = (v: unknown): string => (v === undefined || v === null ? "" : String(v));
const カテゴリの番号 = (e: 要素): string => 文字(e.id ?? e.categoryId ?? e.category_id);

/** results の中を入れ子までたどって、番号が合う要素を探す */
function 入れ子から探す(xs: 要素[], id: string): 要素 | undefined {
  for (const e of xs) {
    if (カテゴリの番号(e) === id) return e;
    for (const v of Object.values(e)) {
      if (!Array.isArray(v)) continue;
      const hit = 入れ子から探す(v.filter((c): c is 要素 => typeof c === "object" && c !== null), id);
      if (hit) return hit;
    }
  }
  return undefined;
}

// ── 004 デッキビルダー対象のフォーマットだけが返り、各要素に識別子・日本語名・英語名・対象の区分が含まれる ──
caseTest("IT-A15-06-004", async (ctx: CaseCtx) => {
  let r!: 応答;
  let DBの対象: string[] = [];
  await ctx.step(1, async () => { supplement(開発者ツールの代わり); });
  await ctx.step(2, async () => { r = await マスタを検索する(ctx.page, "format"); });
  await ctx.step(3, async () => {
    DBの対象 = デッキビルダー対象のフォーマットの番号();
    note(`results ${結果の配列(r).length} 件・各要素のキー: ${[...new Set(結果の配列(r).flatMap((e) => Object.keys(e)))].join("、")}`);
    supplement(`開発環境では、ほかのフォーマット（人のフォーマットを含む）の「デッキビルダーで利用」を外していない。「A・B だけ」は、A・B が含まれ C が含まれず、results の番号が DB のデッキビルダー対象（削除されていない ${DBの対象.length} 件）の番号とちょうど同じことで確かめた（読み替え）`);
  });
  await ctx.expected(async () => {
    const A = ctx.notes.get("〔フォーマットID-A1506-004A〕");
    const B = ctx.notes.get("〔フォーマットID-A1506-004B〕");
    const C = ctx.notes.get("〔フォーマットID-A1506-004C〕");
    const 要素群 = 結果の配列(r);
    const 番号 = 要素群.map((e) => 文字(e.id));
    expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
    expect.soft(番号.includes(A) && 番号.includes(B), `results にデッキビルダー対象のフォーマット ${A}・${B} が含まれる`).toBe(true);
    expect.soft(番号.includes(C), `results に対象外のフォーマット ${C} は含まれない`).toBe(false);
    const 余分 = 番号.filter((x) => !DBの対象.includes(x));
    const 不足 = DBの対象.filter((x) => !番号.includes(x));
    expect.soft({ 余分: 余分.slice(0, 20), 不足: 不足.slice(0, 20) }, "results の番号と、DB でデッキビルダー対象の番号の違い（デッキビルダー対象だけが含まれる）").toEqual({ 余分: [], 不足: [] });
    for (const [id, 名日, 名英] of [[A, rc("試験形式A"), rc("Test Format A")], [B, rc("試験形式B"), rc("Test Format B")]]) {
      const e = 要素群.find((x) => 文字(x.id) === id);
      expect.soft(e, `フォーマットID ${id} の要素がある`).toBeDefined();
      if (!e) continue;
      expect.soft("id" in e, `フォーマットID ${id} の要素に識別子がある`).toBe(true);
      expect.soft(文字(e.name_jp ?? e.nameJp), `フォーマットID ${id} の日本語名`).toBe(名日);
      expect.soft(文字(e.name_en ?? e.nameEn), `フォーマットID ${id} の英語名`).toBe(名英);
      expect.soft(Object.keys(e).some((k) => /deck_?builder/i.test(k)), `フォーマットID ${id} の要素にデッキビルダー対象の区分がある（要素のキー: ${Object.keys(e).join("、")}）`).toBe(true);
    }
  });
});

/** 019・020 に共通の処理（マスタ名にカテゴリを指定したとき、親子つきで返る）。番号はケースの番号（019・020） */
function カテゴリのケース(番号: string, フォーマットの読み替え: string): (ctx: CaseCtx) => Promise<void> {
  return async (ctx) => {
    let r!: 応答;
    await ctx.step(1, async () => { supplement(開発者ツールの代わり); });
    await ctx.step(2, async () => { r = await マスタを検索する(ctx.page, "category"); });
    await ctx.step(3, async () => {
      note(`HTTP ${r.ステータス}・code ${JSON.stringify(r.json?.code)}・results ${結果の配列(r).length} 件`);
      supplement(`${フォーマットの読み替え}親カテゴリは E2E の最上位カテゴリの下に作ったので、results の中を入れ子までたどって探した（読み替え）`);
    });
    await ctx.expected(async () => {
      const 親ID = ctx.notes.get(`〔親カテゴリID-A1506-${番号}〕`);
      const 子ID = ctx.notes.get(`〔子カテゴリID-A1506-${番号}〕`);
      expect.soft(r.ステータス, "HTTP ステータス").toBe(200);
      expect.soft(r.json?.code, "code（整数 200）").toBe(200);
      const 親 = 入れ子から探す(結果の配列(r), 親ID);
      expect.soft(親, `カテゴリID ${親ID} の要素が results にある`).toBeDefined();
      if (!親) return;
      expect.soft(文字(親.name ?? 親.categoryName ?? 親.category_name ?? 親.name_jp), "親の要素のカテゴリ名").toBe(rc(`親カテゴリA1506-CB${番号}`));
      const 子の配列 = Object.values(親).find((v): v is 要素[] => Array.isArray(v) && v.some((c) => typeof c === "object" && c !== null && カテゴリの番号(c as 要素) === 子ID));
      expect.soft(子の配列, `親の要素の中に、カテゴリID ${子ID} を含む子要素の配列がある`).toBeDefined();
      const 子 = 子の配列?.find((c) => カテゴリの番号(c) === 子ID);
      expect.soft(文字(子?.name ?? 子?.categoryName ?? 子?.category_name ?? 子?.name_jp), "子の要素のカテゴリ名").toBe(rc(`子カテゴリA1506-CB${番号}`));
    });
  };
}

// ── 019 デッキビルダー対象のフォーマットがある状態で、カテゴリを指定すると親子つきで返る ──
caseTest("IT-A15-06-019", カテゴリのケース("019", ""));

// ── 020 デッキビルダー対象のフォーマットが無い状態で、カテゴリを指定すると親子つきで返る ──
caseTest("IT-A15-06-020", カテゴリのケース("020", "開発環境では、ほかのフォーマットの「デッキビルダーで利用」を外していない（デッキビルダー対象を0件にしていない）。"));
