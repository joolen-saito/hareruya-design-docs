/**
 * A17-02 関連記事取得 API（GET /article/related/{WP投稿ID}）を、ブラウザで開いて応答を読む。HTTP のパスはここだけに書く。
 * ケースの「ブラウザで開き、HTTPステータスと応答JSONを確認する」のとおり、開いたページの応答（状態・本文）をそのまま読む。
 */
import { Page } from "@playwright/test";
import { BASE_URL } from "../../config/env";

export type 関連記事の応答 = { 状態: number; 文字: string; JSONか: boolean; 本文: unknown };

export async function 関連記事を開く(page: Page, wp投稿ID: number, クエリ = ""): Promise<関連記事の応答> {
  const res = await page.goto(`${BASE_URL}/article/related/${wp投稿ID}${クエリ}`, { timeout: 120_000 });
  if (!res) throw new Error("関連記事取得 API の応答が無い");
  const 文字 = await res.text();
  let 本文: unknown = null; let JSONか = false;
  try { 本文 = JSON.parse(文字); JSONか = true; } catch { /* JSON ではない */ }
  return { 状態: res.status(), 文字, JSONか, 本文 };
}
