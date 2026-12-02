/**
 * M10-16 IT-M10-16-046（2026-12-01。依頼者の方針「E2E のコードからの DB 直接書き込みは実装してよい」）: 同時購入の期間判定に使う受注の受注日を、
 * この実行の印つきの会員がフロントで注文した受注に限り、過去の日時にする（受注日は画面で指定できない）。
 * 書き込みは db/write_adapter.ts の writeTestData（lib/db_write.ts の窓口）だけを通す。物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { RUN_MARK } from "../lib/run_marker";
import { writeTestData } from "./write_adapter";

/** 注文番号の受注ID（この実行の印つきのメールアドレスの会員の注文だけ。最新） */
export function 印つきの注文の受注ID(注文番号: string, メール: string): string {
  const r = query(`select o.id::text as id from dtb_order o where o.order_number = $1 and lower(o.email) = lower($2) order by o.id desc limit 1`, [注文番号, メール]);
  if (!r.length) throw new Error(`注文番号「${注文番号}」の、会員 ${メール} の注文が無い`);
  return String(r[0].id);
}

/** 受注の受注日を、いまから日数前の時刻にする（受注のメールアドレスにこの実行の印があるときだけ） */
export function 受注日を日数前にする(what: string, 受注ID: string, 日数: number): string {
  const 日時 = new Date(Date.now() - 日数 * 86_400_000).toISOString();
  writeTestData({
    理由: `${what}: 受注日は画面で指定できないため、この実行の印つきの会員の受注（受注ID ${受注ID}）の受注日を ${日数} 日前（${日時}）にする`,
    sql: "update dtb_order set order_date = $2::timestamptz where id = $1::int",
    params: [受注ID, 日時],
    対象の確かめ: "select upper(email) as email from dtb_order where id = $1::int", 確かめのparams: [受注ID], 印: RUN_MARK, 最大行数: 1,
  });
  return 日時;
}
