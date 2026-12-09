/**
 * B05-01 店頭受取注文商品スマレジ連携バッチ（cron の回を待つ形）の DB の読み書き。物理名はこのファイルの SQL の中にだけ書く。
 *
 * 読むだけのもの: 受注（注文番号・店舗・対応状況・配送方法・注文日時・スマレジ商品コード・スマレジ連携済み/在庫連携済み/連携エラー）、
 * 受注ごとの非同期処理（店頭受取注文のスマレジ連携の処理）、店舗のスマレジ店舗ID・店舗コード。
 *
 * 書くもの（db/write_adapter.ts の writeTestData。lib/db_write.ts の窓口。依頼者 2026-11-10「E2E が作った行だけ書いてよい」）:
 * E2E がフロントの会員登録で作った印つきの会員の、手順で確定した店頭受取の受注だけ。画面で作れない状態に限る。
 *  - スマレジ連携済み・スマレジ在庫連携済みのどちらか一方だけを立てる（033・034。正本の手順「画面で指定できないためDBへ直接設定する」）
 *  - 注文日時を31分前へ移す（030。cron が10分ごとに流れるので、正本の「31分待ってから起動」の前に cron が拾ってしまう）
 */
import { query } from "../lib/db";
import { writeTestData } from "./write_adapter";

export type B0501の受注 = {
  受注ID: string; 注文番号: string; 店舗ID: string; 対応状況: string; 配送方法: string[];
  /** 注文日時（日本時間の「YYYY-MM-DD HH:MM:SS」）とミリ秒 */
  注文日時: string; 注文日時ms: number;
  スマレジ商品コード: string; スマレジ連携済み: boolean; スマレジ在庫連携済み: boolean; スマレジ連携エラー: boolean;
};

const 受注の列 = `o.id::text as id, coalesce(o.order_number, '') as no, o.base_info_id::text as bi, coalesce(s.name, '') as st,
  coalesce(to_char(o.order_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS'), '') as od,
  coalesce((extract(epoch from o.order_date) * 1000)::bigint::text, '') as odms,
  coalesce(o.smaregi_code, '') as code, o.smaregi_product_flg::text as pf, o.smaregi_stock_flg::text as sf, o.smaregi_error_flg::text as ef,
  coalesce((select string_agg(d.name, '・' order by sh.id) from dtb_shipping sh left join dtb_delivery d on d.id = sh.delivery_id where sh.order_id = o.id), '') as dl`;

function 受注の行(r: Record<string, string | null>): B0501の受注 {
  return {
    受注ID: r.id ?? "", 注文番号: r.no ?? "", 店舗ID: r.bi ?? "", 対応状況: r.st ?? "", 配送方法: (r.dl ?? "").split("・").filter(Boolean),
    注文日時: r.od ?? "", 注文日時ms: Number(r.odms || NaN),
    スマレジ商品コード: r.code ?? "", スマレジ連携済み: r.pf === "true", スマレジ在庫連携済み: r.sf === "true", スマレジ連携エラー: r.ef === "true",
  };
}

/** 注文番号の受注（1件のはず） */
export function B0501の注文番号の受注(注文番号: string): B0501の受注 {
  const r = query(`select ${受注の列} from dtb_order o left join mtb_order_status s on s.id = o.order_status_id where o.order_number = $1`, [注文番号]);
  if (r.length !== 1) throw new Error(`注文番号 ${注文番号} の受注が ${r.length} 件（1件のはず）`);
  return 受注の行(r[0]);
}

/** 受注IDの受注 */
export function B0501の受注(受注ID: string): B0501の受注 {
  const r = query(`select ${受注の列} from dtb_order o left join mtb_order_status s on s.id = o.order_status_id where o.id = $1::int`, [受注ID]);
  if (r.length !== 1) throw new Error(`受注ID ${受注ID} の受注が ${r.length} 件（1件のはず）`);
  return 受注の行(r[0]);
}

export type B0501の処理 = { 番号: string; 状態: string; 作成: string; 作成ms: number; 完了: string; 失敗の理由: string; 中身: string };

