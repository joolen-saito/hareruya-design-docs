/** M10-05 受注の送料のDB確認（参照だけ）。物理名はSQLの中にだけ書く */
import { query } from "../lib/db";

/** 受注のお届け先ごとの配送料（お届け先に結び付いた送料の明細の合計。お届け先の番号の順） */
export function お届け先の配送料(受注ID: string): { お届け先ID: string; 配送料: number }[] {
  return query(
    `select s.id::text as k, coalesce(sum(i.price * i.quantity), 0)::text as fee
       from dtb_shipping s left join dtb_order_item i on i.shipping_id = s.id and i.order_item_type_id = 2
      where s.order_id = $1::int group by s.id order by s.id`, [受注ID])
    .map((r) => ({ お届け先ID: r.k ?? "", 配送料: Number(r.fee) }));
}
