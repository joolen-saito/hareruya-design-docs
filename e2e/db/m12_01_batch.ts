/**
 * M12-01 の、日次集計の更新コマンド（バッチサーバーで手で流す）を使うケースの DB 参照・書き込み。物理名はこのファイルの SQL の中にだけ書く。
 *
 * - 集計の元になる行（受注・ネット買取・店頭買取・在庫変動履歴）と日次集計の行は、正本の日付の年を、どれも1行も無い遠い将来の年に読み替えて置く。
 *   日次集計の更新コマンドは、渡した日の集計行を全店舗ぶん消して作り直すので、その日にほかの方の行が無いことを、流す直前に lib/batch_server.ts が
 *   このファイルの「日次集計の前の確かめ」で確かめる（ほかの方の行が1件でもあれば流さない）。
 * - 書き込みは db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口）だけを通し、実行の印つきの受注明細にだけ行う。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { E2Eの店舗 } from "../lib/store_create_ban";
import { writeTestData } from "./write_adapter";

const E2E店舗ID = E2Eの店舗.map((s) => s.id);

/** 日本時間の日（YYYY-MM-DD）の範囲の条件 */
const 日の範囲 = (col: string, p: string) =>
  `${col} >= (${p}::date)::timestamp at time zone 'Asia/Tokyo' and ${col} < ((${p}::date) + 1)::timestamp at time zone 'Asia/Tokyo'`;

const 日の形 = /^\d{4}-\d{2}-\d{2}$/;
function 日を確かめる(日: string): string {
  if (!日の形.test(日)) throw new Error(`日の形が違う: ${日}（YYYY-MM-DD）`);
  return 日;
}
function 番号の並び(ids: string[]): string {
  for (const id of ids) if (!/^\d+$/.test(id)) throw new Error(`番号が数字でない（${id}）`);
  return ids.join(",");
}

export type 日の行の数 = { 集計: number; 受注: number; ネット買取: number; 店頭買取: number; 在庫履歴: number };

/** その日（日本時間）の、日次集計の行（全店舗）と、集計の元になる行の数（読むだけ） */
export function 日の行の数(日: string): 日の行の数 {
  const d = 日を確かめる(日);
  const r = query(
    `select (select count(*) from dtb_daily_summary where summary_date = $1::date) as s,
            (select count(*) from dtb_order where ${日の範囲("order_date", "$1")}) as o,
            (select count(*) from dtb_buy_order where ${日の範囲("order_date", "$1")}) as b,
            (select count(*) from dtb_otc_buy_order where ${日の範囲("apply_date", "$1")}) as c,
            (select count(*) from dtb_stock_history where ${日の範囲("registered_at", "$1")}) as h`, [d]);
  return { 集計: Number(r[0].s), 受注: Number(r[0].o), ネット買取: Number(r[0].b), 店頭買取: Number(r[0].c), 在庫履歴: Number(r[0].h) };
}

const reserved = new Set<number>();
/** 正本の日付（2026年）を年 y に読み替える（2025年は y-1） */
export function 読み替える(y: number, 正本の日付: string): string {
  return 正本の日付.replace(/^(\d{4})/, (_, a) => String(y + (Number(a) - 2026)));
}

/**
 * 正本の日付（2026年の日の並び）を読み替えた日のどれにも、日次集計の行（全店舗）も集計の元になる行（受注・ネット買取・店頭買取・在庫変動履歴）も
 * 1行も無い年を探す（2102〜2499。同じ処理の中で重ねない）。見つからなければ止める。
 */
export function 空いている年(キー: string, 正本の日付: string[]): number {
  const hash = [...キー].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 100000, 7);
  const start = 2102 + ((parseInt(RUN_MARK.slice(-3), 36) || 0) * 31 + hash) % 398;
  for (let i = 0; i < 398; i++) {
    const y = 2102 + ((start - 2102 + i) % 398);
    if (reserved.has(y)) continue;
    const 空き = 正本の日付.every((d) => Object.values(日の行の数(読み替える(y, d))).every((n) => n === 0));
    if (!空き) continue;
    reserved.add(y);
    return y;
  }
  throw new Error(`集計の日（${キー}）: 日次集計の行も集計の元になる行も無い年が見つからない（2102年〜2499年）。ほかの方の行に触れないので止める`);
}

export type 自分の行 = { 受注ID: string[]; ネット買取ID: string[]; 店頭買取ID: string[]; 在庫履歴ID: string[] };
export type 前の確かめ = {
  日: string;
  /** E2E の店舗でない店舗の、その日の日次集計の行のうち、値が0でないもの */
  ほかの店の値のある集計行: number;
  /** その日の日次集計の行（全店舗） */
  集計行: number;
  ほかの受注: number; ほかのネット買取: number; ほかの店頭買取: number; ほかの在庫履歴: number;
  自分の受注: number; 自分のネット買取: number; 自分の店頭買取: number; 自分の在庫履歴: number;
};

/**
 * 日次集計の更新コマンドを流す前の確かめ（読むだけ）。lib/batch_server.ts の「日次集計を流す」だけが使う。
 * その日の日次集計の行のうち E2E の店舗でない店舗の値のある行と、その日を集計日に持つ元の行のうち自分の行（控えた番号）でないものを数える。
 */
