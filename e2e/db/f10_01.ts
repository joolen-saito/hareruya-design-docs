/** F10-01 会員IDの連携のDB確認（参照だけ）。物理名はこのファイルの SQL の中だけに書く。 */
import { query } from "../lib/db";

export type 会員の状態 = { 会員の件数: number; メール: string; ポイント残高: string };
export type 受注の状態 = { 受注ID: string; ステータス: string; 状態ID: string; 数量: number }[];

/** 会員IDの会員の件数・メールアドレス・ポイント残高（選手情報の残高） */
export function 会員の状態(会員ID: string): 会員の状態 {
  const c = query(`select count(*) as n from dtb_customer where id = $1::int`, [会員ID]);
  const m = query(`select c.email as e, p.point::text as p from dtb_customer c left join dtb_player p on p.customer_id = c.id and p.deleted_at is null where c.id = $1::int order by p.id desc limit 1`, [会員ID]);
  return { 会員の件数: Number(c[0]?.n ?? 0), メール: String(m[0]?.e ?? ""), ポイント残高: String(m[0]?.p ?? "") };
}

/** 会員IDの受注（受注の順）の、受注ステータスの名前・番号と、商品の明細の数量の合計 */
export function 会員の受注(会員ID: string): 受注の状態 {
  return query(
    `select o.id::text as id, s.name as s, o.order_status_id::text as sid, coalesce((select sum(i.quantity) from dtb_order_item i where i.order_id = o.id and i.product_id is not null), 0)::text as q
       from dtb_order o left join mtb_order_status s on s.id = o.order_status_id where o.customer_id = $1::int order by o.id`, [会員ID],
  ).map((r) => ({ 受注ID: String(r.id), ステータス: String(r.s ?? ""), 状態ID: String(r.sid ?? ""), 数量: Number(r.q ?? 0) }));
}
