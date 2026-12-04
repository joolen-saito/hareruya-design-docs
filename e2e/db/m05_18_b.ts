/**
 * M05-18 出荷指示リスト生成の DB の読み取り（002・010。2026-12-04 足した）。物理名はこのファイルの SQL の中にだけ書く。読むだけ。
 */
import { query } from "../lib/db";

/** 配送方法（名前で1件。表示中のもの）の番号と、出荷指示リストから除外する設定か */
export function 配送方法の番号と除外(名前: string): { id: string; 除外: boolean } | null {
  const r = query(`select id::text as id, is_shipping_standby_list_exclusion::text as x from dtb_delivery where name = $1 and visible order by id`, [名前]);
  if (r.length !== 1) return null;
  return { id: String(r[0].id), 除外: String(r[0].x) === "true" };
}

/** 受注の配送先（番号の順）の配送方法の名前と、出荷指示リストから除外する設定か */
export function 受注の配送先と除外(受注ID: string): { 配送先ID: string; 配送方法: string; 除外: boolean; 店舗ID: string }[] {
  return query(`select s.id::text as id, coalesce(d.name, '') as n, coalesce(d.is_shipping_standby_list_exclusion, false)::text as x, coalesce(s.base_info_id::text, '') as b
      from dtb_shipping s left join dtb_delivery d on d.id = s.delivery_id where s.order_id = $1::int order by s.id`, [受注ID])
    .map((r) => ({ 配送先ID: String(r.id), 配送方法: String(r.n), 除外: String(r.x) === "true", 店舗ID: String(r.b) }));
}

/** 受注のスマレジ取引IDと店舗の番号 */
export function 受注の取引と店舗(受注ID: string): { スマレジ取引ID: string; 店舗ID: string } {
  // 別名を t にしない（lib/db.ts の query は row_to_json(t) で包むので、列の t とぶつかってエラーになる。12/04 19:09 の回）
  const r = query(`select coalesce(smaregi_transaction_id, '') as tr, coalesce(base_info_id::text, '') as bi from dtb_order where id = $1::int`, [受注ID])[0];
  return { スマレジ取引ID: String(r?.tr ?? ""), 店舗ID: String(r?.bi ?? "") };
}
