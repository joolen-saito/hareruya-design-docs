/**
 * M15-10 アーキタイプ登録CSV のシードが、画面で指定できない「アーキタイプと記事の紐付け」を足す DB 書き込み（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。
 * 物理名はこのファイルの SQL の中にだけ書く。記事の行は、実行の印を付けて足す（記事は画面に登録の手段が無い）。
 */
import { insertMarkedRows, insertOwnRows } from "../lib/db_write";
import { RUN_MARK } from "../lib/run_marker";

/** 記事を1件足し（アドレスに実行の印）、記事IDを返す */
export function 記事を足す(理由: string, 名: string): string {
  const now = new Date().toISOString();
  const ids = insertMarkedRows(理由, { table: "dtb_article", key: "id", markColumn: "url", rows: [{ wp_post_id: 0, wp_type_id: 0, url: `${名}-${RUN_MARK}`, create_date: now, update_date: now }] });
  return ids[0];
}

/** E2E が作ったアーキタイプ（名前の末尾に実行の印）に、記事を紐付ける */
export function 記事を紐付ける(理由: string, アーキタイプID: string, 記事ID: string): void {
  insertOwnRows(理由, {
    table: "dtb_article_archetype", parentColumn: "archetype_id",
    owner: { sql: "select a.id from dtb_archetype a where a.name_jp like $1", params: [`%-${RUN_MARK}`] },
    rows: [{ archetype_id: アーキタイプID, article_id: 記事ID }],
  });
}
