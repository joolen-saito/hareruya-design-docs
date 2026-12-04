/**
 * M05-18 出荷指示リスト生成の DB の読み取り（024。2026-12-04 足した）。物理名はこのファイルの SQL の中にだけ書く。読むだけ。
 */
import { query } from "../lib/db";

/** 受注の明細の数（全部・商品の明細）と、番号の小さい順で先頭の明細の商品名（アプリの購入種類数は受注の明細の数） */
export function 受注の明細の様子(受注ID: string): { 明細: number; 商品の明細: number; 先頭の商品名: string } {
  const r = query(`select count(*) as n, count(product_class_id) as p,
      (select product_name from dtb_order_item where order_id = $1::int order by id limit 1) as f
      from dtb_order_item where order_id = $1::int`, [受注ID])[0];
  return { 明細: Number(r?.n ?? 0), 商品の明細: Number(r?.p ?? 0), 先頭の商品名: String(r?.f ?? "") };
}
