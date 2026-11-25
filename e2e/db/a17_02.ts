/**
 * A17-02 関連記事取得 API の DB の参照と、E2E の記事の書き足し（依頼者決定 2026-11-10「親になる行は足してよい」）。
 * 物理名はこのファイルの SQL の中にだけ書く。書き足しは lib/db_write.ts の insertMarkedRows（記事の url 列に実行の印を入れる）。
 */
import { query } from "../lib/db";
import { insertMarkedRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

/** E2E の記事の印（url 列。実行をまたいで同じ記事を見分けるため、前半は固定・後半は実行の印） */
export const 記事の印の前半 = "E2E-A1702-";

export type 記事の行 = { 番号: string; 種別: string; E2Eの記事: boolean };

/** WP投稿IDの、削除されていない記事（番号の順） */
export function WP投稿IDの記事(wp: number): 記事の行[] {
  return query(`select id::text as id, wp_type_id::text as t, coalesce(url, '') as u from dtb_article where wp_post_id = $1::int and deleted_at is null order by id`, [wp])
    .map((r) => ({ 番号: String(r.id), 種別: String(r.t), E2Eの記事: String(r.u).startsWith(記事の印の前半) }));
}

/** WP投稿ID・WP種別IDの記事を1件足す（実行の印つき）。足した記事の番号を返す */
export function 記事を足す(what: string, wp: number, 種別: number): string {
  const now = new Date().toISOString();
  const ids = insertMarkedRows(what, {
    table: "dtb_article", key: "id", markColumn: "url",
    rows: [{ wp_post_id: wp, wp_type_id: 種別, url: `${記事の印の前半}${RUN_MARK}`, update_date: now, create_date: now }],
  });
  return ids[0] ?? "";
}

/** 記事に紐づく関連（デッキ・アーキタイプ・カード・イベント詳細）の行数 */
export function 記事の関連の数(記事ID: string): number {
  const n = (t: string) => Number(query(`select count(*)::text as n from ${t} where article_id = $1::int`, [記事ID])[0]?.n ?? "0");
  return n("dtb_article_deck") + n("dtb_article_archetype") + n("dtb_article_card") + n("dtb_article_event_detail");
}
