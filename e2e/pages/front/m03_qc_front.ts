/**
 * 群QC（M03-30〜M03-33 の価格の取込が公開側へ届くこと）のケースが公開側で読むもの。セレクタは各画面の部品（f03_01・f03_02・f05_04_net_detail・f05_purchase_results）にあり、ここは読み方だけ。
 * - 商品詳細の価格: 価格・在庫の表の行の価格の欄（「¥」と販売価格。ec-cube-enterprise src/Eccube/Resource/template/default/Product/detail.twig:318-320）。
 * - 商品一覧のこの商品: キーワード検索の結果のうち、商品IDが一致するカードの、先頭の見えている状態の行の価格と「Sale」ラベル
 *   （Block/product.twig:51-52・110。Sale は先頭の規格のセールフラグ）。
 * - ネット買取商品詳細の買取価格: /ja/purchase/detail/<商品ID> の見えている価格の表（言語ごとの表のうち選ばれた言語の表）の行の価格の欄
 *   （「¥」と買取価格。ec-cube-enterprise src/Eccube/Resource/template/default/Purchase/detail.twig:146-188）。
 * - ネット買取商品一覧のこの商品: ネット買取のサイト（買取トップ /ja/purchase）のヘッダのキーワード検索の結果（ネット買取商品一覧）のうち、商品IDが一致する行の買取価格。
 *   開発環境の「買取商品検索」の画面（ネット買取商品一覧）は、ページのレイアウトが未設定でヘッダが出ない（2026-11-28 に確かめた。DB のページの更新日時は 11/18 21:36）。
 *   そのため検索は買取トップのヘッダから行い、移った先のネット買取商品一覧の行を読む。
 */
import { Browser, BrowserContext, Page } from "@playwright/test";
import { BASE_URL } from "../../config/env";
import { hideDebugToolbar } from "../../lib/session";
import { フィードの文言, フィードを更新する } from "../admin/unisearch_feed";
import { FrontProductList } from "./f03_01_product_list";
import { FrontDetail } from "./f03_02_detail";
import { NetBuyDetailPage } from "./f05_04_net_detail";
import { ネット買取の検索結果 } from "./f05_purchase_results";

const 数 = (t: string): number | null => { const m = /([\d,]+)/.exec(t); return m ? Number(m[1].replace(/,/g, "")) : null; };

/**
 * 画面の読み込みと、検索サービスへの問い合わせ（あれば）が落ち着くのを待つ（F05-03 の一覧と同じ待ち方）。
 * 注意: 商品詳細の画面を撮ると、商品詳細検索のモーダル（要素は visibility: hidden）が半透明で重なって写る（2026-11-28 M03-31 071・073。待っても変わらない）。
 *   価格は価格・在庫の表の要素から読むので、写り方は判定に関わらない。
 */
async function 落ち着くのを待つ(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle", { timeout: 20_000 }).catch(() => {});
  await page.waitForTimeout(1500);
}

/** 公開側のブラウザ（日本語・PC・ログアウト状態）を新しく開く */
export async function 公開側のブラウザ(browser: Browser): Promise<{ context: BrowserContext; page: Page }> {
  const context = await browser.newContext({ baseURL: BASE_URL, locale: "ja-JP", ignoreHTTPSErrors: true, viewport: { width: 1280, height: 900 } });
  await hideDebugToolbar(context);
  return { context, page: await context.newPage() };
}

export type 詳細の価格 = { 応答: number; 行: string[]; 価格: number | null };
/** 本店（/ja）の商品詳細を商品IDで開き、価格・在庫の表の行の価格を読む（行が1行のときだけ価格を返す） */
export async function 商品詳細の価格(page: Page, 商品ID: string): Promise<詳細の価格> {
  const d = new FrontDetail(page);
  const res = await d.open("/ja", 商品ID);
  const 応答 = res?.status() ?? 0;
  await 落ち着くのを待つ(page);
  const rows = 応答 < 400 ? await d.行の文() : [];
  return { 応答, 行: rows.map((r) => `${r.状態}／${r.価格}／${r.在庫}`), 価格: rows.length === 1 ? 数(rows[0].価格) : null };
}

