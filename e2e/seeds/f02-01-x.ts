/**
 * F02-01 PC版ナビゲーション（2026-11-16 に書いた 013 のシード）。正本: cases/F02-01_seed_data.tsv の S-F02-01-SEARCH
 *
 * 013（カードセットを「試験セットA」にして「検索商品」で検索すると、SEARCH-A だけが商品一覧に出る）は、検索サービスの索引に商品がカードセット付きで載っている前提。
 * 索引のカードセットは、商品に指定したカードの詳細情報のカードセットから作られる（F02-04 と同じ）ので、カードセットに詳細情報を持つカードを登録し、
 * グッズ商品CSV登録で取り込んだ商品にカードを指定して作る。索引に載せる商品は束にまとめ、フィードは1回だけ送り、公開側の検索に出るまでケースの前に待つ（seeds/unisearch_batch.ts）。
 * SEARCH-A（検索商品・試験セットA）・SEARCH-B（検索商品・試験セットB）・SEARCH-C（別商品・試験セットA）。本店の在庫に10を入れて承認する。
 */
import { Browser } from "@playwright/test";
import { SETUP_ADMIN } from "../config/env";
import { rc, RUN_MARK } from "../lib/run_marker";
import { reportSeedIssue } from "../lib/seeds";
import { withAdminSession } from "../lib/session";
import { 本店の在庫を入れる } from "../pages/admin/f02_02_setup";
import { 索引の商品を作る } from "../pages/admin/unisearch_products";
import { FrontProductList } from "../pages/front/f03_01_product_list";
import { 索引の束, 束の注記 } from "./unisearch_batch";

export const 検索の商品 = { 検索商品: rc("検索商品"), 別商品: rc("別商品") };
export type 検索の束の結果 = { A: string; B: string; C: string };

let セット: { A: string; B: string } | null = null;
const 束 = new 索引の束<検索の束の結果>("F02-01（013 カードセットと検索語）", async (browser: Browser) => {
  const 注記: string[] = [];
  const issue = (m: string) => 注記.push(m);
  const s = セット!;
  const lines = [
    { 記号: "A", 商品コード: rc("SEARCH-A-013"), 商品名: 検索の商品.検索商品, カードセットID: s.A },
    { 記号: "B", 商品コード: rc("SEARCH-B-013"), 商品名: 検索の商品.検索商品, カードセットID: s.B },
    { 記号: "C", 商品コード: rc("SEARCH-C-013"), 商品名: 検索の商品.別商品, カードセットID: s.A },
  ].map((l) => ({ ...l, 基準価格: "1000", 販売価格: "1000", 買取価格: "100" }));
  const made = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    return 索引の商品を作る(page, lines, "F02-01 の検索の商品（013）", `f0201-search-${RUN_MARK}.csv`, issue, { カードのカテゴリ: "サプライ・グッズ" });
  });
  await 本店の在庫を入れる(browser, "F02-01 の検索の商品（013）", lines.map((l) => l.商品コード), 10, issue);
  for (const m of 注記) reportSeedIssue("S-F02-01-SEARCH（013）", m);
  reportSeedIssue("S-F02-01-SEARCH（013）", `${束の注記("F02-01（013）")}。SEARCH-A・B・C（商品コードは末尾に -013 を付けた。共有のシード SEARCH が作る商品（索引に載せない）と重ならないため）は、カードセットに詳細情報を持つカードを登録し、グッズ商品CSV登録で取り込んだ商品にカードを指定して作った（商品名・商品コードに実行の印）。本店の在庫に10を入れて承認した`);
  const id = (k: string) => made.find((m) => m.記号 === k)!.商品ID;
  return { A: id("A"), B: id("B"), C: id("C") };
}, async (ctx, r) => {
  const list = new FrontProductList(await ctx.newPage());
  const ids = async (q: string): Promise<string[]> => {
    await list.open("/ja", `/products/search?${q}`);
    await list.結果を待つ().catch(() => undefined);
    return (await list.カードを読む()).map((c) => c.商品ID);
  };
  const a = await ids(`cardset=${セット!.A}`);
  const b = await ids(`cardset=${セット!.B}`);
  return { ok: a.includes(r.A) && a.includes(r.C) && b.includes(r.B), 様子: `試験セットA → ${a.join(",") || "なし"}／試験セットB → ${b.join(",") || "なし"}` };
});

/** 013 のケースの前に呼ぶ（カードセットの番号はシード CARDSETS が控えたもの）。最初の1回だけ作って送って待つ */
export async function 検索の商品を用意する(browser: Browser, カードセット: { A: string; B: string }): Promise<検索の束の結果> {
  セット = カードセット;
  return 束.用意する(browser);
}

// ---- 060: カードセットの表示用HTML。商品が検索サービスの索引にカードセット付きで載っている前提 ----
type 連携の結果 = { 商品ID: string };
let 連携セットの番号: string | null = null;
const 連携の束 = new 索引の束<連携の結果>("F02-01（060 カードセットの表示用HTML）", async (browser: Browser) => {
  const 注記: string[] = [];
  const issue = (m: string) => 注記.push(m);
  const line = { 記号: "L", 商品コード: rc("LINK-001-060"), 商品名: rc("連携商品001"), カードセットID: 連携セットの番号!, 基準価格: "1000", 販売価格: "1000", 買取価格: "100" };
  const made = await withAdminSession(browser, SETUP_ADMIN, async (page) => {
    page.setDefaultTimeout(60_000);
    return 索引の商品を作る(page, [line], "F02-01 の連携商品（060）", `f0201-link-${RUN_MARK}.csv`, issue, { カードのカテゴリ: "サプライ・グッズ" });
  });
  await 本店の在庫を入れる(browser, "F02-01 の連携商品（060）", [line.商品コード], 10, issue);
  for (const m of 注記) reportSeedIssue("S-F02-01-L-PRODUCT-060", m);
  reportSeedIssue("S-F02-01-L-PRODUCT-060", `${束の注記("F02-01（060）")}。商品コードは「LINK-001-060」に実行の印を付けた`);
  return { 商品ID: made[0].商品ID };
}, async (ctx, r) => {
  const list = new FrontProductList(await ctx.newPage());
  await list.open("/ja", `/products/search?cardset=${連携セットの番号}`);
  await list.結果を待つ().catch(() => undefined);
  const ids = (await list.カードを読む()).map((c) => c.商品ID);
  return { ok: ids.includes(r.商品ID), 様子: `連携試験セット001 → ${ids.join(",") || "なし"}` };
});

/** 060 のケースの前に呼ぶ（カードセットの番号はシード L-CARDSET-060 が作ったもの）。最初の1回だけ作って送って待つ */
export async function 連携の商品を用意する(browser: Browser, カードセット: string): Promise<連携の結果> {
  連携セットの番号 = カードセット;
  return 連携の束.用意する(browser);
}
