/** M07-06（買取商品一覧CSV出力）のDB確認の照会。物理名はここの SQL にだけ書く（参照だけ） */
import { query } from "../lib/db";

/** 商品コード（規格の商品コード）の規格の基準価格。無ければ null */
export function 基準価格(商品コード: string): number | null {
  const r = query("select standard_price as v from dtb_product_class where product_code = $1 order by id desc limit 1", [商品コード])[0];
  return r && r.v !== null ? Number(r.v) : null;
}

/** 買取の買取状況の名前・更新日時（日本時間「2026/09/01 10:00:00」の形）・明細の個数（明細の順）。出力の前後で変わらないことを見るのに使う（参照だけ） */
export function 買取の記録(買取番号: string): { 買取状況: string; 更新日時: string; 個数: string[] } {
  const n = String(Number(買取番号));
  const r = query(
    `select s.name as st, to_char(b.update_date at time zone 'Asia/Tokyo', 'YYYY/MM/DD HH24:MI:SS') as ud
       from dtb_buy_order b left join mtb_buy_order_status s on s.id = b.buy_order_status_id where b.id = $1::int`, [n])[0];
  if (!r) throw new Error(`買取 ${買取番号} が無い`);
  const 個数 = query("select count::text as c from dtb_buy_main_card where buy_order_id = $1::int order by id", [n]).map((x) => String(x.c));
  return { 買取状況: String(r.st ?? ""), 更新日時: String(r.ud ?? ""), 個数 };
}
