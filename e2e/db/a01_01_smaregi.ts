/**
 * A01-01 スマレジ連携処理のうち、スマレジの取引（販売・全キャンセル）から EC-CUBE のスマレジ在庫・在庫変動履歴への反映のケースの DB 確認と、
 * E2E が作った行への書き足し（lib/db_write.ts。E2E の行だけ）。物理名はこのファイルの SQL の中にだけ書く。
 *
 * 書き足すのは、画面で作れない状態だけ:
 * - 038 の「在庫変動履歴を作らずに、店舗ID 1・在庫場所スマレジの在庫10・総原価10000」（正本の投入方法が DB への直接の設定と定める）
 * 持ち主の確かめは「商品コード（実行の印つき）が当たる商品規格の在庫」。
 */
import { count, query } from "../lib/db";
import { Owner, updateOwnRows } from "../lib/db_write";

/** 在庫場所の番号（アプリの ProductStock::STOCK_LOCATION_*） */
const 在庫場所 = { "EC-CUBE": 1, "スマレジ": 2 } as const;
export type 在庫場所 = keyof typeof 在庫場所;

export type 規格 = { 商品ID: string; 商品規格ID: string; 商品コード: string; スマレジ連携: boolean; スマレジ商品コード: string; スマレジ商品ID: string };

/** 商品コードの商品規格（1件でなければ投げる） */
export function 規格の(商品コード: string): 規格 {
  const r = query(
    `select pc.product_id, pc.id, pc.product_code, pc.smaregi_alignment_flg, pc.smaregi_product_code, pc.smaregi_product_id
       from dtb_product_class pc where pc.product_code = $1`, [商品コード]);
  if (r.length !== 1) throw new Error(`商品コード ${商品コード} の商品規格が ${r.length} 件（1件のはず）`);
  return {
    商品ID: String(r[0].product_id), 商品規格ID: String(r[0].id), 商品コード: String(r[0].product_code),
    スマレジ連携: r[0].smaregi_alignment_flg === "true", スマレジ商品コード: r[0].smaregi_product_code ?? "", スマレジ商品ID: r[0].smaregi_product_id ?? "",
  };
}

/** 店舗ID 1 に対応付けられたスマレジの店舗ID */
export function 本店のスマレジ店舗ID(): string {
  return String(query(`select smaregi_shop_id from dtb_base_info where id = 1`)[0]?.smaregi_shop_id ?? "");
}

export type 在庫 = { 在庫番号: string; 在庫: number; 総原価: number; 店頭受取分: boolean };

/** 商品規格の、店舗ID 1・在庫場所の在庫 */
export function 本店の在庫(商品規格ID: string, 場所: 在庫場所): 在庫 {
  const r = query(
    `select ps.id, ps.stock, ps.total_cost, ps.pick_up_flg from dtb_product_stock ps
      where ps.product_class_id = $1 and ps.base_info_id = 1 and ps.stock_location_id = $2`, [商品規格ID, 在庫場所[場所]]);
  if (r.length !== 1) throw new Error(`商品規格ID ${商品規格ID} の店舗ID 1・在庫場所${場所}の在庫が ${r.length} 行（1行のはず）`);
  return { 在庫番号: String(r[0].id), 在庫: Number(r[0].stock), 総原価: Number(r[0].total_cost), 店頭受取分: r[0].pick_up_flg === "true" };
}

export type 履歴 = {
  番号: string; 在庫変動区分: string; 在庫変動理由: string; 増減数: number; 変更前在庫: number; 変更後在庫: number;
  変更前総原価: number; 変更後総原価: number; 仕入単価: string; 販売価格: string; 履歴登録元: string; 履歴登録元ID: string;
};

