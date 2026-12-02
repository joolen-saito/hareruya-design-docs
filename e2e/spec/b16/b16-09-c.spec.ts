/**
 * B16-09 サイトマップ生成処理の 019・049・050 を、開発環境で流す（2026-12-02 依頼者「Dockerを使わずに開発環境で実施して」）。正本: cases/B16-09_test_cases.tsv
 * 前提（シード S-B16-09-WEB）の「サイトマップ1ファイルあたりの件数 3」「画像の配信の基点 https://replace-dev.hareruyamtg.com:8443/cdn-b1609」は、
 * アプリの設定ファイルの値で、開発環境では書き換えない。次のとおり読み替える（判定は条件付き）。
 * - 019: 件数は開発環境の設定のまま。どの種類も行が多く、案内は2件以上になる。期待結果の並び・ページ番号の続き方はそのまま確かめる。
 * - 049・050: 画像の URL の基点は、開発環境の基点に読み替える。開発環境の基点は、サイトマップの先頭の商品の掲載のうち、
 *   画像の登録値が「/」で始まらない相対のパスのものから求める（画像の URL から「/」＋登録値を除いた残り。複数の商品で同じになることを確かめる）。
 *   期待結果の「基点の後ろに、登録値を「/」を重ねず（050 は「/」を補って）つなぐ」は、そのまま確かめる。
 * サイトマップの XML は、ブラウザでアドレスを開いて読む（pages/front/b16_09_sitemap.ts）。
 */
import { Page, test } from "@playwright/test";
import { 商品の画像の登録値 } from "../../db/b16_09_c";
import { caseTest, CaseCtx, expect } from "../../lib/case";
import { 案内, 案内の種類 as 種類を決める, サイトマップを開く, 部分を含む } from "../../pages/front/b16_09_sitemap";
import "../../seeds/b16-09";
import "../../seeds/b16-09-c";

const note = (m: string) => { test.info().annotations.push({ type: "手順の注記", description: m }); };
const supplement = (m: string) => { test.info().annotations.push({ type: "正本の外の補い", description: m }); };
const 基点の正本 = "https://replace-dev.hareruyamtg.com:8443/cdn-b1609";

type 索引 = Awaited<ReturnType<typeof サイトマップを開く>>;

/** 案内の順を、種類ごとの塊に直す（同じ種類が離れていれば、同じ種類が2回出る） */
function 種類の塊(索引の案内: string[]): string[] {
  const 並び = 索引の案内.map((l) => 種類を決める(l));
  return 並び.filter((k, i) => i === 0 || k !== 並び[i - 1]);
}
/** 案内のサイトマップのページ番号（sitemap_xxx_<n>.xml の n）を、案内の順に */
const ページ番号 = (s: 索引, 種類: Parameters<typeof 案内>[1]): number[] =>
  案内(s, 種類).map((l) => Number(/_(\d+)\.xml$/.exec(new URL(l).pathname)?.[1] ?? NaN));

/** サイトマップの本文を、掲載（url の塊）ごとに、loc と画像の URL に分ける */
function 掲載に分ける(本文: string): { loc: string; 画像: string[] }[] {
  return 本文.split("<url>").slice(1).map((塊) => ({
    loc: (/<loc>\s*([^<\s]+)\s*<\/loc>/.exec(塊)?.[1] ?? "").replace(/&amp;/g, "&"),
    画像: [...塊.matchAll(/<image:loc>\s*([^<\s]+)\s*<\/image:loc>/g)].map((m) => m[1].replace(/&amp;/g, "&")),
  })).filter((x) => x.loc);
}

// ── 019 索引の案内が、種類の順に並び、商品・買取商品・デッキ詳細はページ番号1から昇順 ──
caseTest("IT-B16-09-019", async (ctx: CaseCtx) => {
  let s!: 索引;
  await ctx.step(1, async () => {
    supplement("サイトマップ1ファイルあたりの件数は、開発環境の設定ファイルの値のまま（正本の前提は3）。どの種類も行が多く、案内は2件以上になる（読み替え）");
    s = await サイトマップを開く(ctx.page, "/ja/sitemap.xml");
  });
  await ctx.step(2, async () => {
    const 要約 = (xs: number[]): string => xs.length <= 8 ? xs.join(",") : `${xs.slice(0, 4).join(",")} … ${xs.slice(-3).join(",")}（全 ${xs.length} 件）`;
    note(`索引の案内 ${s.掲載.length} 件。先頭の案内（種類:ファイル名）: ${s.掲載.slice(0, 4).map((l) => `${種類を決める(l)}:${new URL(l).pathname.split("/").pop()}`).join("、")}`);
    note(`種類の切り替わり: ${種類の塊(s.掲載).join(" → ")}。商品のページ番号: ${要約(ページ番号(s, "商品"))}・買取商品: ${要約(ページ番号(s, "買取商品"))}・デッキ詳細: ${要約(ページ番号(s, "デッキ詳細"))}`);
  });
  await ctx.expected(async () => {
    expect.soft(s.ステータス, "索引の HTTP ステータス").toBe(200);
    expect.soft(種類の塊(s.掲載), "案内の種類の並び（同じ種類は離れない）").toEqual(["ページ", "カテゴリ", "商品", "買取商品", "デッキ一覧", "デッキ詳細"]);
    for (const 種類 of ["商品", "買取商品", "デッキ詳細"] as const) {
      const 番号 = ページ番号(s, 種類);
      expect.soft(番号.length, `${種類}の案内の数（2件以上）`).toBeGreaterThanOrEqual(2);
      expect.soft(番号.every((n, i) => n === i + 1), `${種類}の案内のページ番号が1から昇順で続く（先頭 ${番号.slice(0, 6).join(",")}・件数 ${番号.length}）`).toBe(true);
    }
  });
});