export function 日次集計の前の確かめ(日: string, 自分: 自分の行): 前の確かめ {
  const d = 日を確かめる(日);
  const o = 番号の並び(自分.受注ID), b = 番号の並び(自分.ネット買取ID), c = 番号の並び(自分.店頭買取ID), h = 番号の並び(自分.在庫履歴ID);
  const 値のある = "(gross_sales <> 0 or total_cost <> 0 or sale_quantity <> 0 or sale_count <> 0 or purchase_count <> 0 or purchase_amount <> 0 or waste_cost <> 0 or shortage_cost <> 0)";
  const r = query(
    `select (select count(*) from dtb_daily_summary where summary_date = $1::date and base_info_id <> all (string_to_array($2, ',')::int[]) and ${値のある}) as fs,
            (select count(*) from dtb_daily_summary where summary_date = $1::date) as s,
            (select count(*) from dtb_order where ${日の範囲("order_date", "$1")} and id <> all (string_to_array($3, ',')::int[])) as fo,
            (select count(*) from dtb_buy_order where ${日の範囲("order_date", "$1")} and id <> all (string_to_array($4, ',')::int[])) as fb,
            (select count(*) from dtb_otc_buy_order where ${日の範囲("apply_date", "$1")} and id <> all (string_to_array($5, ',')::int[])) as fc,
            (select count(*) from dtb_stock_history where ${日の範囲("registered_at", "$1")} and id <> all (string_to_array($6, ',')::int[])) as fh,
            (select count(*) from dtb_order where ${日の範囲("order_date", "$1")} and id = any (string_to_array($3, ',')::int[])) as mo,
            (select count(*) from dtb_buy_order where ${日の範囲("order_date", "$1")} and id = any (string_to_array($4, ',')::int[])) as mb,
            (select count(*) from dtb_otc_buy_order where ${日の範囲("apply_date", "$1")} and id = any (string_to_array($5, ',')::int[])) as mc,
            (select count(*) from dtb_stock_history where ${日の範囲("registered_at", "$1")} and id = any (string_to_array($6, ',')::int[])) as mh`,
    [d, E2E店舗ID.join(","), o, b, c, h]);
  const n = (k: string) => Number(r[0][k]);
  return {
    日: d, ほかの店の値のある集計行: n("fs"), 集計行: n("s"),
    ほかの受注: n("fo"), ほかのネット買取: n("fb"), ほかの店頭買取: n("fc"), ほかの在庫履歴: n("fh"),
    自分の受注: n("mo"), 自分のネット買取: n("mb"), 自分の店頭買取: n("mc"), 自分の在庫履歴: n("mh"),
  };
}

/** その日の日次集計の行（店舗ID・集計区分〔1=通販・2=店舗〕・値）。読むだけ（確かめと記録に使う） */
export function 日次集計の行(日: string, 店舗ID: string[]): { 店舗ID: string; 区分: number; 販売点数: number; 取引数: number; 原価: number; 買取件数: number; 買取金額: number; 廃棄: number; 欠品: number }[] {
  const d = 日を確かめる(日);
  return query(
    `select base_info_id, summary_sales_channel, sale_quantity, sale_count, total_cost, purchase_count, purchase_amount, waste_cost, shortage_cost
       from dtb_daily_summary where summary_date = $1::date and base_info_id = any (string_to_array($2, ',')::int[]) order by base_info_id, summary_sales_channel`,
    [d, 番号の並び(店舗ID)]).map((x) => ({
    店舗ID: String(x.base_info_id), 区分: Number(x.summary_sales_channel), 販売点数: Number(x.sale_quantity), 取引数: Number(x.sale_count), 原価: Number(x.total_cost),
    買取件数: Number(x.purchase_count), 買取金額: Number(x.purchase_amount), 廃棄: Number(x.waste_cost), 欠品: Number(x.shortage_cost),
  }));
}

/** 印つきの受注明細の、受注時原価（明細の原価の合計）を設定する（画面では指定できない） */
export function 明細の原価を設定する(明細ID: string, 原価: number): void {
  writeTestData({
    理由: "受注明細の受注時原価を、シード表の値にする",
    sql: `update dtb_order_item set total_cost = $1::numeric where id = $2::int`,
    params: [原価, 番号の並び([明細ID])],
    対象の確かめ: `select oi.id as 明細ID, oi.product_code as 商品コード from dtb_order_item oi where oi.id = $1::int and oi.product_code like $2`,
    確かめのparams: [明細ID, `%${RUN_MARK}%`], 印: RUN_MARK, 最大行数: 1,
  });
}

/** 受注の先頭の配送情報の配送方法ID（空は配送方法なし）と受注の店舗ID（読むだけ。作った受注の確かめに使う） */
export function 受注の店舗と配送方法(受注ID: string): { 店舗ID: string; 配送方法ID: string; 対応状況ID: string } {
  const r = query(
    `select o.base_info_id, o.order_status_id, s.delivery_id from dtb_order o
       left join lateral (select delivery_id from dtb_shipping where order_id = o.id and deleted_at is null order by id limit 1) s on true where o.id = $1::int`,
    [番号の並び([受注ID])]);
  if (r.length === 0) throw new Error(`受注ID ${受注ID} が無い`);
  return { 店舗ID: String(r[0].base_info_id ?? ""), 配送方法ID: String(r[0].delivery_id ?? ""), 対応状況ID: String(r[0].order_status_id ?? "") };
}
