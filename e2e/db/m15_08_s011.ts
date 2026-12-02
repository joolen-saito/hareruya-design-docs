/** M15-08 011 の DB 確認（読むだけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/** 未削除のアーキタイプの件数 */
export function 未削除のアーキタイプの件数(): number {
  return Number(query(`select count(*)::text as n from dtb_archetype where deleted_at is null`, [])[0]?.n ?? -1);
}
