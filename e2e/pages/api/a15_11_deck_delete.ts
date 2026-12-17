/**
 * A15-11 デッキ情報削除API（DELETE /api/deck/{id}）を送って応答を読む。HTTP のパスはここだけに書く。送り先は API サーバー（config/env.ts の API_BASE_URL）。
 */
import { Page } from "@playwright/test";
import { API_BASE_URL } from "../../config/env";

export type 削除の応答 = { ステータス: number; 本文: string; json: Record<string, unknown> | null };

/** token が undefined ならヘッダを付けない。本文は付けない */
export async function デッキを削除する(page: Page, token: string | undefined, デッキID: string): Promise<削除の応答> {
  const headers: Record<string, string> = token !== undefined ? { "jwt-token": token } : {};
  const res = await page.request.delete(`${API_BASE_URL}/api/deck/${デッキID}`, { headers, failOnStatusCode: false, timeout: 120_000 });
  const 本文 = await res.text();
  let json: Record<string, unknown> | null = null;
  try { const v = JSON.parse(本文) as unknown; json = v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null; } catch { json = null; }
  return { ステータス: res.status(), 本文, json };
}
