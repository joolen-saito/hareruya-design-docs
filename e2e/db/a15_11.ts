/**
 * A15-11 デッキ情報削除API の DB の参照（読むだけ）。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";

/** デッキの削除日時（値なしなら null。デッキが無ければ "（デッキが無い）"） */
export function デッキの削除日時(デッキID: string): string | null {
  const r = query(`select d.deleted_at::text as x from dtb_deck d where d.id = $1::int`, [デッキID]);
  if (r.length === 0) return "（デッキが無い）";
  return r[0].x ? String(r[0].x) : null;
}

