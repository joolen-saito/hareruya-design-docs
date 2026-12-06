/**
 * A17-01 記事情報取得API（WPの投稿IDで記事を1件取得）を、ブラウザで開いて応答を読む。HTTP のパスはここだけに書く。
 * 送り先は API サーバー（config/env.ts の API_BASE_URL）。パスは正本のとおり（「/article.json」と「/article」）。
 */
import { Page } from "@playwright/test";
import { API_BASE_URL } from "../../config/env";

export type 記事の応答 = { 状態: number; 種類: string; 文字: string; 本文: unknown; URL: string };

/** パス（「/article.json」など）に wpPostId を付けて開く */
export async function 記事を開く(page: Page, パス: string, wpPostId: number | string): Promise<記事の応答> {
  const url = `${API_BASE_URL}${パス}?wpPostId=${wpPostId}`;
  const res = await page.goto(url, { timeout: 120_000 });
  if (!res) throw new Error(`「${パス}」の応答が無い`);
  const 文字 = await res.text();
  let 本文: unknown = null;
  try { 本文 = JSON.parse(文字); } catch { 本文 = null; }
  return { 状態: res.status(), 種類: res.headers()["content-type"] ?? "", 文字, 本文, URL: url };
}