/** 受注の、店頭受取注文のスマレジ連携の非同期処理（cron の回が受注ごとに積む。古い順） */
export function B0501の受注の処理(受注ID: string): B0501の処理[] {
  return query(
    `select j.id::text as id, j.status, to_char(j.create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as cd,
            (extract(epoch from j.create_date) * 1000)::bigint::text as cdms,
            coalesce(to_char(j.completed_at at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS'), '') as fin, coalesce(j.error_message, '') as err,
            coalesce(j.payload_summary, '') as ps
       from dtb_messenger_job j
      where j.message_class like '%SmaregiOtcSyncMessage' and j.payload_summary ~ $1 order by j.id`, [`(^| )orderId=${受注ID}( |$)`],
  ).map((r) => ({ 番号: r.id ?? "", 状態: r.status ?? "", 作成: r.cd ?? "", 作成ms: Number(r.cdms), 完了: r.fin ?? "", 失敗の理由: r.err ?? "", 中身: r.ps ?? "" }));
}

/** 店頭受取注文のスマレジ連携の非同期処理のうち、待機中・実行中のもの（ほかの方の受注のものも含む。参考に読む） */
export function B0501の待機中と実行中の処理(): B0501の処理[] {
  return query(
    `select j.id::text as id, j.status, to_char(j.create_date at time zone 'Asia/Tokyo', 'YYYY-MM-DD HH24:MI:SS') as cd,
            (extract(epoch from j.create_date) * 1000)::bigint::text as cdms, coalesce(j.payload_summary, '') as ps
       from dtb_messenger_job j
      where j.message_class like '%SmaregiOtcSyncMessage' and j.status in ('pending', 'processing') order by j.id`,
  ).map((r) => ({ 番号: r.id ?? "", 状態: r.status ?? "", 作成: r.cd ?? "", 作成ms: Number(r.cdms), 完了: "", 失敗の理由: "", 中身: r.ps ?? "" }));
}

/** 店舗のスマレジ店舗ID・スマレジ店舗コード（店舗基本情報。読むだけ） */
export function B0501の店舗のスマレジ設定(店舗ID: string): { スマレジ店舗ID: string; スマレジ店舗コード: string } {
  const r = query(`select coalesce(b.smaregi_shop_id::text, '') as sid, coalesce(b.smaregi_shop_code::text, '') as scode from dtb_base_info b where b.id = $1::int`, [店舗ID]);
  if (r.length !== 1) throw new Error(`店舗ID ${店舗ID} の店舗基本情報が ${r.length} 件`);
  return { スマレジ店舗ID: r[0].sid ?? "", スマレジ店舗コード: r[0].scode ?? "" };
}

const 受注の確かめ = (受注ID: string, 印: string) => ({
  対象の確かめ: `select o.id as 受注ID, c.email as メール from dtb_order o join dtb_customer c on c.id = o.customer_id where o.id = $1::int and c.email like $2`,
  確かめのparams: [受注ID, `%${印}%`] as (string | number)[],
  印,
});

/** 033・034: 受注のスマレジ連携済み（商品）かスマレジ在庫連携済み（在庫）の一方だけを立てる */
export function B0501の連携済みを立てる(受注ID: string, 印: string, どちら: "商品" | "在庫"): void {
  const 列 = どちら === "商品" ? "smaregi_product_flg" : "smaregi_stock_flg";
  const n = writeTestData({
    理由: `B05-01 ${どちら === "商品" ? "033" : "034"}: 手順で確定した店頭受取の受注の${どちら === "商品" ? "スマレジ連携済みフラグ" : "スマレジ在庫連携済みフラグ"}を立てる（正本「画面で指定できないためDBへ直接設定する」）`,
    sql: `update dtb_order set ${列} = true where id = $1::int`,
    params: [受注ID],
    ...受注の確かめ(受注ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`受注ID ${受注ID} のフラグを立てられなかった（${n} 行）`);
}

/** 030: 受注の注文日時を、指定の時刻（ISO 8601。時差つき）へ移す */
export function B0501の注文日時を移す(受注ID: string, 印: string, 注文日時: string): void {
  const n = writeTestData({
    理由: "B05-01 030: 手順で確定した店頭受取の受注の注文日時を31分前へ移す（cron が10分ごとに流れるので、正本の「注文確定から31分以上経過してからバッチを起動する」を、次の cron の回の前に注文日時を移して作る）",
    sql: `update dtb_order set order_date = $2::timestamptz where id = $1::int`,
    params: [受注ID, 注文日時],
    ...受注の確かめ(受注ID, 印), 最大行数: 1,
  });
  if (n !== 1) throw new Error(`受注ID ${受注ID} の注文日時を移せなかった（${n} 行）`);
}
