/**
 * A17-04 商品詳細取得API（GET /api/product/detail/{商品ID}.json?lang=JP）を、ブラウザで開いて応答を読む。HTTP のパスはここだけに書く。
 * 送り先は API サーバー（config/env.ts の API_BASE_URL）。ケースの「開発者ツールで要求を送り Network で見る」の代わりに、ページで開いた応答を読む。
 */
import { Page } from "@playwright/test";
import { API_BASE_URL } from "../../config/env";

export type 商品の応答 = { 状態: number; 種類: string; 文字: string; 本文: Record<string, unknown> | null; URL: string };
export type 規格の要素 = Record<string, unknown>;

export async function 商品詳細を開く(page: Page, 商品ID: string, lang = "JP"): Promise<商品の応答> {
  const url = `${API_BASE_URL}/api/product/detail/${商品ID}.json?lang=${lang}`;
  const res = await page.goto(url, { timeout: 120_000 });
  if (!res) throw new Error(`商品詳細取得APIの応答が無い（${url}）`);
  const 文字 = await res.text();
  let 本文: Record<string, unknown> | null = null;
  try { const v = JSON.parse(文字) as unknown; 本文 = v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null; } catch { 本文 = null; }
  return { 状態: res.status(), 種類: res.headers()["content-type"] ?? "", 文字, 本文, URL: url };
}

/** 応答の product_classes の要素 */
export const 規格の並び = (r: 商品の応答): 規格の要素[] => (Array.isArray(r.本文?.product_classes) ? (r.本文!.product_classes as 規格の要素[]) : []);
/** 応答の card_detail（オブジェクトでなければ null） */
export const カード詳細 = (r: 商品の応答): Record<string, unknown> | null => {
  const c = r.本文?.card_detail;
  return c !== null && typeof c === "object" && !Array.isArray(c) ? (c as Record<string, unknown>) : null;
};
