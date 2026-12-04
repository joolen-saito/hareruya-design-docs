/**
 * A17-03 PointGranterAPI連携（POST /admin_api/point_granter）の要求の送り方（2026-12-04）。HTTP のパスはここだけに書く。
 * ケースの「APIベースURLの /point_granter」は、設計書（0517 A17-03 のエンドポイントURL「/admin_api/point_granter」）どおり API サーバー（config/env.ts の API_BASE_URL）の
 * /admin_api/point_granter に読み替える。「開発者ツールで要求を送り Network で見る」の代わりに、試験ブラウザのコンテキストから要求を送り、状態と本文を読む。
 * ヘッダの名前はケース・設計書の書き方（X_contract_id・X_access_token）のまま送る。
 */
import { Page } from "@playwright/test";
import { API_BASE_URL } from "../../config/env";

export const 送り先 = (): string => `${API_BASE_URL}/admin_api/point_granter`;

export type 要求 = { ヘッダ: Record<string, string>; 項目: Record<string, string> };
export type 応答 = { 方法: string; ステータス: number; 本文: string; json: unknown; 送ったヘッダ: string[]; 送った項目: string[] };

const 読む = (t: string): unknown => { try { return JSON.parse(t) as unknown; } catch { return null; } };

/** POST で送る（項目は POST データ。application/x-www-form-urlencoded） */
export async function POSTで送る(page: Page, r: 要求): Promise<応答> {
  const res = await page.request.post(送り先(), { headers: r.ヘッダ, form: r.項目, failOnStatusCode: false, timeout: 60_000, maxRedirects: 0 });
  const 本文 = await res.text();
  return { 方法: "POST", ステータス: res.status(), 本文, json: 読む(本文), 送ったヘッダ: Object.keys(r.ヘッダ), 送った項目: Object.keys(r.項目) };
}

/** GET で送る（項目はクエリ） */
export async function GETで送る(page: Page, r: 要求): Promise<応答> {
  const q = new URLSearchParams(r.項目).toString();
  const res = await page.request.get(`${送り先()}?${q}`, { headers: r.ヘッダ, failOnStatusCode: false, timeout: 60_000, maxRedirects: 0 });
  const 本文 = await res.text();
  return { 方法: "GET", ステータス: res.status(), 本文, json: 読む(本文), 送ったヘッダ: Object.keys(r.ヘッダ), 送った項目: Object.keys(r.項目) };
}

/** 設計書の連携内容の形（"data": [ { "rows": [ {...} ] } ]）の params */
export function 連携内容(行: { customerId: number | string; newPoint: number; memo: string; terminalTranDateTime: string; pointAttr: number }): string {
  return JSON.stringify({ data: [{ rows: [{ ...行, customerId: Number(行.customerId) }] }] });
}

/** 本文が空の配列「[]」だけか（前後の空白は除く） */
export const 空の配列だけか = (r: 応答): boolean => r.本文.trim() === "[]";
