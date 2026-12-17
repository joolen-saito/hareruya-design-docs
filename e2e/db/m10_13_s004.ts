/** M10-13 004 の DB 確認（読むだけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/** CSV種別（ID）の、削除されていないカスタム定義の名称（ID の順） */
export function 種別のカスタム定義の名称(csvTypeId: string): string[] {
  return query(`select e.name as "名称" from dtb_csv_extension e where e.csv_type_id = $1::int and e.deleted_at is null order by e.id`, [csvTypeId])
    .map((r) => String(r.名称 ?? ""));
}