export type 買取詳細の価格 = { 応答: number; 行: string[]; 買取価格: number | null };
/** ネット買取商品詳細（/ja/purchase/detail/<商品ID>）を開き、見えている価格の表の行の買取価格を読む（行が1行のときだけ価格を返す） */
export async function ネット買取詳細の買取価格(page: Page, 商品ID: string): Promise<買取詳細の価格> {
  const d = new NetBuyDetailPage(page);
  const 応答 = await d.開く(商品ID);
  await 落ち着くのを待つ(page);
  if (応答 >= 400) return { 応答, 行: [], 買取価格: null };
  const 価格の欄 = await d.見えている価格の表.locator("tbody tr .p-hareruya-product-detail__col-price").allInnerTexts();
  return { 応答, 行: await d.見えている価格の行(), 買取価格: 価格の欄.length === 1 ? 数(価格の欄[0]) : null };
}

export type 一覧のこの商品 = { 件数: number; 価格: number | null; セール: boolean | null; 出た商品: string };
/** 本店（/ja）のキーワード検索で語を検索し、商品IDが一致するカードの価格と「Sale」ラベルを読む */
export async function 一覧でこの商品を読む(page: Page, 語: string, 商品ID: string): Promise<一覧のこの商品> {
  const list = new FrontProductList(page);
  await list.openKeyword("/ja", 語);
  await 落ち着くのを待つ(page);
  const cards = await list.カードを読む();
  const hit = cards.filter((c) => c.商品ID === 商品ID);
  const row = hit[0]?.行.find((r) => r.見えている) ?? hit[0]?.行[0];
  return {
    件数: hit.length, 価格: row?.価格 ?? null, セール: hit.length ? hit[0].セール : null,
    出た商品: cards.map((c) => `${c.商品ID}${c.セール ? "（Sale）" : ""}`).join("、") || "なし",
  };
}

export type 買取一覧のこの商品 = { 件数: number; 買取価格: number | null; 出た商品: string };
/** 買取トップ（/ja/purchase）のヘッダのキーワード検索で語を検索し、移った先のネット買取商品一覧で商品IDが一致する行の買取価格を読む */
export async function ネット買取一覧でこの商品を読む(page: Page, 語: string, 商品ID: string): Promise<買取一覧のこの商品> {
  const r = new ネット買取の検索結果(page);
  const st = await r.開く("/ja/purchase");
  if (st >= 400) throw new Error(`買取トップの応答 ${st}`);
  await r.ヘッダで検索する(語);
  await r.結果を待つ();
  const rows = await r.行を読む();
  const hit = rows.filter((x) => x.商品ID === 商品ID);
  return { 件数: hit.length, 買取価格: hit.length ? 数(hit[0].買取価格) : null, 出た商品: rows.map((x) => `${x.商品ID}:${x.買取価格}`).join("、") || "なし" };
}

/**
 * ログイン済みの管理画面のページで、ユニサーチフィード作成の「フィードファイルを更新する」を押す。
 * ほかの送信が実行中で「スキップしました」が出たら、1分おきに押し直す（最大40分）。押して出た案内の文を順に返す。
 */
export async function フィードファイルを更新する(page: Page): Promise<string[]> {
  const t0 = Date.now();
  const 案内: string[] = [];
  for (;;) {
    const msg = await フィードを更新する(page);
    案内.push(msg);
    if (msg.includes(フィードの文言.開始)) return 案内;
    if (msg.includes(フィードの文言.失敗)) throw new Error(`ユニサーチフィードの作成に失敗した（案内: ${msg}）`);
    if (!msg.includes(フィードの文言.実行中)) throw new Error(`ユニサーチフィードの送信の案内が想定と違う（${msg}）`);
    if (Date.now() - t0 > 40 * 60_000) throw new Error("ユニサーチフィードが40分たっても実行中のまま（送れない）");
    await page.waitForTimeout(60_000);
  }
}
