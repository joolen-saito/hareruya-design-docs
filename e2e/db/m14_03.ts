/** M14-03 カード検索（一括削除）の DB 照会（参照だけ）。物理名はこのファイルの SQL の中にだけ書く。 */
import { query } from "../lib/db";

/** 商品の商品公開ステータスの番号（3 = 廃止。このアプリの商品の論理削除の印） */
export function 商品の公開ステータス(商品ID: string | number): string {
  return String(query(`select product_status_id::text as s from dtb_product where id = $1::int`, [商品ID])[0]?.s ?? "");
}

/** カードのカード詳細に紐づく商品のうち、論理削除（廃止）されていない商品の数 */
export function 未削除の紐づく商品の数(カードID: string | number): number {
  return Number(query(
    `select count(*) as n from dtb_product p join mtb_card_detail d on d.id = p.card_detail_id where d.card_id = $1 and coalesce(p.product_status_id, 0) <> 3`,
    [カードID],
  )[0].n);
}

/** カードが残っているか（一括削除のあとの確かめ） */
export function カードがあるか(カードID: string | number): boolean {
  return Number(query(`select count(*) as n from mtb_card where id = $1::int`, [カードID])[0].n) > 0;
}
