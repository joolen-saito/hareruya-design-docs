/** M05-11 受注情報編集のDB確認（SELECT だけ）。キャンセル後の受注のポイント */
import { query } from "../lib/db";

/** 受注の使用ポイントと付与ポイント（最新の受注） */
export function 受注のポイント(注文番号: string): { 使用: number; 付与: number; 会員の保持: number } {
  const r = query(
    `select o.spended_points as "使用", o.gained_points as "付与", p.point as "保持"
       from dtb_order o left join dtb_player p on p.customer_id = o.customer_id
      where o.order_number = $1 and o.base_info_id = 1 order by o.id desc limit 1`, [注文番号]);
  if (r.length !== 1) throw new Error(`注文番号「${注文番号}」の受注が無い`);
  return { 使用: Number(r[0].使用), 付与: Number(r[0].付与), 会員の保持: Number(r[0].保持) };
}

/** 注文番号の受注に紐づく会員の保持ポイントと、その受注のポイント履歴（件数と増減量の合計）。読むだけ */
export function 受注のポイント履歴(注文番号: string): { 保持: number; 履歴の件数: number; 履歴の増減合計: number } {
  const r = query(
    `select p.point as "保持",
            (select count(*) from dtb_point_history h where h.order_id = o.id) as "件数",
            (select coalesce(sum(h.point_change), 0) from dtb_point_history h where h.order_id = o.id) as "合計"
       from dtb_order o left join dtb_player p on p.customer_id = o.customer_id
      where o.order_number = $1 and o.base_info_id = 1 order by o.id desc limit 1`, [注文番号]);
  if (r.length !== 1) throw new Error(`注文番号「${注文番号}」の受注が無い`);
  return { 保持: Number(r[0].保持), 履歴の件数: Number(r[0].件数), 履歴の増減合計: Number(r[0].合計) };
}
