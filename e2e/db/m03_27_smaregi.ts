/**
 * M03-27 グッズ商品CSV登録のうち、スマレジ連携フラグ=1 の行のケース（スマレジの行の見直し 2026-12-07）の DB 確認（参照だけ）。
 * 物理名はこのファイルの SQL の中にだけ書く。書き足しはしない（価格履歴・取込履歴の「0件」は、ケースの前後の差で読む）。
 */
import { count, query } from "../lib/db";

/** 規格の価格履歴の件数 */
export function 価格履歴の件数(規格ID: string): number {
  return count(`select id from dtb_price_history where product_class_id = $1::int`, [規格ID]);
}

export type 価格履歴 = { 基準価格: number; 販売価格: number; 買取価格: number; 前の基準価格: number; 前の販売価格: number; 前の買取価格: number };
/** 規格の価格履歴（古い順） */
export function 価格履歴(規格ID: string): 価格履歴[] {
  return query(
    `select standard_price, sell_price, buy_price, old_standard_price, old_sell_price, old_buy_price
       from dtb_price_history where product_class_id = $1::int order by id`, [規格ID],
  ).map((r) => ({
    基準価格: Number(r.standard_price), 販売価格: Number(r.sell_price), 買取価格: Number(r.buy_price),
    前の基準価格: Number(r.old_standard_price), 前の販売価格: Number(r.old_sell_price), 前の買取価格: Number(r.old_buy_price),
  }));
}

export type 在庫の行 = { 店舗ID: string; 在庫場所: string; 在庫: number };
/** 規格の在庫の行（店舗・在庫場所ごと。在庫場所は 1=EC-CUBE・2=スマレジ） */
export function 在庫の行(規格ID: string): 在庫の行[] {
  return query(
    `select base_info_id, stock_location_id, stock from dtb_product_stock where product_class_id = $1::int order by base_info_id, stock_location_id`, [規格ID],
  ).map((r) => ({ 店舗ID: String(r.base_info_id), 在庫場所: String(r.stock_location_id), 在庫: Number(r.stock) }));
}

/** 公開中の店舗（店舗の公開状態が公開）の店舗ID */
export function 公開中の店舗(): string[] {
  return query(`select id from dtb_base_info where is_public_shop = true order by id`).map((r) => String(r.id));
}
/** 開店中の店舗（店舗の開店状態が開店）の店舗ID（参考。注記に出す） */
export function 開店中の店舗(): string[] {
  return query(`select id from dtb_base_info where is_open_shop = true order by id`).map((r) => String(r.id));
}

/** 商品の公開状態の番号（1=公開・2=非公開） */
export function 商品の公開状態(商品ID: string): string {
  return String(query(`select product_status_id from dtb_product where id = $1::int`, [商品ID])[0]?.product_status_id ?? "");
}

/** スマレジへの送信記録（API の呼出履歴）のうち、要求の本文にその値（商品コード）を含むものの件数 */
export function 送信記録の件数(値: string): number {
  return count(`select id from dtb_smaregi_platform_api_call_log where position($1 in coalesce(request_body, '')) > 0`, [値]);
}

/** 規格の、スマレジへの商品の登録・更新の非同期処理の件数（参考） */
export function 商品の連携の処理の件数(規格ID: string): number {
  return count(`select id from dtb_messenger_job where message_class like '%SmaregiProductClassUpsertMessage' and payload_summary like $1`, [`productClassId=${規格ID} %`]);
}

/** 規格の非同期処理（スマレジ連携など、内容の要約が「productClassId=規格ID 」で始まるもの）の状態（古い順） */
export function 規格の処理(規格ID: string): { 種類: string; 状態: string; 失敗の理由: string }[] {
  return query(
    `select message_class, status, error_message from dtb_messenger_job where payload_summary like $1 order by id`, [`productClassId=${規格ID} %`],
  ).map((r) => ({ 種類: String(r.message_class ?? "").replace(/^.*\\/, ""), 状態: String(r.status ?? ""), 失敗の理由: String(r.error_message ?? "") }));
}

/** 名前の部門（表示する部門）の番号。スマレジの部門に対応付いているものだけ */
export function 部門の番号(名前: string): string {
  const r = query(`select id from mtb_section where name = $1 and visible = true and smaregi_category_id is not null order by id`, [名前]);
  if (r.length !== 1) throw new Error(`部門「${名前}」（表示する・スマレジの部門あり）が ${r.length} 件（1件のはず）`);
  return String(r[0].id);
}
