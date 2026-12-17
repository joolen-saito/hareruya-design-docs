/**
 * A05-01 031（印刷完了後の店頭受取受注）のための DB（-s。2026-12-01）。
 * 書くのは、E2E が画面（フロントの注文）で作った受注の行（持ち主＝試験会員のメールアドレス）と、その配送先の行だけ（lib/db_write.ts）。
 * 物理名はこのファイルの SQL の中にだけ書く。
 */
import { query } from "../lib/db";
import { Owner, updateOwnRows } from "../lib/db_write";

const 受注の持ち主 = (受注ID: string, メール: string): Owner => ({
  sql: `select o.id from dtb_order o join dtb_customer c on c.id = o.customer_id where o.id = $1::int and c.email = $2`,
  params: [受注ID, メール],
});

/** 受注の注文番号（メールの「ご注文番号」）と店頭注文番号（受注登録画面の注文番号欄） */
export function 受注の番号(受注ID: string): { 注文番号: string; 店頭注文番号: string } {
  const r = query(`select coalesce(order_no, '') as a, coalesce(order_number, '') as b from dtb_order where id = $1::int`, [受注ID])[0];
  if (!r) throw new Error(`受注ID ${受注ID} が無い`);
  return { 注文番号: String(r.a), 店頭注文番号: String(r.b) };
}

/** 店舗の、スマレジコードが入っている受注（印刷対象になりうるもの）。持ち主はメールアドレス */
export function スマレジコードのある受注(店舗ID: string): { 受注ID: string; メール: string }[] {
  return query(
    `select o.id::text as id, coalesce(c.email, '') as email from dtb_order o left join dtb_customer c on c.id = o.customer_id
      where o.base_info_id = $1::int and o.smaregi_code is not null and o.smaregi_code <> '' order by o.id`, [店舗ID],
  ).map((r) => ({ 受注ID: String(r.id), メール: String(r.email) }));
}

/** 受注の配送先ID */
function 配送先ID(受注ID: string): string[] {
  return query(`select id::text as id from dtb_shipping where order_id = $1::int order by id`, [受注ID]).map((r) => String(r.id));
}

/** 店頭受取の配送方法の番号（名前で探す。無ければ止める） */
function 店頭受取の番号(): number {
  const r = query(`select id from dtb_delivery where name = '店頭受取' order by id`);
  if (r.length !== 1) throw new Error(`配送方法「店頭受取」が ${r.length} 件ある（1件のはず）`);
  return Number(r[0].id);
}

/** E2E の受注に、スマレジコードを書き、配送方法を店頭受取にする（画面で指定できない値・店頭受取の画面の選択肢を使わず作った受注を読み替える） */
export function 店頭受取の印刷対象にする(what: string, 受注ID: string, メール: string, スマレジコード: string): void {
  updateOwnRows(`${what}: スマレジコード`, { table: "dtb_order", key: "id", ids: [受注ID], set: { smaregi_code: スマレジコード }, owner: 受注の持ち主(受注ID, メール) });
  const ids = 配送先ID(受注ID);
  if (ids.length !== 1) throw new Error(`${what}: 受注ID ${受注ID} の配送先が ${ids.length} 件（1件のはず）`);
  updateOwnRows(`${what}: 配送方法を店頭受取に`, {
    table: "dtb_shipping", key: "id", ids, set: { delivery_id: 店頭受取の番号() },
    owner: { sql: `select s.id from dtb_shipping s join dtb_order o on o.id = s.order_id join dtb_customer c on c.id = o.customer_id where o.id = $1::int and c.email = $2`, params: [受注ID, メール] },
  });
}

/** 前の実行の E2E の受注のスマレジコードを外す（その店舗の印刷対象から外す。受注は消さない） */
export function スマレジコードを外す(what: string, 受注ID: string, メール: string): void {
  updateOwnRows(what, { table: "dtb_order", key: "id", ids: [受注ID], set: { smaregi_code: null }, owner: 受注の持ち主(受注ID, メール) });
}

/** 受注の配送方法の名前 */
export function 受注の配送方法の名前(受注ID: string): string[] {
  return query(`select coalesce(d.name, '') as n from dtb_shipping s left join dtb_delivery d on d.id = s.delivery_id where s.order_id = $1::int order by s.id`, [受注ID]).map((r) => String(r.n));
}
