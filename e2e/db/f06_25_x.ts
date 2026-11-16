/**
 * F06-25 店頭モニターの数字札（ピック完了の受注に付く番号）の準備（依頼者決定 2026-11-10「E2E が作った行だけ書いてよい」）。物理名は SQL の中だけ。
 * - 受注は E2E の試験会員がフロントで注文したもの（画面で作る）。その受注の状態だけを DB で書き換える（ピック完了・出荷完了・対応中は画面の操作で順に進めるには店舗の処理が要る）。
 * - 数字札は、店頭の処理（スマレジ連携）が作る行で画面から作れない。E2E の受注を親に、使い回す E2E の店舗（lib/store_create_ban.ts）の行だけを足す・消す。
 */
import { query } from "../lib/db";
import { insertOwnRows, Owner, updateOwnRows } from "../lib/db_write";
import { E2Eの店舗 } from "../lib/store_create_ban";
import { writeTestData } from "./write_adapter";

const E2E店舗ID = E2Eの店舗.map((s) => s.id);
const 受注の持ち主 = (注文番号: string, メール: string): Owner => ({
  sql: "select o.id from dtb_order o join dtb_customer c on c.id = o.customer_id where o.order_number = $1 and c.email = $2", params: [注文番号, メール],
});

export function 受注ID(注文番号: string, メール: string): string {
  const r = query("select o.id::text as id from dtb_order o join dtb_customer c on c.id = o.customer_id where o.order_number = $1 and c.email = $2", [注文番号, メール]);
  if (r.length !== 1) throw new Error(`ご注文番号 ${注文番号}（${メール}）の受注が ${r.length} 件（1件のはず）`);
  return String(r[0].id);
}

/** E2E の受注の状態（受注状態の番号）を書き換える */
export function 受注の状態を書く(what: string, 注文番号: string, メール: string, 状態: number): void {
  updateOwnRows(what, { table: "dtb_order", key: "id", ids: [受注ID(注文番号, メール)], set: { order_status_id: 状態 }, owner: 受注の持ち主(注文番号, メール) });
}

/** E2E の受注を親に、E2E の店舗の数字札を足す */
export function 数字札を足す(what: string, 店舗ID: string, 注文番号: string, メール: string, 番号: number[]): void {
  if (!E2E店舗ID.includes(店舗ID)) throw new Error(`${what}: 店舗ID ${店舗ID} は E2E の店舗でない（数字札を足さない）`);
  const id = 受注ID(注文番号, メール);
  insertOwnRows(what, {
    table: "dtb_waiting_number", parentColumn: "order_id",
    rows: 番号.map((n) => ({ base_info_id: 店舗ID, order_id: id, waiting_number: n })),
    owner: 受注の持ち主(注文番号, メール),
  });
}

/** E2E の店舗の数字札を全件消す（消した件数）。E2E の店舗でなければ止まる */
export function 店舗の数字札を全件消す(店舗ID: string): number {
  if (query("select 1 from dtb_waiting_number where base_info_id = $1::int", [店舗ID]).length === 0) return 0;
  return writeTestData({
    理由: "E2E の店舗の前の実行の数字札を消す（ケースは「その店舗の数字札がこれだけ」を前提にする）",
    sql: "delete from dtb_waiting_number where base_info_id = $1::int",
    params: [店舗ID],
    対象の確かめ: "select w.id as 数字札ID, $3::text as 店舗の区分 from dtb_waiting_number w where w.base_info_id = $1::int and w.base_info_id = any(string_to_array($2, ',')::int[])",
    確かめのparams: [店舗ID, E2E店舗ID.join(","), "E2Eの店舗"],
    印: "E2Eの店舗",
    最大行数: 200,
  });
}
