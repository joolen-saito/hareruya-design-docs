/**
 * M14-05 カード登録CSVアップロードの 020 が使う「カード詳細IDが未設定のカード画像」を足す・読む DB 書き込み
 * （依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。物理名はこのファイルの SQL の中にだけ書く。
 * カード詳細に紐づかない画像は画面で作れない。足す行の画像URLに実行の印を付ける。
 */
import { query } from "../lib/db";
import { insertMarkedRows } from "../lib/db_write";

/** カード詳細IDを持たない画像を足し、画像IDを返す（言語ID 1=日本語・2=英語） */
export function 孤児画像を足す(理由: string, 画像: { 言語ID: number; url: string }[]): string[] {
  const now = new Date().toISOString();
  return insertMarkedRows(理由, {
    table: "mtb_card_image", key: "id", markColumn: "url",
    rows: 画像.map((x) => ({ card_detail_id: null, language_id: x.言語ID, url: x.url, back_flg: "false", dead_link_flg: "false", create_date: now })),
  });
}

/** 画像IDの画像URL（無ければ null） */
export function 画像のURL(画像ID: string): string | null {
  return query("select url from mtb_card_image where id = $1::int", [画像ID])[0]?.url ?? null;
}
