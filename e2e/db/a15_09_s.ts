/**
 * A15-09 016（デッキ登録が商品・在庫・ポイントに影響しない）の DB の参照（読むだけ）。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";

/** カードの最初のカード詳細の番号（無ければ null） */
export function 最初のカード詳細(カードID: string): string | null {
  const r = query(`select min(d.id)::text as id from mtb_card_detail d where d.card_id = $1::int`, [カードID])[0];
  return r?.id ? String(r.id) : null;
}

export type 非影響の値 = { 販売価格: string; 税率: string; ポイント: string; 在庫: string };
/** 商品規格の販売価格・適用税率（商品規格の税の決まりが無ければ基本の決まり）・顧客の保有ポイント・本店の在庫の合計 */
export function 非影響の値を読む(商品規格ID: string, 顧客ID: string): 非影響の値 {
  const r = query(`select pc.price02::text as p,
      coalesce((select t.tax_rate::text from dtb_tax_rule t where t.product_class_id = pc.id order by t.apply_date desc limit 1),
               (select t.tax_rate::text from dtb_tax_rule t where t.product_id is null and t.product_class_id is null and t.apply_date <= now() order by t.apply_date desc limit 1)) as tax,
      (select c.point::text from dtb_customer c where c.id = $2::int) as pt,
      (select coalesce(sum(s.stock), 0)::text from dtb_product_stock s where s.product_class_id = pc.id and s.base_info_id = 1) as st
    from dtb_product_class pc where pc.id = $1::int`, [商品規格ID, 顧客ID])[0];
  return { 販売価格: String(r?.p ?? ""), 税率: String(r?.tax ?? ""), ポイント: String(r?.pt ?? ""), 在庫: String(r?.st ?? "") };
}