/** 在庫（在庫番号）の在庫変動履歴（古い順） */
export function 在庫変動履歴(在庫番号: string): 履歴[] {
  return query(
    `select h.id, d.child_name, h.stock_change_reason, h.stock_change_quantity, h.old_stock, h.stock,
            h.total_cost_price_before, h.total_cost_price_after, h.buy_price, h.sell_price, st.source_name as source_name, h.history_source_id
       from dtb_stock_history h
       left join mtb_stock_change_type_detail d on d.id = h.stock_change_type_detail_id
       left join mtb_stock_history_source_type st on st.id = h.history_source_type
      where h.product_stock_id = $1 order by h.id`, [在庫番号],
  ).map((r) => ({
    番号: String(r.id), 在庫変動区分: r.child_name ?? "", 在庫変動理由: r.stock_change_reason ?? "", 増減数: Number(r.stock_change_quantity),
    変更前在庫: Number(r.old_stock), 変更後在庫: Number(r.stock), 変更前総原価: Number(r.total_cost_price_before), 変更後総原価: Number(r.total_cost_price_after),
    仕入単価: r.buy_price ?? "", 販売価格: r.sell_price ?? "", 履歴登録元: r.source_name ?? "", 履歴登録元ID: r.history_source_id ?? "",
  }));
}

export type 処理 = { 番号: string; 状態: string; 失敗の理由: string };

/** スマレジの取引の Webhook から登録された、取引の処理（非同期処理。古い順） */
export function 取引の処理(取引ID: string): 処理[] {
  return query(
    `select j.id, j.status, j.error_message from dtb_messenger_job j
      where j.message_class like '%SmaregiTransactionProcessMessage' and j.payload_summary ~ $1 order by j.id`, [`transactionHeadId=${取引ID}( |$)`],
  ).map((r) => ({ 番号: String(r.id), 状態: r.status ?? "", 失敗の理由: r.error_message ?? "" }));
}

/** スマレジの在庫の Webhook から登録された、在庫変動の処理（非同期処理。古い順） */
export function 在庫変動の処理(在庫変動ID: string): 処理[] {
  return query(
    `select j.id, j.status, j.error_message from dtb_messenger_job j
      where j.message_class like '%SmaregiStockProcessMessage' and j.payload_summary ~ $1 order by j.id`, [`stockChangeId=${在庫変動ID}( |$)`],
  ).map((r) => ({ 番号: String(r.id), 状態: r.status ?? "", 失敗の理由: r.error_message ?? "" }));
}

export type 受信 = { 番号: string; 種類: string; 状態: string };

/** 処理（非同期処理）の元になった Webhook の受信 */
export function 処理の元の受信(処理番号: string[]): 受信[] {
  if (処理番号.length === 0) return [];
  return query(
    `select w.id, w.event, w.action, w.status from dtb_smaregi_webhook_request w
      where w.id in (select (regexp_match(j.payload_summary, 'webhookEventId=(\\d+)'))[1]::bigint from dtb_messenger_job j where j.id = any(string_to_array($1, ',')::bigint[]))
      order by w.id`, [処理番号.join(",")],
  ).map((r) => ({ 番号: String(r.id), 種類: `${r.event ?? ""}:${r.action ?? ""}`, 状態: r.status ?? "" }));
}

/** 商品規格の、スマレジへの商品の登録・更新の非同期処理（古い順） */
export function 商品の連携の処理(商品規格ID: string): 処理[] {
  return query(
    `select j.id, j.status, j.error_message from dtb_messenger_job j
      where j.message_class like '%SmaregiProductClassUpsertMessage' and j.payload_summary like $1 order by j.id`, [`productClassId=${商品規格ID} %`],
  ).map((r) => ({ 番号: String(r.id), 状態: r.status ?? "", 失敗の理由: r.error_message ?? "" }));
}

/** 環境全体の、待機中・実行中の非同期処理の件数（ほかの人の処理も含む。参考） */
export function 待機中と実行中の件数(): number {
  return count(`select id from dtb_messenger_job where status in ('pending','processing')`);
}

// ---- 書き足し（E2E の行だけ） ----

function 在庫の持ち主(商品コード: string): Owner {
  return { sql: `select ps.id from dtb_product_stock ps join dtb_product_class pc on pc.id = ps.product_class_id where pc.product_code = $1`, params: [商品コード] };
}

/** 038: 在庫変動履歴を作らずに、店舗ID 1・在庫場所スマレジの在庫と総原価を設定する（正本の投入方法が DB への直接の設定と定める） */
export function 本店のスマレジ在庫を直接設定する(what: string, 商品コード: string, 在庫番号: string, 在庫: number, 総原価: number): void {
  updateOwnRows(what, { table: "dtb_product_stock", key: "id", ids: [在庫番号], set: { stock: 在庫, total_cost: 総原価 }, owner: 在庫の持ち主(商品コード) });
}
