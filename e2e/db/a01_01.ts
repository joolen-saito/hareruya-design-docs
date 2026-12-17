/**
 * A01-01 スマレジ連携処理（在庫変更CSVの分割）のケースの DB 確認（参照だけ）。物理名はこのファイルの SQL の中にだけ書く。
 */
import { count, query } from "../lib/db";

/** 店舗ID 1・在庫場所スマレジ（在庫場所の番号 2）の在庫が、商品コードごとにいくつか（行の無い商品コードは入らない） */
export function スマレジ在庫(商品コード: string[]): Map<string, number> {
  const rows = query(
    `select pc.product_code, ps.stock from dtb_product_class pc join dtb_product_stock ps on ps.product_class_id = pc.id
      where ps.base_info_id = 1 and ps.stock_location_id = 2 and pc.product_code = any(string_to_array($1, ','))`,
    [商品コード.join(",")],
  );
  return new Map(rows.map((r) => [String(r.product_code), Number(r.stock)]));
}

/** 商品コードの商品規格のうち、スマレジ連携フラグが有効なものの数 */
export function 連携する規格の数(商品コード: string[]): number {
  return count(`select pc.id from dtb_product_class pc where pc.smaregi_alignment_flg = true and pc.product_code = any(string_to_array($1, ','))`, [商品コード.join(",")]);
}

export type 連携の様子 = { 店舗のスマレジ店舗ID: string; 直近3日のAPI呼出: number; 直近3日のWebhook受信: number };
/** 開発環境のスマレジ連携の様子（店舗ID 1 の対応付けと、直近3日の呼出・受信の件数） */
export function 連携の様子(): 連携の様子 {
  const shop = query(`select smaregi_shop_id from dtb_base_info where id = 1`)[0]?.smaregi_shop_id ?? "";
  return {
    店舗のスマレジ店舗ID: String(shop ?? ""),
    直近3日のAPI呼出: count(`select id from dtb_smaregi_platform_api_call_log where create_date > now() - interval '3 days'`),
    直近3日のWebhook受信: count(`select id from dtb_smaregi_webhook_request where create_date > now() - interval '3 days'`),
  };
}

/** 在庫変更CSV登録履歴のうち、ファイル名が一致する行の数（分割された行も1行ずつ数える） */
export function CSV履歴の数(ファイル名: string): number {
  return count(`select id from dtb_stock_edit_csv where file_name = $1`, [ファイル名]);
}
