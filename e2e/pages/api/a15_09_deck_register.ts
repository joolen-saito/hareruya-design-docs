/**
 * A15-09 デッキ情報登録（デッキビルダーの API の POST /api/deck）の要求の送り方。
 * 「ブラウザの開発者ツールで要求を送り、Network で応答を見る」の代わりに、試験ブラウザ（ケースのブラウザのコンテキスト）から
 * API へ要求を送り、HTTP ステータスと応答本文（JSON）を読む（A15-17・A15-18 と同じ作り）。ログインの部品は A15-17 のものを使う。
 */
import { Page } from "@playwright/test";
import { API_BASE_URL } from "../../config/env";
import { 応答 } from "./a15_17_deck_import";

export { ログインする, 署名を1文字変える } from "./a15_17_deck_import";
export type { 応答 } from "./a15_17_deck_import";

const 読む = (t: string): Record<string, unknown> | null => { try { return JSON.parse(t) as Record<string, unknown>; } catch { return null; } };

export type 登録要求 = {
  デッキ名?: string;
  フォーマット?: number;
  アーキタイプ?: number;
  公開範囲?: number;
  画像用カード?: number;
  キャンペーンタグ?: number | number[];
  /** card_id・board_id・count（整数のまま送る。正本の「枚数 2147483648」のように大きい値も整数で送る） */
  カード?: { card_id: number; board_id: number; count: number }[];
};

/** 要求の本文（項目の名前は API のもの。undefined の項目は送らない） */
export function 要求の本文(v: 登録要求): Record<string, unknown> {
  const b: Record<string, unknown> = {};
  if (v.デッキ名 !== undefined) b.deck_name = v.デッキ名;
  if (v.フォーマット !== undefined) b.format_id = v.フォーマット;
  if (v.アーキタイプ !== undefined) b.archetype_id = v.アーキタイプ;
  if (v.公開範囲 !== undefined) b.scope_id = v.公開範囲;
  if (v.画像用カード !== undefined) b.image_card_id = v.画像用カード;
  if (v.キャンペーンタグ !== undefined) b.campaign_tag_ids = v.キャンペーンタグ;
  if (v.カード !== undefined) b.cards = v.カード;
  return b;
}

/** デッキ情報登録の要求を送る（token が undefined ならヘッダを付けない） */
export async function デッキを登録する(page: Page, token: string | undefined, 要求: 登録要求): Promise<応答> {
  const headers: Record<string, string> = token !== undefined ? { "jwt-token": token } : {};
  const res = await page.request.post(`${API_BASE_URL}/api/deck`, { data: 要求の本文(要求), headers, failOnStatusCode: false, timeout: 120_000 });
  const 本文 = await res.text();
  return { ステータス: res.status(), 本文, json: 読む(本文) };
}
