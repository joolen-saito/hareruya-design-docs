/** A17-05 のシードの確かめ（参照だけ）。物理名はこのファイルの SQL の中にだけ書く */
import { query } from "../lib/db";

/**
 * 商品コード・店舗・増減数の、未承認の入庫の在庫編集の番号（在庫編集承認一覧を絞り込む番号）。新しい順。
 * 在庫編集承認一覧には商品コードが出ず、ほかの方の未承認の行が1ページ目を埋めることがあるので、この番号で絞り込んで開く（M04-13 と同じ形）。
 */
export function 未承認の入庫の在庫編集番号(商品コード: string, 店名: string, 増減数: number): string[] {
  return query(
    `select a.history_source_id::text as src
       from dtb_stock_approval_list a
       join dtb_stock_edit_approval_detail d on d.stock_edit_approval_id = a.history_source_id
       join dtb_product_stock ps on ps.id = d.product_stock_id
       join dtb_product_class pc on pc.id = ps.product_class_id
       join dtb_base_info bi on bi.id = a.base_info_id
      where a.history_source_type_id = 1 and pc.product_code = $1 and bi.shop_name = $2 and d.edit_quantity = $3::int and a.approval_status = 1
      order by a.id desc`,
    [商品コード, 店名, 増減数]).map((r) => String(r.src));
}

/**
 * 商品コードごとの商品ID（参照だけ）。取込で作った商品の商品IDを控えるのに使う。
 * 002 の101件を、商品登録編集と商品規格一覧を1件ずつ開いて読むと、開発環境では25分を超えた（2026-12-11 05:35 の回）ので、DB を読む。
 * 1つの商品コードに規格が1件でないときは止める。
 */
export function 商品コードの商品ID(商品コード: string[]): Map<string, string> {
  const rows = query(
    `select pc.product_code, pc.product_id::text as product_id
       from dtb_product_class pc where pc.product_code = any(string_to_array($1, ','))`,
    [商品コード.join(",")],
  );
  const out = new Map<string, string>();
  for (const code of 商品コード) {
    const hit = rows.filter((r) => String(r.product_code) === code);
    if (hit.length !== 1) throw new Error(`商品コード ${code} の規格が ${hit.length} 件（1件のはず）`);
    out.set(code, String(hit[0].product_id));
  }
  return out;
}
