/** M10-13 004・031 が使う DB の参照（読むだけ）。物理名はこのファイルの SQL の中にだけ書く。 */
import { query } from "../lib/db";

/** CSV種別の、削除されていないカスタム定義の名前（番号の順） */
export function 未削除の定義名(csvTypeId: string): string[] {
  return query(`select name as "名称" from dtb_csv_extension where csv_type_id = $1::int and deleted_at is null order by id`, [csvTypeId]).map((r) => String(r.名称 ?? "").trim());
}
/** CSV種別の、削除済みのカスタム定義の数 */
export function 削除済みの定義の数(csvTypeId: string): number {
  return Number(query(`select count(*)::text as n from dtb_csv_extension where csv_type_id = $1::int and deleted_at is not null`, [csvTypeId])[0]?.n ?? "0");
}
/** E2E が作った受注（試験用の会員メールアドレス @example.test の本店・注文受付の受注）の注文番号。新しい順に1件 */
export function 試験用の受注の注文番号(): string {
  const r = query(`select o.order_number as "番号" from dtb_order o where o.email like '%@example.test' and o.order_status_id = 1 and o.base_info_id = 1 and o.deleted_at is null and o.order_number is not null and exists (select 1 from dtb_shipping s where s.order_id = o.id) order by o.id desc limit 1`);
  if (!r[0]?.番号) throw new Error("E2E が作った注文受付の受注が無い（031 の受注検索・配送の出力の対象）");
  return String(r[0].番号);
}
