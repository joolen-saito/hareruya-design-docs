/**
 * B05-05 スマレジ商品削除（cron の回を待つ形）の DB の読み書き。物理名はこのファイルの SQL の中にだけ書く。
 *
 * 読むだけのもの: 受注（対応状況・スマレジ商品コード・スマレジ削除フラグ）、受注ごとのスマレジ商品削除の非同期処理、
 * 削除の対象になる受注の件数（ほかの方の受注を含む。参考）。
 *
 * 書くもの（db/write_adapter.ts の writeTestData。lib/db_write.ts の窓口。依頼者 2026-11-10「E2E が作った行だけ書いてよい」）:
 * E2E がフロントの会員登録で作った印つきの会員が、フロントで確定した店頭受取の受注だけ。画面で作れない状態に限る。
 *  - 対応状況をキャンセルにする（スマレジに受注の商品が載ったあと）: 管理画面の受注編集でキャンセルにすると、保存のあとすぐにスマレジの商品を
 *    削除してスマレジ削除フラグを立てるので、「キャンセル・削除フラグ false・スマレジ上で論理削除前」を画面では作れない
 *  - スマレジ削除フラグを立てる（014C・015C。正本「画面で指定できないためDBへ直接設定する」）
 */
import { query } from "../lib/db";
import { 対応状況のID } from "./m05_01_order_write";
import { writeTestData } from "./write_adapter";

export type B0505の受注 = { 受注ID: string; 注文番号: string; 対応状況: string; スマレジ商品コード: string; スマレジ削除フラグ: boolean; スマレジ連携済み: boolean; スマレジ在庫連携済み: boolean };

export function B0505の受注(受注ID: string): B0505の受注 {
  const r = query(
    `select o.id::text as id, coalesce(o.order_number, '') as no, coalesce(s.name, '') as st, coalesce(o.smaregi_code, '') as code,
            o.smaregi_del_flg::text as df, o.smaregi_product_flg::text as pf, o.smaregi_stock_flg::text as sf
       from dtb_order o left join mtb_order_status s on s.id = o.order_status_id where o.id = $1::int`, [受注ID]);
  if (r.length !== 1) throw new Error(`受注ID ${受注ID} の受注が ${r.length} 件（1件のはず）`);
  return {
    受注ID: r[0].id ?? "", 注文番号: r[0].no ?? "", 対応状況: r[0].st ?? "", スマレジ商品コード: r[0].code ?? "",
    スマレジ削除フラグ: r[0].df === "true", スマレジ連携済み: r[0].pf === "true", スマレジ在庫連携済み: r[0].sf === "true",
  };
}

export type B0505の処理 = { 番号: string; 状態: string; 作成: string; 作成ms: number; 完了: string; 失敗の理由: string; 中身: string };

/** 受注の、スマレジ商品削除の非同期処理（cron の回が受注ごとに積む。古い順） */
export function B0505の受注の削除の処理(受注ID: string): B0505の処理[] {
  return query(
    `select j.id::text as id, j.status, to_char(j.create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as cd,
            (extract(epoch from j.create_date) * 1000)::bigint::text as cdms,
            coalesce(to_char(j.completed_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS'), '') as fin, coalesce(j.error_message, '') as err,
            coalesce(j.payload_summary, '') as ps
       from dtb_messenger_job j
      where j.message_class like '%SmaregiOtcDeleteMessage' and j.payload_summary ~ $1 order by j.id`, [`(^| )orderId=${受注ID}( |$)`],
  ).map((r) => ({ 番号: r.id ?? "", 状態: r.status ?? "", 作成: r.cd ?? "", 作成ms: Number(r.cdms), 完了: r.fin ?? "", 失敗の理由: r.err ?? "", 中身: r.ps ?? "" }));
}

/** ある時刻からある時刻までに作られたスマレジ商品削除の非同期処理の件数（ほかの方の受注を含む。cron の回が1回に積む上限100件に届いたかを見る） */
export function B0505の削除の処理の件数(からms: number, までms: number): number {
  const r = query(
    `select count(*)::text as n from dtb_messenger_job j
      where j.message_class like '%SmaregiOtcDeleteMessage' and j.create_date >= to_timestamp($1::bigint / 1000.0) and j.create_date <= to_timestamp($2::bigint / 1000.0)`,
    [String(からms), String(までms)]);
  return Number(r[0]?.n ?? 0);
}

/** いま削除の対象になる受注（キャンセル・出荷完了・引渡し済みで、スマレジ商品コードがあり削除フラグが立っていない。ほかの方の受注を含む）の件数と最小の受注ID */
export function B0505の削除の対象(): { 件数: number; 受注ID: string[] } {
  const r = query(
    `select o.id::text as id from dtb_order o join mtb_order_status s on s.id = o.order_status_id
      where s.name in ('キャンセル', '出荷完了', '引渡し済み') and o.smaregi_code is not null and o.smaregi_del_flg = false order by o.id`);
  return { 件数: r.length, 受注ID: r.map((x) => x.id ?? "") };
}

const 受注の確かめ = (受注ID: string, 印: string) => ({
  対象の確かめ: `select o.id as 受注ID, c.email as メール from dtb_order o join dtb_customer c on c.id = o.customer_id where o.id = $1::int and c.email like $2`,
  確かめのparams: [受注ID, `%${印}%`] as (string | number)[],
  印,
});

/** スマレジに受注の商品が載ったあとの受注を、対応状況キャンセル（と、指定があればスマレジ削除フラグ）にする */
export function B0505のキャンセルにする(受注ID: string, 印: string, 削除フラグを立てる: boolean): void {
  const n = writeTestData({
    理由: `B05-05: スマレジに受注の商品が載ったあとの、印つきの会員の店頭受取の受注を、対応状況キャンセル${削除フラグを立てる ? "・スマレジ削除フラグを立てた状態" : "・スマレジ削除フラグ false のまま"}にする`
      + "（管理画面でキャンセルにすると保存のあとすぐにスマレジの商品を削除するので、スマレジ上で論理削除前のキャンセルの受注を画面で作れない）",
    sql: `update dtb_order set order_status_id = $2::int${削除フラグを立てる ? ", smaregi_del_flg = true" : ""} where id = $1::int`,
    params: [受注ID, 対応状況のID(["キャンセル"])],
    ...受注の確かめ(受注ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`受注ID ${受注ID} をキャンセルにできなかった（${n} 行）`);
}