/** 開発環境の画像の配信の基点を、先頭の商品のサイトマップから求める（登録値が「/」で始まらない相対のパスの画像を、5商品まで） */
async function 開発環境の基点を求める(page: Page, s: 索引): Promise<string> {
  const 先頭 = 案内(s, "商品")[0];
  if (!先頭) throw new Error("索引に商品の案内が無い");
  const 掲載 = 掲載に分ける((await サイトマップを開く(page, 先頭, false)).本文);
  const 求めた: { 商品ID: string; 基点: string }[] = [];
  for (const x of 掲載) {
    if (求めた.length >= 5) break;
    const 候補 = new URL(x.loc).pathname.split("/").filter((p) => /^\d+$/.test(p));
    for (const id of 候補) {
      const 登録値 = 商品の画像の登録値(id).filter((f) => f && !f.startsWith("/") && !/^https?:\/\//.test(f));
      const 対 = 登録値.map((f) => ({ f, u: x.画像.find((u) => u.endsWith(`/${f}`)) })).find((y) => y.u);
      if (対?.u) { 求めた.push({ 商品ID: id, 基点: 対.u.slice(0, 対.u.length - 対.f.length - 1) }); break; }
    }
  }
  const 種類 = [...new Set(求めた.map((x) => x.基点))];
  note(`開発環境の画像の配信の基点を、先頭の商品のサイトマップの ${求めた.length} 商品（商品ID ${求めた.map((x) => x.商品ID).join("、")}）の画像の URL から求めた（基点の種類 ${種類.length}）`);
  if (求めた.length < 2 || 種類.length !== 1) throw new Error(`開発環境の基点を1つに決められない（${求めた.length} 商品・${種類.length} 種類）`);
  return 種類[0];
}

/** 索引の商品の案内を順に開き、商品IDを含む商品詳細の掲載と、その掲載の画像のURLを読む（見つかったら止める） */
async function 商品の掲載の画像を読む(page: Page, s: 索引, 商品ID: string): Promise<{ 掲載: string[]; 画像: string[]; 開いた数: number }> {
  let 開いた数 = 0;
  for (const u of 案内(s, "商品")) {
    const 本文 = (await サイトマップを開く(page, u, false)).本文;
    開いた数++;
    const hit = 掲載に分ける(本文).find((x) => 部分を含む(x.loc, 商品ID));
    if (hit) return { 掲載: [hit.loc], 画像: hit.画像, 開いた数 };
  }
  return { 掲載: [], 画像: [], 開いた数 };
}

/** 049・050 に共通の処理（商品の画像のURLの確かめ）。商品IDは、シードが控えた番号 */
function 画像のURLのケース(呼び名: string, 商品名の正本: string, 後ろ: string): (ctx: CaseCtx) => Promise<void> {
  return async (ctx) => {
    let 商品ID = "";
    let s!: 索引;
    let 基点 = "";
    let 読み!: Awaited<ReturnType<typeof 商品の掲載の画像を読む>>;
    await ctx.step(1, async () => {
      商品ID = ctx.notes.get(呼び名);
      note(`商品${商品名の正本}の商品ID ${商品ID} を控えた（シードが取り込んだあとに商品名で読んだ番号。管理画面の商品一覧の代わり）`);
    });
    await ctx.step(2, async () => {
      s = await サイトマップを開く(ctx.page, "/ja/sitemap.xml");
      基点 = await 開発環境の基点を求める(ctx.page, s);
      supplement(`画像の配信の基点は、開発環境の設定ファイルの値のまま（正本の前提は ${基点の正本}）。期待する画像の URL は、開発環境の基点（先頭の商品の掲載から求めた値）の後ろに「${後ろ}」をつないだもので確かめる（読み替え）`);
      読み = await 商品の掲載の画像を読む(ctx.page, s, 商品ID);
    });
    await ctx.step(3, async () => { note(`商品ID ${商品ID} の掲載 ${読み.掲載.length} 件（商品の案内 ${案内(s, "商品").length} 件のうち ${読み.開いた数} 件を開いた）・画像のURL: ${読み.画像.join("、") || "（無し）"}`); });
    await ctx.expected(async () => {
      expect.soft(読み.掲載.length, `商品ID ${商品ID} の商品詳細の掲載の数`).toBe(1);
      expect.soft(読み.画像, "掲載の画像のURL（開発環境の基点に読み替え）").toEqual([`${基点}${後ろ}`]);
    });
  };
}

// ── 049 画像の登録値が「/」で始まる相対のパス → 基点の後ろにつなぐ（「/」は重ねない） ──
caseTest("IT-B16-09-049", 画像のURLのケース("〔商品ID-B1609-049A〕", "B1609-049-A", "/b1609-049/a.png"));

// ── 050 画像の登録値が「/」で始まらない相対のパス → 基点との間に「/」を補う ──
caseTest("IT-B16-09-050", 画像のURLのケース("〔商品ID-B1609-050A〕", "B1609-050-A", "/b1609-050/a.png"));
