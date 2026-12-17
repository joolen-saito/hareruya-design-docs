/**
 * B05-03 店頭注文番号初期化（cron の回を待つ形）の DB の読み書き。
 *
 * 書くのは、E2E の会員（メールに実行の印）がフロントで注文した受注の作成日時を、シード表の「試験実行日前日12:00」に移すことだけ
 * （db/write_adapter.ts の writeTestData。依頼者 2026-11-10「E2E が作った行だけ書いてよい」・シード表「画面で指定できないためDBへ直接設定する」）。
 * 店頭注文番号・採番カウンタは読むだけ（ほかの方の行を含む表なので書かない）。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

export type B0503の整理番号 = { 行ID: string; 受注ID: string; 支店ID: string; 整理番号: string };
/** 受注の店頭注文番号（読むだけ） */
export function B0503の整理番号(受注IDs: string[]): B0503の整理番号[] {
  if (受注IDs.length === 0) return [];
  return query(`select w.id::text as id, w.order_id::text as o, w.base_info_id::text as b, w.waiting_number::text as n from dtb_waiting_number w
      where w.order_id = any(string_to_array($1, ',')::int[]) order by w.order_id, w.id`, [受注IDs.join(",")])
    .map((r) => ({ 行ID: r.id ?? "", 受注ID: r.o ?? "", 支店ID: r.b ?? "", 整理番号: r.n ?? "" }));
}

export type B0503の全体 = { 全部: number; 時刻の前: number; 店舗ごと: { 支店ID: string; 件数: number }[] };
/** 店頭注文番号の全レコードの件数と、注文日時がその時刻より前の受注に付いた件数（読むだけ。時刻は ms） */
export function B0503の整理番号の全体(時刻ms: number): B0503の全体 {
  const t = new Date(時刻ms).toISOString();
  const all = query(`select count(*)::text as n, count(*) filter (where o.order_date < $1::timestamptz or o.id is null)::text as b
      from dtb_waiting_number w left join dtb_order o on o.id = w.order_id`, [t])[0];
  const by = query(`select base_info_id::text as b, count(*)::text as n from dtb_waiting_number group by 1 order by 1`)
    .map((r) => ({ 支店ID: r.b ?? "", 件数: Number(r.n ?? 0) }));
  return { 全部: Number(all?.n ?? 0), 時刻の前: Number(all?.b ?? 0), 店舗ごと: by };
}

export type B0503の採番 = { 支店ID: string; 値: number | null; 時刻の後の件数: number };
/** 店舗ごとの採番カウンタのいまの値と、その店舗の店頭注文番号のうち注文日時がその時刻より後の受注に付いた件数（読むだけ） */
export function B0503の採番(支店IDs: string[], 時刻ms: number): B0503の採番[] {
  const t = new Date(時刻ms).toISOString();
  return 支店IDs.map((id) => {
    const c = query(`select current_value::text as v from dtb_waiting_number_counter where base_info_id = $1::int`, [id]);
    const n = query(`select count(*)::text as n from dtb_waiting_number w join dtb_order o on o.id = w.order_id where w.base_info_id = $1::int and o.order_date >= $2::timestamptz`, [id, t])[0];
    return { 支店ID: id, 値: c.length === 1 && c[0].v !== null && c[0].v !== undefined ? Number(c[0].v) : null, 時刻の後の件数: Number(n?.n ?? 0) };
  });
}

export type B0503の受注 = {
  受注ID: string; 注文番号: string; 支店ID: string; 状態: string; 削除: boolean; 作成日時: string; メール: string;
  小計: number; 送料: number; 手数料: number; 値引き: number; 支払合計: number; 配送方法: string;
};
/** 受注（読むだけ。作成日時は日本時間） */
export function B0503の受注(受注IDs: string[]): B0503の受注[] {
  if (受注IDs.length === 0) return [];
  return query(
    `select o.id::text as id, coalesce(o.order_number, '') as no, o.base_info_id::text as b, coalesce(st.name, o.order_status_id::text) as st, (o.deleted_at is not null)::text as del,
            to_char(o.create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as cd, coalesce(o.email, '') as em,
            o.subtotal::text as sub, o.delivery_fee_total::text as fee, o.charge::text as chg, o.discount::text as dis, o.payment_total::text as pay,
            coalesce((select string_agg(distinct d.name, '・') from dtb_shipping s join dtb_delivery d on d.id = s.delivery_id where s.order_id = o.id), '') as dl
       from dtb_order o left join mtb_order_status st on st.id = o.order_status_id
      where o.id = any(string_to_array($1, ',')::int[]) order by o.id`, [受注IDs.join(",")],
  ).map((r) => ({
    受注ID: r.id ?? "", 注文番号: r.no ?? "", 支店ID: r.b ?? "", 状態: r.st ?? "", 削除: r.del === "true", 作成日時: r.cd ?? "", メール: r.em ?? "",
    小計: Number(r.sub ?? NaN), 送料: Number(r.fee ?? NaN), 手数料: Number(r.chg ?? NaN), 値引き: Number(r.dis ?? NaN), 支払合計: Number(r.pay ?? NaN), 配送方法: r.dl ?? "",
  }));
}

/** 注文番号の受注ID（読むだけ。1件に決まらなければ投げる） */
export function B0503の受注ID(注文番号: string): string {
  const r = query(`select id::text as id from dtb_order where order_number = $1`, [注文番号]);
  if (r.length !== 1 || !r[0].id) throw new Error(`注文番号 ${注文番号} の受注が ${r.length} 件（1件のはず）`);
  return r[0].id;
}

/** 会員のいちばん大きい受注ID（読むだけ。無ければ "0"） */
export function B0503の会員の最大受注ID(会員ID: string): string {
  return query(`select coalesce(max(id), 0)::text as id from dtb_order where customer_id = $1::int`, [会員ID])[0]?.id ?? "0";
}

/** 会員の、その受注IDより後に確定した受注（購入処理中を除き、注文番号のあるもの。読むだけ。1件に決まらなければ投げる） */
export function B0503の会員の新しい受注(会員ID: string, 前の最大受注ID: string): { 受注ID: string; 注文番号: string } {
  const r = query(`select id::text as id, order_number as no from dtb_order where customer_id = $1::int and id > $2::int and order_status_id <> 8 and order_number is not null order by id`, [会員ID, 前の最大受注ID]);
  if (r.length !== 1 || !r[0].id) throw new Error(`会員ID ${会員ID} の受注ID ${前の最大受注ID} より後の確定した受注が ${r.length} 件（1件のはず）`);
  return { 受注ID: r[0].id, 注文番号: r[0].no ?? "" };
}

/** 印つきの会員の受注の作成日時を移す（日時は「YYYY-MM-DD HH:MM:SS」の日本時間） */
export function B0503の作成日時を移す(受注ID: string, 印: string, 日時: string): void {
  writeTestData({
    理由: "B05-03: 印つきの会員の受注の作成日時を、シード表の「試験実行日前日12:00」に移す（画面では指定できない）",
    sql: `update dtb_order set create_date = ($2::text || '+09')::timestamptz where id = $1::int`,
    params: [受注ID, 日時],
    // メールは小文字で残る（実行の印は大文字）ので、大文字にして比べる
    対象の確かめ: `select o.id as 受注ID, upper(o.email) as メール from dtb_order o where o.id = $1::int and upper(o.email) like $2`,
    確かめのparams: [受注ID, `%${印.toUpperCase()}%`], 印: 印.toUpperCase(), 最大行数: 1,
  });
}
