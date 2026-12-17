/**
 * M12-02 IT-M12-02-007・021・022（2026-12-01。依頼者の方針「E2E のコードからの DB 直接書き込みは実装してよい」）:
 * 通販の集計行（通販集計の基準店舗＝本店 TC東京・店舗ID 1 の、集計チャネル「通販」の日次集計行）を、ケースの間だけ足す。
 *
 * - 通販集計の基準店舗は設定ファイル（環境変数 BASE_INFO_ID。開発環境は 1）で決まり、画面でも DB でも書き換えない。
 * - 足すのは、E2E の店舗の集計行がほかに無い遠い将来の年（db/m12_01.ts の 空いている集計の年）の日付だけ。その日付に本店の行が既にあれば足さずに止める。
 * - 足した行は、ケースの終わりに消す（lib/shared_restore.ts で登録し、消えたことを確かめる）。
 * - 書き込みは lib/db_write.ts の窓口（insertOwnRows・deleteOwnRows）だけを通す。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { deleteOwnRows, insertOwnRows } from "../lib/db_write";
import { registerRestore } from "../lib/shared_restore";
import type { 集計の値 } from "./m12_01";

/** 通販集計の基準店舗（本店 TC東京）の店舗ID。アプリの設定 eccube_root_base_info_id（開発環境の BASE_INFO_ID）と同じ値 */
export const 通販の基準店舗ID = "1";
const 通販 = 1;

/** その日付の本店の日次集計行の番号（通販・店舗とも） */
function 本店の行(日付: string): string[] {
  return query(`select id::text as id from dtb_daily_summary where base_info_id = $1::int and summary_date = $2::date`, [通販の基準店舗ID, 日付]).map((r) => String(r.id));
}

/**
 * 本店の通販の日次集計行を1件足し、ケースの終わりに消す登録をする。日付は 2100年より後に限る（既にある実データの日付には足さない）。
 */
export function 通販の日次をケースの間だけ足す(what: string, 日付: string, v: 集計の値): void {
  if (!/^2[1-9]\d\d-\d\d-\d\d$/.test(日付)) throw new Error(`${what}: 通販の集計行は 2100年より後の日付にだけ足す（${日付}）`);
  if (本店の行(日付).length) throw new Error(`${what}: 本店（店舗ID ${通販の基準店舗ID}）の ${日付} の集計行が既にある。足さずに止める`);
  const 前 = new Set(本店の行(日付));
  registerRestore(`本店の通販の日次集計行（${日付}）`, { 日付, 足す前: [...前] }, async () => {
    const ids = 本店の行(日付).filter((id) => !前.has(id));
    if (!ids.length) return;
    deleteOwnRows(`${what}: ケースの間だけ足した本店の通販の日次集計行（${日付}）を消す`, {
      table: "dtb_daily_summary", key: "id", ids,
      owner: { sql: "select id from dtb_daily_summary where base_info_id = $1::int and summary_date = $2::date and summary_date >= date '2100-01-01'", params: [通販の基準店舗ID, 日付] },
    });
  }, async () => 本店の行(日付).length === 0);
  const t = "2026-03-01 00:00:00+09";
  insertOwnRows(`${what}: 本店（通販集計の基準店舗）の通販の日次集計行（${日付}）を足す`, {
    table: "dtb_daily_summary", parentColumn: "base_info_id",
    rows: [{
      base_info_id: 通販の基準店舗ID, summary_date: 日付, summary_sales_channel: 通販,
      gross_sales: v.総売上, total_cost: v.原価, gross_profit: v.粗利益高, sale_quantity: v.販売点数, sale_count: v.取引数, sale_average: v.取引単価,
      purchase_count: v.買取件数, purchase_amount: v.買取金額, waste_cost: v.廃棄, shortage_cost: v.欠品, create_date: t, update_date: t,
    }],
    owner: { sql: "select id from dtb_base_info where id = $1::int", params: [通販の基準店舗ID] },
  });
  if (本店の行(日付).length !== 1) throw new Error(`${what}: 足したあとの本店の ${日付} の集計行が1件でない`);
}
