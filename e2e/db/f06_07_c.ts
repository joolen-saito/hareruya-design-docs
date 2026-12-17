/** F06-07 購入履歴詳細（-c）の、画面で作れない準備（DB で書く）と照会。E2E が作った注文（印つきの会員のメール）の行だけに書く。物理名は SQL の中だけ。 */
import { query } from "../lib/db";
import { updateOwnRows } from "../lib/db_write";

const 明細の持ち主 = (会員のメール: string) => ({
  sql: `select i.id from dtb_order_item i join dtb_order o on o.id = i.order_id join dtb_customer c on c.id = o.customer_id where c.email = $1`, params: [会員のメール],
});

/** 注文の明細（商品コードの行）と商品規格との関連を外す（廃番の商品の明細の状態にする）。外した明細の番号を返す */
export function 明細の商品規格の関連を外す(what: string, 受注ID: string, 商品コード: string, 会員のメール: string): string {
  const r = query(`select i.id::text as id from dtb_order_item i where i.order_id = $1::int and upper(i.product_code) = upper($2) order by i.id`, [受注ID, 商品コード]);
  if (r.length !== 1) throw new Error(`${what}: 受注 ${受注ID} の商品コード ${商品コード} の明細が ${r.length} 件（1件のはず）`);
  const id = String(r[0].id);
  updateOwnRows(what, { table: "dtb_order_item", key: "id", ids: [id], set: { product_class_id: null }, owner: 明細の持ち主(会員のメール) });
  return id;
}

/** 受注の商品の明細の商品コード（明細の並び＝番号順） */
export function 明細の商品コードの並び(受注ID: string): string[] {
  return query(`select i.product_code as c from dtb_order_item i where i.order_id = $1::int and i.product_id is not null order by i.id`, [受注ID]).map((r) => String(r.c));
}
