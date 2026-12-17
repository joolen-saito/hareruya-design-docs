/**
 * A02-05 更新商品規格取得API（/api/updateProducts/{開始日}/{終了日}）を、ブラウザで開いて応答を読む（2026-12-04）。HTTP のパスはここだけに書く。
 * ケースの「開発者ツールの Network で確かめる」の代わりに、開いたページの応答（状態・本文の JSON・送った要求）をそのまま読む（A02-01 と同じ）。
 * 経路の読み替え（2026-12-04 の開発環境の回で分かった。条件付き）: ケースの「/api/updateProducts/…」は開発環境で HTTP 404（HTML）になる。
 * 設計書（0502 A02-05）のエンドポイントURLは「/updateProducts/{取得開始日}/{取得終了日}」で、アプリ（ec-cube-enterprise ProductController.php 207〜208行）と
 * 現行（pf-api config/routes.yaml 126・130行）の経路もこちら。設計書のリクエストのサンプルだけが「/api/updateProducts/…」で、設計書の中で食い違う。
 * そこで、まずケースの URL へ要求を送って状態を控え（注記に残す）、エンドポイントURLのほうを開いて確かめる。
 */
import { Page, Request, request as 要求の道具 } from "@playwright/test";
import { BASE_URL } from "../../config/env";

export type 一覧の応答 = {
  状態: number;
  種類: string;
  方法: string;
  /** 本文を JSON の組（オブジェクト）として読めたか */
  JSONか: boolean;
  本文: Record<string, unknown> | null;
  文字: string;
  /** 送った要求の見出し（名前は小文字） */
  送った見出し: Record<string, string>;
  URL: string;
  /** ケースの URL（/api/updateProducts/…）へ送った要求の状態と種類（読み替えの記録） */
  ケースのURL: string;
  ケースのURLの状態: number;
  ケースのURLの種類: string;
};

/** /api/updateProducts/{開始日}/{終了日}（拡張子 .json の有無を選ぶ）を開く */
export async function 更新商品規格を開く(page: Page, 開始日: string, 終了日: string, json = false): Promise<一覧の応答> {
  const 後ろ = `/updateProducts/${開始日}/${終了日}${json ? ".json" : ""}`;
  const ケースのURL = `${BASE_URL}/api${後ろ}`;
  // ケースの URL は、ブラウザと別の要求の文脈で送る（返った HTML がクッキーを置くので、ブラウザの文脈で送ると本番の要求にクッキーが乗る。12/04 11:15 の 001）
  const 別 = await 要求の道具.newContext({ ignoreHTTPSErrors: true });
  let ケースのURLの状態 = 0, ケースのURLの種類 = "";
  try {
    const probe = await 別.get(ケースのURL, { failOnStatusCode: false, timeout: 180_000, maxRedirects: 0 });
    ケースのURLの状態 = probe.status(); ケースのURLの種類 = probe.headers()["content-type"] ?? "";
  } finally { await 別.dispose(); }
  const url = `${BASE_URL}${後ろ}`;
  const res = await page.goto(url, { timeout: 180_000 });
  if (!res) throw new Error(`更新商品規格取得API（${url}）の応答が無い`);
  const 文字 = await res.text();
  let 本文: Record<string, unknown> | null = null;
  try {
    const v = JSON.parse(文字) as unknown;
    本文 = v !== null && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { 本文 = null; }
  const req: Request = res.request();
  return { 状態: res.status(), 種類: res.headers()["content-type"] ?? "", 方法: req.method(), JSONか: 本文 !== null, 本文, 文字, 送った見出し: await req.allHeaders(), URL: res.url(),
    ケースのURL, ケースのURLの状態, ケースのURLの種類 };
}

/** 本文の result（配列でなければ空） */
export function 結果(r: 一覧の応答): Record<string, unknown>[] {
  const v = r.本文?.result;
  return Array.isArray(v) ? (v as Record<string, unknown>[]) : [];
}
/** result のうち、商品コードが一致する要素 */
export const 商品コードの要素 = (r: 一覧の応答, 商品コード: string): Record<string, unknown>[] => 結果(r).filter((e) => e.productCode === 商品コード);
/** 応答の要約（注記用。長い本文は先頭だけ） */
export const 要約 = (r: 一覧の応答): string => `状態 ${r.状態}・方法 ${r.方法}・種類 ${r.種類}・count ${String(r.本文?.count)}・result ${結果(r).length}件`;
/** 認証にかかわる見出しを送ったか（Cookie・Authorization） */
export const 認証の見出し = (r: 一覧の応答): string[] => Object.keys(r.送った見出し).filter((k) => k === "cookie" || k === "authorization");
