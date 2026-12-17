/**
 * A15-09 デッキ情報登録（デッキビルダーの API の POST /api/deck）の要求の送り方。
 * 「ブラウザの開発者ツールで要求を送り、Network で応答を見る」の代わりに、試験ブラウザから API へ要求を送り、HTTP ステータスと応答本文（JSON）を読む。
 * 送り先は API サーバー（config/env.ts の API_BASE_URL）。アクセストークンはログインの API で受け取る（署名鍵は使わない）。
 *
 * 要求の中身の型は2つある: 登録要求（API の項目の名前のまま。spec/a15/a15-09-r.spec.ts）と、業務名の登録要求（業務の言葉の名前。
 * spec/a15/a15-09.spec.ts。業務名でデッキを登録する が API の項目の名前に直して送る）。
 */
import { Page } from "@playwright/test";
import { API_BASE_URL } from "../../config/env";
import type { 応答 } from "./a15_17_deck_import";

export { ログインする, 署名を1文字変える } from "./a15_17_deck_import";
export type { 応答 } from "./a15_17_deck_import";

const 読む = (t: string): Record<string, unknown> | null => { try { return JSON.parse(t) as Record<string, unknown>; } catch { return null; } };

/** 登録の要求の中身（API の項目の名前のまま。undefined の項目は送らない） */
export type 登録要求 = {
  deck_name?: string;
  format_id?: number | string;
  archetype_id?: number | string;
  scope_id?: number | string;
  image_card_id?: number | string;
  campaign_tag_ids?: (number | string)[] | number | string;
  cards?: { card_id: number; board_id: number; count: number }[];
};

/** デッキ情報登録の要求を送る（token が undefined ならヘッダを付けない） */
export async function デッキを登録する(page: Page, token: string | undefined, 要求: 登録要求): Promise<応答> {
  const headers: Record<string, string> = token !== undefined ? { "jwt-token": token } : {};
  const res = await page.request.post(`${API_BASE_URL}/api/deck`, { data: 要求, headers, failOnStatusCode: false, timeout: 120_000 });
  const 本文 = await res.text();
  return { ステータス: res.status(), 本文, json: 読む(本文) };
}

/** 登録の要求の中身（業務の言葉の名前） */
export type 業務名の登録要求 = {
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
export function 要求の本文(v: 業務名の登録要求): 登録要求 {
  const b: 登録要求 = {};
  if (v.デッキ名 !== undefined) b.deck_name = v.デッキ名;
  if (v.フォーマット !== undefined) b.format_id = v.フォーマット;
  if (v.アーキタイプ !== undefined) b.archetype_id = v.アーキタイプ;
  if (v.公開範囲 !== undefined) b.scope_id = v.公開範囲;
  if (v.画像用カード !== undefined) b.image_card_id = v.画像用カード;
  if (v.キャンペーンタグ !== undefined) b.campaign_tag_ids = v.キャンペーンタグ;
  if (v.カード !== undefined) b.cards = v.カード;
  return b;
}

/** 業務の言葉の中身で、デッキ情報登録の要求を送る（token が undefined ならヘッダを付けない） */
export async function 業務名でデッキを登録する(page: Page, token: string | undefined, 要求: 業務名の登録要求): Promise<応答> {
  return デッキを登録する(page, token, 要求の本文(要求));
}
