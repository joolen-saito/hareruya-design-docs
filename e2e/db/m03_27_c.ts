/**
 * M03-27 グッズ商品CSV登録の 051・052 の DB の読み取り（2026-12-04 足した）。物理名はこのファイルの SQL の中にだけ書く。読むだけ。
 */
import { query } from "../lib/db";

/** 商品の全件数（削除の印を持たない作りなので行の数）と、グッズ商品登録の取込履歴の全件数（参考。ほかの方の操作で動く） */
export function 全体の件数(): { 商品: number; グッズの取込履歴: number } {
  const r = query(`select (select count(*) from dtb_product) as p,
      (select count(*) from dtb_csv_import_history h join mtb_csv_import_type t on t.id = h.csv_import_type_id where t.name = 'グッズ商品登録') as h`)[0];
  return { 商品: Number(r.p), グッズの取込履歴: Number(r.h) };
}
